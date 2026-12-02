# Пульт: новая раскладка с колонкой действий — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Пульт на всё окно: в центре то, что видит зал, плюс ответ; справа колонка с одной главной кнопкой на постоянном месте, крупными частыми действиями и списком команд; редкое — в «Экран ▾», «⋯» и выдвижных панелях.

**Architecture:**
- **Решения** — чистые функции без React и Mantine: `columnPlan(view)` в `step.ts` говорит, что сейчас в колонке (главная кнопка, её клавиши, вторичные кнопки, «Пропустить вопрос»); `menuItems(view)` — что в «⋯»; `teams.ts` — метки и счёт команд. Всё под `node:test`.
- **Вид** — новые компоненты в `frontend/src/admin/console/`: верхняя строка, центр по этапам, колонка действий, список и правка команд. Старые панели удаляются.
- **Сервер не меняется.** Команды, снимок и подтверждения (`stepConfirm`, `freeNavConfirm`) прежние.

**Tech Stack:** React 18, TypeScript, Vite, Mantine 8.3.18 (`@mantine/core`, `@mantine/hooks`, `@mantine/modals`); тесты чистых функций на `node:test` (`node --experimental-strip-types`).

**Spec:** `docs/superpowers/specs/2026-12-02-console-layout-design.md`. Наброски: `docs/superpowers/specs/mockups/console-stages.html` (при расхождении верен текст спеки).

## Global Constraints

- Интерфейс и документация на русском, код и идентификаторы на английском.
- Админка из компонентов Mantine: раскладка `Stack`/`Group`/`Grid`/`Flex`, размеры и отступы пропсами (`h`, `w`, `p`, `gap`, `mih`, `flex`), без своих классов и `style={{ margin… }}`. Свой CSS только в `console/console.css`: большая сетка своей игры (`.board-grid`) и перекраска таймера (`.light-timer`).
- Подтверждения только через `confirmDialog` из `src/admin/dialogs.tsx`, ошибки через `src/admin/notify.ts`. Никаких `window.confirm/prompt/alert`.
- Горячие клавиши только через `useConsoleHotkeys` (`console/useConsoleHotkeys.ts`). Каждая клавиша привязана в одном компоненте, двойных привязок нет.
- Чистые модули (`step.ts`, `teams.ts`) не импортируют React и Mantine; значения из других модулей импортируют с расширением (`./check.ts`), типы через `import type` без расширения.
- Минус в подписях — символ `−` (U+2212).
- Размеры из спеки: главная кнопка `h={72}` и шрифт около 20 px; вторичные кнопки колонки `h={56}`; ✓/✗ в карточках ответов `h={40}`; ✓/✗ в полной таблице проверки не меньше 36 px; строка команды около 44 px; колонка около 340 px; текст вопроса около 24 px; правильный ответ около 18 px, жирный, `green.8`.
- Сервер, `freeNav.ts`, `check.ts`, `useConsoleHotkeys.ts`, `dialogs.tsx`, `PhaseTimerBar` не меняются.
- Проверки: `cd frontend && npm test && npm run build`.
- Работа в ветке `feat/console-layout` (уже создана, в ней коммит спеки). Коммит в конце каждой задачи, сообщение на английском в стиле репозитория (`feat(admin): …`), с `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Не пушить: пуш в `main` выкатывает прод.

## Review Focus

1. **Таймер последнего вопроса кончился сам, а ведущий в этот момент жмёт Space, чтобы поставить паузу.** Главная кнопка сменилась на «Начать разбор» (без клавиши) или «Следующий вопрос →». Space в первые 0,6 с после смены ничего не делает. Тест `planKey` в задаче 1, ручная проверка в задаче 3.
2. **Двойной клик по «Следующий вопрос →» в свободном вводе.** Открывается следующий вопрос, таймер не запускается. Защита ставится и при смене плана, и в момент клика (до ответа сервера). Ручная проверка в задаче 3.
3. **Команда жмёт кнопку, пока ведущий тянется к «Показать ответ».** «Показать ответ» стоит на одном месте во всех фазах вопроса, ✓/✗ появляются только в слоте главной кнопки. Тест «secondary is the same in all question states» в задаче 1.
4. **8 команд и длинный вопрос на 1280×800.** Страница не прокручивается, главная кнопка на месте; прокручиваются центр и список команд. Ручная проверка в задаче 5.
5. **Ведущий печатает в поле ± или открыто меню «Экран ▾» / панель «Команды».** Space, `+`/`−`, стрелки не срабатывают (Mantine `Menu` даёт `role="menu"`, `Drawer` — `role="dialog"`, их ловит `useConsoleHotkeys`). Ручная проверка в задаче 4.

---

### Task 1: Чистые правила колонки и меню «⋯»

**Files:**
- Modify: `frontend/src/admin/console/step.ts`
- Test: `frontend/tests/step.test.ts`

**Interfaces:**
- Produces (в `step.ts`):

```ts
export type HotkeyName = "space" | "escape" | "plus" | "minus";
export type Run =
  | { type: "step"; action: StepAction }          // через stepConfirm; close_game — через API
  | { type: "send"; command: AdminCommand }       // команда как есть
  | { type: "free_goto"; index: number };         // open_question через freeNavConfirm
