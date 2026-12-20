# Подсказки по стадиям в своей игре: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** у обычного вопроса своей игры до 3 стадий со своей картинкой (или аудио) и ценой; ведущий переключает их кнопкой «Следующая подсказка».

**Architecture:** JSON-столбец `stages` у вопроса хранит стадии 2–3, первая стадия это сам вопрос. В `JeopardyState` номер текущей стадии `stage`. Новая команда ведущего `next_stage` раскрывает стадию как новый вопрос и проходит через стек отмены. Цена, медиа и подпись берутся по текущей стадии.

**Tech Stack:** FastAPI, SQLModel, pydantic, pytest; React, TypeScript, Mantine 8, Motion, node:test.

**Spec:** `docs/superpowers/specs/2026-12-20-jeopardy-stages-design.md`

## Global Constraints

- Не больше 3 стадий: у вопроса не больше 2 записей в `stages`.
- У секрета стадий нет: в игре они игнорируются, в редакторе блок скрыт.
- Ячейка табло, её столбец и подпись в сетке берутся по стоимости первой стадии (`question.value`), табло не меняется.
- На новой стадии выбывшие, нажатия и блокировки обнуляются, кнопки снова у всех после раскрытия (`REVEAL_SECONDS`), режим кнопок по настройке тура.
- ✓ и минус за ✗ по цене текущей стадии.
- Ошиблись все на не последней стадии: вопрос ждёт ведущего. На последней стадии ответ показывается сам.
- Печать по буквам только на первой стадии.
- «Следующая подсказка» только мышью (`keys: []`), подпись в стеке отмены «подсказка N · <тема>».
- Подпись вопроса со стадиями: «Кино · 200 · подсказка 2 из 3», у вопроса без стадий как сейчас «Кино · 300».
- Ответ не уходит на экран и телефоны до показа, правило прежнее.
- В `/play` и `/screen` Mantine не импортировать, в `/play` Motion не импортировать. Чистые модули под node:test импортируют значения с расширением `.ts`.
- План выполняется после плана бонуса (`2026-12-20-free-bonus.md`): ключ `"question"` в `_add_missing_columns` уже есть, сюда добавляется столбец. Ветка `feat/jeopardy-stages` от `main`. Не трогать чужие незакоммиченные файлы в корне.

## Review Focus

- ⌘Z после «Следующая подсказка» возвращает прошлую стадию с её ценой и выбывшими (тест в Task 2).
- Ошиблись все на не последней стадии: нажатия игнорируются, ответ сам не показывается, следующая стадия открывает кнопки всем (тест в Task 2).
- Ведущий удалил единственную команду, которая ещё могла ответить на стадии: вопрос ждёт ведущего, а не закрывается (тест в Task 2).
- Вопрос со стадиями сделали секретом: стадии в игре не работают (тест в Task 2).
- Игра, сохранённая до выкатки, и старая БД без столбца `stages` поднимаются (тесты в Task 1 и Task 2).

---

### Task 1: Стадии в БД, данных квиза и API

**Files:**
- Modify: `backend/app/models.py` (`Question`)
- Modify: `backend/app/db.py` (`_add_missing_columns`, ключ `"question"`)
- Modify: `backend/app/quizdata.py` (новый `StageData`, `QuestionData`, `_question_data`)
- Modify: `backend/app/api/quizzes.py` (`StageIn`, `QuestionUpdate`, `update_question`, `copy_quiz`)
- Test: `backend/tests/test_quizzes_api.py`

**Interfaces:**
- Produces:
  - `Question.stages: list[dict]` (JSON, по умолчанию `[]`), элемент `{"media_filename": str | None, "media_kind": "image" | "audio" | None, "value": int}`;
  - `quizdata.StageData(BaseModel)`: `media: MediaRef | None = None`, `value: int = 0`;
  - `QuestionData.stages: list[StageData] = []` и методы `stage_count() -> int` (1 у секрета, иначе `1 + len(stages)`), `value_at(stage: int) -> int`, `media_at(stage: int) -> MediaRef | None` (стадия 0 это `value` и `media` вопроса);
  - PATCH `/api/questions/{id}` принимает `stages: list[StageIn] | None` (`max_length=2`), список сохраняется целиком; `null` пропускается.

