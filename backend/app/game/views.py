"""Per-role snapshots of the game. This is the ONLY place that decides what each role may see:
screen and team views are built field by field, never by dumping internal models."""

from typing import Literal

from pydantic import BaseModel

from app.game import freeinput, jeopardy, scoring
from app.game.engine import Game
from app.game.jeopardy import BuzzerStatus
from app.game.music import MusicNow, current_music
from app.game.state import (
    Answer,
    AudioCmd,
    Buttons,
    FreeState,
    JeopardyPhase,
    JeopardyState,
    Stage,
    Timer,
)
from app.quizdata import MediaRef, QuestionData, QuizData, RoundData, Theme


class TeamPublic(BaseModel):
    id: str
    name: str


class StandingsColumn(BaseModel):
    index: int
    title: str
    closed: bool
    # the round being played now; a free-input one has no score in the rows until it closes
    current: bool = False


class StandingsRow(BaseModel):
    team_id: str
    name: str
    rounds: list[int | None]
    total: int


class Standings(BaseModel):
    columns: list[StandingsColumn]
    rows: list[StandingsRow]


class TeamScore(BaseModel):
    kind: Literal["round", "total"]
    value: int


class AdminTeam(BaseModel):
    id: str
    name: str
    round_score: int | None
    total: int


class RejoinPublic(BaseModel):
    id: str
    team_id: str
    team_name: str


class RoundPublic(BaseModel):
    index: int
    title: str
    kind: Literal["jeopardy", "free"]
    total: int


class ScreenQuestion(BaseModel):
    title: str
    text: str | None
    text_left: bool = False
    media: MediaRef | None
    # the track the audio commands are about; the question's own one goes on under the answer's picture
    sound: MediaRef | None = None
    options: list[str]
    answer: str | None
    # the answer is shown and takes the place of the text
    answer_in_place: bool = False
    # jeopardy: the question, then the answer, stands on the «Wanted» sheet
    wanted: bool = False
    # option index to highlight after the answer is shown (named so that `correct_option` never appears)
    highlight_option: int | None = None
    # the reference for the bonus of a free-input question, with the answer and only then
    bonus_answer: str | None = None
    # the text of the open hint stage of a jeopardy question; never one that has not opened yet
    hint: str | None = None


class BoardCell(BaseModel):
    question_id: int
    value: int
    played: bool


class BoardCategory(BaseModel):
    name: str
    cells: list[BoardCell]


class TypingView(BaseModel):
    """Letter-by-letter printing: printed = base + (now - since) * speed while since is set, frozen at base otherwise."""

    base: float
    since: float | None
    speed: int


class ScreenJeopardy(BaseModel):
    phase: JeopardyPhase
    board: list[BoardCategory]
    chooser_team_id: str | None
    answering_team_id: str | None
    buttons: Buttons
    bar_ends_at: float | None
    bar_seconds: int
    question_id: int | None
    question: ScreenQuestion | None
    typing: TypingView | None
    scores: dict[str, int]


class ScreenFree(BaseModel):
    phase: Literal["question", "review"]
    number: int
    total: int
    timer: Timer
    question: ScreenQuestion
    # how many teams have an answer to the question, only while input is open; never the answers themselves
    answered: int | None = None


class ScreenView(BaseModel):
    kind: Literal["screen"] = "screen"
    now: float
    quiz_title: str
    logo_url: str | None
    theme: Theme
    background_url: str | None
    quiz_background_url: str | None
    stage: Stage
    join_url: str
    qr_visible: bool
    teams: list[TeamPublic]
    round: RoundPublic | None
    overlay: Literal["leaderboard"] | None
    audio: AudioCmd
    music: MusicNow | None
    preload: list[str]
    standings: Standings
    jeopardy: ScreenJeopardy | None
    free: ScreenFree | None


class TeamJeopardy(BaseModel):
    label: str | None
    buzzer: BuzzerStatus
    bar_ends_at: float | None
    bar_seconds: int
    locked_until: float | None