export interface ColumnButton {
  key: string;            // устойчивый id: "timer_start", "free_goto:3", "recipient:b"
  label: string;
  run: Run;
  keys: HotkeyName[];     // [] — только мышью; на кнопке Kbd по keys[0]
  tone: "main" | "ok" | "no" | "default";
}
export type MainSlot =
  | { kind: "button"; button: ColumnButton }
  | { kind: "judge"; ok: ColumnButton; no: ColumnButton }
  | { kind: "placeholder"; text: string }
  | { kind: "recipients"; buttons: ColumnButton[] };
export interface ColumnPlan { main: MainSlot; secondary: ColumnButton[]; skipQuestion: boolean }
export function columnPlan(view: AdminView): ColumnPlan;
export function planKey(plan: ColumnPlan): string;   // JSON.stringify(plan)
export function menuItems(view: AdminView): MenuItem[];   // прежняя сигнатура, новые правила
```

- Остаются как есть: `stageTitle`, `roundProgress`, `stepConfirm`, `StepAction`, `MenuItem`, `ConfirmSpec`. `stepButton` пока остаётся (его использует старый `FlowBar`), удаляется в задаче 3; его тесты удаляются здесь.

- [ ] **Step 1: Extend the test fixture** в `frontend/tests/step.test.ts`:
  - команды `[{ id: "a", name: "Котики" }, { id: "b", name: "Бобры" }, { id: "c", name: "Совы" }]`;
  - у вопросов своей игры `value: n * 100` (ids как сейчас), у тура `minus_on_wrong: true`;
  - `Opts.jeopardy` — `Partial<JeopardyState>` поверх `{ phase: "board", played: [], chooser_team_id: "a", question_id: null, answering_team_id: null, excluded: [], starts_at: null, buttons: "closed" }`, хелпер `jView(phase, played, round_index, extra?)`.

- [ ] **Step 2: Write the failing tests** (`main(v)` — сокращение для `columnPlan(v).main`):

```ts
test("lobby / intro / finished: step buttons without keys", () => {
  assert.deepEqual(main(view({ stage: "lobby" })), { kind: "button", button: { key: "start_game", label: "Старт", run: { type: "step", action: "start_game" }, keys: [], tone: "main" } });
  // intro → "start_round" «Начать тур»; finished → "close_game" «Закрыть игру»; везде secondary [] и skipQuestion false
});

test("jeopardy board: placeholder while cells are left, step when all played", () => {
  assert.deepEqual(main(jView("board", [1, 2])), { kind: "placeholder", text: "Выберите вопрос в сетке" });
  // jView("board", ALL_J) → button step next_round «След. тур →», keys []
  // jView("board", [21..26], 2) (последний тур, всё сыграно) → step finish_game «Завершить игру»
});

test("jeopardy answer: К сетке → on Space and Esc, even when all played", () => {
  for (const played of [[1], ALL_J])
    assert.deepEqual(main(jView("answer", played)), { kind: "button", button: { key: "to_board", label: "К сетке →", run: { type: "send", command: { type: "to_board" } }, keys: ["space", "escape"], tone: "main" } });
});

test("jeopardy question: open buttons while revealing or bar, placeholder when open", () => {
  const q = { question_id: 2 };
  // { ...q, starts_at: 100 } и { ...q, buttons: "bar" } → button "open_buttons" «Открыть кнопки», keys ["space"]
  assert.deepEqual(main(jView("question", [2], 0, { ...q, buttons: "open" })), { kind: "placeholder", text: "Ждём нажатия…" });
});

