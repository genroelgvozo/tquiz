"""«Свободный ввод» round logic."""

from typing import TYPE_CHECKING

from app.game.commands import (
    Mark,
    OpenQuestion,
    ReviewGoto,
    ReviewShowAnswer,
    ShowAnswer,
    StartReview,
    SubmitAnswer,
    TimerAdd,
    TimerFinish,
    TimerPause,
    TimerResume,
    TimerStart,
)
from app.game.constants import ANSWER_GRACE, TIMER_ADD_SECONDS
from app.game.errors import GameError
from app.game.state import Answer, FreeState, Timer
from app.game.text import normalize_answer
from app.quizdata import QuestionData, RoundData

if TYPE_CHECKING:
    from app.game.engine import Game

ANSWER_MAX_LEN = 500


# ---------- pure helpers ----------


def has_answer(answer: Answer | None) -> bool:
    """The team gave a main answer: some text or an option (the bonus field alone does not count)."""
    return answer is not None and (bool(answer.text.strip()) or answer.option is not None)


def premark(question: QuestionData, answer: Answer | None) -> bool | None:
    if not has_answer(answer):
        return False
    if question.options:
        return answer.option == question.correct_option
    given = normalize_answer(answer.text)
    return True if any(given == normalize_answer(a) for a in question.accepted_answers()) else None


def has_extra_field(question: QuestionData) -> bool:
    """A question with options and a bonus gets a field for the additional answer on the phone."""
    return bool(question.options) and question.bonus > 0


def premark_bonus(question: QuestionData, answer: Answer) -> bool | None:
    """A text question has no separate field: its bonus stays undecided (None, no points) until the host's
    ✓ or ✗. The console does not count that one as unchecked: the host gives it only where he sees it."""
    if not question.options:
        return None
    if not answer.extra.strip():
        return False
    if question.bonus_answer.strip() and normalize_answer(answer.extra) == normalize_answer(question.bonus_answer):
        return True
    return None


def points(nominal: int, stake: bool, mark: bool | None) -> int:
    if mark is True:
        return nominal * (2 if stake else 1)
    if mark is False:
        return -nominal if stake else 0
    return 0


def round_points(game: "Game") -> dict[str, int]:
    """Points of the current free round per team, computed from the marks."""
    free = game.state.free
    result: dict[str, int] = {}
    if free is None:
        return result
    for question in game.current_round().questions:
        key = str(question.id)
        answers = free.answers.get(key, {})
        marks = free.marks.get(key, {})
        bonus_marks = free.bonus_marks.get(key, {})
        for team in game.state.teams:
            answer = answers.get(team.id)
            mark = marks.get(team.id) if answer else False
            score = points(question.nominal, answer.stake if answer else False, mark)
            if question.bonus > 0 and answer and bonus_marks.get(team.id) is True:
                score += question.bonus  # stakes never touch the bonus
            result[team.id] = result.get(team.id, 0) + score
    return result


def _timer_for(rnd: RoundData, question: QuestionData) -> Timer:
    input_seconds = question.input_seconds if question.input_seconds is not None else rnd.input_seconds
    discuss = question.discuss_seconds if question.discuss_seconds is not None else rnd.discuss_seconds
    return Timer(total_seconds=discuss + input_seconds, input_seconds=input_seconds)


def auto_timer(rnd: RoundData, question: QuestionData) -> bool:
    """Whether the timer starts by itself when the question opens for the first time."""
    return question.auto_timer if question.auto_timer is not None else rnd.auto_timer


# ---------- state accessors ----------


def _free(game: "Game") -> FreeState:
    if game.state.stage != "free" or game.state.free is None:
        raise GameError("Сейчас не тур со свободным вводом")
    return game.state.free


def current_question(game: "Game") -> QuestionData:
    free = _free(game)
    return game.current_round().questions[free.index]


def review_question(game: "Game") -> QuestionData:
    free = _free(game)
    return game.current_round().questions[free.review_index]


def input_open(game: "Game") -> bool:
    free = game.state.free
    return free is not None and free.phase == "question" and free.timer.status != "finished"


def answered_count(game: "Game") -> int:
    """How many of the teams have an answer to the current question."""
    answers = _free(game).answers.get(str(current_question(game).id), {})
    return sum(1 for team in game.state.teams if has_answer(answers.get(team.id)))