- [ ] **Step 1: Write the failing tests**

```python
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
    p = admin_client.patch(url, json={"stages": [{**img, "value": 50}, {"value": 25}]}).json()
    stages = p["quiz"]["rounds"][0]["categories"][0]["questions"][0]["stages"]
    assert [s["value"] for s in stages] == [50, 25]
    assert stages[0]["media"]["kind"] == "image" and stages[1]["media"] is None
    copy = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]
    assert [s["value"] for s in copy["rounds"][0]["categories"][0]["questions"][0]["stages"]] == [50, 25]


def test_stages_rejected_in_free_round(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Ввод", "kind": "free"}).json()["quiz"]["rounds"][0]
    q = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert admin_client.patch(f"/api/questions/{q['id']}", json={"stages": [{"value": 1}]}).status_code == 422


def test_old_db_gets_stages_column(tmp_path):
    # as test_old_db_gets_bonus_columns: an old `question` table without `stages`, init_db adds it as '[]'
    ...
    assert json.loads(con.execute("SELECT stages FROM question").fetchone()[0]) == []
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_quizzes_api.py -k stages -v`
Expected: FAIL

- [ ] **Step 3: Implement**

Столбец `("stages", "JSON NOT NULL DEFAULT '[]'")`. `StageIn(BaseModel)`: `media_filename: str | None = None`, `media_kind: Literal["image", "audio"] | None = None`, `value: int = 0`. В `update_question` стадии без файла хранятся с `media_filename` и `media_kind` равными `None`; файл без типа даёт 422 «Не указан тип медиа»; стадии у вопроса тура `free` дают 422 «Подсказки бывают только в своей игре». В `copy_quiz` список копируется, как `options`: `data["stages"] = [dict(s) for s in q.stages or []]`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest -q`
Expected: все PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/models.py backend/app/db.py backend/app/quizdata.py backend/app/api/quizzes.py backend/tests/test_quizzes_api.py
git commit -m "feat(jeopardy): hint stages of a question in the database and the editor API"
```

### Task 2: Стадии в игре

**Files:**
- Modify: `backend/app/game/state.py` (`JeopardyState`)
- Modify: `backend/app/game/commands.py` (`NextStage`, `AdminCommand`)
- Modify: `backend/app/game/engine.py` (`UNDOABLE`, `_undo_label`, `Game.audio_for`)
- Modify: `backend/app/game/jeopardy.py`
- Modify: `backend/app/game/freeinput.py` (вызов `audio_for`)
- Test: `backend/tests/test_jeopardy.py`

**Interfaces:**
- Consumes: `QuestionData.stage_count`, `value_at`, `media_at`, `StageData` (Task 1).
- Produces:
  - `JeopardyState.stage: int = 0`, открытие ячейки его обнуляет;
  - `commands.NextStage`, `type: Literal["next_stage"]`, в `UNDOABLE`;
  - `Game.audio_for(media: MediaRef | None) -> None` вместо `audio_for(question)`;
  - `jeopardy.current_media(game) -> MediaRef | None`: медиа текущей стадии открытого вопроса.

- [ ] **Step 1: Write the failing tests** (в `test_jeopardy.py`)

```python
IMG1 = media_ref("c" * 32 + ".png", "image")
IMG2 = media_ref("d" * 32 + ".png", "image")


def staged(minus=True, typewriter=False):
    """Two teams, «Кино»: q1 300 → 200 (IMG2) → 100 (AUDIO), q2 a secret with a stage. q1 is open and revealed."""
    clock = FakeClock()
    stages = [StageData(media=IMG2, value=200), StageData(media=AUDIO, value=100)]
    rnd = jeopardy_round(
        1,
        [("Кино", [q(1, value=300, media=IMG1, stages=stages), q(2, value=500, is_secret=True, stages=[StageData(value=50)])])],
        buzzer_mode="instant", minus_on_wrong=minus, typewriter=typewriter,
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
    assert g.state.undo_stack[-1]["label"] == "подсказка 2 · Кино"
    reveal(g, clock)
    g.apply_team(a, BuzzCmd())
    g.apply_admin(Judge(correct=True))
    assert g.state.undo_stack[-1]["label"] == "✓ А +200"
    assert round_score(g, a) == -300 + 200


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
```

