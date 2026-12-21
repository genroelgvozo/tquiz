# Превью следующего вопроса и автостарт таймера: план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** в туре «Свободный ввод» пульт показывает следующий вопрос, а таймер может стартовать сам при первом открытии вопроса (настройка тура с исключением в вопросе).

**Architecture:** автостарт решает сервер в `_open` из `backend/app/game/freeinput.py` по полям `auto_timer` тура и вопроса. Превью целиком на фронте: чистая функция `nextPreview(view)` выбирает, что показать, компонент `NextQuestion` рисует блок в центре пульта и на заставке тура.

**Tech Stack:** FastAPI, SQLModel/SQLite, pytest; React, TypeScript, Mantine 8, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-21-next-preview-auto-timer-design.md`

## Global Constraints

- Тексты интерфейса дословно: «Таймер сразу», «Таймер стартует, как только вопрос появился на экране», «Запуск таймера», «как в туре», «сразу», «вручную», «Дальше · вопрос N · номинал X», «таймер сразу», «аудио», «Это последний вопрос тура».
- Автостарт только при первом открытии вопроса. Повторное открытие стрелкой назад оставляет таймер `idle`.
- Действующее значение: `question.auto_timer`, если оно не `null`, иначе `round.auto_timer`. У тура по умолчанию `False`, у вопроса `null`.
- Превью только в пульте (`/admin`). В `/play` и `/screen` ничего не меняется, Mantine туда не импортируется.
- Админка только из компонентов Mantine: раскладка через `Stack`/`Group`, отступы пропсами темы, без своих классов и `style={{ margin… }}`. Подпись блока через `SectionLabel` из `src/admin/ui.tsx`.
- Чистые модули под `node:test` импортируют значения с расширением (`../../lib/stages.ts`), типы через `import type` без расширения.
- Код и идентификаторы на английском, тексты и документация на русском, без длинных тире в новом тексте.

## Review Focus

1. Возврат стрелкой назад к вопросу тура с автостартом: таймер не стартует, ждёт ведущего (тест в Task 2).
2. ⌘Z после перехода с автостартом: возвращается прошлый вопрос с его таймером, повторный переход снова стартует таймер (тест в Task 2).
3. Вопрос с «вручную» в туре «Таймер сразу» и наоборот; выбор «как в туре» в редакторе сохраняет `null`, а не `False` (тесты в Task 1 и Task 2).
4. Аудиовопрос с автостартом: таймер идёт, музыка размышления не играет, как и при ручном старте (тест в Task 2).
5. Последний вопрос тура, тур из одного вопроса, заставка «Своей игры» и пустого тура: превью не падает и показывает «последний» или ничего (тесты в Task 4).

---

### Task 1: Поле `auto_timer` в модели, базе и API

**Files:**
- Modify: `backend/app/models.py` (классы `Round`, `Question`)
- Modify: `backend/app/db.py` (словарь `wanted` в миграции колонок)
- Modify: `backend/app/quizdata.py` (`RoundData`, `QuestionData`, `_question_data`, сборка `RoundData` в `load_quiz_data`)
- Modify: `backend/app/api/quizzes.py` (`RoundUpdate`, `QuestionUpdate`)
- Test: `backend/tests/test_quizzes_api.py`

**Interfaces:**
- Produces: `Round.auto_timer: bool = False`, `Question.auto_timer: bool | None = None`, `RoundData.auto_timer: bool = False`, `QuestionData.auto_timer: bool | None = None`; в JSON квиза ключ `auto_timer` у тура и у вопроса.

- [ ] **Step 1: Написать падающие тесты** в `backend/tests/test_quizzes_api.py`

```python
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
```

В `test_old_db_gets_appearance_columns` добавить `"auto_timer"` в кортеж проверяемых колонок `round` и строку `assert con.execute("SELECT auto_timer FROM round").fetchone() == (0,)`. В `test_old_db_gets_bonus_columns` добавить `assert con.execute("SELECT auto_timer FROM question").fetchone() == (None,)`.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `cd backend && uv run pytest tests/test_quizzes_api.py -k "auto_timer or old_db" -v`
Expected: FAIL, `KeyError: 'auto_timer'` и нет колонки `auto_timer`.

- [ ] **Step 3: Добавить поле во все слои**

Модели: `Round.auto_timer: bool = False` в блоке настроек свободного ввода рядом с `answer_each`, `Question.auto_timer: bool | None = None` рядом с `input_seconds` (комментарий: `None` значит как в туре). Миграция: `("auto_timer", "BOOLEAN NOT NULL DEFAULT 0")` в `round`, `("auto_timer", "BOOLEAN")` в `question`. `quizdata.py`: поля в `RoundData` и `QuestionData`, передать `auto_timer=r.auto_timer` и `auto_timer=q.auto_timer`. API: `auto_timer: bool | None = None` в `RoundUpdate` и `QuestionUpdate`. В `update_question` ключ не добавлять в список пропуска `None`: `null` сбрасывает исключение. Копирование квиза идёт через `model_dump`, отдельно трогать не нужно.

- [ ] **Step 4: Прогнать тесты**

Run: `cd backend && uv run pytest tests/test_quizzes_api.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/app/models.py backend/app/db.py backend/app/quizdata.py backend/app/api/quizzes.py backend/tests/test_quizzes_api.py
git commit -m "feat(free): auto_timer setting on rounds and questions"
```

### Task 2: Автостарт таймера при первом открытии вопроса

**Files:**
- Modify: `backend/app/game/freeinput.py` (`_open`, `_timer_start`, новые хелперы)
- Modify: `docs/superpowers/specs/2026-11-18-tquiz-design.md` (раздел 8, «Показ вопроса»)
- Test: `backend/tests/test_freeinput.py`, `backend/tests/test_music.py`

**Interfaces:**
- Consumes: `RoundData.auto_timer`, `QuestionData.auto_timer` из Task 1.
- Produces: `auto_timer(rnd: RoundData, question: QuestionData) -> bool` в `freeinput.py` (чистая функция, как `_timer_for`).

- [ ] **Step 1: Написать падающие тесты**

В `backend/tests/test_freeinput.py` у `setup` появляется параметр `auto_timer=False`, он уходит в `free_round(..., auto_timer=auto_timer)`.

```python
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