def accepts_answers(game: "Game") -> bool:
    free = game.state.free
    if free is None or game.state.stage != "free" or free.phase != "question":
        return False
    if current_question(game).id in free.revealed:
        return False  # the answer is already on the screen, grace second included
    if free.timer.status != "finished":
        return True
    return free.timer.deadline is not None and game.now() <= free.timer.deadline + ANSWER_GRACE


def _open(game: "Game", index: int) -> None:
    rnd = game.current_round()
    if not 0 <= index < len(rnd.questions):
        raise GameError("Нет такого вопроса")
    free = game.state.free
    question = rnd.questions[index]
    free.index = index
    free.timer = _timer_for(rnd, question)
    shown = rnd.answer_each and question.id in free.revealed
    if shown:
        free.timer.status = "finished"  # its answer is on the screen: the question never reopens
    if question.id not in free.opened:
        free.opened.append(question.id)
        if auto_timer(rnd, question):
            _run_timer(game, free.timer)
    game.audio_for(question.sound_on_screen(0, shown))
    game.new_music_context()


# ---------- lifecycle ----------


def start(game: "Game") -> None:
    rnd = game.current_round()
    if not rnd.questions:
        raise GameError("В туре нет вопросов")
    game.state.free = FreeState(timer=_timer_for(rnd, rnd.questions[0]))
    _open(game, 0)


def tick(game: "Game") -> bool:
    free = game.state.free
    if free is None or free.phase != "question":
        return False
    t = free.timer
    if t.status == "running" and t.deadline is not None and game.now() >= t.deadline:
        t.status = "finished"
        return True
    return False


# ---------- host handlers ----------


def _open_question(game: "Game", cmd: OpenQuestion) -> None:
    if _free(game).phase != "question":
        raise GameError("Идёт разбор")
    _open(game, cmd.index)


def _run_timer(game: "Game", t: Timer) -> None:
    t.status = "running"
    t.deadline = game.now() + t.total_seconds


def _timer_start(game: "Game", cmd: TimerStart) -> None:
    t = _free(game).timer
    if t.status != "idle":
        raise GameError("Таймер уже запускали")
    _run_timer(game, t)


def _timer_pause(game: "Game", cmd: TimerPause) -> None:
    t = _free(game).timer
    if t.status != "running":
        raise GameError("Таймер не идёт")
    t.remaining = t.deadline - game.now()
    t.deadline = None
    t.status = "paused"


def _timer_resume(game: "Game", cmd: TimerResume) -> None:
    t = _free(game).timer
    if t.status != "paused":
        raise GameError("Таймер не на паузе")
    t.deadline = game.now() + t.remaining
    t.remaining = None
    t.status = "running"


def _timer_add(game: "Game", cmd: TimerAdd) -> None:
    t = _free(game).timer
    if t.status == "running":
        t.deadline += TIMER_ADD_SECONDS
    elif t.status == "paused":
        t.remaining += TIMER_ADD_SECONDS
    else:
        raise GameError("Таймер не идёт")


def _timer_finish(game: "Game", cmd: TimerFinish) -> None:
    t = _free(game).timer
    if t.status == "finished":
        raise GameError("Таймер уже закончился")
    t.status = "finished"
    t.deadline = game.now()
    t.remaining = None


def _enter_review(game: "Game", index: int) -> None:
    rnd = game.current_round()
    if not 0 <= index < len(rnd.questions):
        raise GameError("Нет такого вопроса")
    free = game.state.free
    free.review_index = index
    free.answer_shown = False


def _start_review(game: "Game", cmd: StartReview) -> None:
    free = _free(game)
    if free.phase == "review":
        raise GameError("Разбор уже идёт")
    if game.current_round().answer_each:
        raise GameError("В этом туре ответы показывают после каждого вопроса")
    free.phase = "review"
    game.set_audio("stop")
    _enter_review(game, 0)


def _review_goto(game: "Game", cmd: ReviewGoto) -> None:
    free = _free(game)
    if free.phase != "review":
        raise GameError("Разбор ещё не начат")
    leaving_answer_media = free.answer_shown and review_question(game).answer_media is not None
    _enter_review(game, cmd.index)
    if leaving_answer_media:
        game.set_audio("stop")  # the answer's media leaves the screen and its sound goes with it


