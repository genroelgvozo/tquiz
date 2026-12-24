import copy

import pytest

from app.game import freeinput
from app.game.commands import *  # noqa: F403
from app.game.engine import GameError
from app.game.state import FreeState
from app.game.text import normalize_answer
from app.quizdata import media_ref
from tests.factories import FakeClock, free_round, make_quiz, new_game, q, round_score


def setup(stakes=False, questions=None, answer_each=False, auto_timer=False):
    clock = FakeClock()
    qs = questions or [q(1, answer="Грачи прилетели"), q(2, answer="Брат", options=["А", "Б", "В"], correct_option=1)]
    g = new_game(make_quiz([free_round(10, qs, stakes=stakes, answer_each=answer_each, auto_timer=auto_timer)]), clock=clock)
    a, b, c = (g.join(n).team_id for n in ("А", "Б", "В"))
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    return g, clock, a, b, c


def test_normalize_answer():
    assert normalize_answer("  «Грачи  прилетели»!  Ёж ") == "грачи прилетели еж"


def test_answer_allowed_before_timer_start_and_last_wins():
    g, clock, a, *_ = setup()
    g.apply_team(a, SubmitAnswer(text="раз"))
    g.apply_team(a, SubmitAnswer(text="два"))
    assert g.state.free.answers["1"][a].text == "два"


def test_timer_two_phase_defaults_pause_add_finish():
    g, clock, a, *_ = setup()
    g.apply_admin(TimerStart())
    t = g.state.free.timer
    assert (t.total_seconds, t.input_seconds, t.deadline) == (75, 15, 1075.0)
    clock.advance(10)
    g.apply_admin(TimerPause())
    assert g.state.free.timer.remaining == 65
    clock.advance(100)
    g.apply_admin(TimerResume())
    g.apply_admin(TimerAdd())
    assert g.state.free.timer.deadline == clock() + 75
    clock.advance(75)
    assert g.tick() is True and g.state.free.timer.status == "finished"


def test_question_seconds_override():
    g, *_ = setup(questions=[q(1, discuss_seconds=30, input_seconds=10)])
    assert g.state.free.timer.total_seconds == 40


def test_auto_timer_starts_on_first_open():
    g, clock, *_ = setup(auto_timer=True)
    t = g.state.free.timer
    assert (t.status, t.deadline) == ("running", clock() + 75)
    g.apply_admin(OpenQuestion(index=1))
    assert g.state.free.timer.status == "running"


def test_question_auto_timer_overrides_round():
    g, *_ = setup(auto_timer=True, questions=[q(1, auto_timer=False), q(2)])
    assert g.state.free.timer.status == "idle"
    g, *_ = setup(questions=[q(1, auto_timer=True), q(2)])
    assert g.state.free.timer.status == "running"
    g.apply_admin(OpenQuestion(index=1))
    assert g.state.free.timer.status == "idle"


def test_auto_timer_not_on_revisit():
    g, *_ = setup(auto_timer=True)
    g.apply_admin(OpenQuestion(index=1))
    g.apply_admin(OpenQuestion(index=0))
    assert g.state.free.timer.status == "idle"
    g.apply_admin(TimerStart())  # the host can still start it by hand
    assert g.state.free.timer.status == "running"


def test_answer_accepted_within_grace_after_deadline():
    g, clock, a, *_ = setup()
    g.apply_admin(TimerStart())
    clock.advance(75.5)
    g.apply_team(a, SubmitAnswer(text="успели"))
    assert g.state.free.answers["1"][a].text == "успели" and g.state.free.timer.status == "finished"


def test_answer_rejected_after_grace():
    g, clock, a, *_ = setup()
    g.apply_admin(TimerStart())
    clock.advance(76.5)
    with pytest.raises(GameError, match="закрыт"):
        g.apply_team(a, SubmitAnswer(text="поздно"))


def test_manual_finish_grace_counts_from_finish():
    g, clock, a, *_ = setup()
    g.apply_admin(TimerStart())
    clock.advance(10)
    g.apply_admin(TimerFinish())
    clock.advance(0.5)
    g.apply_team(a, SubmitAnswer(text="ок"))
    clock.advance(1.0)
    with pytest.raises(GameError):
        g.apply_team(a, SubmitAnswer(text="поздно"))