def test_undo_of_auto_open_restores_previous_question():
    g, *_ = setup(auto_timer=True)
    g.apply_admin(TimerPause())
    g.apply_admin(OpenQuestion(index=1))
    g.apply_admin(Undo())
    assert (g.state.free.index, g.state.free.timer.status, g.state.free.opened) == (0, "paused", [1])
    g.apply_admin(OpenQuestion(index=1))
    assert g.state.free.timer.status == "running"
```

В `backend/tests/test_music.py`:

```python
def test_auto_timer_starts_think_music_but_not_on_audio_question():
    quiz = make_quiz([free_round(1, [q(1), q(2, media=MP3)], think_music=MP3, auto_timer=True)])
    g = new_game(quiz, FakeClock())
    g.apply_admin(StartGame())
    g.apply_admin(StartRound())
    assert current_music(g).playing
    g.apply_admin(OpenQuestion(index=1))
    assert g.state.free.timer.status == "running" and current_music(g) is None
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `cd backend && uv run pytest tests/test_freeinput.py tests/test_music.py -k "auto" -v`
Expected: FAIL, таймер `idle` вместо `running`.

- [ ] **Step 3: Реализовать**

В `freeinput.py`: `auto_timer(rnd, question)` возвращает `question.auto_timer`, если он не `None`, иначе `rnd.auto_timer`. Запуск таймера (`status = "running"`, `deadline = game.now() + total_seconds`) вынести в `_run_timer(game: "Game", t: Timer) -> None` и звать из `_timer_start` и `_open`. В `_open` запускать только внутри ветки `if question.id not in free.opened` (вопрос с показанным ответом туда не попадает: его уже открывали).

В основной спецификации, раздел 8 «Показ вопроса», после строки «Ведущий читает вопрос вслух и после этого жмёт «Запустить таймер»» добавить: «Галка тура «Таймер сразу» запускает таймер, как только вопрос открылся впервые; вопрос может переопределить её (как в туре / сразу / вручную). Повторное открытие таймер не запускает. Подробно в `2026-12-21-next-preview-auto-timer-design.md`.»

- [ ] **Step 4: Прогнать все тесты бэка**

Run: `cd backend && uv run pytest`
Expected: PASS, включая старые тесты таймера и `test_back_to_revealed_question_stays_closed`.

- [ ] **Step 5: Commit**

