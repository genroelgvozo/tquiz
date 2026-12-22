import json
import sqlite3

from app.api.quizzes import next_cell_value
from app.db import init_db, make_engine


def make_quiz(c):
    q = c.post("/api/quizzes", json={"title": "Пятничный"}).json()["quiz"]
    return q["id"]


def test_requires_admin(client):
    assert client.get("/api/quizzes").status_code == 401


def test_create_jeopardy_round_with_category_and_questions(admin_client):
    qid = make_quiz(admin_client)
    p = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Своя", "kind": "jeopardy"}).json()
    rnd = p["quiz"]["rounds"][0]
    assert rnd["buzzer_mode"] == "bar" and rnd["bar_seconds"] == 5 and rnd["minus_on_wrong"] is False
    p = admin_client.post(f"/api/rounds/{rnd['id']}/categories", json={"name": "Кино"}).json()
    cat = p["quiz"]["rounds"][0]["categories"][0]
    assert [q["value"] for q in cat["questions"]] == [100, 200, 300, 400, 500]
    p = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={"category_id": cat["id"]}).json()
    assert [q["value"] for q in p["quiz"]["rounds"][0]["categories"][0]["questions"]] == [100, 200, 300, 400, 500, 600]


def test_free_round_defaults_and_options_validation(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Ввод", "kind": "free"}).json()["quiz"]["rounds"][0]
    assert (rnd["discuss_seconds"], rnd["input_seconds"], rnd["stakes"]) == (60, 15, False)
    q = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert q["nominal"] == 1
    assert admin_client.patch(f"/api/questions/{q['id']}", json={"options": ["A"]}).status_code == 422
    assert admin_client.patch(f"/api/questions/{q['id']}", json={"options": ["A", "B"], "correct_option": 2}).status_code == 422
    ok = admin_client.patch(f"/api/questions/{q['id']}", json={"options": ["A", "B"], "correct_option": 1})
    assert ok.status_code == 200


def test_move_round(admin_client):
    qid = make_quiz(admin_client)
    admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "1", "kind": "free"})
    p = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "2", "kind": "free"}).json()
    second = p["quiz"]["rounds"][1]["id"]
    p = admin_client.post(f"/api/rounds/{second}/move", json={"delta": -1}).json()
    assert [r["title"] for r in p["quiz"]["rounds"]] == ["2", "1"]


def _free_round_with_questions(c, texts):
    qid = make_quiz(c)
    rnd = c.post(f"/api/quizzes/{qid}/rounds", json={"title": "Ввод", "kind": "free"}).json()["quiz"]["rounds"][0]
    for t in texts:
        q = c.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][-1]
        c.patch(f"/api/questions/{q['id']}", json={"text": t})
    questions = c.get(f"/api/quizzes/{qid}").json()["quiz"]["rounds"][0]["questions"]
    return qid, {q["text"]: q["id"] for q in questions}


def test_move_question_to_index(admin_client):
    qid, ids = _free_round_with_questions(admin_client, ["1", "2", "3", "4"])
    texts = lambda p: [q["text"] for q in p["quiz"]["rounds"][0]["questions"]]  # noqa: E731
    p = admin_client.post(f"/api/questions/{ids['4']}/move-to", json={"index": 0}).json()
    assert texts(p) == ["4", "1", "2", "3"]
    p = admin_client.post(f"/api/questions/{ids['4']}/move-to", json={"index": 2}).json()
    assert texts(p) == ["1", "2", "4", "3"]
    p = admin_client.post(f"/api/questions/{ids['1']}/move-to", json={"index": 99}).json()  # past the end: last
    assert texts(p) == ["2", "4", "3", "1"]
    assert admin_client.post(f"/api/questions/{ids['1']}/move-to", json={"index": -1}).status_code == 422


def test_move_question_to_index_locked(admin_client, client):
    qid, ids = _free_round_with_questions(admin_client, ["1", "2"])
    client.app.state.locked_quiz_id = lambda: qid
    assert admin_client.post(f"/api/questions/{ids['2']}/move-to", json={"index": 0}).status_code == 409


