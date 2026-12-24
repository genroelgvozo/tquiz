"""The answer's own media: it replaces the question's media on the screen once the answer is shown."""

import pytest

from app.game.commands import *  # noqa: F403
from app.game.views import admin_view, screen_view, team_view
from app.quizdata import StageData, media_ref
from tests.factories import FakeClock, free_round, jeopardy_round, make_quiz, new_game, q, reveal

Q_IMG = media_ref("a" * 32 + ".png", "image")
Q_AUDIO = media_ref("b" * 32 + ".mp3", "audio")
STAGE_IMG = media_ref("c" * 32 + ".png", "image")
ANS_IMG = media_ref("d" * 32 + ".jpg", "image")
ANS_AUDIO = media_ref("e" * 32 + ".mp3", "audio")


def jeopardy_game(*questions):
    clock = FakeClock()
    g = new_game(make_quiz([jeopardy_round(1, [("Фото", list(questions))], buzzer_mode="instant")]), clock=clock)
    a, b = g.join("А").team_id, g.join("Б").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    return g, clock, a, b


def free_game(*questions, answer_each=False):
    clock = FakeClock()
    g = new_game(make_quiz([free_round(1, list(questions), answer_each=answer_each)]), clock=clock)
    a = g.join("А").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    return g, clock, a


def screen_media(g):
    s = screen_view(g, "u")
    question = (s.jeopardy or s.free).question
    return question.media if question else None


def screen_sound(g):
    s = screen_view(g, "u")
    return (s.jeopardy or s.free).question.sound


# ---------- jeopardy ----------


def test_jeopardy_answer_media_replaces_question_media_on_correct():
    g, clock, a, _ = jeopardy_game(q(1, media=Q_IMG, answer_media=ANS_IMG))
    g.apply_admin(OpenCell(question_id=1))
    assert screen_media(g) == Q_IMG
    reveal(g, clock)
    g.apply_team(a, BuzzCmd())
    assert screen_media(g) == Q_IMG
    g.apply_admin(Judge(correct=True))
    assert screen_media(g) == ANS_IMG
    g.apply_admin(ToBoard())
    assert screen_view(g, "u").jeopardy.question is None


def test_jeopardy_answer_media_on_reveal_and_when_everyone_is_wrong():
    g, clock, a, b = jeopardy_game(q(1, answer_media=ANS_IMG), q(2, answer_media=ANS_IMG))
    g.apply_admin(OpenCell(question_id=1))
    assert screen_media(g) is None
    g.apply_admin(Reveal())
    assert screen_media(g) == ANS_IMG
    g.apply_admin(ToBoard())
    g.apply_admin(OpenCell(question_id=2))
    reveal(g, clock)
    for team in (a, b):
        g.apply_team(team, BuzzCmd())
        g.apply_admin(Judge(correct=False))
    assert g.state.jeopardy.phase == "answer" and screen_media(g) == ANS_IMG


def test_jeopardy_answer_media_replaces_hint_stage_media():
    g, clock, *_ = jeopardy_game(q(1, media=Q_IMG, stages=[StageData(media=STAGE_IMG, value=50)], answer_media=ANS_IMG))
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_admin(NextStage())
    assert screen_media(g) == STAGE_IMG
    g.apply_admin(Reveal())
    assert screen_media(g) == ANS_IMG


def test_jeopardy_without_answer_media_keeps_question_media_and_sound():
    g, clock, a, _ = jeopardy_game(q(1, media=Q_AUDIO))
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    assert g.state.audio.action == "play"
    seq = g.state.audio.seq
    g.apply_admin(Reveal())
    assert screen_media(g) == Q_AUDIO
    assert (g.state.audio.action, g.state.audio.seq) == ("play", seq)


def test_jeopardy_answer_audio_starts_and_question_sound_goes_on_under_answer_image():
    g, clock, a, _ = jeopardy_game(q(1, media=Q_IMG, answer_media=ANS_AUDIO), q(2, media=Q_AUDIO, answer_media=ANS_IMG))
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    assert screen_media(g) == ANS_AUDIO and g.state.audio.action == "play"
    g.apply_admin(ToBoard())
    g.apply_admin(OpenCell(question_id=2))
    reveal(g, clock)
    assert g.state.audio.action == "play"
    seq = g.state.audio.seq
    g.apply_admin(Reveal())
    assert screen_media(g) == ANS_IMG and screen_sound(g) == Q_AUDIO
    assert (g.state.audio.action, g.state.audio.seq) == ("play", seq)


@pytest.mark.parametrize("correct", [True, False])
def test_jeopardy_track_paused_by_buzz_resumes_under_answer_image(correct):
    g, clock, a, b = jeopardy_game(q(1, media=Q_AUDIO, answer_media=ANS_IMG))
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    for team in (a,) if correct else (a, b):
        g.apply_team(team, BuzzCmd())
        assert g.state.audio.action == "pause"
        g.apply_admin(Judge(correct=correct))
    assert g.state.jeopardy.phase == "answer" and screen_media(g) == ANS_IMG
    assert g.state.audio.action == "resume" and screen_sound(g) == Q_AUDIO
    g.apply_admin(ToBoard())
    assert g.state.audio.action == "stop"