```bash
git add backend/app/game/freeinput.py backend/tests/test_freeinput.py backend/tests/test_music.py docs/superpowers/specs/2026-11-18-tquiz-design.md
git commit -m "feat(free): start the timer on a question's first open when auto_timer is on"
```

### Task 3: Настройка в редакторе тура и вопроса

**Files:**
- Modify: `frontend/src/lib/types.ts` (`RoundData`, `QuestionData`)
- Modify: `frontend/src/admin/RoundSettings.tsx` (блок настроек свободного ввода)
- Modify: `frontend/src/admin/QuestionForm.tsx` (блок полей своего времени)

**Interfaces:**
- Consumes: ключ `auto_timer` в JSON квиза и в PATCH тура и вопроса из Task 1.
- Produces: `RoundData.auto_timer: boolean`, `QuestionData.auto_timer: boolean | null`.

- [ ] **Step 1: Типы.** `auto_timer: boolean` в `RoundData` рядом с `answer_each`, `auto_timer: boolean | null` в `QuestionData` рядом с `input_seconds` (комментарий: `null` значит как в туре).

- [ ] **Step 2: Галка тура.** В `RoundSettings.tsx` после галки «Ответ сразу после вопроса» `Checkbox` с `label="Таймер сразу"`, `description="Таймер стартует, как только вопрос появился на экране"`, `checked={round.auto_timer}`, `onChange` шлёт `patch({ auto_timer: … })`.

- [ ] **Step 3: Выбор в вопросе.** В `QuestionForm.tsx` в той же `SimpleGrid`, что и поля своего времени, `Select` с `label="Запуск таймера"`, `allowDeselect={false}` и тремя значениями: `"round"` с подписью `как в туре (сразу)` или `как в туре (вручную)` по `round.auto_timer`, `"auto"` с подписью `сразу`, `"manual"` с подписью `вручную`. Соответствие: `null ↔ "round"`, `true ↔ "auto"`, `false ↔ "manual"`; при смене `patch({ auto_timer })`.

- [ ] **Step 4: Сборка**

Run: `cd frontend && npm run build`
Expected: сборка без ошибок типов.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/types.ts frontend/src/admin/RoundSettings.tsx frontend/src/admin/QuestionForm.tsx
git commit -m "feat(editor): auto timer setting for a round and a question"
```

### Task 4: Чистая функция превью

**Files:**
- Create: `frontend/src/admin/console/nextPreview.ts`
- Test: `frontend/tests/nextPreview.test.ts`

**Interfaces:**
- Consumes: `AdminView`, `RoundData`, `QuestionData` из `src/lib/types` (с `auto_timer` из Task 3).
- Produces:

```ts
export type NextPreview =
  | { kind: "question"; number: number; question: QuestionData; autoTimer: boolean }
  | { kind: "last" };
export function autoTimer(round: Pick<RoundData, "auto_timer">, question: Pick<QuestionData, "auto_timer">): boolean;
export function nextPreview(view: AdminView): NextPreview | null;
```

Правила `nextPreview`: стадия `free`, фаза `question`: вопрос `index + 1` с `number = index + 2`, на последнем `{ kind: "last" }`. Стадия `intro` и тур `free` с вопросами: первый вопрос, `number = 1`. Во всех остальных случаях (лобби, «Своя игра», разбор, пустой тур, конец игры) `null`.

- [ ] **Step 1: Написать падающие тесты** в `frontend/tests/nextPreview.test.ts`. Вид собирать минимальным объектом с приведением `as unknown as AdminView`, как в `tests/step.test.ts`.

```ts
test("free question: the next one with its number and auto timer", () => {
  const p = nextPreview(freeView({ index: 0, roundAuto: true, questions: [{ id: 1 }, { id: 2, auto_timer: null }] }));
  assert.ok(p?.kind === "question");
  assert.deepEqual([p.number, p.question.id, p.autoTimer], [2, 2, true]);
});
test("question override wins over the round", () => {
  assert.equal(autoTimer({ auto_timer: true }, { auto_timer: false }), false);
  assert.equal(autoTimer({ auto_timer: false }, { auto_timer: true }), true);
  assert.equal(autoTimer({ auto_timer: true }, { auto_timer: null }), true);
});
test("last question and a one-question round give «last»", () => {
  assert.deepEqual(nextPreview(freeView({ index: 2, questions: [{ id: 1 }, { id: 2 }, { id: 3 }] })), { kind: "last" });
  assert.deepEqual(nextPreview(freeView({ index: 0, questions: [{ id: 1 }] })), { kind: "last" });
});
test("intro of a free round previews the first question", () => {
  const p = nextPreview(introView({ kind: "free", questions: [{ id: 7 }] }));
  assert.equal(p?.kind === "question" && p.number, 1);
});
test("nothing for review, jeopardy, an empty free round's intro, lobby", () => {
  assert.equal(nextPreview(freeView({ index: 0, phase: "review", questions: [{ id: 1 }, { id: 2 }] })), null);
  assert.equal(nextPreview(introView({ kind: "jeopardy", questions: [] })), null);
  assert.equal(nextPreview(introView({ kind: "free", questions: [] })), null);
  assert.equal(nextPreview(lobbyView()), null);
});
```

Хелперы `freeView`, `introView`, `lobbyView` в том же файле: тур с `auto_timer` из `roundAuto` (по умолчанию `false`), вопросы с `auto_timer: null`, если не задан.

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `cd frontend && npm test`
Expected: FAIL, модуль `nextPreview.ts` не найден.

- [ ] **Step 3: Реализовать `nextPreview.ts`** по правилам выше. Без React и Mantine, импорт типов через `import type`.

- [ ] **Step 4: Прогнать тесты**

Run: `cd frontend && npm test`
Expected: PASS, все файлы.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/admin/console/nextPreview.ts frontend/tests/nextPreview.test.ts
git commit -m "feat(console): pure rule for the next question preview"
```