def test_round_nominal_sets_every_question(admin_client):
    qid, ids = _free_round_with_questions(admin_client, ["1", "2", "3"])
    admin_client.patch(f"/api/questions/{ids['2']}", json={"nominal": 5})
    round_id = admin_client.get(f"/api/quizzes/{qid}").json()["quiz"]["rounds"][0]["id"]
    p = admin_client.post(f"/api/rounds/{round_id}/nominal", json={"nominal": 2}).json()
    assert [q["nominal"] for q in p["quiz"]["rounds"][0]["questions"]] == [2, 2, 2]
    assert admin_client.post(f"/api/rounds/{round_id}/nominal", json={"nominal": -1}).status_code == 422


def test_round_nominal_rejected_for_jeopardy_and_locked(admin_client, client):
    _, resp = _jeopardy(admin_client)
    jeopardy_id = resp.json()["quiz"]["rounds"][0]["id"]
    assert admin_client.post(f"/api/rounds/{jeopardy_id}/nominal", json={"nominal": 2}).status_code == 422
    qid, _ = _free_round_with_questions(admin_client, ["1"])
    round_id = admin_client.get(f"/api/quizzes/{qid}").json()["quiz"]["rounds"][0]["id"]
    client.app.state.locked_quiz_id = lambda: qid
    assert admin_client.post(f"/api/rounds/{round_id}/nominal", json={"nominal": 2}).status_code == 409


def test_new_free_question_takes_last_nominal(admin_client):
    qid, ids = _free_round_with_questions(admin_client, ["1", "2"])
    admin_client.patch(f"/api/questions/{ids['2']}", json={"nominal": 3})
    round_id = admin_client.get(f"/api/quizzes/{qid}").json()["quiz"]["rounds"][0]["id"]
    p = admin_client.post(f"/api/rounds/{round_id}/questions", json={}).json()
    assert [q["nominal"] for q in p["quiz"]["rounds"][0]["questions"]] == [1, 3, 3]


def test_copy_quiz_deep(admin_client):
    qid = make_quiz(admin_client)
    admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "1", "kind": "free"})
    copy = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]
    assert copy["title"] == "Пятничный (копия)" and copy["id"] != qid and len(copy["rounds"]) == 1


def test_locked_quiz_rejects_edits(admin_client, client):
    qid = make_quiz(admin_client)
    client.app.state.locked_quiz_id = lambda: qid
    assert admin_client.patch(f"/api/quizzes/{qid}", json={"title": "x"}).status_code == 409
    assert admin_client.get(f"/api/quizzes/{qid}").json()["locked"] is True


def test_next_cell_value():
    assert next_cell_value([100, 300], [100, 200, 300]) == 200
    assert next_cell_value([100, 200, 300], [100, 200, 300]) == 400
    assert next_cell_value([500], [500]) == 1000
    assert next_cell_value([], [100, 200]) == 100


def _jeopardy(c, **extra):
    qid = make_quiz(c)
    body = {"title": "Своя", "kind": "jeopardy", **extra}
    return qid, c.post(f"/api/quizzes/{qid}/rounds", json=body)


def test_create_jeopardy_round_with_values_and_themes(admin_client):
    _, r = _jeopardy(admin_client, cell_values=[300, 100, 200, 100], categories=["Кино", " ", "Музыка"])
    rnd = r.json()["quiz"]["rounds"][0]
    assert rnd["cell_values"] == [100, 200, 300]
    assert [c["name"] for c in rnd["categories"]] == ["Кино", "Музыка"]
    assert [q["value"] for q in rnd["categories"][1]["questions"]] == [100, 200, 300]


def test_create_round_default_values(admin_client):
    _, r = _jeopardy(admin_client)
    assert r.json()["quiz"]["rounds"][0]["cell_values"] == [100, 200, 300, 400, 500]