def test_option_answer_validation():
    g, clock, a, *_ = setup()
    g.apply_admin(OpenQuestion(index=1))
    with pytest.raises(GameError):
        g.apply_team(a, SubmitAnswer(option=5))
    g.apply_team(a, SubmitAnswer(option=1))
    assert g.state.free.answers["2"][a].option == 1


def test_stake_ignored_when_round_has_no_stakes():
    g, clock, a, *_ = setup(stakes=False)
    g.apply_team(a, SubmitAnswer(text="x", stake=True))
    assert g.state.free.answers["1"][a].stake is False


def test_premark_on_submit():
    g, clock, a, b, c = setup()
    g.apply_team(a, SubmitAnswer(text="грачи прилетели!"))
    g.apply_team(b, SubmitAnswer(text="Саврасов"))
    assert g.state.free.marks["1"] == {a: True, b: None}
    assert g.team(a).round_scores == {}


def test_host_mark_survives_same_answer_and_stake_toggle():
    g, clock, a, b, c = setup(stakes=True)
    g.apply_team(b, SubmitAnswer(text="Саврасов"))
    g.apply_admin(Mark(question_id=1, team_id=b, correct=True, text="Саврасов"))
    g.apply_team(b, SubmitAnswer(text="Саврасов", stake=True))
    assert g.state.free.marks["1"][b] is True


def test_changed_answer_resets_host_mark():
    g, clock, a, b, c = setup()
    g.apply_team(b, SubmitAnswer(text="Саврасов"))
    g.apply_admin(Mark(question_id=1, team_id=b, correct=True, text="Саврасов"))
    g.apply_team(b, SubmitAnswer(text="Левитан"))
    assert g.state.free.marks["1"][b] is None


def test_mark_rejected_for_stale_answer():
    g, clock, a, b, c = setup()
    g.apply_team(b, SubmitAnswer(text="Саврасов"))
    with pytest.raises(GameError, match="изменился"):
        g.apply_admin(Mark(question_id=1, team_id=b, correct=True, text="Сав"))


def test_option_answer_mark_is_stale_after_option_change():
    g, clock, a, b, c = setup()
    g.apply_admin(OpenQuestion(index=1))
    g.apply_team(b, SubmitAnswer(option=0))
    g.apply_admin(Mark(question_id=2, team_id=b, correct=True, option=0))
    with pytest.raises(GameError, match="изменился"):
        g.apply_admin(Mark(question_id=2, team_id=b, correct=False, option=1))
    g.apply_team(b, SubmitAnswer(option=2))
    assert g.state.free.marks["2"][b] is False  # host mark dropped, auto-mark of the new option


def test_mark_requires_opened_question_and_answer():
    g, clock, a, b, c = setup()
    g.apply_team(a, SubmitAnswer(text="x"))
    with pytest.raises(GameError, match="не открывали"):
        g.apply_admin(Mark(question_id=2, team_id=a, correct=True))
    with pytest.raises(GameError, match="нет ответа"):
        g.apply_admin(Mark(question_id=1, team_id=c, correct=True))


def test_mark_allowed_while_timer_runs():
    g, clock, a, b, c = setup()
    g.apply_admin(TimerStart())
    g.apply_team(b, SubmitAnswer(text="Саврасов"))
    g.apply_admin(Mark(question_id=1, team_id=b, correct=False, text="Саврасов"))
    assert g.state.free.marks["1"][b] is False


def test_review_only_moves_screen():
    g, clock, a, b, c = setup()
    g.apply_team(b, SubmitAnswer(text="Саврасов"))
    g.apply_admin(OpenQuestion(index=1))
    marks_before = copy.deepcopy(g.state.free.marks)
    g.apply_admin(StartReview())
    g.apply_admin(ReviewGoto(index=1))
    assert g.state.free.marks == marks_before and g.state.free.revealed == []
    g.apply_admin(Mark(question_id=1, team_id=b, correct=True, text="Саврасов"))
    assert g.state.free.marks["1"][b] is True