test("jeopardy question: judge pair with value, minus only when on", () => {
  const plan = columnPlan(jView("question", [2], 0, { question_id: 2, buttons: "locked", answering_team_id: "b" }));
  // plan.main.kind === "judge"
  // ok: { key: "judge_ok", label: "✓ Верно +200", run: send { type: "judge", correct: true }, keys: ["plus"], tone: "ok" }
  // no: { key: "judge_no", label: "✗ Неверно −200", run: send { type: "judge", correct: false }, keys: ["minus"], tone: "no" }
  // при minus_on_wrong=false: no.label === "✗ Неверно"
});

test("jeopardy question: secondary is the same in all question states", () => {
  const reveal = [{ key: "reveal", label: "Показать ответ", run: { type: "send", command: { type: "reveal" } }, keys: [], tone: "default" }];
  // для revealing, buttons "open", answering: columnPlan(...).secondary deepEqual reveal, skipQuestion === true
});

test("jeopardy secret: recipients exclude the chooser", () => {
  const plan = columnPlan(jView("secret", [2], 0, { question_id: 2, chooser_team_id: "a" }));
  // plan.main.kind === "recipients"; labels ["Бобры", "Совы"]; run send { type: "set_secret_recipient", team_id: "b" } …; keys []
  // plan.secondary deepEqual []; plan.skipQuestion === true
});

test("free questions: timer cycle, then next question or review", () => {
  // idle → "timer_start" «▶ Запустить таймер» ["space"], secondary []
  // running → "timer_pause" «⏸ Пауза» ["space"], secondary [«+10 с» timer_add, «Завершить» timer_finish], обе keys []
  // paused → "timer_resume" «▶ Продолжить» ["space"], secondary как у running
  // finished, index 0 → { key: "free_goto:1", label: "Следующий вопрос →", run: { type: "free_goto", index: 1 }, keys: ["space"], tone: "main" }
  // finished, index 2 (последний) → step start_review «Начать разбор», keys []
});

test("review: show answer, next question, then next round", () => {
  // answer_shown false → "review_show_answer" «Показать ответ», keys []
  // shown, review_index 0 → «Следующий вопрос →» send { type: "review_goto", index: 1 }, ["space"]
  // shown, последний → step next_round «След. тур →»; в последнем туре finish_game «Завершить игру»
});

test("step actions never have keys", () => {
  // перебрать все виды выше; у каждого ColumnButton с run.type === "step" keys deepEqual []
});

test("planKey changes when the timer finishes by itself", () => {
  assert.notEqual(planKey(columnPlan(fView({ index: 2, timer: "running" }))), planKey(columnPlan(fView({ index: 2, timer: "finished" }))));
  assert.equal(planKey(columnPlan(fView({ index: 0 }))), planKey(columnPlan(fView({ index: 0 }))));
});

test("menu: steps that are not the main button", () => {
  // lobby → [close_game «Закрыть игру»]
  // intro, тур 0 → [next_round «Пропустить тур», finish_game «Завершить игру»]; последний тур → [finish_game]
  // jeopardy, есть несыгранные → [next_round «След. тур →», finish_game]; всё сыграно (главная = next_round) → [finish_game]
  // jeopardy последний тур: несыгранные → [finish_game]; всё сыграно → []
  // free вопросы, index 0 → [start_review «Начать разбор», next_round «След. тур без разбора», finish_game]
  // free, последний вопрос, время вышло → [next_round «След. тур без разбора», finish_game]
  // review, не последний вопрос → [next_round «След. тур →», finish_game]; последний с ответом → [finish_game]
  // finished → []
});
```

Удалить тесты `stepButton`; тесты `stageTitle`, `roundProgress`, `stepConfirm` оставить.

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd frontend && npm test`
Expected: FAIL — `columnPlan` / `planKey` не экспортируются.

