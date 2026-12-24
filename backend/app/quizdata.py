"""Read-only snapshot of a quiz used by the editor API and the game engine."""

from typing import Literal

from pydantic import BaseModel, Field
from sqlmodel import Session, select

from app.models import DEFAULT_CELL_VALUES, DEFAULT_THEME, Category, Question, Quiz, Round

MediaKind = Literal["image", "audio"]


class MediaRef(BaseModel):
    filename: str
    kind: MediaKind
    url: str


def media_ref(filename: str, kind: MediaKind) -> MediaRef:
    return MediaRef(filename=filename, kind=kind, url=f"/media/{filename}")


HexColor = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class Theme(BaseModel):
    bg: str = HexColor
    text: str = HexColor
    accent: str = HexColor
    second: str = HexColor


class StageData(BaseModel):
    """A hint stage of a jeopardy question: its own media, an optional text and a (usually lower) price."""

    media: MediaRef | None = None
    text: str = ""  # hidden data until its stage opens
    value: int = 0


class QuestionData(BaseModel):
    id: int
    position: int = 0
    text: str = ""
    text_left: bool = False
    answer: str = ""
    media: MediaRef | None = None
    # replaces the media of the question (or of its hint stage) on the screen once the answer is shown
    answer_media: MediaRef | None = None
    answer_in_place: bool = False  # the screen shows the answer instead of the question's text
    wanted: bool = False  # jeopardy: the text and the answer stand on the «Wanted» sheet
    value: int = 0
    is_secret: bool = False
    nominal: int = 1
    bonus: int = 0
    bonus_answer: str = ""
    alt_answers: str = ""  # one per line, accepted like the answer; hidden data, never on the screen
    options: list[str] = []
    correct_option: int | None = None
    discuss_seconds: int | None = None
    input_seconds: int | None = None
    auto_timer: bool | None = None  # None: as the round says
    stages: list[StageData] = []

    def accepted_answers(self) -> list[str]:
        """The answer and its alternatives: what auto-scoring takes as right. None of them when only media answers."""
        return [line for line in (self.answer, *self.alt_answers.splitlines()) if line.strip()]

    # Stage 0 is the question itself; a secret never has stages.
    def stage_count(self) -> int:
        return 1 if self.is_secret else 1 + len(self.stages)

    def value_at(self, stage: int) -> int:
        return self.value if stage == 0 else self.stages[stage - 1].value

    def media_at(self, stage: int) -> MediaRef | None:
        """The media of a stage; a hint without a file (only a text) keeps the media shown before it."""
        for s in range(stage, 0, -1):
            if self.stages[s - 1].media is not None:
                return self.stages[s - 1].media
        return self.media

    def hint_at(self, stage: int) -> str:
        """The text of a hint stage; the question itself (stage 0) has none."""
        return self.stages[stage - 1].text if stage > 0 else ""

    def media_on_screen(self, stage: int, answer_shown: bool) -> MediaRef | None:
        """The screen shows the answer's own media once the answer is shown, else the media of the stage."""
        if answer_shown and self.answer_media is not None:
            return self.answer_media
        return self.media_at(stage)

    def sound_on_screen(self, stage: int, answer_shown: bool) -> MediaRef | None:
        """The track of the screen's player: the answer's own, else the stage's, also under the answer's picture."""
        shown = self.media_on_screen(stage, answer_shown)
        under = self.media_at(stage)
        return next((m for m in (shown, under) if m is not None and m.kind == "audio"), None)


class CategoryData(BaseModel):
    id: int
    name: str
    questions: list[QuestionData] = []


class RoundData(BaseModel):
    id: int
    title: str
    kind: Literal["jeopardy", "free"]
    minus_on_wrong: bool = False
    buzzer_mode: Literal["instant", "bar"] = "bar"
    bar_seconds: int = 5
    discuss_seconds: int = 60
    input_seconds: int = 15
    stakes: bool = False
    answer_each: bool = False
    auto_timer: bool = False
    cell_values: list[int] = [100, 200, 300, 400, 500]
    background: MediaRef | None = None
    intro_music: MediaRef | None = None
    think_music: MediaRef | None = None
    typewriter: bool = False
    type_speed: int = 15
    categories: list[CategoryData] = []
    questions: list[QuestionData] = []

    def all_questions(self) -> list[QuestionData]:
        if self.kind == "jeopardy":
            return [q for c in self.categories for q in c.questions]
        return list(self.questions)

    def find_question(self, qid: int) -> QuestionData | None:
        return next((q for q in self.all_questions() if q.id == qid), None)

    def category_of(self, qid: int) -> CategoryData | None:
        return next((c for c in self.categories if any(q.id == qid for q in c.questions)), None)