def _play_answer(game: "Game", question: QuestionData) -> None:
    """The answer's own audio starts by itself; under its picture the question's sound goes on."""
    if question.answer_media is not None and question.answer_media.kind == "audio":
        game.audio_for(question.answer_media)


def _review_show_answer(game: "Game", cmd: ReviewShowAnswer) -> None:
    free = _free(game)
    if free.phase != "review":
        raise GameError("Разбор ещё не начат")
    free.answer_shown = True
    question = review_question(game)
    if question.id not in free.revealed:
        free.revealed.append(question.id)
    _play_answer(game, question)


def _show_answer(game: "Game", cmd: ShowAnswer) -> None:
    free = _free(game)
    if free.phase != "question":
        raise GameError("Идёт разбор")
    if not game.current_round().answer_each:
        raise GameError("В этом туре ответы показывают на разборе")
    if free.timer.status != "finished":
        raise GameError("Сначала завершите таймер")
    question = current_question(game)
    if question.id in free.revealed:
        raise GameError("Ответ уже показан")
    free.revealed.append(question.id)
    _play_answer(game, question)


def _mark(game: "Game", cmd: Mark) -> None:
    free = _free(game)
    in_round = any(q.id == cmd.question_id for q in game.current_round().questions)
    if not in_round or cmd.question_id not in free.opened:
        raise GameError("Этот вопрос ещё не открывали")
    game.team(cmd.team_id)
    key = str(cmd.question_id)
    answer = free.answers.get(key, {}).get(cmd.team_id)
    if answer is None:
        raise GameError("У команды нет ответа")
    if (answer.text, answer.option, answer.extra) != (cmd.text, cmd.option, cmd.extra):
        raise GameError("Ответ команды изменился — проверьте заново")
    if cmd.part == "bonus":
        if game.current_round().find_question(cmd.question_id).bonus <= 0:
            raise GameError("У вопроса нет бонуса")
        free.bonus_marks.setdefault(key, {})[cmd.team_id] = cmd.correct
    else:
        free.marks.setdefault(key, {})[cmd.team_id] = cmd.correct


# ---------- team handlers ----------


def _submit(game: "Game", team_id: str, cmd: SubmitAnswer) -> None:
    if not accepts_answers(game):
        raise GameError("Приём ответов закрыт")
    rnd = game.current_round()
    question = current_question(game)
    if cmd.question_id is not None and cmd.question_id != question.id:
        raise GameError("Вопрос уже сменился")
    extra = cmd.extra[:ANSWER_MAX_LEN] if has_extra_field(question) else ""
    if question.options:
        # with the extra field the team may write the additional answer before choosing an option
        if cmd.option is None and not has_extra_field(question):
            raise GameError("Выберите вариант")
        if cmd.option is not None and not 0 <= cmd.option < len(question.options):
            raise GameError("Выберите вариант")
        answer = Answer(option=cmd.option, extra=extra, stake=cmd.stake and rnd.stakes)
    else:
        answer = Answer(text=cmd.text[:ANSWER_MAX_LEN], stake=cmd.stake and rnd.stakes)
    key = str(question.id)
    free = game.state.free
    team_answers = free.answers.setdefault(key, {})
    previous = team_answers.get(team_id)
    team_answers[team_id] = answer
    if previous is None or (previous.text, previous.option) != (answer.text, answer.option):
        free.marks.setdefault(key, {})[team_id] = premark(question, answer)
    if question.bonus > 0:
        # the bonus is judged from the extra field, or from the text in a text question
        if question.options:
            changed = previous is None or previous.extra != answer.extra
        else:
            changed = previous is None or previous.text != answer.text
        if changed:
            free.bonus_marks.setdefault(key, {})[team_id] = premark_bonus(question, answer)


HANDLERS: dict = {
    OpenQuestion: _open_question,
    TimerStart: _timer_start,
    TimerPause: _timer_pause,
    TimerResume: _timer_resume,
    TimerAdd: _timer_add,
    TimerFinish: _timer_finish,
    StartReview: _start_review,
    ReviewGoto: _review_goto,
    ReviewShowAnswer: _review_show_answer,
    ShowAnswer: _show_answer,
    Mark: _mark,
}

TEAM_HANDLERS: dict = {SubmitAnswer: _submit}
