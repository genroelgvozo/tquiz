# Музыка после «не зачёл» и ответ после каждого вопроса: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** в своей игре трек вопроса сам продолжается после «не зачёл»; у тура «Свободный ввод» появляется галка «Ответ сразу после вопроса», с которой ответ показывается на экране после каждого вопроса, а общего разбора нет.

**Architecture:**
- Музыка: новое действие звука `resume`. Принятое нажатие запоминает номер (`seq`) паузы, которую само отправило (`JeopardyState.buzz_pause_seq`); `_after_wrong` шлёт `resume`, только если номер не изменился. Экран применяет `resume`, только если трек стоит на паузе и не доиграл; эта логика выносится в чистый модуль `src/screen/audioCommand.ts`.
- Ответ после вопроса: поле `Round.answer_each`. Ответ в фазе вопроса показывает новая команда `show_answer`: она добавляет вопрос в уже существующий `FreeState.revealed`. Экран берёт ответ из `revealed`, приём ответов закрывается по `revealed`. Фаза разбора в таком туре не используется.
- Пульт: решения в чистых функциях `columnPlan`, `menuItems`, `roundProgress` (`step.ts`) и `freeNavConfirm` (`freeNav.ts`). Компоненты пульта и экрана не меняются: главная кнопка рисуется по плану, а экран уже показывает `question.answer` и `highlight_option`, когда они пришли.

**Tech Stack:** Python 3, FastAPI, Pydantic, SQLModel/SQLite, pytest; React 18, TypeScript, Mantine 8 (только админка), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-16-music-resume-and-answer-each-design.md` (основной дизайн игры: `docs/superpowers/specs/2026-11-18-tquiz-design.md`).

## Global Constraints

- Интерфейс и документация на русском, код и идентификаторы на английском.
- Скрытые данные: правильный ответ и `correct_option` никогда не уходят на `/play`; на `/screen` только после показа. Покрыто тестами `test_views.py`.
- Решения пульта только в чистых функциях `step.ts` и `freeNav.ts`. «Показать ответ» нажимается только мышью (`keys: []`).
- Чистые модули под `node:test` импортируют значения с расширением (`./check.ts`), типы через `import type` без расширения.
- В `/screen` нет Mantine. В админке никаких `window.confirm/prompt/alert`.
- Тексты интерфейса: «Ответ сразу после вопроса», «Показать ответ», «Следующий вопрос →», «След. тур →», «Завершить игру».
- Проверки: `cd backend && uv run pytest`; `cd frontend && npm test && npm run build`.
- Ветка `answer-each` от `main`. Коммит в конце каждой задачи, сообщение на английском в стиле репозитория (`feat(jeopardy): …`), последней строкой `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Незакоммиченную правку `.gitignore` (пустая строка в конце, не наша) не трогать и не коммитить.
- В конце ветка сливается в `main` и пушится без PR (так велит `CLAUDE.md`). После пуша прод не проверять.

## Review Focus

- **Ведущий стрелкой вернулся к вопросу, ответ которого уже показан:** ответ остаётся на экране, таймер «Время вышло» и не запускается, телефоны не могут поменять ответ. Тест `test_back_to_revealed_question_stays_closed` в задаче 3.
- **Таймер кончился сам, ведущий сразу жмёт «Показать ответ»:** ответ, пришедший в оставшуюся секунду запаса, отклоняется. Тест `test_show_answer_closes_input_within_grace` в задаче 3.
- **Телефон перезагрузили после показа ответа:** поле закрыто, правильного ответа в снимке нет. Тест `test_answer_each_never_reaches_teams` в задаче 3.
- **Трек доиграл до конца раньше, чем команда нажала кнопку:** после «не зачёл» он не начинается заново. Тест `resume does nothing for an ended track` в задаче 1.
- **Ведущий удалил команду, которая сейчас отвечает на музыкальный вопрос:** кнопки открываются остальным, и трек продолжается. Тест `test_deleting_answering_team_resumes_track` в задаче 1.