def test_create_category_fills_all_values_and_plus_adds_next(admin_client):
    _, r = _jeopardy(admin_client)
    rid = r.json()["quiz"]["rounds"][0]["id"]
    p = admin_client.post(f"/api/rounds/{rid}/categories", json={"name": "Кино"}).json()
    cat = p["quiz"]["rounds"][0]["categories"][0]
    assert [q["value"] for q in cat["questions"]] == [100, 200, 300, 400, 500]
    q200 = cat["questions"][1]["id"]
    admin_client.delete(f"/api/questions/{q200}")
    p = admin_client.post(f"/api/rounds/{rid}/questions", json={"category_id": cat["id"]}).json()
    vals = [q["value"] for q in p["quiz"]["rounds"][0]["categories"][0]["questions"]]
    assert vals == [100, 200, 300, 400, 500]
    p = admin_client.post(f"/api/rounds/{rid}/questions", json={"category_id": cat["id"]}).json()
    vals = [q["value"] for q in p["quiz"]["rounds"][0]["categories"][0]["questions"]]
    assert vals == [100, 200, 300, 400, 500, 600]


def test_update_cell_values_validation(admin_client):
    _, r = _jeopardy(admin_client, categories=["Кино"])
    rid = r.json()["quiz"]["rounds"][0]["id"]
    assert admin_client.patch(f"/api/rounds/{rid}", json={"cell_values": []}).status_code == 422
    assert admin_client.patch(f"/api/rounds/{rid}", json={"cell_values": list(range(1, 22))}).status_code == 422
    rnd = admin_client.patch(f"/api/rounds/{rid}", json={"cell_values": [200, 100, 200]}).json()["quiz"]["rounds"][0]
    assert rnd["cell_values"] == [100, 200]
    assert [q["value"] for q in rnd["categories"][0]["questions"]] == [100, 200, 300, 400, 500]


def test_categories_rejected_for_free_round(admin_client):
    qid = make_quiz(admin_client)
    r = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"kind": "free", "categories": ["Кино"]})
    assert r.status_code == 422


def test_copy_quiz_keeps_cell_values(admin_client):
    qid, _ = _jeopardy(admin_client, cell_values=[10, 20])
    copy = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]
    assert copy["rounds"][0]["cell_values"] == [10, 20]


def test_old_db_without_cell_values_column_migrates(tmp_path):
    engine = make_engine(tmp_path)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    con.execute(
        "CREATE TABLE round (id INTEGER PRIMARY KEY, quiz_id INTEGER NOT NULL, position INTEGER NOT NULL,"
        " title VARCHAR NOT NULL, kind VARCHAR NOT NULL, minus_on_wrong BOOLEAN NOT NULL,"
        " buzzer_mode VARCHAR NOT NULL, bar_seconds INTEGER NOT NULL, discuss_seconds INTEGER NOT NULL,"
        " input_seconds INTEGER NOT NULL, stakes BOOLEAN NOT NULL)"
    )
    con.execute("INSERT INTO round VALUES (1, 1, 0, 'Старый', 'jeopardy', 0, 'bar', 5, 60, 15, 0)")
    con.commit()
    con.close()
    init_db(engine)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    cols = [r[1] for r in con.execute("PRAGMA table_info(round)")]
    assert "cell_values" in cols
    assert con.execute("SELECT cell_values FROM round").fetchone()[0] == "[100, 200, 300, 400, 500]"
    con.close()


CREAM = {"bg": "#FBF5EA", "text": "#2B2420", "accent": "#E2552F", "second": "#2F7FA8"}
NIGHT = {"bg": "#16192B", "text": "#F3F1EA", "accent": "#FF8A5B", "second": "#5CC8C2"}
IMG, MP3 = "a" * 32 + ".png", "b" * 32 + ".mp3"


def test_new_quiz_has_cream_theme_and_no_media(admin_client):
    quiz = admin_client.post("/api/quizzes", json={"title": "Q"}).json()["quiz"]
    assert quiz["theme"] == CREAM and quiz["background"] is None and quiz["lobby_music"] is None


