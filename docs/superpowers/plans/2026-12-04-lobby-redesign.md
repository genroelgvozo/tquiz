# Лобби общего экрана: крупное название и читаемые подписи — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Лобби `/screen` в две колонки: слева крупное название квиза шрифтом Unbounded, подписи и плашки команд, справа QR почти на всю высоту; на всём общем экране нет бледно-серого текста.

**Architecture:**
- Коэффициент размера названия по длине считает чистая функция `lobbyTitleScale` (`src/screen/lobbyTitle.ts`), под `node:test`.
- Раскладка — `LobbyView.tsx` и блок лобби в `screen.css`. QR в лобби размеряется через CSS (`58vh`), поэтому подстраивается под полноэкранный режим и смену разрешения без перерисовки.
- Шрифт из npm-пакета `@fontsource/unbounded`, импорт в `ScreenApp.tsx` (ленивый чанк экрана). Сервер не меняется.

**Tech Stack:** React 18, TypeScript, Vite 5, Motion 12 (`motion/react`), `qrcode.react` 4.1.0, тесты чистых функций на `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-04-lobby-redesign-design.md`. Наброски (вариант B): `/private/tmp/claude-501/-Users-genro-projects-work-tquiz/0a58d5d4-1905-4563-bad0-ee886ff9a6f6/scratchpad/.superpowers/brainstorm/55749-1796398970/content/lobby.html` (временный файл; при расхождении верен текст спеки).

## Global Constraints

- Интерфейс и документация на русском, код и идентификаторы на английском.
- В `/screen` и `/play` нет Mantine; Motion только в экране. Шрифт Unbounded попадает только в чанк экрана (не импортировать его в `main.tsx`, `/play` или общие компоненты).
- Зависимости в `package.json` с точной версией, без `^`: `"@fontsource/unbounded": "5.3.0"`.
- Чистые модули импортируют значения из других модулей с расширением (`./x.ts`), типы через `import type` без расширения.
- Цвета только из переменных темы: `--bg`, `--text`, `--accent`, `--second`, `--surface`, `--line`, `--shadow`. На общем экране текст не красится `var(--muted)`. `themeVars` и `/play` не меняются.
- Тексты лобби прежние: «Сканируйте, чтобы войти», адрес `view.join_url` без `http(s)://`, «Ждём команды…», `✓` перед именем команды.
- Логотип (`.scr-logo`, слева сверху) и кнопки звука (справа сверху) не трогаем; лобби на них не наезжает.
- Проверки: `cd frontend && npm test && npm run build`.
- Ветка `lobby-redesign` (создана, в ней коммит спеки). Коммит в конце каждой задачи, сообщение на английском в стиле репозитория (`feat(screen): …`), с `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Пуш только в задаче 3.

## Review Focus

- **Длинное название без пробелов** («Новогоднийсуперквизотделапродаж2026»): переносится внутри левой колонки и не выталкивает QR за край экрана. Проверка — скриншот в задаче 3.
- **Много команд или длинное имя** (8 команд; имя из 40 символов): плашки переносятся на новые строки, длинное имя обрезается многоточием, ничего не наезжает на QR. Скриншот в задаче 3.
- **Полный экран включили после того, как лобби уже показано:** QR сразу подстраивается под новую высоту. Обеспечено размером через CSS `vh` (задача 1); скриншот после смены размера окна в задаче 3.
- **Проектор 4:3 и маленький ТВ** (1024×768, 1366×768): название и QR не пересекаются, всё помещается по высоте. Скриншоты в задаче 3.
- **Ведущий скрыл QR** (`qr_visible = false`): название и команды одной колонкой по центру экрана, без «Сканируйте» и адреса. Скриншот в задаче 3.

---

### Task 1: Лобби в две колонки

**Files:**
- Create: `frontend/src/screen/lobbyTitle.ts`
- Test: `frontend/tests/lobbyTitle.test.ts`
- Modify: `frontend/package.json`, `frontend/package-lock.json` (новая зависимость)
- Modify: `frontend/src/screen/ScreenApp.tsx:16` (импорт шрифта рядом с `./screen.css`)
- Modify: `frontend/src/screen/views/LobbyView.tsx` (целиком)
- Modify: `frontend/src/screen/screen.css:146-174` (блок `/* lobby */`: `.scr-lobby`, `.scr-lobby-side`, `.scr-quiz-title`, `.scr-team-list` заменяются новыми классами; других мест эти классы не используют)

**Interfaces:**
- Produces: `lobbyTitleScale(title: string): number` в `src/screen/lobbyTitle.ts`.

- [ ] **Step 1: Написать падающий тест** `frontend/tests/lobbyTitle.test.ts`

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { lobbyTitleScale } from "../src/screen/lobbyTitle.ts";

test("lobby title scale by length", () => {
  assert.equal(lobbyTitleScale("Свояк и ЧГК"), 1);
  assert.equal(lobbyTitleScale("а".repeat(16)), 1);
  assert.equal(lobbyTitleScale("а".repeat(17)), 0.8);
  assert.equal(lobbyTitleScale("а".repeat(26)), 0.8);
  assert.equal(lobbyTitleScale("а".repeat(27)), 0.66);
  assert.equal(lobbyTitleScale("Новогодний квиз для отдела продаж"), 0.66);
  assert.equal(lobbyTitleScale(`  ${"а".repeat(16)}  `), 1); // edge spaces don't count
  assert.equal(lobbyTitleScale(""), 1);
});
```