- [ ] **Step 4: Implement `columnPlan`, `planKey`, new `menuItems` in `step.ts`.** Правила — таблица «Главная кнопка» в спеке. Условия своей игры как в нынешнем `JeopardyPanel`: «Открыть кнопки», если `phase === "question" && !answering_team_id && (starts_at !== null || buttons === "bar")`; «все сыграны» — через `roundProgress(view).unfinished === false`. Стоимость для ✓/✗ — у вопроса `question_id` среди `round.categories[].questions`. `menuItems`: пункт с действием главной кнопки не добавляется; «Пропустить тур» / «След. тур без разбора» / «След. тур →» только если тур не последний.

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd frontend && npm test && npm run build`
Expected: PASS, сборка без ошибок (старый `FlowBar` ещё компилируется).

- [ ] **Step 6: Commit**

```bash
git add frontend/src/admin/console/step.ts frontend/tests/step.test.ts
git commit -m "feat(admin): pure column plan for the console main button and menu"
```

---

### Task 2: Центр пульта по этапам

Компоненты пока нигде не подключены (подключает задача 3); проверка — сборка и ревью по спеке.

**Files:**
- Create: `frontend/src/admin/console/CenterPanel.tsx` (переключатель по этапу; маленькие виды лобби, заставки и конца игры внутри файла)
- Create: `frontend/src/admin/console/BoardView.tsx`, `JeopardyQuestionView.tsx`, `FreeQuestionView.tsx`, `ReviewView.tsx`, `AnswerCards.tsx`, `CheckDrawer.tsx`
- Modify: `frontend/src/admin/console/common.tsx` (`QuestionBox` крупнее, новый `MediaPreview`)
- Modify: `frontend/src/admin/console/console.css` (добавить `.board-grid`; `.mini-grid` удалит задача 3)

**Interfaces:**
- Consumes: `PanelProps` (`console/types.ts`), `uncheckedCount`/`hasAnswer` (`check.ts`), `freeNavConfirm`, `layoutBoard`, `typedChars`, `useServerClock`, `useTicker`, `PhaseTimerBar`, `leadersAndRanks`.
- Produces: `export default function CenterPanel(props: PanelProps): JSX.Element` — всё содержимое центра для любого этапа. `AnswerCards({ view, send, questionIndex }: PanelProps & { questionIndex: number })`. `CheckDrawer({ view, send, opened, onClose }: PanelProps & { opened: boolean; onClose: () => void })`. `MediaPreview({ media }: { media: MediaRef | null })`.

- [ ] **Step 1: `common.tsx`.** `QuestionBox`: текст около 24 px (`fz={24}`, `lh={1.35}`), ответ `fz="lg" fw={700} c="green.8"`, прежняя логика `typed` и «(без текста)». `MediaPreview`: картинка — Mantine `Image` с `mah={160}` и `w="auto"`, аудио — `null` (аудио управляется `AudioControls`).

- [ ] **Step 2: `CenterPanel` и маленькие виды.**
  - Лобби: адрес входа (`view.join_url`), `Switch size="lg"` «QR входа на экране» (`show_qr`) и «Музыка» (`music_toggle`, неактивен при `music === null`, включён при `music !== null && !music_paused`), «Подключилось команд: N».
  - Заставка: `Тур N из M · <тип> · <название>`, «На экране: сводная таблица» / «заставка тура», кнопка «Показать заставку тура» (`set_overlay` null) при `overlay === "leaderboard"`.
  - Игра окончена: «Победитель: …» / «Победители: …» (как сейчас) и `Table` по `state.standings` (столбцы туров, «Итого», прочерк у незакрытых).
  - Своя игра: `phase === "board"` → `BoardView`, иначе `JeopardyQuestionView`. Свободный ввод: `phase === "review"` → `ReviewView`, иначе `FreeQuestionView`.

- [ ] **Step 3: `BoardView`.** Сетка во весь центр на `.board-grid` (ячейка около 60 px в высоту, стоимость `xl`, жирная; сыгранная погашена пунктиром; секрет с 🎁; подсказка «Сетка · клик открывает вопрос»). Клик → `open_cell`. Раскладка столбцов — `layoutBoard` как сейчас. Выбирающего здесь нет (он в колонке, задача 4).

- [ ] **Step 4: `JeopardyQuestionView`.** «Тема · стоимость (· секрет)», `QuestionBox` с ходом печати (перенести `PrintingQuestionBox` из `JeopardyPanel`), `MediaPreview`, `AudioControls` при аудио, строка состояния в `Alert` жёлтом крупным текстом: «Вопрос раскрывается на экране…» (`starts_at !== null`), «Полоска идёт…» (`buttons === "bar"`), «Кнопки открыты — ждём нажатия (уже отвечали: …)», «Отвечает: <команда> · <другие> +0,21 с» (разница от первого нажатия, запятая в дробной части). В фазе `answer` строки состояния нет. Кнопок действий и горячих клавиш в этом виде нет.

- [ ] **Step 5: `FreeQuestionView` и `ReviewView`.** Заголовок `‹ Вопрос 4 из 10 · номинал 1 ›` / `‹ Разбор · вопрос 4 из 10 · номинал 1 ›`, стрелки — `ActionIcon size={40}`. Клавиши ← / → здесь же, как в нынешних `FreePanel`/`ReviewPanel` (у свободного ввода — через `freeNavConfirm`). Далее: `QuestionBox` (варианты с отметкой верного, как сейчас; в разборе ответ — верный вариант или текст), `MediaPreview`, `AudioControls` при аудио, в вопросах — `PhaseTimerBar` в `Box className="light-timer"`, в разборе — `Badge` «На экране: вопрос без ответа / с ответом». Ниже `AnswerCards` для текущего вопроса (`free.index` / `free.review_index`) и `Anchor` «Вся таблица проверки · не проверено: N» (`uncheckedCount`), открывающий `CheckDrawer`. Кнопки таймера и «Показать ответ» сюда не переносятся — они в колонке.

- [ ] **Step 6: `AnswerCards`.** `SimpleGrid cols={4}` с переносом при большем числе команд (`cols={{ base: 2, lg: 4 }}` или `minChildWidth`, на выбор). Карточка — `Paper withBorder`: название, `Badge` «ставка», ответ (текст или `B. вариант`), ✓ и ✗ `h={40}` (активная залита зелёным/красным, повторный клик снимает: команда `mark` с `text`/`option` увиденного ответа — как в `CheckTable`). Нет ответа: «ждём…», если это вопрос `free.index` в фазе вопросов и таймер не `finished`, иначе «—»; кнопок нет. Карточка с ответом без отметки подсвечена (`bg="yellow.0"` и жёлтая рамка).

- [ ] **Step 7: `CheckDrawer`.** Mantine `Drawer` (`position="right"`, `size="80%"`, заголовок «Проверка») с телом нынешнего `CheckTable`; ✓/✗ размером не меньше 36 px (`size="md"` или `h={36}`), легенда «✔ — показан на экране · ● — идёт сейчас».

- [ ] **Step 8: Build**

Run: `cd frontend && npm test && npm run build`
Expected: PASS, сборка без ошибок.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/admin/console/
git commit -m "feat(admin): console centre views: big board, question, answer cards, check drawer"
```

