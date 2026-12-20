# Бонус в вопросе свободного ввода: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** у вопроса свободного ввода появляется бонус с отдельной отметкой ведущего; у вопросов с вариантами на телефоне есть поле доп. ответа.

**Architecture:** два новых поля вопроса (`bonus`, `bonus_answer`), поле `extra` в ответе команды, отдельный словарь `bonus_marks` рядом с `marks` в `FreeState`, у команды `mark` признак `part`. Очки: основная часть как сейчас, плюс `bonus` за ✓ на бонусе.

**Tech Stack:** FastAPI, SQLModel, pydantic, pytest; React, TypeScript, Mantine 8, node:test.

**Spec:** `docs/superpowers/specs/2026-12-20-free-bonus-design.md`

## Global Constraints

- Доп. ответ (`bonus_answer`) не уходит на телефоны никогда, на экран только после показа ответа, тем же условием, что и основной ответ.
- Ставка множит только номинал. Бонус всегда `+bonus` или 0.
- Бонус дают и при неверном основном ответе.
- Сохранённые до этого игры (`state_json` без новых полей) поднимаются без ошибок.
- Подписи интерфейса по-русски, без длинного тире: «Бонус», «Доп. ответ (видишь только ты)», «Доп. ответ», «нет доп. ответа», «доп.: …».
- В `/play` и `/screen` Mantine не импортировать. Пульт без `window.confirm`. Чистые модули под node:test импортируют значения с расширением `.ts`.
- Работа в ветке `feat/free-bonus` от `main`. Не трогать чужие незакоммиченные файлы в корне (`.gitignore`, `mm_photos.py`).

## Review Focus

- Команда в вопросе с вариантами сначала пишет доп. ответ, а вариант ещё не выбрала: ответ принимается, основная отметка ✗, бонус оценивается (тест в Task 2).
- Ставка и бонус вместе: неверный основной со ставкой и верный бонус дают `−номинал + бонус` (тест в Task 2).
- Ведущий отмечает бонус, пока команда правит доп. поле: отметка отклоняется, пульт видит новый ответ (тест в Task 2).
- Игра, сохранённая до выкатки, продолжается после рестарта: `FreeState` без `bonus_marks` и `Answer` без `extra` читаются (тест в Task 2).
- Телефон шлёт `extra` в вопросе без поля доп. ответа (старая вкладка, подделка): значение отбрасывается (тест в Task 2).

---

### Task 1: Поля вопроса в БД, API и копии квиза

**Files:**
- Modify: `backend/app/models.py` (класс `Question`)
- Modify: `backend/app/db.py` (`_add_missing_columns`)
- Modify: `backend/app/quizdata.py` (`QuestionData`, `_question_data`)
- Modify: `backend/app/api/quizzes.py` (`QuestionUpdate`, `update_question`)
- Test: `backend/tests/test_quizzes_api.py`

**Interfaces:**
- Produces: `Question.bonus: int = 0`, `Question.bonus_answer: str = ""`; `QuestionData.bonus: int = 0`, `QuestionData.bonus_answer: str = ""`; PATCH `/api/questions/{id}` принимает `bonus` (целое ≥ 0) и `bonus_answer` (строка), `null` в них пропускается, как у `text`.

- [ ] **Step 1: Write the failing tests**

```python
def test_question_bonus_saved_and_copied(admin_client):
    qid = make_quiz(admin_client)
    rnd = admin_client.post(f"/api/quizzes/{qid}/rounds", json={"title": "Т", "kind": "free"}).json()["quiz"]["rounds"][0]
    q = admin_client.post(f"/api/rounds/{rnd['id']}/questions", json={}).json()["quiz"]["rounds"][0]["questions"][0]
    assert (q["bonus"], q["bonus_answer"]) == (0, "")
    assert admin_client.patch(f"/api/questions/{q['id']}", json={"bonus": -1}).status_code == 422
    q = admin_client.patch(f"/api/questions/{q['id']}", json={"bonus": 2, "bonus_answer": "1837"}).json()["quiz"]["rounds"][0]["questions"][0]
    assert (q["bonus"], q["bonus_answer"]) == (2, "1837")
    copy = admin_client.post(f"/api/quizzes/{qid}/copy").json()["quiz"]
    assert (copy["rounds"][0]["questions"][0]["bonus"], copy["rounds"][0]["questions"][0]["bonus_answer"]) == (2, "1837")


def test_old_db_gets_bonus_columns(tmp_path):
    # same pattern as test_old_db_gets_appearance_columns: an old `question` table without bonus columns,
    # init_db adds them with 0 and ''
    ...
    assert con.execute("SELECT bonus, bonus_answer FROM question").fetchone() == (0, "")
```