---

### Task 1: Своя игра: трек продолжается после «не зачёл»

**Files:**
- Modify: `backend/app/game/state.py` (`AudioAction`, `JeopardyState`)
- Modify: `backend/app/game/jeopardy.py` (`_buzz`, `_after_wrong`, `_open_cell`)
- Test: `backend/tests/test_jeopardy.py`
- Create: `frontend/src/screen/audioCommand.ts`
- Modify: `frontend/src/screen/useScreenAudio.ts` (функция `apply` и `isBlocked` переезжают в `audioCommand.ts`)
- Modify: `frontend/src/screen/useBackgroundMusic.ts:4` (импорт `isBlocked` из `./audioCommand`)
- Modify: `frontend/src/lib/types.ts:91` (`AudioAction`)
- Test: `frontend/tests/audioCommand.test.ts`

**Interfaces:**
- Produces: `AudioAction = Literal["play", "pause", "restart", "stop", "resume"]` (Python и TS); `JeopardyState.buzz_pause_seq: int | None = None`; `applyAudioCommand(player: AudioPlayer, action: AudioAction, onBlocked: () => void): void` и `isBlocked(e: unknown): boolean` в `src/screen/audioCommand.ts`, где `type AudioPlayer = Pick<HTMLAudioElement, "paused" | "ended" | "currentTime" | "play" | "pause">`.

- [ ] **Step 1: Создать ветку и закоммитить спеку**

```bash
git switch -c answer-each
git add docs/superpowers/specs/2026-12-16-music-resume-and-answer-each-design.md docs/superpowers/plans/2026-12-20-music-resume-and-answer-each.md
git commit -m "docs: spec and plan for music resume and answer after each question"
```

- [ ] **Step 2: Написать падающие тесты** в `backend/tests/test_jeopardy.py` (вопрос 3 с `AUDIO`, режим `instant`, `setup()` уже есть)

```python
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


def test_second_buzz_pauses_again_and_last_wrong_keeps_pause():
    g, _, (a, b) = _buzz_on_audio(teams=("А", "Б"))
    g.apply_admin(Judge(correct=False))
    g.apply_team(b, BuzzCmd())
    assert g.state.audio.action == "pause"
    seq = g.state.audio.seq
    g.apply_admin(Judge(correct=False))  # everyone is out: the answer is shown
    assert g.state.jeopardy.phase == "answer"
    assert (g.state.audio.action, g.state.audio.seq) == ("pause", seq)


def test_correct_answer_keeps_pause():
    g, _, _ = _buzz_on_audio()
    seq = g.state.audio.seq
    g.apply_admin(Judge(correct=True))
    assert (g.state.audio.action, g.state.audio.seq) == ("pause", seq)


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
```

- [ ] **Step 3: Запустить, убедиться, что падают**

Run: `cd backend && uv run pytest tests/test_jeopardy.py -q`
Expected: FAIL в `test_wrong_answer_resumes_track_paused_by_buzz` и `test_deleting_answering_team_resumes_track` (действие остаётся `pause`), в `test_host_pause_before_buzz_stays_after_wrong` (нажатие шлёт вторую паузу). Остальные новые могут пройти уже сейчас.

- [ ] **Step 4: Реализовать на сервере**

- `state.py`: `"resume"` в `AudioAction`; в `JeopardyState` поле `buzz_pause_seq: int | None = None` с комментарием: номер паузы, которую отправило принятое нажатие; ✗ продолжает трек, только если с тех пор звук никто не трогал.
- `_buzz`, ветка `open`: пауза шлётся, только если у вопроса есть аудио и `game.state.audio.action != "pause"`; тогда `j.buzz_pause_seq = game.state.audio.seq`, иначе `None`.
- `_after_wrong`: в начале забрать `buzz_pause_seq` и обнулить его. В ветке, где кнопки снова открываются, `game.set_audio("resume")`, если забранный номер не `None` и равен `game.state.audio.seq`. В ветке «все выбыли / секрет» звук не трогать.
- `_open_cell`: `j.buzz_pause_seq = None` рядом с остальными сбросами.
- `AudioControl.action` (команда ведущего) не меняется: `resume` шлёт только сервер.