def test_patch_quiz_theme_background_and_lobby_music(admin_client):
    qid = make_quiz(admin_client)
    p = admin_client.patch(
        f"/api/quizzes/{qid}", json={"theme": NIGHT, "background_filename": IMG, "lobby_music_filename": MP3}
    )
    quiz = p.json()["quiz"]
    assert quiz["theme"] == NIGHT and quiz["background"]["url"] == f"/media/{IMG}" and quiz["lobby_music"]["kind"] == "audio"
    assert admin_client.patch(f"/api/quizzes/{qid}", json={"theme": {**NIGHT, "bg": "red"}}).status_code == 422
    assert admin_client.patch(f"/api/quizzes/{qid}", json={"background_filename": MP3}).status_code == 422
    assert admin_client.patch(f"/api/quizzes/{qid}", json={"lobby_music_filename": IMG}).status_code == 422
    quiz = admin_client.patch(f"/api/quizzes/{qid}", json={"background_filename": None}).json()["quiz"]
    assert quiz["background"] is None and quiz["theme"] == NIGHT


def test_patch_round_appearance_and_typewriter(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "jeopardy"}).json()["quiz"]["rounds"][0]
    assert (rnd["typewriter"], rnd["type_speed"], rnd["background"], rnd["intro_music"]) == (False, 15, None, None)
    body = {"background_filename": IMG, "intro_music_filename": MP3, "think_music_filename": MP3, "typewriter": True, "type_speed": 20}
    rnd = admin_client.patch(f"/api/rounds/{rnd['id']}", json=body).json()["quiz"]["rounds"][0]
    assert rnd["background"]["kind"] == "image" and rnd["intro_music"]["kind"] == "audio" and rnd["think_music"]
    assert (rnd["typewriter"], rnd["type_speed"]) == (True, 20)
    assert admin_client.patch(f"/api/rounds/{rnd['id']}", json={"intro_music_filename": IMG}).status_code == 422
    assert admin_client.patch(f"/api/rounds/{rnd['id']}", json={"background_filename": MP3}).status_code == 422
    assert admin_client.patch(f"/api/rounds/{rnd['id']}", json={"type_speed": 0}).status_code == 422
    rnd = admin_client.patch(f"/api/rounds/{rnd['id']}", json={"intro_music_filename": None}).json()["quiz"]["rounds"][0]
    assert rnd["intro_music"] is None and rnd["background"] is not None


def test_patch_round_answer_each_and_copy(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]
    assert rnd["answer_each"] is False
    rnd = admin_client.patch(f"/api/rounds/{rnd['id']}", json={"answer_each": True}).json()["quiz"]["rounds"][0]
    assert rnd["answer_each"] is True
    copy = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]
    assert copy["rounds"][0]["answer_each"] is True


def test_auto_timer_saved_cleared_and_copied(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]
    assert rnd["auto_timer"] is False
    rnd = admin_client.patch(f"/api/rounds/{rnd['id']}", json={"auto_timer": True}).json()["quiz"]["rounds"][0]
    assert rnd["auto_timer"] is True
    q = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert q["auto_timer"] is None
    url = f"/api/questions/{q['id']}"
    q = admin_client.patch(url, json={"auto_timer": False}).json()["quiz"]["rounds"][0]["questions"][0]
    assert q["auto_timer"] is False
    copied = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]["rounds"][0]
    assert copied["auto_timer"] is True and copied["questions"][0]["auto_timer"] is False
    q = admin_client.patch(url, json={"auto_timer": None}).json()["quiz"]["rounds"][0]["questions"][0]
    assert q["auto_timer"] is None


def test_copy_quiz_copies_appearance(admin_client):
    qid = make_quiz(admin_client)
    admin_client.patch(
        f"/api/quizzes/{qid}", json={"theme": NIGHT, "background_filename": IMG, "lobby_music_filename": MP3}
    )
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]
    admin_client.patch(f"/api/rounds/{rnd['id']}", json={"background_filename": IMG, "typewriter": True})
    copy = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]
    assert copy["id"] != qid and copy["theme"] == NIGHT
    assert copy["background"]["filename"] == IMG and copy["lobby_music"]["filename"] == MP3
    assert copy["rounds"][0]["background"]["filename"] == IMG and copy["rounds"][0]["typewriter"] is True