Для второго теста создать таблицу `question` со столбцами, которые были до этой задачи (`id, round_id, category_id, position, text, answer, media_filename, media_kind, value, is_secret, nominal, options, correct_option, discuss_seconds, input_seconds`) и одной строкой.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_quizzes_api.py -k bonus -v`
Expected: FAIL (`KeyError: 'bonus'` и нет столбца `bonus`)

- [ ] **Step 3: Implement**

`models.Question`: `bonus: int = 0`, `bonus_answer: str = ""` в блоке `# free input`. В `db._add_missing_columns` новый ключ `"question"`: `("bonus", "INTEGER NOT NULL DEFAULT 0")`, `("bonus_answer", "VARCHAR NOT NULL DEFAULT ''")`. `QuestionData` и `_question_data` переносят оба поля. `QuestionUpdate`: `bonus: int | None = Field(default=None, ge=0)`, `bonus_answer: str | None = None`; в `update_question` оба в списке ключей, где `None` пропускается. Копия квиза уже копирует все поля через `model_dump`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest -q`
Expected: все тесты PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/models.py backend/app/db.py backend/app/quizdata.py backend/app/api/quizzes.py backend/tests/test_quizzes_api.py
git commit -m "feat(free): bonus and bonus answer fields of a free-input question"
```

### Task 2: Отметки бонуса, доп. поле ответа и очки в игре

**Files:**
- Modify: `backend/app/game/state.py` (`Answer`, `FreeState`)
- Modify: `backend/app/game/commands.py` (`SubmitAnswer`, `Mark`)
- Modify: `backend/app/game/freeinput.py`
- Test: `backend/tests/test_freeinput.py`

**Interfaces:**
- Consumes: `QuestionData.bonus`, `QuestionData.bonus_answer` (Task 1).
- Produces:
  - `Answer.extra: str = ""`; `FreeState.bonus_marks: dict[str, dict[str, bool | None]]` (по умолчанию пустой);
  - `SubmitAnswer.extra: str = ""`; `Mark.part: Literal["main", "bonus"] = "main"`, `Mark.extra: str = ""`;
  - `freeinput.has_extra_field(question: QuestionData) -> bool`: у вопроса есть варианты и `bonus > 0`;
  - `freeinput.premark_bonus(question: QuestionData, answer: Answer) -> bool | None`.

- [ ] **Step 1: Write the failing tests** (в `test_freeinput.py`, хелпер `setup` уже есть)

```python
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


def test_text_bonus_defaults_to_wrong_and_any_edit_resets_both():
    g, clock, a, *_ = setup(questions=[q(1, answer="Пушкин", bonus=1, bonus_answer="1837")])
    g.apply_team(a, SubmitAnswer(text="Пушкин 1837"))
    assert (g.state.free.marks["1"][a], g.state.free.bonus_marks["1"][a]) == (None, False)
    g.apply_admin(Mark(question_id=1, team_id=a, correct=True, text="Пушкин 1837"))
    g.apply_admin(Mark(question_id=1, team_id=a, correct=True, part="bonus", text="Пушкин 1837"))
    g.apply_team(a, SubmitAnswer(text="Пушкин, 1837"))
    assert (g.state.free.marks["1"][a], g.state.free.bonus_marks["1"][a]) == (None, False)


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
```

`FreeState` импортировать из `app.game.state`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && uv run pytest tests/test_freeinput.py -v`
Expected: новые тесты FAIL (нет `extra`, `bonus_marks`, `part`)

- [ ] **Step 3: Implement**

