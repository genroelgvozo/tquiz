from app.game import scoring
from app.game.commands import *  # noqa: F403
from app.game.constants import REVEAL_SECONDS
from app.game.views import TypingView, admin_view, screen_view, team_view
from app.quizdata import StageData, Theme, media_ref
from tests.factories import FakeClock, free_round, jeopardy_round, make_quiz, new_game, q, reveal

SECRET_ANS = "СекретныйОтвет"
SECRET_ALT = "ТожеЗасчитать"
IMG = media_ref("c" * 32 + ".png", "image")


def scripted_states():
    """Plays a whole game and yields (game, last_step) after every step."""
    clock = FakeClock()
    quiz = make_quiz(
        [
            jeopardy_round(
                1,
                [("Кино", [q(1, answer=SECRET_ANS, media=IMG), q(2, answer=SECRET_ANS, is_secret=True)])],
                buzzer_mode="instant",
            ),
            free_round(
                2,
                [q(3, answer=SECRET_ANS, alt_answers=SECRET_ALT, media=IMG), q(4, answer=SECRET_ANS, options=["x", "y"], correct_option=1, bonus=1, bonus_answer=SECRET_ANS)],
                stakes=True,
            ),
        ]
    )
    g = new_game(quiz, clock=clock)
    a = g.join("А").team_id
    b = g.join("Б").team_id
    steps = [
        StartGame(), StartRound(), OpenCell(question_id=1), ("wait", REVEAL_SECONDS), ("team", a, BuzzCmd()),
        Judge(correct=False), ("team", b, BuzzCmd()), Judge(correct=True), ToBoard(), OpenCell(question_id=2),
        SetSecretRecipient(team_id=a), Judge(correct=True), NextRound(), StartRound(),
        ("team", a, SubmitAnswer(text="ответ команды А", stake=True)),
        Mark(question_id=3, team_id=a, correct=True, text="ответ команды А"), TimerStart(),
        OpenQuestion(index=1), ("team", b, SubmitAnswer(option=1)), StartReview(), ReviewShowAnswer(), ReviewGoto(index=1),
        ReviewShowAnswer(), FinishGame(),
    ]
    yield from _play(g, clock, steps)


def _play(g, clock, steps):
    """Yields (game, None), then applies the steps one by one and yields (game, step) after each:
    ("wait", seconds) moves the clock and ticks, ("team", team_id, cmd) is a team command, the rest are host commands."""
    yield g, None
    for s in steps:
        if isinstance(s, tuple) and s[0] == "wait":
            clock.advance(s[1])
            g.tick()
        elif isinstance(s, tuple):
            g.apply_team(s[1], s[2])
        else:
            g.apply_admin(s)
        yield g, s


def answer_each_states():
    """A free round with the answer after each question; yields (game, last_step) after every step."""
    clock = FakeClock()
    quiz = make_quiz(
        [
            free_round(
                1,
                [
                    q(5, answer=SECRET_ANS, options=["x", "y"], correct_option=1, media=IMG, bonus=1, bonus_answer=SECRET_ANS),
                    q(6, answer=SECRET_ANS, alt_answers=SECRET_ALT, bonus=1, bonus_answer=SECRET_ANS),
                ],
                answer_each=True,
            )
        ]
    )
    g = new_game(quiz, clock=clock)
    a = g.join("А").team_id
    b = g.join("Б").team_id
    steps = [
        StartGame(), StartRound(), ("team", a, SubmitAnswer(option=1)), TimerStart(), TimerFinish(), ShowAnswer(),
        OpenQuestion(index=1), ("team", b, SubmitAnswer(text="ответ команды Б")), TimerStart(), ("wait", 200),
        ShowAnswer(), OpenQuestion(index=0), FinishGame(),
    ]
    yield from _play(g, clock, steps)


def test_undo_label_only_in_admin_view():
    for g, _ in scripted_states():
        assert "undo_label" not in screen_view(g, "u").model_dump_json()
        for t in g.state.teams:
            assert "undo_label" not in team_view(g, t.id).model_dump_json()


def test_team_view_never_leaks():
    for g, _ in scripted_states():
        for t in g.state.teams:
            s = team_view(g, t.id).model_dump_json()
            assert SECRET_ANS not in s and "/media/" not in s and "correct_option" not in s and t.token not in s
            assert "marks" not in s
            other = [x for x in g.state.teams if x.id != t.id][0]
            assert other.token not in s
    for g, _ in scripted_states():
        b = g.state.teams[1].id
        assert "ответ команды А" not in team_view(g, b).model_dump_json()