`StageData` из `app.quizdata`, `JeopardyState` из `app.game.state`. Выбирающий в `staged()` это `a` (вошла первой), поэтому секрет уходит `b`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_jeopardy.py -v`
Expected: новые тесты FAIL (`NextStage` не определён)

- [ ] **Step 3: Implement**

`_next_stage(game, cmd)`: проверки строго в таком порядке: «Вопрос не открыт» (фаза не `question`), «Подсказок больше нет» (`j.stage + 1 >= question.stage_count()`), «Сначала оцените ответ» (кто-то отвечает). У секрета получатель отвечает с самого начала, и тест ждёт от него именно «больше нет». Иначе `j.stage += 1`, обнулить `excluded`, `buzzes`, `lockouts`, `bar_ends_at`, `buzz_pause_seq`, `typing_since`; `buttons = "closed"`, `starts_at = now + REVEAL_SECONDS`; `game.set_audio("stop")`.

Остальные правки в `jeopardy.py`:
- `_start_question`: печать только при `j.stage == 0`, звук `game.audio_for(current_media(game))`;
- `_after_wrong`: если ошиблись все, а `j.stage + 1 < question.stage_count()`, фаза остаётся `question`, `buttons = "closed"`, `bar_ends_at` и `typing_since` сбрасываются; у секрета и на последней стадии как сейчас. Продолжение печати после ✗ только при `j.stage == 0`;
- `_judge`: цена `question.value_at(j.stage)`;
- `_has_audio` принимает медиа, `_buzz` проверяет `current_media(game)`;
- `_set_secret_recipient`: `game.audio_for(question.media)`.

`_undo_label`: `NextStage` даёт `f"подсказка {j.stage + 2} · {category.name}"`, `Judge` считает цену через `value_at(j.stage)`. В `freeinput._open` вызов `game.audio_for(question.media)`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest -q`
Expected: все PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/game backend/tests/test_jeopardy.py
git commit -m "feat(jeopardy): next hint stage with its own price, media and fresh buttons"
```

### Task 3: Снимки ролей

**Files:**
- Modify: `backend/app/game/views.py` (`_jeopardy_label`, `_screen_jeopardy`, `team_view`, `_preload`)
- Test: `backend/tests/test_views.py`

**Interfaces:**
- Consumes: `JeopardyState.stage`, `QuestionData.stage_count/value_at/media_at` (Tasks 1–2).
- Produces: `_jeopardy_label(rnd, question, stage: int = 0) -> str`; `ScreenQuestion.title` и `TeamJeopardy.label` с подписью стадии; `ScreenQuestion.media` текущей стадии. Новых полей в снимках нет, пульт получает `stage` через `JeopardyState`.

- [ ] **Step 1: Write the failing test**

```python
def test_screen_and_phone_show_the_current_stage():
    clock = FakeClock()
    img2 = media_ref("d" * 32 + ".png", "image")
    question = q(1, value=300, media=IMG, stages=[StageData(media=img2, value=200), StageData(value=100)])
    g = new_game(make_quiz([jeopardy_round(1, [("Кино", [question])], buzzer_mode="instant")]), clock=clock)
    a = g.join("А").team_id
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    assert {IMG.url, img2.url} <= set(screen_view(g, "u").preload)
    g.apply_admin(OpenCell(question_id=1))
    reveal(g, clock)
    assert screen_view(g, "u").jeopardy.question.title == "Кино · 300 · подсказка 1 из 3"
    g.apply_admin(NextStage())
    sv = screen_view(g, "u")
    assert sv.jeopardy.question.title == "Кино · 200 · подсказка 2 из 3"
    assert sv.jeopardy.question.media.url == img2.url and sv.jeopardy.question.answer is None
    assert team_view(g, a).jeopardy.label == "Кино · 200 · подсказка 2 из 3"
```

Если в `test_screen_typing_view_only_for_live_typewriter_question` не хватает случая со стадиями, добавить: после `NextStage` у экрана `typing is None`.

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && uv run pytest tests/test_views.py -k stage -v`
Expected: FAIL