def test_review_answer_hidden_until_shown():
    g, clock, a, b, c = setup()
    with pytest.raises(GameError):
        g.apply_admin(ReviewShowAnswer())
    g.apply_admin(StartReview())
    assert g.state.free.answer_shown is False and g.state.free.revealed == []
    g.apply_admin(ReviewShowAnswer())
    assert g.state.free.answer_shown is True and g.state.free.revealed == [1]
    g.apply_admin(ReviewShowAnswer())
    assert g.state.free.revealed == [1]
    g.apply_admin(ReviewGoto(index=1))
    assert g.state.free.answer_shown is False
    g.apply_admin(ReviewGoto(index=0))
    assert g.state.free.answer_shown is False


def test_round_points_count_stakes_and_marks():
    g, clock, a, b, c = setup(stakes=True)
    g.apply_team(a, SubmitAnswer(text="грачи прилетели!"))
    g.apply_team(b, SubmitAnswer(text="Саврасов", stake=True))
    g.apply_admin(OpenQuestion(index=1))
    g.apply_team(a, SubmitAnswer(option=1, stake=True))
    g.apply_admin(StartReview())
    g.apply_admin(ReviewGoto(index=1))
    g.apply_admin(Mark(question_id=1, team_id=b, correct=False, text="Саврасов"))
    assert freeinput.round_points(g) == {a: 3, b: -1, c: 0}
    assert round_score(g, a) == 3


def test_stake_with_empty_answer_counts_minus_nominal():
    g, clock, a, *_ = setup(stakes=True)
    g.apply_team(a, SubmitAnswer(text="", stake=True))
    assert g.state.free.marks["1"][a] is False and freeinput.round_points(g)[a] == -1
    assert round_score(g, a) == -1


def test_changing_mark_changes_round_points_and_revisit_does_not_double():
    g, clock, a, *_ = setup()
    g.apply_team(a, SubmitAnswer(text="Грачи прилетели"))
    g.apply_admin(StartReview())
    g.apply_admin(ReviewGoto(index=1))
    g.apply_admin(ReviewGoto(index=0))
    assert freeinput.round_points(g)[a] == 1
    g.apply_admin(Mark(question_id=1, team_id=a, correct=False, text="Грачи прилетели"))
    assert freeinput.round_points(g)[a] == 0


def test_open_question_with_audio_plays_it():
    g, *_ = setup(questions=[q(1, media=media_ref("a" * 32 + ".mp3", "audio"))])
    assert g.state.audio.action == "play"


# ---------- the answer right after each question ----------


def test_show_answer_only_after_timer_and_once():
    g, clock, *_ = setup(answer_each=True)
    with pytest.raises(GameError, match="Сначала завершите таймер"):
        g.apply_admin(ShowAnswer())
    g.apply_admin(TimerStart())
    with pytest.raises(GameError, match="Сначала завершите таймер"):
        g.apply_admin(ShowAnswer())
    g.apply_admin(TimerFinish())
    g.apply_admin(ShowAnswer())
    assert g.state.free.revealed == [1] and g.state.free.phase == "question"
    with pytest.raises(GameError, match="Ответ уже показан"):
        g.apply_admin(ShowAnswer())


def test_show_answer_needs_the_option():
    g, *_ = setup()
    g.apply_admin(TimerStart())
    g.apply_admin(TimerFinish())
    with pytest.raises(GameError, match="ответы показывают на разборе"):
        g.apply_admin(ShowAnswer())


def test_show_answer_closes_input_within_grace():
    g, clock, a, *_ = setup(answer_each=True)
    g.apply_admin(TimerStart())
    clock.advance(75)
    g.tick()
    g.apply_admin(ShowAnswer())
    clock.advance(0.5)  # still inside ANSWER_GRACE
    with pytest.raises(GameError, match="Приём ответов закрыт"):
        g.apply_team(a, SubmitAnswer(text="поздно"))


def test_back_to_revealed_question_stays_closed():
    g, clock, a, *_ = setup(answer_each=True)
    g.apply_admin(TimerStart())
    g.apply_admin(TimerFinish())
    g.apply_admin(ShowAnswer())
    g.apply_admin(OpenQuestion(index=1))
    g.apply_admin(OpenQuestion(index=0))
    t = g.state.free.timer
    assert (t.status, t.deadline) == ("finished", None) and g.state.free.revealed == [1]
    with pytest.raises(GameError, match="Таймер уже запускали"):
        g.apply_admin(TimerStart())
    with pytest.raises(GameError, match="Приём ответов закрыт"):
        g.apply_team(a, SubmitAnswer(text="заново"))
    g.apply_admin(OpenQuestion(index=1))  # opened, answer not shown: the timer starts over as before
    assert g.state.free.timer.status == "idle"


