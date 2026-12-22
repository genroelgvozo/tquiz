import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.auth import screen_key
from app.game.constants import TEAM_NAME_MAX
from app.main import create_app
from app.ws.hub import screen_sound_status


def build_quiz(c):
    qid = c.post("/api/quizzes", json={"title": "Q"}).json()["quiz"]["id"]
    rnd = c.post(f"/api/quizzes/{qid}/rounds", json={"title": "Ввод", "kind": "free"}).json()["quiz"]["rounds"][0]
    qq = c.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    c.patch(f"/api/questions/{qq['id']}", json={"text": "Столица?", "answer": "Париж"})
    return qid


def recv_until(ws, type_):
    while True:
        m = ws.receive_json()
        if m["type"] == type_:
            return m


def wait_view(ws, pred):
    """Sockets of different clients are not ordered relative to each other — wait for the snapshot we need."""
    while True:
        v = recv_until(ws, "state")["view"]
        if v is not None and pred(v):
            return v


def test_full_free_round_flow(admin_client):
    qid = build_quiz(admin_client)
    assert admin_client.post("/api/game/start", json={"quiz_id": qid}).status_code == 204
    with admin_client.websocket_connect("/ws/admin") as adm, admin_client.websocket_connect("/ws/team") as team:
        recv_until(team, "need_join")
        team.send_json({"type": "join", "name": "Котики"})
        assert recv_until(team, "joined")["token"]
        adm.send_json({"type": "start_game"})
        adm.send_json({"type": "start_round"})
        wait_view(team, lambda v: v["stage"] == "free")
        team.send_json({"type": "answer", "text": "париж"})
        wait_view(team, lambda v: v["free"]["answer"]["text"] == "париж")
        adm.send_json({"type": "start_review"})
        v = wait_view(adm, lambda v: v["state"]["free"] and v["state"]["free"]["phase"] == "review")
        assert v["state"]["teams"][0]["round_score"] == 1