---

### Task 3: Каркас пульта: верхняя строка и колонка действий

**Files:**
- Modify: `frontend/src/admin/AdminApp.tsx` (пульт без шапки `AppShell`)
- Rewrite: `frontend/src/admin/console/Console.tsx`
- Create: `frontend/src/admin/console/TopBar.tsx`, `ScreenMenu.tsx`, `FlowMenu.tsx`, `ActionColumn.tsx`, `actions.ts`, `useActionGuard.ts`
- Modify: `frontend/src/admin/console/step.ts` (удалить `stepButton`, `StepButton`)
- Modify: `frontend/src/admin/console/console.css` (удалить `.mini-grid`)
- Delete: `ScreenBar.tsx`, `FlowBar.tsx`, `LobbyPanel.tsx`, `JeopardyPanel.tsx`, `FreePanel.tsx`, `ReviewPanel.tsx`, `CheckTable.tsx`

**Interfaces:**
- Consumes: `columnPlan`, `planKey`, `menuItems`, `stageTitle`, `stepConfirm`, `ColumnButton`, `Run`, `HotkeyName` (задача 1); `CenterPanel` (задача 2); `freeNavConfirm`; `useConsoleHotkeys`, `blurActive`; нынешний `TeamsPanel` (временно, до задачи 4).
- Produces:
  - `actions.ts`: `runStep(view: AdminView, action: StepAction, send: Send): Promise<void>` (подтверждение `stepConfirm`; `close_game` — `POST /api/game/stop` с `notifyApiError`); `runColumn(view: AdminView, run: Run, send: Send): Promise<void>` (`step` → `runStep`; `send` → `send(command)`; `free_goto` → `freeNavConfirm`, затем `open_question`). `Send` — тип `send` из `PanelProps`.
  - `useActionGuard.ts`: `useActionGuard(key: string, ms = 600): (fn: () => void) => void` — возвращает обёртку: вызов игнорируется, если с последней смены `key` или последнего принятого вызова прошло меньше `ms`.
  - `ActionColumn({ view, send, teams }: PanelProps & { teams: ReactNode })`.