def test_no_review_in_answer_each_round():
    g, *_ = setup(answer_each=True)
    with pytest.raises(GameError, match="ответы показывают после каждого вопроса"):
        g.apply_admin(StartReview())


OPT_BONUS = dict(options=["А", "Б"], correct_option=0, bonus=1, bonus_answer="1837")


def test_options_bonus_auto_marks_extra():
    g, clock, a, b, c = setup(questions=[q(1, **OPT_BONUS)])
    g.apply_team(a, SubmitAnswer(option=0, extra="1837"))
    g.apply_team(b, SubmitAnswer(option=1, extra="1840"))
    g.apply_team(c, SubmitAnswer(option=0))
    assert g.state.free.marks["1"] == {a: True, b: False, c: True}
    assert g.state.free.bonus_marks["1"] == {a: True, b: None, c: False}


def test_extra_without_option_is_accepted():
    g, clock, a, *_ = setup(questions=[q(1, **OPT_BONUS)])
    g.apply_team(a, SubmitAnswer(extra="1837"))
    assert (g.state.free.marks["1"][a], g.state.free.bonus_marks["1"][a]) == (False, True)


def test_option_still_required_without_extra_field():
    g, clock, a, *_ = setup(questions=[q(1, options=["А", "Б"], correct_option=0)])
    with pytest.raises(GameError, match="вариант"):
        g.apply_team(a, SubmitAnswer(extra="1837"))


def test_extra_dropped_without_extra_field():
    g, clock, a, *_ = setup(questions=[q(1, options=["А", "Б"], correct_option=0), q(2, answer="x", bonus=1)])
    g.apply_team(a, SubmitAnswer(option=0, extra="лишнее"))
    g.apply_admin(OpenQuestion(index=1))
    g.apply_team(a, SubmitAnswer(text="x", extra="лишнее"))
    assert g.state.free.answers["1"][a].extra == "" and g.state.free.answers["2"][a].extra == ""


def test_text_bonus_defaults_to_undecided_and_any_edit_resets_both():
    g, clock, a, *_ = setup(questions=[q(1, answer="Пушкин", bonus=1, bonus_answer="1837")])
    g.apply_team(a, SubmitAnswer(text="Пушкин 1837"))
    assert (g.state.free.marks["1"][a], g.state.free.bonus_marks["1"][a]) == (None, None)
    g.apply_admin(Mark(question_id=1, team_id=a, correct=True, text="Пушкин 1837"))
    g.apply_admin(Mark(question_id=1, team_id=a, correct=True, part="bonus", text="Пушкин 1837"))
    assert (g.state.free.marks["1"][a], g.state.free.bonus_marks["1"][a]) == (True, True)
    g.apply_team(a, SubmitAnswer(text="Пушкин, 1837"))
    assert (g.state.free.marks["1"][a], g.state.free.bonus_marks["1"][a]) == (None, None)


def test_option_change_resets_main_only_and_extra_change_resets_bonus_only():
    g, clock, a, *_ = setup(questions=[q(1, **OPT_BONUS)])
    g.apply_team(a, SubmitAnswer(option=1, extra="год 1837"))
    g.apply_admin(Mark(question_id=1, team_id=a, correct=True, option=1, extra="год 1837"))
    g.apply_team(a, SubmitAnswer(option=1, extra="1840"))
    assert (g.state.free.marks["1"][a], g.state.free.bonus_marks["1"][a]) == (True, None)
    g.apply_admin(Mark(question_id=1, team_id=a, correct=False, option=1, extra="1840"))
    g.apply_admin(Mark(question_id=1, team_id=a, correct=False, part="bonus", option=1, extra="1840"))
    g.apply_team(a, SubmitAnswer(option=0, extra="1840"))
    assert (g.state.free.marks["1"][a], g.state.free.bonus_marks["1"][a]) == (True, False)