- [ ] **Step 3: Implement**

Подпись: `f"{cat} · {question.value_at(stage)}"`, и при `question.stage_count() > 1` хвост `f" · подсказка {stage + 1} из {question.stage_count()}"`. Экран берёт `media_at(j.stage)` (у секрета в фазе `secret` по-прежнему `None`), печать в снимке только при `j.stage == 0`. `_preload` добавляет медиа всех стадий вопросов тура.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest -q`
Expected: все PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/game/views.py backend/tests/test_views.py
git commit -m "feat(jeopardy): the screen and the phone label show the current hint stage"
```

### Task 4: Чистые функции фронта

**Files:**
- Modify: `frontend/src/lib/types.ts`
- Create: `frontend/src/lib/stages.ts`
- Modify: `frontend/src/admin/console/step.ts` (`jeopardyPlan`, `questionValue`)
- Modify: `frontend/src/admin/questionStatus.ts`
- Test: `frontend/tests/stages.test.ts`, `frontend/tests/step.test.ts`, `frontend/tests/questionStatus.test.ts`

**Interfaces:**
- Produces:
  - типы: `StageData { media: MediaRef | null; value: number }`, `QuestionData.stages: StageData[]`, `JeopardyState.stage: number`, в `AdminCommand` вариант `{ type: "next_stage" }`;
  - в `stages.ts`: `stageCount(q: Pick<QuestionData, "is_secret" | "stages">): number`, `stageValue(q: Pick<QuestionData, "value" | "stages">, stage: number): number`, `stageMedia(q: Pick<QuestionData, "media" | "stages">, stage: number): MediaRef | null`, `nextStageValue(q: Pick<QuestionData, "value" | "stages">): number` (половина цены последней стадии, `Math.floor`), `stageLabel(category: string, q: Pick<QuestionData, "value" | "stages" | "is_secret">, stage: number): string` в том же формате, что подпись сервера;
  - в `step.ts` кнопка `next_stage`: `key: \`next_stage:${jp.stage}\``, подпись `Следующая подсказка · ${цена следующей стадии}`, `keys: []`.

- [ ] **Step 1: Write the failing tests**

`stages.test.ts`:

```ts
const q = { value: 300, media: null, is_secret: false, stages: [{ media: null, value: 200 }, { media: null, value: 100 }] };
test("stage value, count and label", () => {
  assert.deepEqual([0, 1, 2].map((s) => stageValue(q, s)), [300, 200, 100]);
  assert.equal(stageCount(q), 3);
  assert.equal(stageCount({ ...q, is_secret: true }), 1);
  assert.equal(stageLabel("Кино", q, 1), "Кино · 200 · подсказка 2 из 3");
  assert.equal(stageLabel("Кино", { ...q, stages: [] }, 0), "Кино · 300");
});
test("next stage value is half of the last one", () => {
  assert.equal(nextStageValue({ value: 300, stages: [] }), 150);
  assert.equal(nextStageValue({ value: 300, stages: [{ media: null, value: 75 }] }), 37);
});
```

`step.test.ts`: в мок `round()` вопросам своей игры добавить `is_secret: false` и `stages: []`, в дефолты `jeopardy` в `view()` добавить `stage: 0`, а в `Opts` необязательное `stages`, которое кладётся вопросу с `id: 1`. Тесты:
- «judge shows the price of the current stage»: `jeopardy: { phase: "question", question_id: 1, answering_team_id: "a", stage: 1 }`, `stages: [{ media: null, value: 50 }]` → подпись ✓ равна `✓ Верно +50`;
- «next hint is a secondary button while waiting for a buzz»: `buttons: "open"`, `stage: 0`, одна стадия → в `secondary` есть ключ `next_stage:0` с `keys: []`;
- «next hint is the main button when everyone is out»: `buttons: "closed"`, `starts_at: null`, никто не отвечает, `stage: 0`, одна стадия → `main.button.key === "next_stage:0"`;
- «no next hint on the last stage»: `stage: 1`, одна стадия → ключа `next_stage` нет ни в главной кнопке, ни в `secondary`.