def test_old_db_gets_appearance_columns(tmp_path):
    engine = make_engine(tmp_path)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    con.execute("CREATE TABLE quiz (id INTEGER PRIMARY KEY, title VARCHAR NOT NULL, logo_filename VARCHAR)")
    con.execute("INSERT INTO quiz VALUES (1, 'Старый', NULL)")
    con.execute(
        "CREATE TABLE round (id INTEGER PRIMARY KEY, quiz_id INTEGER NOT NULL, position INTEGER NOT NULL,"
        " title VARCHAR NOT NULL, kind VARCHAR NOT NULL, minus_on_wrong BOOLEAN NOT NULL,"
        " buzzer_mode VARCHAR NOT NULL, bar_seconds INTEGER NOT NULL, discuss_seconds INTEGER NOT NULL,"
        " input_seconds INTEGER NOT NULL, stakes BOOLEAN NOT NULL, cell_values JSON NOT NULL)"
    )
    con.execute("INSERT INTO round VALUES (1, 1, 0, 'Старый', 'jeopardy', 0, 'bar', 5, 60, 15, 0, '[100]')")
    con.commit()
    con.close()
    init_db(engine)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    qcols = [r[1] for r in con.execute("PRAGMA table_info(quiz)")]
    rcols = [r[1] for r in con.execute("PRAGMA table_info(round)")]
    for c in ("theme", "background_filename", "lobby_music_filename"):
        assert c in qcols
    for c in ("background_filename", "intro_music_filename", "think_music_filename", "typewriter", "type_speed", "answer_each", "auto_timer"):
        assert c in rcols
    assert json.loads(con.execute("SELECT theme FROM quiz").fetchone()[0]) == CREAM
    assert con.execute("SELECT typewriter, type_speed FROM round").fetchone() == (0, 15)
    assert con.execute("SELECT answer_each FROM round").fetchone() == (0,)
    assert con.execute("SELECT auto_timer FROM round").fetchone() == (0,)
    con.close()


def test_question_bonus_saved_and_copied(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]
    q = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert (q["bonus"], q["bonus_answer"]) == (0, "")
    assert admin_client.patch(f"/api/questions/{q['id']}", json={"bonus": -1}).status_code == 422
    p = admin_client.patch(f"/api/questions/{q['id']}", json={"bonus": 2, "bonus_answer": "1837"}).json()
    q = p["quiz"]["rounds"][0]["questions"][0]
    assert (q["bonus"], q["bonus_answer"]) == (2, "1837")
    p = admin_client.patch(f"/api/questions/{q['id']}", json={"bonus": None, "bonus_answer": None}).json()
    q = p["quiz"]["rounds"][0]["questions"][0]
    assert (q["bonus"], q["bonus_answer"]) == (2, "1837")
    copied = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]["rounds"][0]["questions"][0]
    assert (copied["bonus"], copied["bonus_answer"]) == (2, "1837")


def test_old_db_gets_bonus_columns(tmp_path):
    engine = make_engine(tmp_path)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    con.execute(
        "CREATE TABLE question (id INTEGER PRIMARY KEY, round_id INTEGER NOT NULL, category_id INTEGER,"
        " position INTEGER NOT NULL, text VARCHAR NOT NULL, answer VARCHAR NOT NULL, media_filename VARCHAR,"
        " media_kind VARCHAR, value INTEGER NOT NULL, is_secret BOOLEAN NOT NULL, nominal INTEGER NOT NULL,"
        " options JSON NOT NULL, correct_option INTEGER, discuss_seconds INTEGER, input_seconds INTEGER)"
    )
    con.execute("INSERT INTO question VALUES (1, 1, NULL, 0, 'В', 'О', NULL, NULL, 0, 0, 1, '[]', NULL, NULL, NULL)")
    con.commit()
    con.close()
    init_db(engine)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    assert con.execute("SELECT bonus, bonus_answer FROM question").fetchone() == (0, "")
    assert con.execute("SELECT auto_timer FROM question").fetchone() == (None,)
    con.close()