- [ ] **Step 2: Запустить, убедиться, что падает**

Run: `cd frontend && node --experimental-strip-types --test tests/lobbyTitle.test.ts`
Expected: FAIL, модуль `lobbyTitle.ts` не найден.

- [ ] **Step 3: Реализовать `lobbyTitleScale(title: string): number`** в `frontend/src/screen/lobbyTitle.ts`

Длина `title.trim()`: до 16 символов включительно → `1`, до 26 включительно → `0.8`, длиннее → `0.66`. Комментарий над функцией: длинное название набирается мельче, чтобы уместиться в левой колонке в две-три строки.

- [ ] **Step 4: Запустить тест, убедиться, что проходит**

Run: `cd frontend && node --experimental-strip-types --test tests/lobbyTitle.test.ts`
Expected: PASS.

- [ ] **Step 5: Поставить шрифт**

Run: `cd frontend && npm install --save-exact @fontsource/unbounded@5.3.0`
Expected: в `package.json` строка `"@fontsource/unbounded": "5.3.0"`.

В `ScreenApp.tsx` рядом с `import "./screen.css";` добавить `import "@fontsource/unbounded/800.css";` (одно начертание 800; файл пакета сам содержит кириллицу и латиницу с `unicode-range`).

- [ ] **Step 6: Переписать `LobbyView.tsx`**

Разметка (классы новые, порядок важен):

```
div.scr-lobby (+ модификатор .scr-lobby-noqr, когда !view.qr_visible)
  div.scr-lobby-info
    div.scr-lobby-title  style={{ "--k": lobbyTitleScale(view.quiz_title) }}   ← view.quiz_title
    div.scr-lobby-rule
    [qr_visible] div.scr-lobby-cap
      div.scr-lobby-scan  «Сканируйте, чтобы войти»
      div.scr-lobby-addr  join_url без схемы
    ul.scr-lobby-teams
      AnimatePresence initial={false}
        motion.li.scr-lobby-team (variants.pop, key=t.id)  <span.scr-lobby-ok>✓</span><span.scr-lobby-name>{t.name}</span>
        [teams.length === 0] motion.li.scr-lobby-wait (variants.fade, key="waiting")  «Ждём команды» + span.scr-lobby-dots с тремя <span>.</span>
  [qr_visible] div.qr.scr-lobby-qr
    QRCodeSVG value={view.join_url} size={512} marginSize={0}
```