class TeamFree(BaseModel):
    phase: Literal["question", "review"]
    question_id: int
    number: int
    total: int
    options: list[str]
    extra_field: bool
    stakes: bool
    nominal: int  # for the stake label: right +2 x nominal, wrong -nominal
    input_open: bool
    answer: Answer
    timer: Timer


class TeamView(BaseModel):
    kind: Literal["team"] = "team"
    now: float
    theme: Theme
    team: TeamPublic
    score: TeamScore | None
    stage: Stage
    round: RoundPublic | None
    jeopardy: TeamJeopardy | None
    free: TeamFree | None


class AdminState(BaseModel):
    quiz_id: int
    stage: Stage
    qr_visible: bool
    teams: list[AdminTeam]
    standings: Standings
    score_adjust_round: int | None
    rejoin_requests: list[RejoinPublic]
    round_index: int
    jeopardy: JeopardyState | None
    free: FreeState | None
    overlay: Literal["leaderboard"] | None
    audio: AudioCmd
    music: MusicNow | None
    music_paused: bool


class AdminView(BaseModel):
    kind: Literal["admin"] = "admin"
    now: float
    join_url: str
    quiz: QuizData
    state: AdminState
    online_team_ids: list[str]
    undo_label: str | None  # None: nothing to undo; "": an entry from before labels existed
    screen_sound: Literal["none", "on", "off"]


# ---------- helpers ----------

_IN_ROUND: set[str] = {"intro", "jeopardy", "free"}


def _teams(game: Game) -> list[TeamPublic]:
    return [TeamPublic(id=t.id, name=t.name) for t in game.state.teams]


def _standings(game: Game) -> Standings:
    """Closed rounds plus the jeopardy round being played; the free-input round being played has no score here."""
    st = game.state
    closed = set(st.closed_rounds)
    current = st.round_index if st.stage in ("jeopardy", "free") else None
    columns = [
        StandingsColumn(index=i, title=r.title, closed=i in closed, current=i == current)
        for i, r in enumerate(game.quiz.rounds)
    ]
    rows = sorted(
        (
            (
                t.joined_at,
                StandingsRow(
                    team_id=t.id,
                    name=t.name,
                    rounds=[scoring.shown_round_score(game, t, c.index) for c in columns],
                    total=scoring.shown_total(game, t),
                ),
            )
            for t in st.teams
        ),
        key=lambda x: (-x[1].total, x[0]),
    )
    return Standings(columns=columns, rows=[row for _, row in rows])


def _admin_teams(game: Game) -> list[AdminTeam]:
    return [
        AdminTeam(
            id=t.id,
            name=t.name,
            round_score=scoring.current_round_score(game, t),
            total=scoring.total(game, t),
        )
        for t in game.state.teams
    ]


def _team_score(game: Game, team) -> TeamScore | None:
    stage = game.state.stage
    if stage in ("intro", "finished"):
        return TeamScore(kind="total", value=scoring.total(game, team))
    if stage == "jeopardy":
        return TeamScore(kind="round", value=scoring.current_round_score(game, team) or 0)
    return None


def _round(game: Game) -> RoundData | None:
    if game.state.stage not in _IN_ROUND:
        return None
    return game.current_round()


def _round_public(game: Game) -> RoundPublic | None:
    rnd = _round(game)
    if rnd is None:
        return None
    return RoundPublic(index=game.state.round_index, title=rnd.title, kind=rnd.kind, total=len(game.quiz.rounds))


def _jeopardy_label(rnd: RoundData, question: QuestionData, stage: int = 0) -> str:
    cat = rnd.category_of(question.id)
    label = f"{cat.name if cat else ''} · {question.value_at(stage)}"
    # the question itself is not a hint: hints are numbered from 1
    return f"{label} · подсказка {stage} из {question.stage_count() - 1}" if stage > 0 else label


def _url(ref: MediaRef | None) -> str | None:
    return ref.url if ref else None


def _background(game: Game) -> str | None:
    quiz_bg = _url(game.quiz.background)
    if game.state.stage in _IN_ROUND:
        return _url(game.current_round().background) or quiz_bg
    return quiz_bg