def test_question_stages_saved_validated_and_copied(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Своя", "kind": "jeopardy"}).json()["quiz"]["rounds"][0]
    cat = admin_client.post(f"/api/rounds/{rnd['id']}/categories", json={"name": "Кино"}).json()["quiz"]["rounds"][0]["categories"][0]
    qn = cat["questions"][0]
    assert qn["stages"] == []
    img = {"media_filename": "a" * 32 + ".png", "media_kind": "image"}
    url = f"/api/questions/{qn['id']}"
    assert admin_client.patch(url, json={"stages": [{**img, "value": 50}] * 3}).status_code == 422
    assert admin_client.patch(url, json={"stages": [{"media_filename": "x.png", "value": 50}]}).status_code == 422
    p = admin_client.patch(url, json={"stages": [{**img, "value": 50}, {"value": 25, "text": "Снят в 1994"}]}).json()
    stages = p["quiz"]["rounds"][0]["categories"][0]["questions"][0]["stages"]
    assert [s["value"] for s in stages] == [50, 25]
    assert [s["text"] for s in stages] == ["", "Снят в 1994"]
    assert stages[0]["media"]["kind"] == "image" and stages[1]["media"] is None
    p = admin_client.patch(url, json={"stages": None, "text": "Кадр"}).json()
    assert len(p["quiz"]["rounds"][0]["categories"][0]["questions"][0]["stages"]) == 2
    copy = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]
    assert [s["value"] for s in copy["rounds"][0]["categories"][0]["questions"][0]["stages"]] == [50, 25]
    assert copy["rounds"][0]["categories"][0]["questions"][0]["stages"][1]["text"] == "Снят в 1994"


def test_stages_rejected_in_free_round(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Ввод", "kind": "free"}).json()["quiz"]["rounds"][0]
    q = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert admin_client.patch(f"/api/questions/{q['id']}", json={"stages": [{"value": 1}]}).status_code == 422


def test_old_db_gets_stages_column(tmp_path):
    engine = make_engine(tmp_path)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    con.execute(
        "CREATE TABLE question (id INTEGER PRIMARY KEY, round_id INTEGER NOT NULL, category_id INTEGER,"
        " position INTEGER NOT NULL, text VARCHAR NOT NULL, answer VARCHAR NOT NULL, media_filename VARCHAR,"
        " media_kind VARCHAR, value INTEGER NOT NULL, is_secret BOOLEAN NOT NULL, nominal INTEGER NOT NULL,"
        " options JSON NOT NULL, correct_option INTEGER, discuss_seconds INTEGER, input_seconds INTEGER)"
    )
    con.execute("INSERT INTO question VALUES (1, 1, NULL, 0, 'В', 'О', NULL, NULL, 0, 0, 1, '[]', NULL, NULL, NULL)")
    con.commit()
    con.close()
    init_db(engine)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    assert json.loads(con.execute("SELECT stages FROM question").fetchone()[0]) == []
    con.close()


def test_question_answer_media_saved_cleared_and_copied(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]
    q = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert q["answer_media"] is None
    url = f"/api/questions/{q['id']}"
    assert admin_client.patch(url, json={"answer_media_filename": "a" * 32 + ".png"}).status_code == 422
    p = admin_client.patch(url, json={"answer_media_filename": "a" * 32 + ".png", "answer_media_kind": "image"}).json()
    q = p["quiz"]["rounds"][0]["questions"][0]
    assert q["answer_media"] == {"filename": "a" * 32 + ".png", "kind": "image", "url": f"/media/{'a' * 32}.png"}
    assert q["media"] is None
    copied = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]["rounds"][0]["questions"][0]
    assert copied["answer_media"]["kind"] == "image"
    p = admin_client.patch(url, json={"answer_media_filename": None, "answer_media_kind": None}).json()
    assert p["quiz"]["rounds"][0]["questions"][0]["answer_media"] is None