def test_screen_view_answer_only_when_revealed():
    for g, step in scripted_states():
        s = screen_view(g, "http://quiz.test/play")
        revealed = (s.jeopardy and s.jeopardy.phase == "answer") or (
            s.free and s.free.phase == "review" and g.state.free.answer_shown
        )
        dumped = s.model_dump_json()
        assert (SECRET_ANS in dumped) == bool(revealed), step
        assert "correct_option" not in dumped and "ответ команды А" not in dumped
        assert '"marks"' not in dumped


def test_alt_answers_never_leave_the_admin():
    """Alternatives are accepted silently: the screen shows only the main answer, even after the reveal."""
    for states in (scripted_states, answer_each_states):
        seen_in_admin = False
        for g, step in states():
            assert SECRET_ALT not in screen_view(g, "u").model_dump_json(), step
            for t in g.state.teams:
                assert SECRET_ALT not in team_view(g, t.id).model_dump_json(), step
            seen_in_admin = seen_in_admin or SECRET_ALT in admin_view(g, "u", set()).model_dump_json()
        assert seen_in_admin


def test_review_highlight_option_only_after_show():
    for g, step in scripted_states():
        if isinstance(step, ReviewGoto):
            q_ = screen_view(g, "u").free.question
            assert q_.highlight_option is None and q_.answer is None
        if isinstance(step, ReviewShowAnswer) and g.state.free.review_index == 1:
            q_ = screen_view(g, "u").free.question
            assert q_.highlight_option == 1 and q_.answer == SECRET_ANS


def test_screen_secret_hides_text_until_recipient():
    for g, step in scripted_states():
        if isinstance(step, OpenCell) and step.question_id == 2:
            assert screen_view(g, "u").jeopardy.question.text is None
        if isinstance(step, SetSecretRecipient):
            assert screen_view(g, "u").jeopardy.question.text == "Вопрос 2"


def test_screen_preload_lists_round_media():
    for g, step in scripted_states():
        if isinstance(step, StartRound) and g.state.round_index == 0:
            assert screen_view(g, "u").preload == [IMG.url]


def test_admin_view_has_answers_but_no_tokens():
    for g, _ in scripted_states():
        dumped = admin_view(g, "u", set()).model_dump_json()
        assert all(t.token not in dumped for t in g.state.teams) and "undo_stack" not in dumped
    assert SECRET_ANS in dumped


def test_team_free_view_shows_own_answer_and_options():
    for g, step in scripted_states():
        if isinstance(step, OpenQuestion):
            v = team_view(g, g.state.teams[1].id).free
            assert v.options == ["x", "y"] and v.number == 2 and v.total == 2 and v.stakes is True


def test_team_free_view_has_the_nominal_for_the_stake_label():
    g = new_game(make_quiz([free_round(1, [q(1, nominal=3)], stakes=True)]))
    a = g.join("А").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    assert team_view(g, a).free.nominal == 3


def test_team_jeopardy_view_has_bar_seconds():
    g = new_game(make_quiz([jeopardy_round(1, [("К", [q(1)])], buzzer_mode="bar", bar_seconds=7)]))
    a = g.join("А").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, g.clock)
    v = team_view(g, a).jeopardy
    assert v.buzzer == "bar" and v.bar_seconds == 7


def _jeopardy_game():
    g = new_game(
        make_quiz(
            [
                jeopardy_round(1, [("К", [q(1, value=100)])], buzzer_mode="instant"),
                free_round(2, [q(2, answer="Да")]),
            ]
        )
    )
    a = g.join("А").team_id
    b = g.join("Б").team_id
    return g, a, b


def test_team_score_by_stage():
    from app.game.views import TeamScore

    g, a, b = _jeopardy_game()
    assert team_view(g, a).score is None
    g.apply_admin(StartGame())
    assert team_view(g, a).score == TeamScore(kind="total", value=0)
    g.apply_admin(StartRound())
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, g.clock)
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    assert team_view(g, a).score == TeamScore(kind="round", value=100)
    g.apply_admin(NextRound())
    assert team_view(g, a).score == TeamScore(kind="total", value=100)
    g.apply_admin(StartRound())
    assert team_view(g, a).score is None
    g.apply_team(a, SubmitAnswer(text="да"))
    g.apply_admin(StartReview())
    assert team_view(g, a).score is None
    g.apply_admin(FinishGame())
    assert team_view(g, a).score == TeamScore(kind="total", value=101)