- [ ] **Step 5: Запустить тесты бэка**

Run: `cd backend && uv run pytest -q`
Expected: PASS, все тесты.

- [ ] **Step 6: Написать падающий тест экрана** `frontend/tests/audioCommand.test.ts`

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAudioCommand } from "../src/screen/audioCommand.ts";

function fakePlayer(state: { paused: boolean; ended: boolean; currentTime: number }) {
  const p = {
    ...state,
    plays: 0,
    play() {
      p.plays++;
      p.paused = false;
      return Promise.resolve();
    },
    pause() {
      p.paused = true;
    },
  };
  return p;
}

test("resume continues a track paused in the middle", () => {
  const p = fakePlayer({ paused: true, ended: false, currentTime: 12 });
  applyAudioCommand(p, "resume", () => {});
  assert.equal(p.plays, 1);
  assert.equal(p.currentTime, 12);
});

test("resume does nothing for an ended track", () => {
  const p = fakePlayer({ paused: true, ended: true, currentTime: 30 });
  applyAudioCommand(p, "resume", () => {});
  assert.equal(p.plays, 0);
});

test("resume does nothing for a playing track", () => {
  const p = fakePlayer({ paused: false, ended: false, currentTime: 5 });
  applyAudioCommand(p, "resume", () => {});
  assert.equal(p.plays, 0);
});

test("restart plays from the start, stop pauses and rewinds", () => {
  const p = fakePlayer({ paused: true, ended: false, currentTime: 9 });
  applyAudioCommand(p, "restart", () => {});
  assert.equal(p.plays, 1);
  assert.equal(p.currentTime, 0);
  p.currentTime = 4;
  applyAudioCommand(p, "stop", () => {});
  assert.equal(p.paused, true);
  assert.equal(p.currentTime, 0);
});
```

- [ ] **Step 7: Запустить, убедиться, что падает**

Run: `cd frontend && node --experimental-strip-types --test tests/audioCommand.test.ts`
Expected: FAIL, модуль `audioCommand.ts` не найден.

- [ ] **Step 8: Реализовать на экране**

- `src/lib/types.ts`: `"resume"` в `AudioAction`.
- `src/screen/audioCommand.ts`: `isBlocked` (переносится из `useScreenAudio.ts` как есть) и `applyAudioCommand` (бывшая `apply` из `useScreenAudio.ts`) плюс ветка `resume`: `play()`, только если `player.paused && !player.ended`. Модуль импортирует только типы. Комментарий: `resume` продолжает трек с места паузы и не перезапускает доигравший.
- `useScreenAudio.ts` и `useBackgroundMusic.ts` импортируют `isBlocked`/`applyAudioCommand` из `./audioCommand`. Строку `if (first && action !== "play") return;` не менять: после перезагрузки экрана `resume` ничего не делает, позиция трека всё равно потеряна.

- [ ] **Step 9: Запустить тесты и сборку фронта**

Run: `cd frontend && npm test && npm run build`
Expected: все тесты PASS, сборка без ошибок типов.

- [ ] **Step 10: Commit**

```bash
git add backend/app/game/state.py backend/app/game/jeopardy.py backend/tests/test_jeopardy.py \
  frontend/src/screen/audioCommand.ts frontend/src/screen/useScreenAudio.ts frontend/src/screen/useBackgroundMusic.ts \
  frontend/src/lib/types.ts frontend/tests/audioCommand.test.ts