QR в лобби — напрямую `QRCodeSVG` из `qrcode.react` в обёртке `div.qr` (белая подложка из `theme.css`), не компонент `Qr`: тот задаёт размер инлайном в пикселях, а здесь размер задаёт CSS. Компонент `Qr` и маленький QR в углу экрана (`ScreenApp.tsx:293`) не меняются. Комментарий `initial={false}` над `AnimatePresence` сохранить. `--k` передаётся как CSS-переменная (TypeScript: `as React.CSSProperties`).

- [ ] **Step 7: Переписать блок `/* lobby */` в `screen.css`**

Значения из спеки и наброска (единицы `vw`/`vh` и `em` от шрифта экрана `1.6vw`):

| Класс | Правила |
|---|---|
| `.scr-lobby` | `flex: 1; display: flex; align-items: center; justify-content: center; gap: 5vw; padding: 0 3vw;` (вместе с полями `.scr-root` 4vw даёт 7vw по бокам) |
| `.scr-lobby-info` | `flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2.4vh;` |
| `.scr-lobby-noqr` | `.scr-lobby-info` по центру: `flex: 0 1 auto; max-width: 80vw; align-items: center; text-align: center;`, плашки команд `justify-content: center` |
| `.scr-lobby-title` | `font-family: "Unbounded", var(--font); font-weight: 800; font-size: calc(4.6em * var(--k, 1)); line-height: 1.05; letter-spacing: -0.01em; color: var(--accent); text-wrap: balance; overflow-wrap: anywhere;` |
| `.scr-lobby-rule` | `width: 7vw; height: 0.9vh; border-radius: 1vh; background: var(--second);` |
| `.scr-lobby-cap` | `display: flex; flex-direction: column; gap: 0.6vh;` (адрес вплотную под «Сканируйте») |
| `.scr-lobby-scan` | `font-size: 1.15em; font-weight: 600; color: var(--text);` |
| `.scr-lobby-addr` | `font-size: 1.15em; font-weight: 700; color: var(--text);` |
| `.scr-lobby-teams` | `list-style: none; margin: 2vh 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 1.2vh 0.8vw;` |
| `.scr-lobby-team` | плашка: `display: inline-flex; max-width: 100%; background: var(--surface); color: var(--text); border-radius: 99em; padding: 0.35em 0.9em; font-size: 1.1em; font-weight: 600; box-shadow: 0 0.3vh 1.2vh var(--shadow);` |
| `.scr-lobby-name` | `overflow: hidden; text-overflow: ellipsis; white-space: nowrap;` |
| `.scr-lobby-ok` | `color: var(--accent); margin-right: 0.35em;` |
| `.scr-lobby-wait` | `font-size: 1.1em; font-weight: 500; color: var(--text);` |
| `.scr-lobby-dots > span` | мигание по очереди: `animation: scr-lobby-blink 1.4s infinite both`, задержки 0 / 0.2s / 0.4s; ключевые кадры `0%, 80%, 100% { opacity: 0.15 } 40% { opacity: 1 }` |
| `.scr-lobby-qr` | `flex: none; width: calc(58vh + 3.2vh); height: calc(58vh + 3.2vh); padding: 1.6vh; border-radius: 1.2vh; box-shadow: 0 0.6vh 2.4vh var(--shadow);` (глобально `border-box`, поэтому к стороне кода 58vh прибавлены поля) |
| `.scr-lobby-qr svg` | `display: block; width: 100%; height: 100%;` |

- [ ] **Step 8: Проверить сборку и тесты**

Run: `cd frontend && npm test && npm run build`
Expected: все тесты PASS, сборка без ошибок типов. В `dist/assets` есть файлы `unbounded-*.woff2`; `grep -l "unbounded" dist/assets/*.css` находит только CSS чанка экрана (не `index-*.css`, который грузят телефоны).

- [ ] **Step 9: Быстрый взгляд на живое лобби**