def test_open_round_points_never_reach_screen_or_team():
    seen = 0
    for g, _ in scripted_states():
        if g.state.stage != "free":
            continue
        seen += 1
        s = screen_view(g, "u")
        assert s.jeopardy is None
        assert all(c.closed is (c.index in g.state.closed_rounds) for c in s.standings.columns)
        assert [c.current for c in s.standings.columns] == [False, True]
        assert all(r.rounds[1] is None for r in s.standings.rows)
        assert all(r.total == scoring.total(g, g.team(r.team_id)) for r in s.standings.rows)
        assert all(r.total == sum(x for x in r.rounds if x is not None) for r in s.standings.rows)
        for t in g.state.teams:
            assert team_view(g, t.id).score is None
    assert seen


def test_standings_columns_and_rows():
    g, a, b = _jeopardy_game()
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, g.clock)
    g.apply_team(b, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    g.apply_admin(NextRound())
    st = screen_view(g, "u").standings
    assert [c.closed for c in st.columns] == [True, False]
    assert [r.team_id for r in st.rows] == [b, a]
    assert st.rows[0].rounds == [100, None] and st.rows[0].total == 100


def test_screen_jeopardy_has_round_scores():
    g, a, b = _jeopardy_game()
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, g.clock)
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    assert screen_view(g, "u").jeopardy.scores == {a: 100, b: 0}


def test_admin_view_teams_have_round_and_total_and_adjust_target():
    g, a, b = _jeopardy_game()
    assert admin_view(g, "u", set()).state.score_adjust_round is None
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    st = admin_view(g, "u", set()).state
    assert st.score_adjust_round == 0
    assert all(t.round_score is not None and t.total == 0 for t in st.teams)


def test_screen_typing_view_only_for_live_typewriter_question():
    def start(typewriter):
        rnd = jeopardy_round(
            1,
            [("К", [q(1), q(2, is_secret=True), q(3)])],
            buzzer_mode="instant",
            typewriter=typewriter,
            type_speed=12,
        )
        g = new_game(make_quiz([rnd]))
        a, b = g.join("А").team_id, g.join("Б").team_id
        g.apply_admin(StartGame())
        g.apply_admin(StartRound())
        g.apply_admin(SetChooser(team_id=a))
        return g, a, b

    g, a, b = start(typewriter=True)
    g.apply_admin(OpenCell(question_id=1))
    assert screen_view(g, "u").jeopardy.typing == TypingView(base=0, since=None, speed=12)
    reveal(g, g.clock)
    s = screen_view(g, "u").jeopardy
    assert s.question_id == 1 and s.typing == TypingView(base=0, since=g.clock.t, speed=12)
    g.clock.advance(1)
    g.apply_team(b, BuzzCmd())
    assert screen_view(g, "u").jeopardy.typing == TypingView(base=12, since=None, speed=12)
    g.apply_admin(Reveal())
    s = screen_view(g, "u").jeopardy
    assert (s.phase, s.question_id, s.typing) == ("answer", 1, None)
    g.apply_admin(OpenCell(question_id=3))
    assert screen_view(g, "u").jeopardy.typing == TypingView(base=0, since=None, speed=12)
    g.apply_admin(ToBoard())
    assert screen_view(g, "u").jeopardy.question_id is None
    g.apply_admin(OpenCell(question_id=2))
    assert screen_view(g, "u").jeopardy.typing is None
    g.apply_admin(SetSecretRecipient(team_id=b))
    s = screen_view(g, "u").jeopardy
    assert (s.phase, s.question_id, s.typing) == ("question", 2, None)

    g, a, b = start(typewriter=False)
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, g.clock)
    assert screen_view(g, "u").jeopardy.typing is None


NIGHT = Theme(bg="#101020", text="#EEEEEE", accent="#FFAA00", second="#3366FF")
QBG = media_ref("1" * 32 + ".png", "image")
QMUSIC = media_ref("2" * 32 + ".mp3", "audio")
R1BG = media_ref("3" * 32 + ".png", "image")
R1INTRO = media_ref("4" * 32 + ".mp3", "audio")
R2BG = media_ref("5" * 32 + ".png", "image")
R2INTRO = media_ref("6" * 32 + ".mp3", "audio")