- [ ] **Step 1: `AdminApp.tsx`.** На `/admin/game` пульт рендерится без `AppShell` и его шапки (например, `useMatch("/admin/game")` в `AdminRoutes` → сразу `<Console />`); остальные страницы как сейчас.

- [ ] **Step 2: `useActionGuard.ts` и `actions.ts`** по интерфейсам выше.

- [ ] **Step 3: `TopBar`, `ScreenMenu`, `FlowMenu`.**
  - `TopBar` (`h={52}`, белый фон, нижняя граница): «TQuiz», `Anchor` «‹ Квизы» на `/admin`, `stageTitle` (жирный, `truncate`, `flex={1}`), `Badge color="yellow"` «нет связи…» при `status !== "open"`, `Badge color="red"` «Нет звука на экране — кликните по нему» при `screen_sound === "off"`, `ScreenMenu`, `FlowMenu`.
  - `ScreenMenu`: перенос `ScreenBar` в `Menu` (`closeOnItemClick={false}`): «Открыть окно экрана», «QR экрана (для ТВ)» (прежнее окно с QR), разделитель, три `Switch`: «QR входа», «Рейтинг поверх всего», «Музыка». Подпись кнопки: «Экран ▾», с суффиксом « · рейтинг» при `overlay === "leaderboard"`, иначе « · QR входа» при `qr_visible`; с суффиксом кнопка `variant="light" color="yellow"`.
  - `FlowMenu`: «⋯» с `menuItems(view)`, клик → `runStep`. Пустой список → `Box` той же ширины вместо кнопки.

- [ ] **Step 4: `ActionColumn`.** `Stack w={340}` на всю высоту:
  - слот главной кнопки фиксированной высоты 72 px: `button` — одна кнопка `h={72}` во всю ширину (`tone` → `main`: залитая тёмная, `ok`: зелёная, `no`: красная, `default`: обычная); `judge` — две кнопки рядом в одном ряду `h={72}`, по половине ширины (подпись может идти в две строки: «✓ Верно» / «+200»); `placeholder` — пунктирная рамка `h={72}` с приглушённым текстом; `recipients` — подпись «Кому отдать секрет?» и кнопки команд `h={56}` (только здесь слот выше 72 px);
  - вторичные кнопки `h={56}` (в паре «+10 с» / «Завершить» — в один ряд по половине);
  - `teams` (растягивается, прокручивается внутри: `ScrollArea` с `flex={1}`, `mih={0}`);
  - внизу «↶ Отменить: <подпись>» с `Kbd` «⌘Z» (перенос из `FlowBar`: неактивна при `undo_label === null`, подпись обрезается, полная в `title`) и при `skipQuestion` — `Button variant="subtle" color="gray"` «Пропустить вопрос» с прежним подтверждением («Пропустить вопрос?», «Ответ не покажется, ячейка будет сыграна.», «Пропустить», danger) → `to_board`.
  - `Kbd` на кнопке по `keys[0]`: `space` → «Space», `escape` → «Esc», `plus` → «+», `minus` → «−».
  - Все клики и клавиши кнопок колонки идут через одну обёртку `useActionGuard(planKey(plan))` → `runColumn`.
  - Клавиши (`useConsoleHotkeys`): `space` и `escape` — у кнопки главного слота, где они в `keys`; `plus` → `equal`, `shift+equal`, `numpadadd`; `minus` → `minus`, `numpadsubtract`; `mod+z` → `undo`, если есть что отменять. Отмена в обёртку защиты не входит.

- [ ] **Step 5: `Console.tsx`.** Сокет, состояние, экраны «Требуется вход» / «Подключаемся…» / «Нет активной игры» — как сейчас. Раскладка: `Stack h="100dvh" gap={0} bg="gray.0"` → `TopBar` → ряд `Flex flex={1} mih={0} gap="md" p="md"`: слева `ScrollArea flex={1}` с `CenterPanel`, справа `ActionColumn` с `teams={<TeamsPanel …/>}` (временно). `onClickCapture` с `blurActive` — как сейчас.