### Task 5: Блок «Дальше» в пульте

**Files:**
- Create: `frontend/src/admin/console/NextQuestion.tsx`
- Modify: `frontend/src/admin/console/FreeQuestionView.tsx` (в конец `Stack`, после `CheckDrawer`)
- Modify: `frontend/src/admin/console/CenterPanel.tsx` (`IntroView`, в конец `Stack`)

**Interfaces:**
- Consumes: `nextPreview`, `NextPreview` из Task 4; `withBonus` из `./check`; `mediaOnScreen` из `../../lib/stages`; `SectionLabel` из `../ui`.
- Produces: `export default function NextQuestion({ view }: Pick<PanelProps, "view">)`, рисует `null`, если `nextPreview(view)` вернул `null`.

- [ ] **Step 1: Компонент.** Для `{ kind: "last" }` одна строка `Text c="dimmed"` «Это последний вопрос тура». Для вопроса: `Paper withBorder p="sm"`, внутри `SectionLabel` «Дальше · вопрос N · номинал X» и, если `autoTimer`, `Badge` «таймер сразу» в одной `Group`; текст вопроса `Text lineClamp={3}` (пустой текст как «(без текста)», приглушённо); строка «Ответ: …» через `withBonus(q.answer || "—", q)`, приглушённо; медиа по `mediaOnScreen(q, 0, false)`: картинка `Image h={48} w="auto" fit="contain"`, аудио текст «аудио». Варианты ответа не показывать. Весь блок приглушённый (`c="dimmed"` у текстов), меньше текущего вопроса.

- [ ] **Step 2: Подключить** `<NextQuestion view={view} />` в `FreeQuestionView` и `IntroView`.

- [ ] **Step 3: Сборка и тесты**

Run: `cd frontend && npm run build && npm test`
Expected: без ошибок.

- [ ] **Step 4: Проверка в браузере** через chrome-devtools MCP, вкладки в фоне, после проверки закрыть Chrome. Бэк и фронт по командам из `CLAUDE.md`. Квиз с туром «Свободный ввод» из трёх вопросов (второй с картинкой, третий с «вручную»), у тура «Таймер сразу». Проверить: на заставке виден первый вопрос с пометкой «таймер сразу»; «Начать тур» стартует таймер сам, главная кнопка «⏸ Пауза»; внизу центра превью второго вопроса с миниатюрой; на втором вопросе превью третьего без пометки; на третьем строка «Это последний вопрос тура», таймер ждёт Space; стрелка назад на второй вопрос не стартует таймер. Окно 1280×700: блок не ломает раскладку пульта. Редактор: галка тура и выбор в вопросе сохраняются после перезагрузки.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/admin/console/NextQuestion.tsx frontend/src/admin/console/FreeQuestionView.tsx frontend/src/admin/console/CenterPanel.tsx
git commit -m "feat(console): show the next question under the current one"
```