def appearance_game():
    r1 = jeopardy_round(1, [("Кино", [q(1)])], background=R1BG, intro_music=R1INTRO)
    r2 = free_round(2, [q(2)], background=R2BG, intro_music=R2INTRO)
    r2.background = None
    quiz = make_quiz([r1, r2], theme=NIGHT, background=QBG, lobby_music=QMUSIC)
    return new_game(quiz)


def test_theme_and_backgrounds_per_stage():
    g = appearance_game()
    g.join("А")
    v = screen_view(g, "u")
    assert v.theme == NIGHT and v.background_url == QBG.url and v.quiz_background_url == QBG.url
    g.apply_admin(StartGame())
    v = screen_view(g, "u")
    assert v.stage == "intro" and v.background_url == R1BG.url and v.quiz_background_url == QBG.url
    g.apply_admin(StartRound())
    v = screen_view(g, "u")
    assert v.stage == "jeopardy" and v.background_url == R1BG.url
    g.state.stage = "intro"
    g.state.round_index = 1
    v = screen_view(g, "u")
    assert v.background_url == QBG.url and v.quiz_background_url == QBG.url
    team = g.state.teams[0].id
    tv = team_view(g, team)
    assert tv.theme == NIGHT
    assert "/media/" not in tv.model_dump_json()


def test_preload_includes_appearance_media():
    g = appearance_game()
    pre = screen_view(g, "u").preload
    assert pre == [QBG.url, QMUSIC.url, R1BG.url, R1INTRO.url]
    assert R2INTRO.url not in pre


def test_answer_each_screen_answer_only_after_show():
    seen = 0
    for g, step in answer_each_states():
        if g.state.stage != "free":
            continue
        s = screen_view(g, "u")
        dumped = s.model_dump_json()
        shown = g.current_round().questions[g.state.free.index].id in g.state.free.revealed
        seen += shown
        assert (SECRET_ANS in dumped) == shown, step
        assert s.free.question.highlight_option == (1 if shown and g.state.free.index == 0 else None)
        assert "correct_option" not in dumped and "ответ команды Б" not in dumped
    assert seen


def test_answer_each_never_reaches_teams():
    for g, step in answer_each_states():
        for t in g.state.teams:
            v = team_view(g, t.id)
            s = v.model_dump_json()
            assert SECRET_ANS not in s and "correct_option" not in s and "/media/" not in s
            if v.free and g.current_round().questions[g.state.free.index].id in g.state.free.revealed:
                assert v.free.input_open is False, step


def test_bonus_answer_hidden_until_shown():
    g = new_game(make_quiz([free_round(1, [q(1, options=["x", "y"], correct_option=0, bonus=1, bonus_answer=SECRET_ANS)])]))
    a = g.join("А").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_team(a, SubmitAnswer(option=0, extra="моё"))
    tv = team_view(g, a)
    assert tv.free.extra_field is True and tv.free.answer.extra == "моё"
    assert SECRET_ANS not in tv.model_dump_json()
    assert SECRET_ANS not in screen_view(g, "u").model_dump_json()
    g.apply_admin(StartReview())
    assert screen_view(g, "u").free.question.bonus_answer is None
    g.apply_admin(ReviewShowAnswer())
    assert screen_view(g, "u").free.question.bonus_answer == SECRET_ANS
    assert SECRET_ANS not in team_view(g, a).model_dump_json()


def test_screen_and_phone_show_the_current_stage():
    clock = FakeClock()
    img2 = media_ref("d" * 32 + ".png", "image")
    question = q(1, value=300, media=IMG, stages=[StageData(media=img2, value=200), StageData(value=100)])
    g = new_game(make_quiz([jeopardy_round(1, [("Кино", [question])], buzzer_mode="instant", typewriter=True)]), clock=clock)
    a = g.join("А").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    assert {IMG.url, img2.url} <= set(screen_view(g, "u").preload)
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    sv = screen_view(g, "u")
    # the question itself is not a hint: hints are numbered from 1
    assert sv.jeopardy.question.title == "Кино · 300" and sv.jeopardy.typing is not None
    assert team_view(g, a).jeopardy.label == "Кино · 300"
    g.apply_admin(NextStage())
    reveal(g, clock)
    sv = screen_view(g, "u")
    assert sv.jeopardy.question.title == "Кино · 200 · подсказка 1 из 2"
    assert sv.jeopardy.question.media.url == img2.url and sv.jeopardy.question.answer is None
    assert sv.jeopardy.typing is None
    assert team_view(g, a).jeopardy.label == "Кино · 200 · подсказка 1 из 2"
    g.apply_admin(Reveal())
    sv = screen_view(g, "u")
    assert sv.jeopardy.question.media.url == img2.url and sv.jeopardy.question.answer == question.answer