- [ ] **Step 6: Delete old components** (`ScreenBar`, `FlowBar`, `LobbyPanel`, `JeopardyPanel`, `FreePanel`, `ReviewPanel`, `CheckTable`), `stepButton`/`StepButton` из `step.ts`, `.mini-grid` из `console.css`.

- [ ] **Step 7: Build and run tests**

Run: `cd frontend && npm test && npm run build`
Expected: PASS, сборка без ошибок, `grep -rn "stepButton\|mini-grid\|FlowBar\|ScreenBar" frontend/src` ничего не находит.

- [ ] **Step 8: Verify in the browser** (бэк на копии данных и `TQUIZ_BACKEND`, телефоны или вкладки `/play` за команды — как в `CLAUDE.md`; можно Playwright с `channel: "chrome"`), окно 1280×800, игра «своя игра + свободный ввод», 3 команды:
  - главная кнопка ходит по всем строкам таблицы спеки и на всех шагах стоит в одном и том же месте; страница не прокручивается;
  - (Review Focus 1) Space сразу (в пределах полсекунды) после того, как таймер сам дошёл до нуля: на последнем вопросе разбор не начинается, на непоследнем следующий вопрос не открывается;
  - (Review Focus 2) двойной клик по «Следующий вопрос →»: открыт следующий вопрос, таймер не идёт; двойной клик по «Старт»: заставка остаётся на «Начать тур»;
  - (Review Focus 3) во время «Ждём нажатия…» команда жмёт кнопку: «Показать ответ» не сдвинулась, ✓/✗ встали в слот главной кнопки;
  - `+`/`−`/Esc/⌘Z/←/→ работают как в спеке, «Пропустить вопрос» спрашивает подтверждение;
  - «Экран ▾»: переключатели работают, меню не закрывается по клику на переключатель; при рейтинге поверх кнопка «Экран ▾ · рейтинг» жёлтая.

- [ ] **Step 9: Commit**

```bash
git add -A frontend/src/admin
git commit -m "feat(admin): full-window console with a top bar and an action column"
```

---

### Task 4: Команды: список в колонке, панель правки, запросы на вход

**Files:**
- Create: `frontend/src/admin/console/teams.ts`, `TeamList.tsx`, `TeamsDrawer.tsx`, `RejoinBanners.tsx`
- Modify: `frontend/src/admin/console/Console.tsx`
- Delete: `frontend/src/admin/console/TeamsPanel.tsx`
- Test: `frontend/tests/teams.test.ts`

**Interfaces:**
- Produces (`teams.ts`, чистый):

```ts
export type TeamTag = "выбирает" | "отвечает" | "уже отвечал";
export function teamTags(view: AdminView, teamId: string): TeamTag[];
export function teamScore(team: AdminTeam): { main: number; total: number | null };  // в туре: main = round_score, total = итог; вне тура: main = итог, total = null
export function canPickChooser(view: AdminView): boolean;  // stage "jeopardy" и phase "board" | "answer"
```

- [ ] **Step 1: Write the failing tests** в `frontend/tests/teams.test.ts`:

```ts
test("tags: chooser only on board/answer, answering, excluded", () => {
  // jeopardy board, chooser "a" → teamTags(v, "a") deepEqual ["выбирает"]; в фазе question → []
  // question, answering_team_id "b" → teamTags(v, "b") deepEqual ["отвечает"]
  // question, excluded ["c"] → teamTags(v, "c") deepEqual ["уже отвечал"]
  // stage free или lobby → [] для всех
});
test("score: round score during a round, total otherwise", () => {
  assert.deepEqual(teamScore({ id: "a", name: "Котики", round_score: 300, total: 500 }), { main: 300, total: 500 });
  assert.deepEqual(teamScore({ id: "a", name: "Котики", round_score: null, total: 500 }), { main: 500, total: null });
});
test("chooser can be picked on board and answer only", () => {
  // board, answer → true; question, secret → false; stage free → false
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd frontend && npm test`
Expected: FAIL — модуль `teams.ts` не найден.

