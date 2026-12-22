import pytest

from app.game.commands import *  # noqa: F403
from app.game.constants import REVEAL_SECONDS
from app.game.engine import GameError
from app.game.jeopardy import buzzer_status
from app.game.state import JeopardyState
from app.quizdata import StageData, media_ref
from tests.factories import FakeClock, jeopardy_round, make_quiz, new_game, q, reveal, round_score

AUDIO = media_ref("b" * 32 + ".mp3", "audio")


def setup(mode="instant", minus=True, teams=("А", "Б", "В"), typewriter=False, speed=15):
    clock = FakeClock()
    rnd = jeopardy_round(
        1,
        [("Кино", [q(1, value=100), q(2, value=200, is_secret=True)]), ("Музыка", [q(3, value=300, media=AUDIO)])],
        buzzer_mode=mode,
        bar_seconds=5,
        minus_on_wrong=minus,
        typewriter=typewriter,
        type_speed=speed,
    )
    g = new_game(make_quiz([rnd]), clock=clock)
    ids = [g.join(n).team_id for n in teams]
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    return g, clock, ids


def test_open_cell_instant_opens_buttons_and_marks_played():
    g, clock, _ = setup()
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    j = g.state.jeopardy
    assert (j.phase, j.buttons, j.played) == ("question", "open", [1])
    g.apply_admin(ToBoard())
    with pytest.raises(GameError, match="сыгран"):
        g.apply_admin(OpenCell(question_id=1))


def test_bar_mode_opens_after_bar_seconds():
    g, clock, _ = setup(mode="bar")
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    clock.advance(4.5)
    assert g.tick() is False and g.state.jeopardy.buttons == "bar"
    clock.advance(0.5)
    assert g.tick() is True and g.state.jeopardy.buttons == "open"


def test_false_start_locks_for_one_second():
    g, clock, (a, b, c) = setup(mode="bar")
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    clock.advance(4.5)
    g.apply_team(a, BuzzCmd())
    clock.advance(0.6)
    g.apply_team(a, BuzzCmd())
    assert g.state.jeopardy.answering_team_id is None
    clock.advance(0.5)
    g.apply_team(a, BuzzCmd())
    assert g.state.jeopardy.answering_team_id == a


def test_first_buzz_wins_second_recorded():
    g, clock, (a, b, c) = setup()
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(b, BuzzCmd())
    clock.advance(0.41)
    g.apply_team(a, BuzzCmd())
    j = g.state.jeopardy
    assert j.answering_team_id == b and j.buttons == "locked"
    assert [(x.team_id, round(x.at - j.buzzes[0].at, 2)) for x in j.buzzes] == [(b, 0), (a, 0.41)]