Локально уже работают бэк на 8010 (тестовые данные, идёт игра по квизу 1) и Vite на 5173. Скриншот:
`cd <scratchpad> && uv run --no-project --with playwright python -I pwshot.py shots/lobby-b.png "http://localhost:5173/screen?key=1af51282d32636fa7748b5ed" .scr-lobby`
(`<scratchpad>` = `/private/tmp/claude-501/-Users-genro-projects-work-tquiz/0a58d5d4-1905-4563-bad0-ee886ff9a6f6/scratchpad`; вызов с `dangerouslyDisableSandbox: true`.) Сверить с вариантом B наброска: название слева шрифтом Unbounded, черта, подписи тёмные, QR справа почти на всю высоту.

- [ ] **Step 10: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/src/screen/lobbyTitle.ts frontend/tests/lobbyTitle.test.ts frontend/src/screen/ScreenApp.tsx frontend/src/screen/views/LobbyView.tsx frontend/src/screen/screen.css
git commit -m "feat(screen): lobby in two columns with a big quiz title"
```

---

### Task 2: Без бледно-серого на общем экране

**Files:**
- Modify: `frontend/src/screen/screen.css` — каждое `color: var(--muted)`: `.scr-head-tail` (стр. ~82), `.scr-muted` (~139), подпись аудио (~391), `.scr-rank .n` (~480), `.scr-standings th` (~568), `.scr-standings .n` (~600), `.scr-standings .round` (~613)

**Interfaces:** нет.

- [ ] **Step 1: Заменить `var(--muted)` на `var(--text)`** во всех семи местах `screen.css`. Над `.scr-muted` комментарий: класс оставлен ради иерархии по размеру и жирности, цвет полный — серый на телевизоре не читается. Имя класса и его использования в `IntroView`, `WinnerView`, `StandingsTable`, `ScreenApp` (тег вопроса) не меняются.

- [ ] **Step 2: Убедиться, что серого не осталось**

Run: `cd frontend && grep -n "var(--muted)" src/screen/screen.css`
Expected: пусто.

- [ ] **Step 3: Проверить сборку и тесты**

Run: `cd frontend && npm test && npm run build`
Expected: PASS, сборка без ошибок.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/screen/screen.css
git commit -m "fix(screen): full text colour instead of pale grey on the hall screen"
```

---

### Task 3: Проверка глазами и выкатка

**Files:** нет изменений в коде (скрипты проверки — в scratchpad, не в репозитории).

- [ ] **Step 1: Скриншоты по Review Focus** на локальном стенде (бэк 8010, Vite 5173, пароль админки `dev`). Тему и фон квиза 1 менять `PATCH /api/quizzes/1` (`theme`, `background_filename`; бумага — загрузить `<scratchpad>/quiz/parchment.jpg` через `POST /api/media`), название — тем же `PATCH` (`title`), потом перезапустить игру `POST /api/game/start {"quiz_id": 1, "force": true}`, если экран не подхватил. Команды подключать Playwright-страницами `/play` (каждая в своём контексте браузера). QR скрывать из меню «Экран ▾» пульта `/admin`.

Набор кадров (Playwright, канал `chrome`):
- 1920×1080: «Сливки» с бумагой, «Мята», «Лаванда», «Ночь» без картинки — без команд и с тремя командами.
- Длинное название «Новогодний квиз для отдела продаж» и длинное без пробелов «Новогоднийсуперквизотделапродаж2026».
- 8 команд, одна с именем из 40 символов.
- 1366×768 и 1024×768.
- Окно 1920×900 → изменить viewport на 1920×1080 без перезагрузки: QR вырос.
- QR скрыт.
- Экраны после лобби: вступление тура, таблица результатов, финал — подписи тёмные, не серые.

Expected: на каждом кадре всё читается, название и плашки не наезжают на QR, логотип и кнопки звука не перекрыты.

- [ ] **Step 2: Финальная проверка**

Run: `cd frontend && npm test && npm run build`
Expected: PASS.

- [ ] **Step 3: Слить в `main` и запушить** (по `CLAUDE.md`: без PR и без отдельного вопроса; после пуша прод не проверять)

```bash
git switch main && git merge --ff-only lobby-redesign && git push origin main && git branch -d lobby-redesign
```