def _preload(game: Game) -> list[str]:
    urls: list[str] = []

    def add(ref: MediaRef | None) -> None:
        if ref and ref.url not in urls:
            urls.append(ref.url)

    rnd = _round(game)
    if rnd is not None:
        for question in rnd.all_questions():
            add(question.media)
            for stage in question.stages:
                add(stage.media)
            # the answer's media too, so it shows at once; the screen question gets it only once the answer is shown
            add(question.answer_media)
    add(game.quiz.background)
    add(game.quiz.lobby_music)
    rounds = game.quiz.rounds
    index = game.state.round_index
    if 0 <= index < len(rounds):
        add(rounds[index].background)
        add(rounds[index].intro_music)
        add(rounds[index].think_music)
    if 0 <= index + 1 < len(rounds):
        add(rounds[index + 1].background)
        add(rounds[index + 1].intro_music)
    return urls


def _screen_jeopardy(game: Game, rnd: RoundData) -> ScreenJeopardy:
    j = game.state.jeopardy
    board = [
        BoardCategory(
            name=c.name,
            cells=[BoardCell(question_id=q.id, value=q.value, played=q.id in j.played) for q in c.questions],
        )
        for c in rnd.categories
    ]
    question_id = question = typing = None
    current = jeopardy.current_question(game)
    if current is not None and j.phase != "board":
        question_id = current.id
        question = ScreenQuestion(
            title=_jeopardy_label(rnd, current, j.stage),
            text=None if j.phase == "secret" else current.text,
            text_left=current.text_left,
            media=None if j.phase == "secret" else current.media_on_screen(j.stage, j.phase == "answer"),
            sound=None if j.phase == "secret" else current.sound_on_screen(j.stage, j.phase == "answer"),
            options=[],
            answer=current.answer if j.phase == "answer" else None,
            answer_in_place=j.phase == "answer" and _in_place(current),
            wanted=current.wanted,
            highlight_option=None,
            hint=(current.hint_at(j.stage).strip() or None) if j.phase != "secret" else None,
        )
        # printing only while a plain question is live; in the answer the whole text is shown
        if rnd.typewriter and j.phase == "question" and not current.is_secret and j.stage == 0:
            typing = TypingView(base=j.typed_base, since=j.typing_since, speed=rnd.type_speed)
    return ScreenJeopardy(
        phase=j.phase,
        board=board,
        chooser_team_id=j.chooser_team_id,
        answering_team_id=j.answering_team_id,
        buttons=j.buttons,
        bar_ends_at=j.bar_ends_at,
        bar_seconds=rnd.bar_seconds,
        question_id=question_id,
        question=question,
        typing=typing,
        scores={t.id: scoring.current_round_score(game, t) or 0 for t in game.state.teams},
    )


def _screen_free(game: Game, rnd: RoundData) -> ScreenFree:
    free = game.state.free
    total = len(rnd.questions)
    reviewing = free.phase == "review"
    index = free.review_index if reviewing else free.index
    current = rnd.questions[index]
    # in the questions only `show_answer` (a round with the answer after each question) fills `revealed`
    show_answer = free.answer_shown if reviewing else current.id in free.revealed
    return ScreenFree(
        phase=free.phase,
        number=index + 1,
        total=total,
        timer=free.timer,
        question=ScreenQuestion(
            title=f"Вопрос {index + 1} из {total}",
            text=current.text,
            text_left=current.text_left,
            media=current.media_on_screen(0, show_answer),
            sound=current.sound_on_screen(0, show_answer),
            options=list(current.options),
            answer=_revealed_answer(current) if show_answer else None,
            answer_in_place=show_answer and _in_place(current),
            highlight_option=current.correct_option if show_answer else None,
            bonus_answer=current.bonus_answer if show_answer and current.bonus > 0 and current.bonus_answer.strip() else None,
        ),
        answered=freeinput.answered_count(game) if freeinput.input_open(game) else None,
    )