def test_correct_adds_value_reveals_and_passes_choice():
    g, clock, (a, b, c) = setup()
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(b, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    j = g.state.jeopardy
    assert round_score(g, b) == 100 and j.phase == "answer" and j.chooser_team_id == b


def test_wrong_with_minus_excludes_and_reopens():
    g, clock, (a, b, c) = setup()
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(b, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    j = g.state.jeopardy
    assert round_score(g, b) == -100 and j.excluded == [b] and j.buttons == "open" and j.buzzes == []
    g.apply_team(b, BuzzCmd())
    assert g.state.jeopardy.answering_team_id is None


def test_wrong_without_minus_keeps_score():
    g, clock, (a, b, c) = setup(minus=False)
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(b, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    assert round_score(g, b) == 0


def test_all_wrong_keeps_previous_chooser():
    g, clock, (a, b, c) = setup()
    chooser = g.state.jeopardy.chooser_team_id
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    for t in (a, b, c):
        g.apply_team(t, BuzzCmd())
        g.apply_admin(Judge(correct=False))
    j = g.state.jeopardy
    assert j.phase == "answer" and j.chooser_team_id == chooser


def test_secret_rules():
    g, clock, (a, b, c) = setup()
    g.apply_admin(SetChooser(team_id=a))
    g.apply_admin(OpenCell(question_id=2))
    assert g.state.jeopardy.phase == "secret"
    with pytest.raises(GameError, match="другой"):
        g.apply_admin(SetSecretRecipient(team_id=a))
    g.apply_admin(SetSecretRecipient(team_id=b))
    g.apply_team(c, BuzzCmd())
    assert g.state.jeopardy.answering_team_id == b
    g.apply_admin(Judge(correct=False))
    j = g.state.jeopardy
    assert round_score(g, b) == -200 and j.phase == "answer" and j.chooser_team_id == a


def test_secret_correct_recipient_chooses_next():
    g, clock, (a, b, c) = setup()
    g.apply_admin(SetChooser(team_id=a))
    g.apply_admin(OpenCell(question_id=2))
    g.apply_admin(SetSecretRecipient(team_id=b))
    g.apply_admin(Judge(correct=True))
    assert g.state.jeopardy.chooser_team_id == b and round_score(g, b) == 200


def test_buzz_on_audio_question_pauses_audio():
    g, clock, (a, *_) = setup()
    g.apply_admin(OpenCell(question_id=3))
    reveal(g, clock)
    assert g.state.audio.action == "play"
    g.apply_team(a, BuzzCmd())
    assert g.state.audio.action == "pause"


def test_undo_wrong_answer_restores_buttons_and_score():
    g, clock, (a, b, c) = setup()
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(b, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    g.apply_team(c, BuzzCmd())
    g.apply_admin(Undo())
    j = g.state.jeopardy
    assert round_score(g, b) == 0 and j.answering_team_id == b and j.excluded == [] and j.buttons == "locked"


def test_delete_answering_team_reopens_buttons():
    g, clock, (a, b, c) = setup()
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(b, BuzzCmd())
    g.apply_admin(DeleteTeam(team_id=b))
    j = g.state.jeopardy
    assert j.answering_team_id is None and j.buttons == "open"


def test_delete_chooser_clears_chooser():
    g, clock, (a, b, c) = setup()
    g.apply_admin(SetChooser(team_id=c))
    g.apply_admin(DeleteTeam(team_id=c))
    assert g.state.jeopardy.chooser_team_id is None


def test_reveal_then_board_stops_audio():
    g, clock, _ = setup()
    g.apply_admin(OpenCell(question_id=3))
    reveal(g, clock)
    g.apply_admin(Reveal())
    assert g.state.jeopardy.phase == "answer"
    g.apply_admin(ToBoard())
    assert g.state.jeopardy.phase == "board" and g.state.audio.action == "stop"


def test_buzzer_status_mapping():
    g, clock, (a, b, c) = setup(mode="bar")
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    assert buzzer_status(g, a) == "bar"
    g.apply_team(a, BuzzCmd())
    assert buzzer_status(g, a) == "locked_out"
    clock.advance(5)
    g.tick()
    g.apply_team(b, BuzzCmd())
    assert (buzzer_status(g, b), buzzer_status(g, c)) == ("answering_me", "answering_other")
    g.apply_admin(Judge(correct=False))
    assert buzzer_status(g, b) == "excluded"


def test_buttons_closed_during_reveal_then_open_instant():
    g, clock, (a, b, c) = setup()
    g.apply_admin(OpenCell(question_id=1))
    j = g.state.jeopardy
    assert (j.buttons, j.starts_at) == ("closed", 1000 + REVEAL_SECONDS)
    g.apply_team(a, BuzzCmd())
    assert j.answering_team_id is None and g.state.jeopardy.lockouts == {}
    clock.advance(REVEAL_SECONDS)
    assert g.tick() is True and g.state.jeopardy.buttons == "open" and g.state.jeopardy.starts_at is None


def test_bar_starts_after_reveal():
    g, clock, (a, b, c) = setup(mode="bar")
    g.apply_admin(OpenCell(question_id=1))
    assert (g.state.jeopardy.buttons, g.state.jeopardy.bar_ends_at) == ("closed", None)
    g.apply_team(a, BuzzCmd())
    assert g.state.jeopardy.lockouts == {} and buzzer_status(g, a) == "closed"
    reveal(g, clock)
    j = g.state.jeopardy
    assert (j.buttons, j.bar_ends_at, j.starts_at) == ("bar", 1000 + REVEAL_SECONDS + 5, None)


@pytest.mark.parametrize("mode", ["instant", "bar"])
def test_open_buttons_during_reveal_starts_question_now(mode):
    g, clock, _ = setup(mode=mode, typewriter=True)
    g.apply_admin(OpenCell(question_id=1))
    clock.advance(0.5)
    g.apply_admin(OpenButtons())
    j = g.state.jeopardy
    assert (j.buttons, j.starts_at, j.bar_ends_at, j.typing_since) == ("open", None, None, clock.t)
    clock.advance(REVEAL_SECONDS)
    assert g.tick() is False


def test_question_audio_starts_after_reveal():
    g, clock, _ = setup()
    g.apply_admin(OpenCell(question_id=3))
    assert g.state.audio.action == "stop"
    reveal(g, clock)
    assert g.state.audio.action == "play"


def test_secret_audio_starts_on_recipient():
    g = new_game(make_quiz([jeopardy_round(1, [("К", [q(1, is_secret=True, media=AUDIO)])])]), clock=FakeClock())
    a, b = g.join("А").team_id, g.join("Б").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_admin(SetChooser(team_id=a))
    g.apply_admin(OpenCell(question_id=1))
    assert (g.state.audio.action, g.state.jeopardy.starts_at) == ("stop", None)
    g.apply_admin(SetSecretRecipient(team_id=b))
    assert g.state.audio.action == "play"


def test_reveal_cancels_pending_start_and_stops_typing():
    g, clock, _ = setup(typewriter=True)
    g.apply_admin(OpenCell(question_id=3))
    g.apply_admin(Reveal())
    clock.advance(REVEAL_SECONDS)
    assert g.tick() is False
    j = g.state.jeopardy
    assert (j.phase, j.buttons, j.starts_at, g.state.audio.action) == ("answer", "closed", None, "stop")
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    assert g.state.jeopardy.typing_since == clock.t
    g.apply_admin(Reveal())
    assert g.state.jeopardy.typing_since is None


def test_typing_freezes_on_buzz_resumes_after_wrong_and_undo_refreezes():
    g, clock, (a, b, c) = setup(typewriter=True, speed=10)
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    j = g.state.jeopardy
    assert (j.typed_base, j.typing_since) == (0.0, 1000 + REVEAL_SECONDS)
    clock.advance(2)
    g.apply_team(a, BuzzCmd())
    assert (g.state.jeopardy.typed_base, g.state.jeopardy.typing_since) == (20.0, None)
    clock.advance(5)
    g.apply_admin(Judge(correct=False))
    assert g.state.jeopardy.typing_since == clock.t and g.state.jeopardy.typed_base == 20.0
    g.apply_admin(Undo())
    j = g.state.jeopardy
    assert (j.typing_since, j.typed_base, j.answering_team_id) == (None, 20.0, a)


def test_false_start_does_not_freeze_typing():
    g, clock, (a, *_) = setup(mode="bar", typewriter=True)
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    clock.advance(1)
    g.apply_team(a, BuzzCmd())
    j = g.state.jeopardy
    assert a in j.lockouts and (j.typed_base, j.typing_since) == (0.0, 1000 + REVEAL_SECONDS)


def test_typing_off_by_default():
    g, clock, (a, *_) = setup()
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    assert g.state.jeopardy.typing_since is None
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    assert (g.state.jeopardy.buttons, g.state.jeopardy.typing_since) == ("open", None)


# ---------- the question track after a wrong answer ----------


def _buzz_on_audio(teams=("А", "Б", "В")):
    g, clock, ids = setup(teams=teams)
    g.apply_admin(OpenCell(question_id=3))
    reveal(g, clock)
    g.apply_team(ids[0], BuzzCmd())
    return g, clock, ids


def test_wrong_answer_resumes_track_paused_by_buzz():
    g, _, _ = _buzz_on_audio()
    seq = g.state.audio.seq
    g.apply_admin(Judge(correct=False))
    assert (g.state.audio.action, g.state.audio.seq) == ("resume", seq + 1)


def test_second_buzz_pauses_again_and_last_wrong_resumes_with_the_answer():
    g, _, (a, b) = _buzz_on_audio(teams=("А", "Б"))
    g.apply_admin(Judge(correct=False))
    g.apply_team(b, BuzzCmd())
    assert g.state.audio.action == "pause"
    seq = g.state.audio.seq
    g.apply_admin(Judge(correct=False))  # everyone is out: the answer is shown
    assert g.state.jeopardy.phase == "answer"
    assert (g.state.audio.action, g.state.audio.seq) == ("resume", seq + 1)


@pytest.mark.parametrize("cmd", [Judge(correct=True), Reveal()])
def test_shown_answer_resumes_track_paused_by_buzz(cmd):
    g, _, _ = _buzz_on_audio()
    seq = g.state.audio.seq
    g.apply_admin(cmd)
    assert g.state.jeopardy.phase == "answer"
    assert (g.state.audio.action, g.state.audio.seq) == ("resume", seq + 1)


def test_host_touched_audio_before_correct_answer_no_resume():
    g, _, _ = _buzz_on_audio()
    g.apply_admin(AudioControl(action="pause"))
    seq = g.state.audio.seq
    g.apply_admin(Judge(correct=True))
    assert (g.state.audio.action, g.state.audio.seq) == ("pause", seq)


def test_reveal_after_everyone_is_wrong_on_a_stage_resumes_track():
    clock = FakeClock()
    question = q(1, media=AUDIO, stages=[StageData(text="подсказка", value=50)])
    g = new_game(make_quiz([jeopardy_round(1, [("Музыка", [question])], buzzer_mode="instant")]), clock=clock)
    a = g.join("А").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=False))  # the host picks: the next hint or the answer
    assert (g.state.jeopardy.phase, g.state.audio.action) == ("question", "pause")
    g.apply_admin(Reveal())
    assert g.state.audio.action == "resume"


def test_host_pause_before_buzz_stays_after_wrong():
    g, clock, (a, *_) = setup()
    g.apply_admin(OpenCell(question_id=3))
    reveal(g, clock)
    g.apply_admin(AudioControl(action="pause"))
    seq = g.state.audio.seq
    g.apply_team(a, BuzzCmd())
    assert (g.state.audio.action, g.state.audio.seq) == ("pause", seq)  # the buzz sends nothing
    g.apply_admin(Judge(correct=False))
    assert (g.state.audio.action, g.state.audio.seq) == ("pause", seq)


def test_host_touched_audio_during_answer_no_resume():
    g, _, _ = _buzz_on_audio()
    g.apply_admin(AudioControl(action="restart"))
    seq = g.state.audio.seq
    g.apply_admin(Judge(correct=False))
    assert (g.state.audio.action, g.state.audio.seq) == ("restart", seq)


def test_undo_wrong_answer_restores_pause():
    g, _, _ = _buzz_on_audio()
    g.apply_admin(Judge(correct=False))
    g.apply_admin(Undo())
    assert g.state.audio.action == "pause"


def test_deleting_answering_team_resumes_track():
    g, _, (a, *_) = _buzz_on_audio()
    g.apply_admin(DeleteTeam(team_id=a))
    assert g.state.jeopardy.buttons == "open" and g.state.audio.action == "resume"


def test_wrong_answer_without_audio_sends_nothing():
    g, clock, (a, *_) = setup()
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(a, BuzzCmd())
    seq = g.state.audio.seq
    g.apply_admin(Judge(correct=False))
    assert (g.state.audio.action, g.state.audio.seq) == ("stop", seq)


def test_deleting_team_after_correct_answer_leaves_the_sound_alone():
    g, _, (a, *_) = _buzz_on_audio()
    g.apply_admin(Judge(correct=True))
    seq = g.state.audio.seq
    g.apply_admin(DeleteTeam(team_id=a))
    j = g.state.jeopardy
    assert (j.phase, j.buttons) == ("answer", "closed")
    assert (g.state.audio.action, g.state.audio.seq) == ("resume", seq)


IMG1 = media_ref("c" * 32 + ".png", "image")
IMG2 = media_ref("d" * 32 + ".png", "image")


def staged(minus=True, typewriter=False):
    """Two teams, «Кино»: q1 300 → 200 (IMG2) → 100 (AUDIO), q2 a secret with a stage. q1 is open and revealed."""
    clock = FakeClock()
    stages = [StageData(media=IMG2, value=200), StageData(media=AUDIO, value=100)]
    rnd = jeopardy_round(
        1,
        [("Кино", [q(1, value=300, media=IMG1, stages=stages), q(2, value=500, is_secret=True, stages=[StageData(value=50)])])],
        buzzer_mode="instant",
        minus_on_wrong=minus,
        typewriter=typewriter,
    )
    g = new_game(make_quiz([rnd]), clock=clock)
    ids = [g.join(n).team_id for n in ("А", "Б")]
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    return g, clock, ids


def test_next_stage_reopens_buttons_for_everyone_at_lower_price():
    g, clock, (a, b) = staged()
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    g.apply_admin(NextStage())
    j = g.state.jeopardy
    assert (j.stage, j.excluded, j.buttons) == (1, [], "closed") and j.starts_at is not None
    assert g.state.undo_stack[-1]["label"] == "подсказка 1 · Кино"
    reveal(g, clock)
    assert g.state.jeopardy.buttons == "open"
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    assert g.state.undo_stack[-1]["label"] == "✓ А +200"
    assert round_score(g, a) == -300 + 200


def test_wrong_answer_on_a_stage_costs_the_stage_price():
    g, clock, (a, b) = staged()
    g.apply_admin(NextStage())
    reveal(g, clock)
    g.apply_team(b, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    assert round_score(g, b) == -200
    assert g.state.undo_stack[-1]["label"] == "✗ Б −200"


def test_everyone_wrong_waits_for_host_until_last_stage():
    g, clock, (a, b) = staged(minus=False)
    for t in (a, b):
        g.apply_team(t, BuzzCmd())
        g.apply_admin(Judge(correct=False))
    assert (g.state.jeopardy.phase, g.state.jeopardy.buttons) == ("question", "closed")
    g.apply_team(a, BuzzCmd())
    assert g.state.jeopardy.answering_team_id is None
    g.apply_admin(NextStage())
    reveal(g, clock)
    g.apply_admin(NextStage())  # nobody buzzed: the host may go on
    reveal(g, clock)
    for t in (a, b):
        g.apply_team(t, BuzzCmd())
        g.apply_admin(Judge(correct=False))
    assert g.state.jeopardy.phase == "answer"


def test_next_stage_rejected_while_answering_and_after_last():
    g, clock, (a, b) = staged()
    g.apply_team(a, BuzzCmd())
    with pytest.raises(GameError, match="оцените"):
        g.apply_admin(NextStage())
    g.apply_admin(Judge(correct=False))
    g.apply_admin(NextStage())
    g.apply_admin(NextStage())
    with pytest.raises(GameError, match="больше нет"):
        g.apply_admin(NextStage())


def test_undo_next_stage_restores_stage_and_exclusions():
    g, clock, (a, b) = staged()
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    g.apply_admin(NextStage())
    g.apply_admin(Undo())
    assert (g.state.jeopardy.stage, g.state.jeopardy.excluded) == (0, [a])


def test_stage_audio_after_reveal_and_printing_only_on_first_stage():
    g, clock, (a, b) = staged(typewriter=True)
    assert g.state.jeopardy.typing_since is not None
    g.apply_admin(NextStage())
    assert g.state.audio.action == "stop"
    reveal(g, clock)
    assert g.state.jeopardy.typing_since is None
    g.apply_admin(NextStage())
    reveal(g, clock)
    assert g.state.audio.action == "play" and g.state.jeopardy.typing_since is None


def test_wrong_answer_on_a_later_stage_does_not_restart_printing():
    g, clock, (a, b) = staged(typewriter=True)
    g.apply_admin(NextStage())
    reveal(g, clock)
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    assert g.state.jeopardy.typing_since is None


def test_deleting_the_last_team_in_play_waits_for_host():
    g, clock, (a, b) = staged()
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=False))
    g.apply_team(b, BuzzCmd())
    g.apply_admin(DeleteTeam(team_id=b))
    assert (g.state.jeopardy.phase, g.state.jeopardy.buttons) == ("question", "closed")


def test_secret_ignores_stages():
    g, clock, (a, b) = staged()
    g.apply_admin(ToBoard())
    g.apply_admin(OpenCell(question_id=2))
    g.apply_admin(SetSecretRecipient(team_id=b))
    with pytest.raises(GameError, match="больше нет"):
        g.apply_admin(NextStage())


def test_old_saved_jeopardy_state_has_first_stage():
    assert JeopardyState.model_validate({}).stage == 0