`questionStatus.test.ts`: обычный вопрос своей игры со стадией без медиа даёт «нет картинки в подсказке 2»; тот же вопрос с `is_secret: true` этой причины не даёт.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npm test`
Expected: новые тесты FAIL

- [ ] **Step 3: Implement**

В `jeopardyPlan` при открытом вопросе и `!answering_team_id`: если следующая стадия есть, кнопка `next_stage` стоит первой в `secondary` (перед «Показать ответ»), а при `buttons === "closed"` и `starts_at === null` становится главной (`tone: "main"`). Цена ✓/✗ через `stageValue`. `missingParts` дополнительно принимает `stages` и `is_secret`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npm test`
Expected: все PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib frontend/src/admin/console/step.ts frontend/src/admin/questionStatus.ts frontend/tests
git commit -m "feat(jeopardy): stage helpers, the next hint button and the editor status"
```

### Task 5: Интерфейс: редактор, пульт, экран

**Files:**
- Modify: `frontend/src/admin/QuestionForm.tsx`
- Modify: `frontend/src/admin/console/JeopardyQuestionView.tsx`
- Modify: `frontend/src/screen/views/QuestionView.tsx`

**Interfaces:**
- Consumes: `stages.ts` (Task 4).

- [ ] **Step 1: Редактор.** У обычного вопроса своей игры под блоком медиа блок «Подсказки» (`SectionLabel`): по строке на стадию с загрузкой файла (как у медиа вопроса), превью, `NumberInput` цены и «Убрать»; кнопка «+ подсказка», пока стадий меньше двух, новая стадия получает `nextStageValue(question)` и пустое медиа. Сохранение всего списка через `patch({ stages: [...] })` в форме `{ media_filename, media_kind, value }`. Раскладка из компонентов Mantine, без своих классов.

- [ ] **Step 2: Пульт.** `JeopardyQuestionView`: подпись `stageLabel(currentCat, current, j.stage)` (плюс « · секрет» у секрета), `MediaPreview` и `AudioControls` по `stageMedia(current, j.stage)`, печать только при `j.stage === 0`.

- [ ] **Step 3: Экран.** В `QuestionBody` картинка и значок аудио в `AnimatePresence` с ключом по `q.media.url`, чтобы новая стадия сменяла картинку анимацией из `variants` (`motion.ts`). На уже нарисованной сцене при перезагрузке анимации нет (`initial={false}`).

- [ ] **Step 4: Сборка и тесты**

Run: `cd frontend && npm run build && npm test`
Expected: сборка без ошибок типов, тесты PASS

- [ ] **Step 5: Ручная проверка** (бэк и `npm run dev`): вопрос с двумя подсказками, картинка и аудио. На экране картинка меняется, шапка «Кино · 200 · подсказка 2 из 3»; ошибившаяся на первой стадии команда снова жмёт на второй; когда ошиблись все, главная кнопка «Следующая подсказка · 100»; ⌘Z откатывает стадию; на табло ячейка с первой ценой.

- [ ] **Step 6: Commit**

```bash
git add frontend/src
git commit -m "feat(jeopardy): hint stages in the editor, the console and the screen"
```

### Task 6: Главный спек и выкатка

**Files:**
- Modify: `docs/superpowers/specs/2026-11-18-tquiz-design.md` (§5 «Вопрос своей игры», §7 «Обычный вопрос»)

- [ ] **Step 1:** В §5 добавить подсказки (до двух, своё медиа и цена, у секрета нет). В §7 абзац о стадиях: «Следующая подсказка», выбывание до конца стадии, ожидание ведущего, цена и минус по текущей стадии, подпись в стеке отмены. Сослаться на `2026-12-20-jeopardy-stages-design.md`. Без длинных тире.

- [ ] **Step 2:** `cd backend && uv run pytest -q` и `cd frontend && npm test && npm run build`, всё зелёное.

- [ ] **Step 3: Commit, merge, push**

```bash
git add docs/superpowers/specs/2026-11-18-tquiz-design.md
git commit -m "docs: hint stages in the main spec"
git checkout main && git merge --no-ff feat/jeopardy-stages && git push
```