def test_old_db_gets_answer_media_columns(tmp_path):
    engine = make_engine(tmp_path)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    con.execute(
        "CREATE TABLE question (id INTEGER PRIMARY KEY, round_id INTEGER NOT NULL, category_id INTEGER,"
        " position INTEGER NOT NULL, text VARCHAR NOT NULL, answer VARCHAR NOT NULL, media_filename VARCHAR,"
        " media_kind VARCHAR, value INTEGER NOT NULL, is_secret BOOLEAN NOT NULL, nominal INTEGER NOT NULL,"
        " options JSON NOT NULL, correct_option INTEGER, discuss_seconds INTEGER, input_seconds INTEGER)"
    )
    con.execute("INSERT INTO question VALUES (1, 1, NULL, 0, 'В', 'О', NULL, NULL, 0, 0, 1, '[]', NULL, NULL, NULL)")
    con.commit()
    con.close()
    init_db(engine)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    assert con.execute("SELECT answer_media_filename, answer_media_kind FROM question").fetchone() == (None, None)
    con.close()


def test_question_alt_answers_saved_and_copied(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]
    q = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert q["alt_answers"] == ""
    p = admin_client.patch(f"/api/questions/{q['id']}", json={"alt_answers": "Питер\nСПб"}).json()
    assert p["quiz"]["rounds"][0]["questions"][0]["alt_answers"] == "Питер\nСПб"
    p = admin_client.patch(f"/api/questions/{q['id']}", json={"alt_answers": None}).json()
    assert p["quiz"]["rounds"][0]["questions"][0]["alt_answers"] == "Питер\nСПб"
    copied = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]["rounds"][0]["questions"][0]
    assert copied["alt_answers"] == "Питер\nСПб"


def test_old_db_gets_alt_answers_column(tmp_path):
    engine = make_engine(tmp_path)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    con.execute(
        "CREATE TABLE question (id INTEGER PRIMARY KEY, round_id INTEGER NOT NULL, category_id INTEGER,"
        " position INTEGER NOT NULL, text VARCHAR NOT NULL, answer VARCHAR NOT NULL, media_filename VARCHAR,"
        " media_kind VARCHAR, value INTEGER NOT NULL, is_secret BOOLEAN NOT NULL, nominal INTEGER NOT NULL,"
        " options JSON NOT NULL, correct_option INTEGER, discuss_seconds INTEGER, input_seconds INTEGER)"
    )
    con.execute("INSERT INTO question VALUES (1, 1, NULL, 0, 'В', 'О', NULL, NULL, 0, 0, 1, '[]', NULL, NULL, NULL)")
    con.commit()
    con.close()
    init_db(engine)
    con = sqlite3.connect(tmp_path / "tquiz.db")
    assert con.execute("SELECT alt_answers FROM question").fetchone() == ("",)
    con.close()


def test_duplicate_question_copies_every_field_right_after_the_original(admin_client):
    qid, ids = _free_round_with_questions(admin_client, ["1", "2", "3"])
    media = admin_client.post("/api/media", files={"file": ("pic.png", b"x" * 10)}).json()
    answer_media = admin_client.post("/api/media", files={"file": ("ans.mp3", b"x" * 10)}).json()
    fields = {
        "answer": "Санкт-Петербург",
        "alt_answers": "Питер",
        "media_filename": media["filename"],
        "media_kind": "image",
        "answer_media_filename": answer_media["filename"],
        "answer_media_kind": "audio",
        "nominal": 3,
        "bonus": 2,
        "bonus_answer": "1703",
        "options": ["А", "Б"],
        "correct_option": 1,
        "discuss_seconds": 30,
        "input_seconds": 10,
        "auto_timer": True,
    }
    admin_client.patch(f"/api/questions/{ids['2']}", json=fields)
    p = admin_client.post(f"/api/questions/{ids['2']}/duplicate").json()
    questions = p["quiz"]["rounds"][0]["questions"]
    assert [q["text"] for q in questions] == ["1", "2", "2", "3"]
    original, copy = questions[1], questions[2]
    assert copy["id"] not in ids.values()
    assert {k: v for k, v in copy.items() if k not in ("id", "position")} == {
        k: v for k, v in original.items() if k not in ("id", "position")
    }
    # files are never deleted with a question, so the copy can share them: the original's removal leaves them served
    admin_client.delete(f"/api/questions/{original['id']}")
    assert admin_client.get(copy["media"]["url"]).status_code == 200
    assert admin_client.get(copy["answer_media"]["url"]).status_code == 200