В `freeinput.py`:
- `premark_bonus`: если у вопроса нет вариантов, `False`; пустое `extra` даёт `False`; `normalize_answer(extra) == normalize_answer(bonus_answer)` при непустом `bonus_answer` даёт `True`; иначе `None`.
- `round_points`: к сумме команды добавить `question.bonus`, если `question.bonus > 0`, ответ есть и `bonus_marks[key][team] is True`. Основная часть не меняется.
- `_submit`: в вопросе с вариантами `option is None` допустим только при `has_extra_field`, иначе прежняя ошибка «Выберите вариант»; неверный индекс по-прежнему ошибка. `extra = cmd.extra[:ANSWER_MAX_LEN]` при `has_extra_field`, иначе `""`. Основная отметка сбрасывается, как сейчас, при смене `(text, option)` или первом ответе. Если `question.bonus > 0`, отметка бонуса ставится в `premark_bonus` при первом ответе, а потом при смене `extra` (вопрос с вариантами) или `text` (текстовый вопрос).
- `_mark`: сравнивать `(text, option, extra)` ответа с командой, ошибка та же. `part == "bonus"` при `question.bonus <= 0` даёт `GameError("У вопроса нет бонуса")`, иначе пишет в `bonus_marks`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest -q`
Expected: все PASS

- [ ] **Step 5: Commit**

```bash
git add backend/app/game backend/tests/test_freeinput.py
git commit -m "feat(free): bonus marks, the extra answer field and bonus points"
```

### Task 3: Снимки ролей

**Files:**
- Modify: `backend/app/game/views.py` (`TeamFree`, `ScreenQuestion`, `_screen_free`, `_screen_jeopardy`, `team_view`)
- Test: `backend/tests/test_views.py`

**Interfaces:**
- Consumes: `freeinput.has_extra_field` (Task 2).
- Produces: `TeamFree.extra_field: bool`; `ScreenQuestion.bonus_answer: str | None` (в своей игре всегда `None`). Пульт получает `bonus_marks` и поля вопроса без изменений в `views.py`, через `FreeState` и `QuizData`.

- [ ] **Step 1: Write the failing test**

```python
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
    g.apply_admin(ReviewShowAnswer())
    assert screen_view(g, "u").free.question.bonus_answer == SECRET_ANS
    assert SECRET_ANS not in team_view(g, a).model_dump_json()
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && uv run pytest tests/test_views.py -k bonus -v`
Expected: FAIL (`extra_field` нет)

- [ ] **Step 3: Implement**

`_screen_free`: `bonus_answer=current.bonus_answer if show_answer and current.bonus > 0 and current.bonus_answer.strip() else None`. `team_view`: `extra_field=freeinput.has_extra_field(current)`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && uv run pytest -q`
Expected: все PASS, включая прежние тесты на утечки (`test_team_view_never_leaks` и соседи)

- [ ] **Step 5: Commit**

```bash
git add backend/app/game/views.py backend/tests/test_views.py
git commit -m "feat(free): the phone gets the extra field flag, the screen the bonus answer after the reveal"
```

### Task 4: Чистые функции фронта

**Files:**
- Modify: `frontend/src/lib/types.ts`
- Modify: `frontend/src/admin/console/check.ts`
- Modify: `frontend/src/admin/questionStatus.ts`
- Test: `frontend/tests/check.test.ts`, `frontend/tests/questionStatus.test.ts`

**Interfaces:**
- Consumes: снимки из Task 3.
- Produces:
  - типы: `QuestionData.bonus: number`, `QuestionData.bonus_answer: string`, `Answer.extra: string`, `FreeState.bonus_marks: Record<string, Record<string, boolean | null>>`, `ScreenQuestion.bonus_answer: string | null`, `TeamFree.extra_field: boolean`; в `AdminCommand` у `mark` поля `part: "main" | "bonus"` и `extra: string`; в `TeamCommand` у `answer` поле `extra: string`;
  - `hasAnswer(a: { text: string; option: number | null; extra?: string } | undefined): boolean`: учитывает непустой `extra`;
  - `markCommand(questionId, teamId, a: Answer, current: boolean | null, value: boolean, part: "main" | "bonus" = "main"): AdminCommand`: несёт `extra` и `part`;
  - `uncheckedCount(view)`: плюс по одному за каждую отвеченную пару, у вопроса которой `bonus > 0` и отметка бонуса `null` или нет ключа. Вопрос берётся из `view.quiz.rounds[view.state.round_index]`; если его нет, бонус не считается;
  - `withBonus(answer: string, q: Pick<QuestionData, "bonus" | "bonus_answer">): string`: `answer`, а при `bonus > 0` строка `` `${answer} · доп.: ${q.bonus_answer || "—"}` ``;
  - `missingParts` дополнительно принимает `bonus` и `bonus_answer` и добавляет «нет доп. ответа», когда `bonus > 0` и `bonus_answer` пустой.

- [ ] **Step 1: Write the failing tests**

```ts
test("extra alone counts as an answer", () => {
  assert.equal(hasAnswer({ text: "", option: null, extra: "1837" }), true);
});

function viewWithBonus(free: { answers: Answers; marks: Marks; bonus_marks: Marks; opened: number[] }): AdminView {
  const v = view(free) as unknown as { quiz: unknown; state: { round_index: number } };
  v.quiz = { rounds: [{ questions: [{ id: 1, bonus: 1 }] }] };
  v.state.round_index = 0;
  return v as unknown as AdminView;
}

test("unchecked bonus is counted on top of the main mark", () => {
  const v = viewWithBonus({ answers: { "1": { a: ans("x") } }, marks: { "1": { a: true } }, bonus_marks: { "1": { a: null } }, opened: [1] });
  assert.equal(uncheckedCount(v), 1);
});

test("bonus mark command carries the extra and the part", () => {
  const cmd = markCommand(1, "a", { text: "", option: 0, extra: "1837", stake: false }, null, true, "bonus");
  assert.deepEqual(cmd, { type: "mark", question_id: 1, team_id: "a", correct: true, text: "", option: 0, extra: "1837", part: "bonus" });
});

test("withBonus adds the bonus answer only with a bonus", () => {
  assert.equal(withBonus("Пушкин", { bonus: 0, bonus_answer: "1837" }), "Пушкин");
  assert.equal(withBonus("Пушкин", { bonus: 1, bonus_answer: "1837" }), "Пушкин · доп.: 1837");
  assert.equal(withBonus("Пушкин", { bonus: 1, bonus_answer: "" }), "Пушкин · доп.: —");
});
```