- [ ] **Step 3: Implement `teams.ts`.**

- [ ] **Step 4: `TeamList`.** Заголовок «Команды» (`SectionLabel`) и справа `Anchor` «править» (открывает `TeamsDrawer`). Строки в порядке `state.teams` (по входу, без сортировки): точка онлайн (`green.6` / `gray.4`, `title` «онлайн» / «не на связи»), название (`truncate`), `Badge` с метками `teamTags`, счёт `teamScore` (`main` жирно и крупно, `total` мелко «итог N»). Строка — `Paper withBorder`, высота около 44 px; при `canPickChooser` строка кликабельна (`UnstyledButton` или `component="button"`) → `set_chooser`, под списком подсказка «Клик по команде — она выбирает». «Пока никого», если команд нет.

- [ ] **Step 5: `TeamsDrawer`.** `Drawer position="right"` (`size={480}`, заголовок «Команды», подсказка «Правка идёт в счёт текущего тура»). По каждой команде блок из нынешнего `TeamsPanel`: «в туре N · итог M», `NumberInput` ± и «Применить» (Enter применяет; оба неактивны при `score_adjust_round === null`), «✎ Переименовать» (`promptDialog`), «Удалить» с прежним `confirmDialog`.

- [ ] **Step 6: `RejoinBanners`.** По `Alert color="yellow"` на запрос: «<команда> хочет войти с нового устройства», `Button color="green" h={44}` «Пустить» (`approve_rejoin`), `Button variant="default" h={44}` «Отклонить» (`reject_rejoin`).

- [ ] **Step 7: Wire up.** В `Console`: `RejoinBanners` вверху прокручиваемого центра над `CenterPanel`; `ActionColumn teams={<TeamList …/>}`. Удалить `TeamsPanel.tsx`.

- [ ] **Step 8: Build, tests, browser**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

В браузере (как в задаче 3): клик по команде на сетке меняет выбирающего, во время вопроса — нет; «править» → правка ±, переименование, удаление работают; (Review Focus 5) фокус в поле ± — Space, `-`, стрелки, ⌘Z не срабатывают; открыты панель «Команды» или меню «Экран ▾» — Space не нажимает главную кнопку; вход с нового устройства → жёлтая плашка, «Пустить» пускает.

- [ ] **Step 9: Commit**

```bash
git add -A frontend/src/admin frontend/tests/teams.test.ts
git commit -m "feat(admin): team list in the action column, edit drawer, rejoin banners"
```

---

### Task 5: Документы и проверка на двух ширинах

**Files:**
- Modify: `docs/superpowers/specs/2026-11-18-tquiz-design.md` (§4 визуальный стиль админки; §6 п. 5, 7, 8, 9; §7 сетка и выбирающий; §8 карточки ответов и таблица проверки)
- Modify: `docs/superpowers/specs/2026-11-23-console-controls-design.md` (пометка в начале: часть 1 заменена `2026-12-02-console-layout-design.md`; части 2–4 в силе с поправкой на Space и главную кнопку)
- Modify: `CLAUDE.md` (строки про админку: «мини-сетка «Своей игры»» → «сетка «Своей игры» в пульте»; решения пульта: главная кнопка и меню — `columnPlan`/`menuItems` в `step.ts`, команды — `teams.ts`)

- [ ] **Step 1: Update the docs** по списку «Что меняется в других документах» в спеке: коротко, со ссылкой на новую спеку, без пересказа таблиц.

- [ ] **Step 2: Screenshot pass** на 1280×800 и 1440×900 по каждой строке таблицы «Главная кнопка» спеки, плюс: плашка «нет звука» и запрос на вход одновременно; рейтинг поверх; открыты «Экран ▾», «Команды», «Проверка». Проверить на каждом: страница не прокручивается при 4 командах, главная кнопка на одних и тех же координатах. (Review Focus 4) 8 команд и вопрос в 4–5 строк на 1280×800: страница не прокручивается, прокручиваются центр и список команд, главная кнопка на месте. Пути к скриншотам — в отчёт.

- [ ] **Step 3: Final checks**

Run: `cd frontend && npm test && npm run build && cd ../backend && uv run pytest`
Expected: всё PASS.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md docs/superpowers/specs/
git commit -m "docs: new console layout in the main spec, controls spec and CLAUDE.md"
```