def test_jeopardy_secret_answer_media():
    g, clock, a, b = jeopardy_game(q(1, is_secret=True, media=Q_IMG, answer_media=ANS_IMG))
    g.apply_admin(SetChooser(team_id=a))
    g.apply_admin(OpenCell(question_id=1))
    g.apply_admin(SetSecretRecipient(team_id=b))
    assert screen_media(g) == Q_IMG
    g.apply_admin(Judge(correct=True))
    assert screen_media(g) == ANS_IMG


def test_undo_brings_the_question_media_back():
    g, clock, a, _ = jeopardy_game(q(1, media=Q_IMG, answer_media=ANS_IMG))
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    g.apply_admin(Undo())
    assert screen_media(g) == Q_IMG


# ---------- free input ----------


def test_answer_each_shows_answer_media_and_keeps_it_on_return():
    g, clock, a = free_game(q(1, media=Q_IMG, answer_media=ANS_AUDIO), q(2), answer_each=True)
    assert screen_media(g) == Q_IMG and g.state.audio.action == "stop"
    g.apply_admin(TimerStart())
    g.apply_admin(TimerFinish())
    g.apply_admin(ShowAnswer())
    assert screen_media(g) == ANS_AUDIO and g.state.audio.action == "play"
    g.apply_admin(OpenQuestion(index=1))
    assert screen_media(g) is None and g.state.audio.action == "stop"
    g.apply_admin(OpenQuestion(index=0))
    assert screen_media(g) == ANS_AUDIO and g.state.audio.action == "play"


def test_answer_each_without_answer_media_unchanged():
    g, clock, a = free_game(q(1, media=Q_AUDIO), answer_each=True)
    assert g.state.audio.action == "play"
    g.apply_admin(TimerStart())
    g.apply_admin(TimerFinish())
    seq = g.state.audio.seq
    g.apply_admin(ShowAnswer())
    assert screen_media(g) == Q_AUDIO and g.state.audio.seq == seq


def test_review_shows_answer_media_and_goto_brings_question_back():
    g, clock, a = free_game(q(1, media=Q_AUDIO, answer_media=ANS_IMG), q(2, media=Q_AUDIO, answer_media=ANS_AUDIO), q(3))
    g.apply_admin(StartReview())
    assert screen_media(g) == Q_AUDIO
    g.apply_admin(ReviewShowAnswer())
    assert screen_media(g) == ANS_IMG and screen_sound(g) == Q_AUDIO
    g.apply_admin(ReviewGoto(index=1))
    assert screen_media(g) == Q_AUDIO and g.state.audio.action == "stop"
    g.apply_admin(ReviewShowAnswer())
    assert screen_media(g) == ANS_AUDIO and g.state.audio.action == "play"
    g.apply_admin(ReviewGoto(index=2))
    assert screen_media(g) is None and g.state.audio.action == "stop"


def test_answer_each_track_goes_on_under_answer_image():
    g, clock, a = free_game(q(1, media=Q_AUDIO, answer_media=ANS_IMG), answer_each=True)
    g.apply_admin(TimerStart())
    g.apply_admin(TimerFinish())
    seq = g.state.audio.seq
    g.apply_admin(ShowAnswer())
    assert screen_media(g) == ANS_IMG and screen_sound(g) == Q_AUDIO
    assert (g.state.audio.action, g.state.audio.seq) == ("play", seq)


def test_review_without_answer_media_leaves_the_sound_alone():
    g, clock, a = free_game(q(1, media=Q_AUDIO), q(2))
    g.apply_admin(StartReview())
    g.apply_admin(AudioControl(action="play"))
    seq = g.state.audio.seq
    g.apply_admin(ReviewShowAnswer())
    g.apply_admin(ReviewGoto(index=1))
    assert (g.state.audio.action, g.state.audio.seq) == ("play", seq)


# ---------- hidden data ----------


def _played_states():
    g, clock, a, b = jeopardy_game(q(1, media=Q_IMG, answer_media=ANS_IMG), q(2, answer_media=ANS_AUDIO))
    yield g, False
    g.apply_admin(OpenCell(question_id=1))
    yield g, False
    reveal(g, clock)
    g.apply_team(a, BuzzCmd())
    yield g, False
    g.apply_admin(Judge(correct=True))
    yield g, True
    g.apply_admin(ToBoard())
    g.apply_admin(OpenCell(question_id=2))
    reveal(g, clock)
    yield g, False
    g.apply_admin(Reveal())
    yield g, True


def test_answer_media_reaches_the_screen_question_only_once_shown():
    for g, shown in _played_states():
        question = screen_view(g, "u").jeopardy.question
        dumped = question.model_dump_json() if question else ""
        assert (ANS_IMG.url in dumped or ANS_AUDIO.url in dumped) == shown


def test_answer_media_is_preloaded_and_never_reaches_teams():
    g, *_ = jeopardy_game(q(1, answer_media=ANS_IMG))
    assert ANS_IMG.url in screen_view(g, "u").preload
    for state, _ in _played_states():
        for t in state.state.teams:
            assert "/media/" not in team_view(state, t.id).model_dump_json()


def test_admin_sees_answer_media():
    g, *_ = jeopardy_game(q(1, answer_media=ANS_IMG))
    assert ANS_IMG.url in admin_view(g, "u", set()).model_dump_json()