В `questionStatus.test.ts`: вопрос с текстом, ответом, `bonus: 1`, `bonus_answer: ""` даёт `["нет доп. ответа"]`; с `bonus: 0` даёт `[]`. Существующие фикстуры тестов дополнить `extra: ""`, `bonus: 0`, `bonus_answer: ""`, где этого требует компилятор.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npm test`
Expected: новые тесты FAIL

- [ ] **Step 3: Implement** по сигнатурам из Interfaces.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd frontend && npm test`
Expected: все PASS

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/types.ts frontend/src/admin/console/check.ts frontend/src/admin/questionStatus.ts frontend/tests
git commit -m "feat(free): bonus in the console helpers and the editor status"
```

### Task 5: Интерфейс: редактор, телефон, пульт, экран

**Files:**
- Modify: `frontend/src/admin/QuestionForm.tsx`
- Modify: `frontend/src/play/FreeInputView.tsx`, `frontend/src/play/play.css`
- Modify: `frontend/src/admin/console/AnswerCards.tsx`, `frontend/src/admin/console/CheckDrawer.tsx`
- Modify: `frontend/src/admin/console/FreeQuestionView.tsx`, `frontend/src/admin/console/ReviewView.tsx`
- Modify: `frontend/src/screen/views/QuestionView.tsx`

**Interfaces:**
- Consumes: всё из Task 4.

- [ ] **Step 1: Редактор.** В блоке «Вопрос» свободного ввода рядом с «Номинал» поле «Бонус» (`integerField`, `min 0`, ключ `bonus`). Под «Правильный ответ» поле «Доп. ответ (видишь только ты)» (`textField`, ключ `bonus_answer`, 2 строки), только при `question.bonus > 0`.

- [ ] **Step 2: Телефон.** При `free.extra_field` под кнопками вариантов однострочное поле с плейсхолдером «Доп. ответ», `maxLength 500`, класс `play-extra` в `play.css` в стиле `play-textarea`. `draft.extra` шлётся в каждом `answer` вместе с остальным; `same()` сравнивает и `extra`.

- [ ] **Step 3: Пульт.** В `AnswerCards` и в ячейке `CheckDrawer` под ответом строка «доп.: …», если `a.extra` непустой. У вопроса с `bonus > 0` вторая пара кнопок с подписью «бонус» и `markCommand(..., "bonus")`, активная по `free.bonus_marks`. Карточка подсвечена как непроверенная, если `null` основная отметка или, при бонусе, отметка бонуса. `FreeQuestionView` и `ReviewView` передают в `QuestionBox` эталон через `withBonus`.

- [ ] **Step 4: Экран.** В `QuestionBody` внутри того же `AnimatePresence`, что и ответ, под строкой ответа строка «Доп.: <accent>…», когда `q.bonus_answer !== null`.

- [ ] **Step 5: Сборка и тесты**

Run: `cd frontend && npm run build && npm test`
Expected: сборка без ошибок типов, тесты PASS

- [ ] **Step 6: Ручная проверка** (бэк и `npm run dev`): тур с вопросом с вариантами и бонусом и текстовым вопросом с бонусом; на телефоне поле доп. ответа есть только в первом; в карточках вторая пара кнопок; счёт тура в пульте растёт на бонус; в разборе экран показывает «Доп.: …» только после «Показать ответ».

- [ ] **Step 7: Commit**

```bash
git add frontend/src
git commit -m "feat(free): bonus in the editor, the phone field, console marks and the screen answer"
```

### Task 6: Главный спек и выкатка

**Files:**
- Modify: `docs/superpowers/specs/2026-11-18-tquiz-design.md` (§5 поля вопроса свободного ввода, §8 «Телефон», «Отметки», «Подсчёт очков»)

- [ ] **Step 1:** Дописать в §5 бонус и доп. ответ, в §8 поле доп. ответа на телефоне, вторую отметку с правилами автоотметки и сброса, строку о бонусе под таблицей очков (ставка его не множит). Сослаться на `2026-12-20-free-bonus-design.md`. Без длинных тире.

- [ ] **Step 2:** `cd backend && uv run pytest -q` и `cd frontend && npm test && npm run build`, всё зелёное.

- [ ] **Step 3: Commit, merge, push**

```bash
git add docs/superpowers/specs/2026-11-18-tquiz-design.md
git commit -m "docs: the bonus answer in the main spec"
git checkout main && git merge --no-ff feat/free-bonus && git push
```