HINT1 = "ТекстПервойПодсказки"
HINT2 = "ТекстВторойПодсказки"


def hint_states():
    """Two questions with text hints: the first ends on hint 1, the second goes through both."""
    clock = FakeClock()
    stages = [StageData(text=HINT1, value=200), StageData(media=IMG, text=HINT2, value=100)]
    rnd = jeopardy_round(
        1, [("Кино", [q(1, value=300, stages=stages), q(2, value=400, stages=stages)])], buzzer_mode="instant"
    )
    g = new_game(make_quiz([rnd]), clock=clock)
    a = g.join("А").team_id
    b = g.join("Б").team_id
    steps = [
        StartGame(), StartRound(), SetChooser(team_id=a), OpenCell(question_id=1), ("wait", REVEAL_SECONDS),
        ("team", a, BuzzCmd()), Judge(correct=False), NextStage(), ("wait", REVEAL_SECONDS), ("team", b, BuzzCmd()),
        Judge(correct=True), ToBoard(), OpenCell(question_id=2), ("wait", REVEAL_SECONDS), NextStage(),
        ("wait", REVEAL_SECONDS), NextStage(), ("wait", REVEAL_SECONDS), Reveal(), FinishGame(),
    ]
    yield from _play(g, clock, steps)


def test_hint_text_reaches_the_screen_only_once_its_stage_opens():
    shown = set()
    for g, step in hint_states():
        j = g.state.jeopardy
        live = g.state.stage == "jeopardy" and j.question_id is not None and j.phase != "board"
        open_stage = j.stage if live else 0
        s = screen_view(g, "u")
        dumped = s.model_dump_json()
        assert (HINT1 in dumped) == (open_stage == 1), step
        assert (HINT2 in dumped) == (open_stage == 2), step
        if open_stage:
            assert s.jeopardy.question.hint == (HINT1 if open_stage == 1 else HINT2)
            shown.add(open_stage)
        elif s.jeopardy and s.jeopardy.question:
            assert s.jeopardy.question.hint is None
        for t in g.state.teams:
            team = team_view(g, t.id).model_dump_json()
            assert HINT1 not in team and HINT2 not in team, step
    assert shown == {1, 2}


def test_admin_sees_hint_texts():
    for g, _ in hint_states():
        dumped = admin_view(g, "u", set()).model_dump_json()
        assert HINT1 in dumped and HINT2 in dumped


def test_a_hint_without_a_file_keeps_the_media_shown_before_it():
    clock = FakeClock()
    img2 = media_ref("e" * 32 + ".png", "image")
    stages = [StageData(text=HINT1, value=200), StageData(media=img2, value=100)]
    g = new_game(make_quiz([jeopardy_round(1, [("Кино", [q(1, value=300, media=IMG, stages=stages)])], buzzer_mode="instant")]), clock=clock)
    g.join("А")
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    g.apply_admin(NextStage())
    assert screen_view(g, "u").jeopardy.question.media == IMG
    g.apply_admin(NextStage())
    assert screen_view(g, "u").jeopardy.question.media == img2


# ---------- standings during a round ----------