def test_mark_rejected_when_extra_changed():
    g, clock, a, *_ = setup(questions=[q(1, **OPT_BONUS)])
    g.apply_team(a, SubmitAnswer(option=0, extra="18"))
    g.apply_team(a, SubmitAnswer(option=0, extra="1837"))
    with pytest.raises(GameError, match="изменился"):
        g.apply_admin(Mark(question_id=1, team_id=a, correct=True, part="bonus", option=0, extra="18"))


def test_bonus_mark_rejected_without_bonus():
    g, clock, a, *_ = setup(questions=[q(1, answer="x")])
    g.apply_team(a, SubmitAnswer(text="x"))
    with pytest.raises(GameError, match="бонус"):
        g.apply_admin(Mark(question_id=1, team_id=a, correct=True, part="bonus", text="x"))


def test_bonus_points_independent_of_main_and_stake():
    g, clock, a, b, c = setup(stakes=True, questions=[q(1, nominal=2, **OPT_BONUS)])
    g.apply_team(a, SubmitAnswer(option=1, extra="1837", stake=True))
    g.apply_team(b, SubmitAnswer(option=0, extra="1837", stake=True))
    assert freeinput.round_points(g) == {a: -2 + 1, b: 4 + 1, c: 0}


def test_old_saved_free_state_loads_without_bonus_fields():
    state = FreeState.model_validate(
        {"timer": {"total_seconds": 10, "input_seconds": 5}, "answers": {"1": {"a": {"text": "x"}}}, "marks": {"1": {"a": None}}}
    )
    assert state.bonus_marks == {} and state.answers["1"]["a"].extra == ""


def test_text_edit_turns_any_bonus_mark_into_undecided():
    g, clock, a, b, c = setup(questions=[q(1, answer="Пушкин", bonus=1, bonus_answer="1837")])
    g.apply_team(a, SubmitAnswer(text="Пушкин 1837"))
    g.apply_team(b, SubmitAnswer(text="Пушкин"))
    g.apply_admin(Mark(question_id=1, team_id=a, correct=True, part="bonus", text="Пушкин 1837"))
    g.apply_admin(Mark(question_id=1, team_id=b, correct=False, part="bonus", text="Пушкин"))
    g.apply_team(a, SubmitAnswer(text="Пушкин, 1837"))
    g.apply_team(b, SubmitAnswer(text="Пушкин!"))
    assert g.state.free.bonus_marks["1"] == {a: None, b: None}


def test_premark_accepts_alternative_answers():
    question = q(1, answer="Санкт-Петербург", alt_answers="Питер\n\n  СПб  \nЛенинград")
    g, clock, a, b, c = setup(questions=[question])
    g.apply_team(a, SubmitAnswer(text="питер"))
    g.apply_team(b, SubmitAnswer(text="«спб»"))
    g.apply_team(c, SubmitAnswer(text="Москва"))
    assert g.state.free.marks["1"] == {a: True, b: True, c: None}
    g.apply_team(c, SubmitAnswer(text="санкт петербург"))
    assert g.state.free.marks["1"][c] is True


def test_empty_alternative_lines_accept_nothing():
    question = q(1, answer="Санкт-Петербург", alt_answers="\n  \n")
    assert freeinput.premark(question, freeinput.Answer(text="Санкт-Петербург")) is True
    assert freeinput.premark(question, freeinput.Answer(text=" ")) is False
    assert freeinput.premark(question, freeinput.Answer(text="Питер")) is None


def test_undecided_text_bonus_gives_no_points():
    g, clock, a, *_ = setup(questions=[q(1, answer="Пушкин", nominal=2, bonus=1, bonus_answer="1837")])
    g.apply_team(a, SubmitAnswer(text="Пушкин 1837"))
    g.apply_admin(Mark(question_id=1, team_id=a, correct=True, text="Пушкин 1837"))
    assert g.state.free.bonus_marks["1"][a] is None
    assert freeinput.round_points(g)[a] == 2


def test_premark_without_written_answer_is_left_to_the_host():
    # the answer is only media: an answer of nothing but signs must not match the empty reference
    question = q(1, answer="", alt_answers="")
    assert freeinput.premark(question, freeinput.Answer(text="???")) is None