git commit -m "feat(jeopardy): the question track resumes after a wrong answer"
```

---

### Task 2: Галка «Ответ сразу после вопроса» в настройках тура

**Files:**
- Modify: `backend/app/models.py` (`Round`, блок free-input settings)
- Modify: `backend/app/db.py:36-43` (`wanted["round"]`)
- Modify: `backend/app/quizdata.py` (`RoundData`, `load_quiz_data`)
- Modify: `backend/app/api/quizzes.py:42-55` (`RoundUpdate`)
- Test: `backend/tests/test_quizzes_api.py`
- Modify: `frontend/src/lib/types.ts` (`RoundData`)
- Modify: `frontend/src/admin/RoundSettings.tsx:128-132` (после галки «Ставки»)

**Interfaces:**
- Produces: `Round.answer_each: bool = False`, `RoundData.answer_each: bool = False` (Python), `RoundData.answer_each: boolean` (TS), `RoundUpdate.answer_each: bool | None = None`.

- [ ] **Step 1: Написать падающие тесты** в `backend/tests/test_quizzes_api.py`

```python
def test_patch_round_answer_each_and_copy(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]
    assert rnd["answer_each"] is False
    rnd = admin_client.patch(f"/api/rounds/{rnd['id']}", json={"answer_each": True}).json()["quiz"]["rounds"][0]
    assert rnd["answer_each"] is True
    copy = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]
    assert copy["rounds"][0]["answer_each"] is True
```

В `test_old_db_gets_appearance_columns`: добавить `"answer_each"` в перечень проверяемых колонок `round` и `assert con.execute("SELECT answer_each FROM round").fetchone() == (0,)`.

- [ ] **Step 2: Запустить, убедиться, что падают**

Run: `cd backend && uv run pytest tests/test_quizzes_api.py -q`
Expected: FAIL, `KeyError: 'answer_each'` и нет колонки в старой базе.

- [ ] **Step 3: Реализовать**

- `models.Round`: `answer_each: bool = False` в блоке free-input settings.
- `db._add_missing_columns`: `("answer_each", "BOOLEAN NOT NULL DEFAULT 0")` в `round`.
- `quizdata.RoundData`: `answer_each: bool = False`; `load_quiz_data` передаёт `answer_each=r.answer_each`.
- `RoundUpdate`: `answer_each: bool | None = None`. Копирование квиза идёт через `model_dump`, отдельно править не нужно.
- `types.ts`, `RoundData`: `answer_each: boolean`.
- `RoundSettings.tsx`, ветка свободного ввода, после «Ставки»: `Checkbox` с `label="Ответ сразу после вопроса"`, `description="Ответ показывают на экране после каждого вопроса, общего разбора в конце тура нет"`, `checked={round.answer_each}`, `onChange` → `patch({ answer_each: e.currentTarget.checked })`.

- [ ] **Step 4: Запустить проверки**

Run: `cd backend && uv run pytest -q` и `cd frontend && npm test && npm run build`
Expected: всё PASS, сборка без ошибок.

- [ ] **Step 5: Commit**

```bash
git add backend/app/models.py backend/app/db.py backend/app/quizdata.py backend/app/api/quizzes.py \
  backend/tests/test_quizzes_api.py frontend/src/lib/types.ts frontend/src/admin/RoundSettings.tsx