def _free_then_jeopardy():
    """Котики win the free round (closed), then Ёжики take 200 in the jeopardy round being played."""
    g = new_game(
        make_quiz(
            [
                free_round(1, [q(1, answer="Да")]),
                jeopardy_round(2, [("К", [q(2, value=200), q(3, value=100)])], buzzer_mode="instant"),
                free_round(3, [q(4, answer="Да")]),
            ]
        )
    )
    cats = g.join("Котики").team_id
    hedgehogs = g.join("Ёжики").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    g.apply_team(cats, SubmitAnswer(text="да"))
    g.apply_admin(NextRound())
    g.apply_admin(StartRound())
    g.apply_admin(OpenCell(question_id=2))
    reveal(g, g.clock)
    g.apply_team(hedgehogs, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    return g, cats, hedgehogs


def test_standings_during_jeopardy_count_the_live_round_score():
    g, cats, hedgehogs = _free_then_jeopardy()
    g.apply_admin(SetOverlay(overlay="leaderboard"))
    st = screen_view(g, "u").standings
    assert [(c.closed, c.current) for c in st.columns] == [(True, False), (False, True), (False, False)]
    assert [r.team_id for r in st.rows] == [hedgehogs, cats]
    assert st.rows[0].rounds == [0, 200, None] and st.rows[0].total == 200
    assert st.rows[1].rounds == [1, 0, None] and st.rows[1].total == 1
    # the phones still count only closed rounds in their total
    assert scoring.total(g, g.team(hedgehogs)) == 0


def test_standings_during_free_round_hide_its_score():
    g, cats, hedgehogs = _free_then_jeopardy()
    g.apply_admin(NextRound())
    g.apply_admin(StartRound())
    g.apply_team(hedgehogs, SubmitAnswer(text="да"))
    g.apply_admin(AdjustScore(team_id=cats, delta=500))
    assert scoring.current_round_score(g, g.team(hedgehogs)) == 1
    for view in (screen_view(g, "u"), admin_view(g, "u", set()).state):
        st = view.standings
        assert [(c.closed, c.current) for c in st.columns] == [(True, False), (True, False), (False, True)]
        assert all(r.rounds[2] is None for r in st.rows)
        assert [(r.team_id, r.total) for r in st.rows] == [(hedgehogs, 200), (cats, 1)]
    assert all(team_view(g, t.id).score is None for t in g.state.teams)
    g.apply_admin(FinishGame())
    st = screen_view(g, "u").standings
    assert [(r.team_id, r.rounds[2], r.total) for r in st.rows] == [(cats, 500, 501), (hedgehogs, 1, 201)]


def test_standings_before_a_round_starts_have_no_current_column():
    g = new_game(make_quiz([jeopardy_round(1, [("К", [q(1)])]), free_round(2, [q(2)])]))
    g.join("А")
    for cmd in (None, StartGame()):
        if cmd:
            g.apply_admin(cmd)
        assert not any(c.current for c in screen_view(g, "u").standings.columns)


# ---------- how many teams answered ----------


def _three_teams_free():
    clock = FakeClock()
    g = new_game(
        make_quiz([free_round(1, [q(1, answer=SECRET_ANS), q(2, answer=SECRET_ANS, options=["x", "y"], correct_option=0)], stakes=True)]),
        clock=clock,
    )
    a, b, c = (g.join(n).team_id for n in ("А", "Б", "В"))
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    return g, clock, a, b, c


def test_screen_counts_teams_with_an_answer_while_input_is_open():
    g, clock, a, b, c = _three_teams_free()
    answered = lambda: screen_view(g, "u").free.answered  # noqa: E731
    assert answered() == 0
    g.apply_team(a, SubmitAnswer(text="ответ команды А", stake=True))
    g.apply_team(b, SubmitAnswer(text="   "))
    assert answered() == 1
    g.apply_admin(TimerStart())
    g.apply_team(b, SubmitAnswer(text="ответ команды Б"))
    assert answered() == 2
    g.apply_team(a, SubmitAnswer(text=""))
    assert answered() == 1
    g.apply_admin(OpenQuestion(index=1))
    assert answered() == 0
    g.apply_team(c, SubmitAnswer(option=1))
    assert answered() == 1
    g.apply_admin(DeleteTeam(team_id=c))
    assert answered() == 0
    g.apply_admin(OpenQuestion(index=0))
    g.apply_admin(TimerFinish())
    assert answered() is None
    g.apply_admin(StartReview())
    assert answered() is None


def test_answer_count_never_carries_the_answers():
    g, clock, a, b, c = _three_teams_free()
    g.apply_team(a, SubmitAnswer(text="ответ команды А", stake=True))
    g.apply_admin(OpenQuestion(index=1))
    g.apply_team(b, SubmitAnswer(option=1))
    free = screen_view(g, "u").free
    assert free.answered == 1
    dumped = free.model_dump_json()
    assert "ответ команды А" not in dumped and "stake" not in dumped and a not in dumped and b not in dumped
    assert set(free.model_dump()) == {"phase", "number", "total", "timer", "question", "answered"}
    assert free.question.highlight_option is None and free.question.answer is None