def test_duplicate_question_rejected_in_jeopardy_and_when_locked(admin_client, client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Своя", "kind": "jeopardy", "categories": ["Кино"]})
    jq = rnd.json()["quiz"]["rounds"][0]["categories"][0]["questions"][0]
    assert admin_client.post(f"/api/questions/{jq['id']}/duplicate").status_code == 422
    assert admin_client.post("/api/questions/999999/duplicate").status_code == 404
    qid, ids = _free_round_with_questions(admin_client, ["1"])
    client.app.state.locked_quiz_id = lambda: qid
    assert admin_client.post(f"/api/questions/{ids['1']}/duplicate").status_code == 409


def _quiz_with_rounds(c, kinds):
    qid = make_quiz(c)
    for i, kind in enumerate(kinds):
        c.post(f"/api/quizzes/{qid}/rounds", json={"title": f"Тур {i + 1}", "kind": kind})
    rounds = c.get(f"/api/quizzes/{qid}").json()["quiz"]["rounds"]
    for r in rounds:
        if r["kind"] == "free":
            for t in ("а", "б"):
                q = c.post(f"/api/rounds/{r['id']}/questions", json={}).json()["quiz"]["rounds"]
                new = next(x for x in q if x["id"] == r["id"])["questions"][-1]
                c.patch(f"/api/questions/{new['id']}", json={"text": f"{r['title']} {t}"})
    return qid, c.get(f"/api/quizzes/{qid}").json()["quiz"]["rounds"]


def test_move_question_to_another_round_goes_last(admin_client):
    qid, rounds = _quiz_with_rounds(admin_client, ["free", "free"])
    first, second = rounds
    moving = first["questions"][0]
    p = admin_client.post(f"/api/questions/{moving['id']}/move-to-round", json={"round_id": second["id"]}).json()
    texts = [[q["text"] for q in r["questions"]] for r in p["quiz"]["rounds"]]
    assert texts == [["Тур 1 б"], ["Тур 2 а", "Тур 2 б", "Тур 1 а"]]
    assert p["quiz"]["rounds"][1]["questions"][-1]["id"] == moving["id"]


def test_move_question_to_round_only_between_free_rounds_of_the_quiz(admin_client, client):
    qid, rounds = _quiz_with_rounds(admin_client, ["free", "jeopardy", "free"])
    free1, jeopardy, free2 = rounds
    moving = free1["questions"][0]["id"]
    url = f"/api/questions/{moving}/move-to-round"
    assert admin_client.post(url, json={"round_id": jeopardy["id"]}).status_code == 422
    assert admin_client.post(url, json={"round_id": free1["id"]}).status_code == 422
    assert admin_client.post(url, json={"round_id": 999999}).status_code == 404
    _, other = _quiz_with_rounds(admin_client, ["free"])
    assert admin_client.post(url, json={"round_id": other[0]["id"]}).status_code == 422
    jq = admin_client.post(f"/api/rounds/{jeopardy['id']}/categories", json={"name": "К"}).json()["quiz"]["rounds"][1]
    jq_id = jq["categories"][0]["questions"][0]["id"]
    assert admin_client.post(f"/api/questions/{jq_id}/move-to-round", json={"round_id": free2["id"]}).status_code == 422
    client.app.state.locked_quiz_id = lambda: qid
    assert admin_client.post(url, json={"round_id": free2["id"]}).status_code == 409
