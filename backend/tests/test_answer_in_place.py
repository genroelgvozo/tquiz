"""The answer shown instead of the question's text, the left-aligned text and the marks (**…**) in the texts."""

import pytest

from app.game.commands import *  # noqa: F403
from app.game.text import normalize_answer
from app.game.views import screen_view, team_view
from tests.test_answer_media import free_game, jeopardy_game
from tests.factories import q


def shown(g):
    s = screen_view(g, "u")
    question = (s.jeopardy or s.free).question
    return question.answer, question.answer_in_place


def test_free_review_puts_the_answer_in_place_only_when_shown():
    g, _, a = free_game(q(1, text="Мороз и …", answer="Мороз и **солнце**", answer_in_place=True))
    assert shown(g) == (None, False)
    g.apply_admin(StartReview())
    assert shown(g) == (None, False)
    g.apply_admin(ReviewShowAnswer())
    assert shown(g) == ("Мороз и **солнце**", True)
    assert "солнце" not in team_view(g, a).model_dump_json()


def test_jeopardy_answer_in_place():
    g, *_ = jeopardy_game(q(1, answer_in_place=True), q(2))
    g.apply_admin(OpenCell(question_id=1))
    assert shown(g) == (None, False)
    g.apply_admin(Reveal())
    assert shown(g) == ("Ответ 1", True)


def test_the_wanted_sheet_takes_the_answer_in_place_of_the_question():
    g, _, a, _ = jeopardy_game(q(1, wanted=True), q(2))
    g.apply_admin(OpenCell(question_id=1))
    assert screen_view(g, "u").jeopardy.question.wanted is True
    assert shown(g) == (None, False)
    assert "Ответ 1" not in screen_view(g, "u").model_dump_json()
    g.apply_admin(Reveal())
    assert shown(g) == ("Ответ 1", True)
    assert "wanted" not in team_view(g, a).model_dump_json()


def test_a_correct_option_alone_never_replaces_the_question():
    g, *_ = free_game(q(1, answer="", options=["Да", "Нет"], correct_option=0, answer_in_place=True))
    g.apply_admin(StartReview())
    g.apply_admin(ReviewShowAnswer())
    assert shown(g) == ("Да", False)


def test_text_left_reaches_the_screen():
    g, *_ = free_game(q(1, text_left=True))
    assert screen_view(g, "u").free.question.text_left is True


def test_marks_do_not_matter_when_comparing_answers():
    assert normalize_answer("**Подъ**езд") == "подъезд"
    assert normalize_answer("2 ** 3") == "2 3"


@pytest.mark.parametrize("field", ["answer_in_place", "text_left", "wanted"])
def test_flags_are_saved_and_copied(admin_client, field):
    c = admin_client
    qid = c.post("/api/quizzes", json={"title": "Q"}).json()["quiz"]["id"]
    rid = c.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]["id"]
    question = c.post(f"/api/rounds/{rid}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert question[field] is False
    c.patch(f"/api/questions/{question['id']}", json={field: True})
    questions = c.post(f"/api/questions/{question['id']}/duplicate").json()["quiz"]["rounds"][0]["questions"]
    assert [x[field] for x in questions] == [True, True]