def test_error_goes_only_to_sender(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/admin") as adm:
        recv_until(adm, "state")
        adm.send_json({"type": "undo"})
        assert "Нечего" in recv_until(adm, "error")["message"]


def test_team_reconnects_with_token(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/team") as t:
        recv_until(t, "need_join")
        t.send_json({"type": "join", "name": "А"})
        token = recv_until(t, "joined")["token"]
    with admin_client.websocket_connect(f"/ws/team?token={token}") as t:
        assert recv_until(t, "state")["view"]["team"]["name"] == "А"


def test_stale_token_gets_need_join(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/team?token=garbage") as t:
        assert t.receive_json()["type"] == "need_join"


def test_no_game_for_team(client):
    with client.websocket_connect("/ws/team") as t:
        assert t.receive_json()["type"] == "no_game"


def test_rejoin_approval_kicks_old_device(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/admin") as adm, admin_client.websocket_connect(
        "/ws/team"
    ) as old, admin_client.websocket_connect("/ws/team") as new:
        recv_until(old, "need_join")
        old.send_json({"type": "join", "name": "А"})
        recv_until(old, "joined")
        recv_until(new, "need_join")
        new.send_json({"type": "join", "name": "а"})
        recv_until(new, "pending")
        v = wait_view(adm, lambda v: v["state"]["rejoin_requests"])
        adm.send_json({"type": "approve_rejoin", "request_id": v["state"]["rejoin_requests"][0]["id"]})
        assert recv_until(new, "joined")["token"]
        assert recv_until(old, "kicked")


def test_screen_requires_key(client, settings):
    with pytest.raises(WebSocketDisconnect) as e:
        with client.websocket_connect("/ws/screen") as s:
            s.receive_json()
    assert e.value.code == 4401


def test_editor_locked_during_game_and_unlocked_after_stop(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    assert admin_client.patch(f"/api/quizzes/{qid}", json={"title": "x"}).status_code == 409
    assert admin_client.post("/api/game/start", json={"quiz_id": qid}).status_code == 409
    admin_client.post("/api/game/stop")
    assert admin_client.patch(f"/api/quizzes/{qid}", json={"title": "x"}).status_code == 200


def test_state_survives_restart(settings, admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/team") as t:
        recv_until(t, "need_join")
        t.send_json({"type": "join", "name": "А"})
        token = recv_until(t, "joined")["token"]
    with TestClient(create_app(settings)) as c2:
        with c2.websocket_connect(f"/ws/team?token={token}") as t:
            assert recv_until(t, "state")["view"]["team"]["name"] == "А"


def test_screen_sound_status_reaches_admin(admin_client, settings):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/admin") as adm:
        wait_view(adm, lambda v: v["screen_sound"] == "none")
        admin_client.post("/api/screen/auth", json={"key": screen_key(settings)})
        with admin_client.websocket_connect("/ws/screen") as screen:
            recv_until(screen, "state")
            # a screen counts only after its first report: connecting alone doesn't warn the host
            adm.send_json({"type": "show_qr", "visible": True})
            assert wait_view(adm, lambda v: v["state"]["qr_visible"])["screen_sound"] == "none"
            screen.send_json({"type": "sound", "on": False})
            wait_view(adm, lambda v: v["screen_sound"] == "off")
            screen.send_json({"type": "sound", "on": True})
            wait_view(adm, lambda v: v["screen_sound"] == "on")
        wait_view(adm, lambda v: v["screen_sound"] == "none")


def test_need_join_carries_theme(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/team") as t:
        assert recv_until(t, "need_join")["theme"]["bg"] == "#FBF5EA"


def test_screen_sound_status_any_on():
    assert screen_sound_status([]) == "none"
    assert screen_sound_status([False, True]) == "on"
    assert screen_sound_status([False]) == "off"


def _pending_rejoin(admin_client, adm, old, new):
    """`old` plays as «А», `new` asks to enter the same team and waits for the host."""
    recv_until(old, "need_join")
    old.send_json({"type": "join", "name": "А"})
    recv_until(old, "joined")
    recv_until(new, "need_join")
    new.send_json({"type": "join", "name": "а"})
    # the team's own spelling, so the waiting phone names the team as everyone sees it
    assert recv_until(new, "pending")["team_name"] == "А"
    return wait_view(adm, lambda v: v["state"]["rejoin_requests"])


def test_cancel_join_drops_the_hosts_request(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/admin") as adm, admin_client.websocket_connect(
        "/ws/team"
    ) as old, admin_client.websocket_connect("/ws/team") as new:
        _pending_rejoin(admin_client, adm, old, new)
        new.send_json({"type": "cancel_join"})
        assert recv_until(new, "need_join")
        wait_view(adm, lambda v: v["state"]["rejoin_requests"] == [])
        new.send_json({"type": "join", "name": "Б"})
        assert recv_until(new, "joined")["token"]
        v = wait_view(adm, lambda v: len(v["state"]["teams"]) == 2)
        assert v["state"]["rejoin_requests"] == []


def test_join_with_another_name_while_pending_drops_the_old_request(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/admin") as adm, admin_client.websocket_connect(
        "/ws/team"
    ) as old, admin_client.websocket_connect("/ws/team") as new:
        _pending_rejoin(admin_client, adm, old, new)
        new.send_json({"type": "join", "name": "Б"})
        assert recv_until(new, "joined")["token"]
        v = wait_view(adm, lambda v: len(v["state"]["teams"]) == 2)
        assert v["state"]["rejoin_requests"] == []


def test_cancel_join_after_approval_keeps_the_team(admin_client):
    """The host let the phone in just before it cancelled: the phone stays in the team."""
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/admin") as adm, admin_client.websocket_connect(
        "/ws/team"
    ) as old, admin_client.websocket_connect("/ws/team") as new:
        v = _pending_rejoin(admin_client, adm, old, new)
        adm.send_json({"type": "approve_rejoin", "request_id": v["state"]["rejoin_requests"][0]["id"]})
        token = recv_until(new, "joined")["token"]
        new.send_json({"type": "cancel_join"})
        new.send_json({"type": "nope"})  # its error is the first reply: cancel_join sent nothing back
        assert next(m for m in iter(new.receive_json, None) if m["type"] != "state")["type"] == "error"
    with admin_client.websocket_connect(f"/ws/team?token={token}") as t:
        assert recv_until(t, "state")["view"]["team"]["name"] == "А"


def test_need_join_carries_quiz_title_and_name_limit_only(admin_client):
    qid = build_quiz(admin_client)
    admin_client.post("/api/game/start", json={"quiz_id": qid})
    with admin_client.websocket_connect("/ws/team") as t:
        m = recv_until(t, "need_join")
        assert m["quiz_title"] == "Q"
        assert m["name_max"] == TEAM_NAME_MAX
        # an unjoined phone learns nothing else about the game
        assert set(m) == {"type", "theme", "quiz_title", "name_max"}