def _in_place(question: QuestionData) -> bool:
    """Only a written answer replaces the text: a correct option alone says nothing without the question."""
    return (question.answer_in_place or question.wanted) and bool(question.answer.strip())


def _revealed_answer(question: QuestionData) -> str:
    if question.answer.strip():
        return question.answer
    if question.options and question.correct_option is not None:
        return question.options[question.correct_option]
    return question.answer


# ---------- public builders ----------


def screen_view(game: Game, join_url: str) -> ScreenView:
    st = game.state
    rnd = _round(game)
    return ScreenView(
        now=game.now(),
        quiz_title=game.quiz.title,
        logo_url=game.quiz.logo.url if game.quiz.logo else None,
        theme=game.quiz.theme,
        background_url=_background(game),
        quiz_background_url=_url(game.quiz.background),
        stage=st.stage,
        join_url=join_url,
        qr_visible=st.qr_visible,
        teams=_teams(game),
        round=_round_public(game),
        overlay=st.overlay,
        audio=st.audio,
        music=current_music(game),
        preload=_preload(game),
        standings=_standings(game),
        jeopardy=_screen_jeopardy(game, rnd) if st.stage == "jeopardy" and st.jeopardy else None,
        free=_screen_free(game, rnd) if st.stage == "free" and st.free else None,
    )


def team_view(game: Game, team_id: str) -> TeamView:
    st = game.state
    team = game.team(team_id)
    rnd = _round(game)
    jv = fv = None
    if st.stage == "jeopardy" and st.jeopardy:
        j = st.jeopardy
        current = jeopardy.current_question(game)
        lock = j.lockouts.get(team_id)
        jv = TeamJeopardy(
            label=_jeopardy_label(rnd, current, j.stage) if current is not None and j.phase != "board" else None,
            buzzer=jeopardy.buzzer_status(game, team_id),
            bar_ends_at=j.bar_ends_at,
            bar_seconds=rnd.bar_seconds,
            locked_until=lock if lock is not None and lock > game.now() else None,
        )
    if st.stage == "free" and st.free:
        free = st.free
        reviewing = free.phase == "review"
        index = free.review_index if reviewing else free.index
        current = rnd.questions[index]
        own = free.answers.get(str(current.id), {}).get(team_id)
        fv = TeamFree(
            phase=free.phase,
            question_id=current.id,
            number=index + 1,
            total=len(rnd.questions),
            options=list(current.options),
            extra_field=freeinput.has_extra_field(current),
            stakes=rnd.stakes,
            nominal=current.nominal,
            input_open=freeinput.input_open(game),
            answer=own.model_copy() if own else Answer(),
            timer=free.timer,
        )
    return TeamView(
        now=game.now(),
        theme=game.quiz.theme,
        team=TeamPublic(id=team.id, name=team.name),
        score=_team_score(game, team),
        stage=st.stage,
        round=_round_public(game),
        jeopardy=jv,
        free=fv,
    )


def admin_view(
    game: Game, join_url: str, online: set[str], screen_sound: Literal["none", "on", "off"] = "none"
) -> AdminView:
    st = game.state
    names = {t.id: t.name for t in st.teams}
    state = AdminState(
        quiz_id=st.quiz_id,
        stage=st.stage,
        qr_visible=st.qr_visible,
        teams=_admin_teams(game),
        standings=_standings(game),
        score_adjust_round=scoring.adjust_round(game),
        rejoin_requests=[
            RejoinPublic(id=r.id, team_id=r.team_id, team_name=names.get(r.team_id, "")) for r in st.rejoin_requests
        ],
        round_index=st.round_index,
        jeopardy=st.jeopardy,
        free=st.free,
        overlay=st.overlay,
        audio=st.audio,
        music=current_music(game),
        music_paused=st.music_paused,
    )
    return AdminView(
        now=game.now(),
        join_url=join_url,
        quiz=game.quiz,
        state=state,
        online_team_ids=[t.id for t in st.teams if t.id in online],
        undo_label=st.undo_stack[-1].get("label", "") if st.undo_stack else None,
        screen_sound=screen_sound,
    )