class QuizData(BaseModel):
    id: int
    title: str
    logo: MediaRef | None = None
    theme: Theme = Theme(**DEFAULT_THEME)
    background: MediaRef | None = None
    lobby_music: MediaRef | None = None
    rounds: list[RoundData] = []


def _ref(filename: str | None, kind: MediaKind) -> MediaRef | None:
    return media_ref(filename, kind) if filename else None


def _question_data(q: Question) -> QuestionData:
    media = media_ref(q.media_filename, q.media_kind) if q.media_filename and q.media_kind else None
    answer_media = (
        media_ref(q.answer_media_filename, q.answer_media_kind) if q.answer_media_filename and q.answer_media_kind else None
    )
    return QuestionData(
        id=q.id,
        position=q.position,
        text=q.text,
        text_left=q.text_left,
        answer=q.answer,
        media=media,
        answer_media=answer_media,
        answer_in_place=q.answer_in_place,
        wanted=q.wanted,
        value=q.value,
        is_secret=q.is_secret,
        nominal=q.nominal,
        bonus=q.bonus,
        bonus_answer=q.bonus_answer,
        alt_answers=q.alt_answers,
        options=list(q.options or []),
        correct_option=q.correct_option,
        discuss_seconds=q.discuss_seconds,
        input_seconds=q.input_seconds,
        auto_timer=q.auto_timer,
        stages=[
            StageData(
                media=media_ref(s["media_filename"], s["media_kind"]) if s.get("media_filename") and s.get("media_kind") else None,
                text=s.get("text") or "",
                value=int(s.get("value", 0)),
            )
            for s in q.stages or []
        ],
    )


def load_quiz_data(session: Session, quiz_id: int) -> QuizData:
    quiz = session.get(Quiz, quiz_id)
    if quiz is None:
        raise LookupError(f"quiz {quiz_id} not found")
    rounds = session.exec(select(Round).where(Round.quiz_id == quiz_id).order_by(Round.position, Round.id)).all()
    result: list[RoundData] = []
    for r in rounds:
        questions = session.exec(
            select(Question).where(Question.round_id == r.id).order_by(Question.position, Question.id)
        ).all()
        data = RoundData(
            id=r.id,
            title=r.title,
            kind=r.kind,
            minus_on_wrong=r.minus_on_wrong,
            buzzer_mode=r.buzzer_mode,
            bar_seconds=r.bar_seconds,
            discuss_seconds=r.discuss_seconds,
            input_seconds=r.input_seconds,
            stakes=r.stakes,
            answer_each=r.answer_each,
            auto_timer=r.auto_timer,
            cell_values=list(r.cell_values or DEFAULT_CELL_VALUES),
            background=_ref(r.background_filename, "image"),
            intro_music=_ref(r.intro_music_filename, "audio"),
            think_music=_ref(r.think_music_filename, "audio"),
            typewriter=r.typewriter,
            type_speed=r.type_speed,
        )
        if r.kind == "jeopardy":
            cats = session.exec(
                select(Category).where(Category.round_id == r.id).order_by(Category.position, Category.id)
            ).all()
            data.categories = [
                CategoryData(
                    id=c.id,
                    name=c.name,
                    questions=[
                        _question_data(q)
                        for q in sorted(
                            (q for q in questions if q.category_id == c.id),
                            key=lambda q: (q.value, q.position, q.id),
                        )
                    ],
                )
                for c in cats
            ]
        else:
            data.questions = [_question_data(q) for q in questions]
        result.append(data)
    logo = media_ref(quiz.logo_filename, "image") if quiz.logo_filename else None
    return QuizData(
        id=quiz.id,
        title=quiz.title,
        logo=logo,
        theme=Theme(**(quiz.theme or DEFAULT_THEME)),
        background=_ref(quiz.background_filename, "image"),
        lobby_music=_ref(quiz.lobby_music_filename, "audio"),
        rounds=result,
    )