git commit -m "feat(editor): free round option to show the answer after each question"
```

---

### Task 3: Показ ответа в туре с галкой: движок и снимки

**Files:**
- Modify: `backend/app/game/commands.py` (новая команда, `AdminCommand`)
- Modify: `backend/app/game/freeinput.py` (`accepts_answers`, `_open`, `_start_review`, новый `_show_answer`, `HANDLERS`)
- Modify: `backend/app/game/views.py:353-373` (`_screen_free`)
- Test: `backend/tests/test_freeinput.py`, `backend/tests/test_views.py`
- Modify: `frontend/src/lib/types.ts` (`AdminCommand`)

**Interfaces:**
- Consumes: `RoundData.answer_each` (задача 2).
- Produces: команда `ShowAnswer` с `type: Literal["show_answer"]` без полей; в TS `{ type: "show_answer" }` в `AdminCommand`. В фазе вопроса тура с галкой «ответ показан» значит `question.id in free.revealed`.

- [ ] **Step 1: Написать падающие тесты движка** в `backend/tests/test_freeinput.py`

`setup()` получает параметр `answer_each=False` и передаёт его в `free_round`. Вопросы по умолчанию: `q(1)` текстовый, `q(2)` с вариантами; таймер 60 + 15 секунд.

```python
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
```

- [ ] **Step 2: Запустить, убедиться, что падают**

Run: `cd backend && uv run pytest tests/test_freeinput.py -q`
Expected: FAIL, `NameError: ShowAnswer` (и `TypeError` из `setup`).

- [ ] **Step 3: Реализовать движок**

- `commands.py`: `class ShowAnswer(_Cmd)` с `type: Literal["show_answer"] = "show_answer"` в блоке free input; добавить в `AdminCommand`.
- `freeinput._show_answer(game, cmd: ShowAnswer) -> None`, проверки по порядку: фаза не `question` → `GameError("Идёт разбор")`; у тура нет `answer_each` → `GameError("В этом туре ответы показывают на разборе")`; таймер не `finished` → `GameError("Сначала завершите таймер")`; вопрос уже в `revealed` → `GameError("Ответ уже показан")`. Затем добавить id текущего вопроса в `free.revealed`. Зарегистрировать в `HANDLERS`.
- `accepts_answers`: в фазе вопроса, если id текущего вопроса в `free.revealed`, вернуть `False` раньше проверки таймера и запаса.
- `_open`: после `free.timer = _timer_for(...)`, если `rnd.answer_each` и `question.id in free.revealed`, поставить `free.timer.status = "finished"` (`deadline` остаётся `None`). Аудио вопроса и `new_music_context` как раньше.
- `_start_review`: если `game.current_round().answer_each` → `GameError("В этом туре ответы показывают после каждого вопроса")`.

- [ ] **Step 4: Написать падающие тесты снимков** в `backend/tests/test_views.py`

Отдельная игра: в `scripted_states` тур не добавлять, на её числе туров держится `test_open_round_points_never_reach_screen_or_team`. Цикл шагов из `scripted_states` (`yield g, None`, затем `wait`/`team`/команда ведущего и `yield g, s`) вынести в генератор `_play(g, clock, steps)`; `scripted_states` и `answer_each_states` заканчиваются на `yield from _play(g, clock, steps)`.

```python
def answer_each_states():
    """A free round with the answer after each question; yields (game, last_step) after every step."""
    clock = FakeClock()
    quiz = make_quiz(
        [
            free_round(
                1,
                [q(5, answer=SECRET_ANS, options=["x", "y"], correct_option=1, media=IMG), q(6, answer=SECRET_ANS)],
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
```

Шаг `("wait", 200)` проматывает часы за конец таймера второго вопроса и вызывает `g.tick()`.

- [ ] **Step 5: Запустить, убедиться, что падают**

Run: `cd backend && uv run pytest tests/test_views.py -q`
Expected: FAIL в `test_answer_each_screen_answer_only_after_show`: после `ShowAnswer` ответа в снимке экрана нет.

- [ ] **Step 6: Реализовать снимок экрана**

`_screen_free`: в фазе вопроса ответ и `highlight_option` показываются, если `current.id in free.revealed` (в фазе вопроса туда попадает только `show_answer`); в разборе как раньше по `free.answer_shown`. `team_view` не меняется.

`types.ts`: `| { type: "show_answer" }` в `AdminCommand`.

- [ ] **Step 7: Запустить проверки**

Run: `cd backend && uv run pytest -q` и `cd frontend && npm run build`
Expected: всё PASS, сборка без ошибок.

- [ ] **Step 8: Commit**

```bash
git add backend/app/game/commands.py backend/app/game/freeinput.py backend/app/game/views.py \
  backend/tests/test_freeinput.py backend/tests/test_views.py frontend/src/lib/types.ts
git commit -m "feat(free): show the answer right after each question when the round asks for it"
```

---

### Task 4: Пульт: главная кнопка, меню и подтверждения тура с галкой

**Files:**
- Modify: `frontend/src/admin/console/step.ts` (`roundProgress`, `freePlan`, `menuItems`)
- Modify: `frontend/src/admin/console/freeNav.ts`
- Test: `frontend/tests/step.test.ts`, `frontend/tests/freeNav.test.ts`

**Interfaces:**
- Consumes: `RoundData.answer_each` (задача 2), `{ type: "show_answer" }` (задача 3), `FreeState.revealed`.

- [ ] **Step 1: Обновить фикстуры и написать падающие тесты**

`step.test.ts`: в `Opts.free` два новых поля, `answerEach?: boolean` и `revealed?: number[]`. `view()` ставит `answer_each: f?.answerEach ?? false` каждому свободному туру и `revealed: f.revealed ?? []` в `free`. У свободного тура с индексом 1 вопросы `11, 12, 13`, с индексом 2 `21, 22, 23`.

```ts
test("answer each: show answer after the timer, then next question, then next round", () => {
  const ae = (free: Opts["free"], round_index = 1, kinds?: RoundKind[]) => fView({ answerEach: true, ...free }, round_index, kinds);
  assert.deepEqual(main(ae({ index: 0, timer: "idle" })), { kind: "button", button: btn("timer_start", "▶ Запустить таймер", send({ type: "timer_start" }), ["space"]) });
  assert.deepEqual(main(ae({ index: 0, timer: "finished" })), {
    kind: "button",
    button: btn("show_answer", "Показать ответ", send({ type: "show_answer" }), []),
  });
  assert.deepEqual(main(ae({ index: 0, timer: "finished", revealed: [11] })), {
    kind: "button",
    button: btn("free_goto:1", "Следующий вопрос →", { type: "free_goto", index: 1 }, ["space"]),
  });
  assert.deepEqual(main(ae({ index: 2, timer: "finished", revealed: [13] })), stepSlot("next_round", "След. тур →"));
  assert.deepEqual(main(ae({ index: 2, timer: "finished", revealed: [23] }, 2, ["jeopardy", "jeopardy", "free"])), stepSlot("finish_game", "Завершить игру"));
});

test("answer each: unfinished until every answer is shown and checked", () => {
  const ae = (free: Opts["free"]) => fView({ answerEach: true, index: 2, timer: "finished", ...free });
  assert.equal(roundProgress(ae({ revealed: [11, 12] })).unfinished, true);
  assert.equal(roundProgress(ae({ revealed: [11, 12, 13] })).unfinished, false);
  assert.equal(roundProgress(ae({ revealed: [11, 12, 13], unchecked: 1 })).unfinished, true);
  assert.deepEqual(stepConfirm(ae({ revealed: [11, 12, 13] }), "next_round"), { title: "Перейти к следующему туру?", confirmLabel: "Перейти" });
});

test("answer each: menu has the plain next round, no review", () => {
  const next = { action: "next_round", label: "След. тур →" };
  const finish = { action: "finish_game", label: "Завершить игру" };
  assert.deepEqual(menuItems(fView({ answerEach: true, index: 0 })), [next, finish]);
  assert.deepEqual(menuItems(fView({ answerEach: true, index: 2, timer: "finished", revealed: [13] })), [finish]);
});
```

`freeNav.test.ts`: `view(index, status, opened, revealed: number[] = [])` кладёт `revealed` в `free`.

```ts
test("question with the answer shown: nothing restarts, no confirm", () => {
  assert.equal(freeNavConfirm(view(2, "finished", [31, 32, 33], [32]), 1), null);
});

test("answer shown but the timer runs: only the running reason", () => {
  assert.equal(freeNavConfirm(view(2, "running", [31, 32, 33], [32]), 1)?.message, RUNNING);
});
```

- [ ] **Step 2: Запустить, убедиться, что падают**

Run: `cd frontend && npm test`
Expected: FAIL в трёх новых тестах `step.test.ts` и в обоих новых тестах `freeNav.test.ts`; старые проходят.

- [ ] **Step 3: Реализовать**

- `step.ts`, хелпер `answerEach(view): boolean` (`currentRound(view)?.answer_each === true`).
- `roundProgress`: для тура с галкой `unfinished = unchecked > 0 || есть вопрос тура не из free.revealed`; без галки как раньше. Обновить комментарий над функцией.
- `freePlan`, фаза вопроса, таймер `finished`, тур с галкой: текущий вопрос не в `revealed` → `sendBtn("show_answer", "Показать ответ", { type: "show_answer" }, [], "main")`; показан и вопрос не последний → прежний `free_goto` на следующий; показан и вопрос последний → `nextOrFinish(view)`. Без галки как раньше.
- `menuItems`: пункты «Начать разбор» и «След. тур без разбора» только для тура без галки; тур с галкой попадает в общую ветку с «След. тур →».
- `freeNav.ts`: причина «Вопрос N уже был…» только если вопрос открывали и его ответ не показан (`!free.revealed.includes(question.id)`). Обновить комментарий над функцией.

- [ ] **Step 4: Запустить проверки**

Run: `cd frontend && npm test && npm run build`
Expected: все тесты PASS, сборка без ошибок.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/admin/console/step.ts frontend/src/admin/console/freeNav.ts frontend/tests/step.test.ts frontend/tests/freeNav.test.ts
git commit -m "feat(admin): console flow for rounds with the answer after each question"
```

---

### Task 5: Документация, ручной прогон, выкатка

**Files:**
- Modify: `docs/superpowers/specs/2026-11-18-tquiz-design.md` (настройки тура «Свободный ввод»; раздел 7, обычный вопрос, пункт 6; раздел 8; пункт 9 про горячие клавиши)

- [ ] **Step 1: Обновить основной дизайн**

- «Настройки тура «Свободный ввод»»: пункт про галку «Ответ сразу после вопроса» со ссылкой на `2026-12-16-music-resume-and-answer-each-design.md`.
- Раздел 7, пункт 6 (✗): кнопки открываются у остальных, и трек вопроса продолжается с места паузы, если ведущий не трогал звук и трек не доиграл.
- Раздел 8: короткий абзац «Ответ сразу после вопроса» (показ после таймера по кнопке, закрытие приёма, возврат к показанному вопросу, нет разбора) со ссылкой на спеку.
- Пункт 9: «Показать ответ» только мышью и в туре с галкой.

- [ ] **Step 2: Полные проверки**

Run: `cd backend && uv run pytest -q` и `cd frontend && npm test && npm run build`
Expected: всё PASS.

- [ ] **Step 3: Ручной прогон** (скилл `run`; бэк на свободном порту, `ADMIN_PASSWORD=dev SECRET_KEY=dev-secret`)

Квиз: своя игра с аудиовопросом и свободный ввод с галкой из двух вопросов. Пройти:
- своя игра: нажатие ставит трек на паузу, «не зачёл» продолжает его с того же места;
- свободный ввод: после «Завершить» на пульте «Показать ответ», ответ появляется на экране под вопросом, верный вариант подсвечен; на телефоне ответа нет, поле закрыто;
- ← к показанному вопросу без подтверждения: ответ на месте, таймер не запускается;
- после последнего вопроса главная кнопка «След. тур →» или «Завершить игру», в меню «⋯» нет «Начать разбор».

- [ ] **Step 4: Commit документации**

```bash
git add docs/superpowers/specs/2026-11-18-tquiz-design.md
git commit -m "docs: music resume and the answer after each question in the main spec"
```

- [ ] **Step 5: Слить в `main` и запушить**

```bash
git switch main
git merge --ff-only answer-each
git push origin main
git branch -d answer-each
```

Пуш запускает автовыкатку. Прод после пуша не проверять.
