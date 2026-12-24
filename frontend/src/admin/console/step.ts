// Pure rules for the console: what the right action column shows (the main button, its keys,
// the secondary buttons), the "⋯" menu and the step confirmations.
// No React or Mantine here: tests run these with node:test.
import { stageCount, stageValue } from "../../lib/stages.ts";
import type { AdminCommand, AdminView, JeopardyState, QuestionData, RoundData } from "../../lib/types";
import { ROUND_KINDS } from "../roundKinds.ts";
import { uncheckedCount } from "./check.ts";

export type StepAction = "start_game" | "start_round" | "next_round" | "start_review" | "finish_game" | "close_game";
export interface MenuItem {
  action: StepAction;
  label: string;
}
/** Same shape as the confirmDialog argument. */
export interface ConfirmSpec {
  title: string;
  message?: string;
  confirmLabel: string;
  danger?: boolean;
}

function currentRound(view: AdminView): RoundData | undefined {
  return view.quiz.rounds[view.state.round_index];
}

/** A free round with the answer after each question: no review, the host shows each answer on the screen. */
function answerEach(view: AdminView): boolean {
  return currentRound(view)?.answer_each === true;
}

function isLastRound(view: AdminView): boolean {
  return view.state.round_index + 1 >= view.quiz.rounds.length;
}

export function stageTitle(view: AdminView): string {
  const st = view.state;
  if (st.stage === "lobby") return `Лобби · ${view.quiz.title}`;
  if (st.stage === "finished") return "Игра окончена";
  const round = currentRound(view);
  const parts = [`Тур ${st.round_index + 1} из ${view.quiz.rounds.length}`];
  if (st.stage === "intro") parts.push("Заставка");
  else if (round) parts.push(ROUND_KINDS[round.kind].title);
  if (st.stage === "free" && st.free?.phase === "review") parts.push("Разбор");
  parts.push(round?.title || "Без названия");
  return parts.join(" · ");
}

/** A jeopardy round is unfinished while cells are left or a question is still open
 * (the cell enters `played` when it is opened). A free round is unfinished before
 * the review, or with the answer after each question while some answer was not shown,
 * and in both cases while answers are unchecked. */
export function roundProgress(view: AdminView): { unchecked: number; unfinished: boolean } {
  const st = view.state;
  const round = currentRound(view);
  const unchecked = st.stage === "free" ? uncheckedCount(view) : 0;
  let unfinished = false;
  if (st.stage === "free") {
    const free = st.free;
    const pending = answerEach(view)
      ? (round?.questions ?? []).some((q) => !free?.revealed.includes(q.id))
      : free?.phase === "question";
    unfinished = pending || unchecked > 0;
  }
  else if (st.stage === "jeopardy" && round && st.jeopardy) {
    const cells = round.categories.reduce((n, c) => n + c.questions.length, 0);
    unfinished = st.jeopardy.played.length < cells || st.jeopardy.phase === "question" || st.jeopardy.phase === "secret";
  }
  return { unchecked, unfinished };
}

function freeTotal(view: AdminView): number {
  return currentRound(view)?.questions.length ?? 0;
}

export type HotkeyName = "space" | "escape" | "plus" | "minus";
export type Run =
  | { type: "step"; action: StepAction } // via stepConfirm; close_game goes through the API
  | { type: "send"; command: AdminCommand } // command as is
  | { type: "free_goto"; index: number }; // open_question via freeNavConfirm
export interface ColumnButton {
  /** Stable id: "timer_start", "free_goto:3", "recipient:b", "judge_ok:b". */
  key: string;
  label: string;
  run: Run;
  /** [] means mouse only; the Kbd hint shows keys[0]. */
  keys: HotkeyName[];
  tone: "main" | "ok" | "no" | "default";
}
export type MainSlot =
  | { kind: "button"; button: ColumnButton }
  | { kind: "judge"; ok: ColumnButton; no: ColumnButton }
  | { kind: "placeholder"; text: string }
  | { kind: "recipients"; buttons: ColumnButton[] };
export interface ColumnPlan {
  main: MainSlot;
  secondary: ColumnButton[];
  skipQuestion: boolean;
}

const MINUS = "\u2212";

const stepBtn = (action: StepAction, label: string): ColumnButton => ({ key: action, label, run: { type: "step", action }, keys: [], tone: "main" });
const sendBtn = (key: string, label: string, command: AdminCommand, keys: HotkeyName[], tone: ColumnButton["tone"]): ColumnButton => ({
  key,
  label,
  run: { type: "send", command },
  keys,
  tone,
});
const slot = (button: ColumnButton): MainSlot => ({ kind: "button", button });
const placeholder = (text: string): MainSlot => ({ kind: "placeholder", text });
const plan = (main: MainSlot, secondary: ColumnButton[] = [], skipQuestion = false): ColumnPlan => ({ main, secondary, skipQuestion });

function nextOrFinish(view: AdminView): ColumnButton {
  return isLastRound(view) ? stepBtn("finish_game", "Завершить игру") : stepBtn("next_round", "След. тур →");
}

function findQuestion(round: RoundData | undefined, id: number | null): QuestionData | undefined {
  for (const c of round?.categories ?? []) for (const q of c.questions) if (q.id === id) return q;
  return undefined;
}

/** What an open jeopardy question with nobody answering waits for: the reveal, the bar, a buzz,
 * or the host (everyone was wrong at this hint stage and a next one is left). */
export type JeopardyWait = "revealing" | "bar" | "open" | "stage_over";
export function jeopardyWait(jp: Pick<JeopardyState, "starts_at" | "buttons">): JeopardyWait {
  if (jp.starts_at !== null) return "revealing";
  if (jp.buttons === "bar") return "bar";
  if (jp.buttons === "closed") return "stage_over";
  return "open";
}

function jeopardyPlan(view: AdminView): ColumnPlan {
  const jp = view.state.jeopardy;
  const round = currentRound(view);
  if (!jp) return plan(placeholder("Выберите вопрос в сетке"));
  const reveal = [sendBtn("reveal", "Показать ответ", { type: "reveal" }, [], "default")];
  const question = findQuestion(round, jp.question_id);
  // mouse only: it lowers the price of the question, a stray Space must not
  const nextHint = (tone: ColumnButton["tone"]): ColumnButton | null =>
    question && jp.stage + 1 < stageCount(question)
      ? sendBtn(`next_stage:${jp.stage}`, `Следующая подсказка · ${stageValue(question, jp.stage + 1)}`, { type: "next_stage" }, [], tone)
      : null;
  switch (jp.phase) {
    case "board":
      return roundProgress(view).unfinished ? plan(placeholder("Выберите вопрос в сетке")) : plan(slot(nextOrFinish(view)));
    case "answer":
      return plan(slot(sendBtn("to_board", "К сетке →", { type: "to_board" }, ["space", "escape"], "main")));
    case "secret": {
      const buttons = view.state.teams
        .filter((t) => t.id !== jp.chooser_team_id)
        .map((t) => sendBtn(`recipient:${t.id}`, t.name, { type: "set_secret_recipient", team_id: t.id }, [], "default"));
      return plan({ kind: "recipients", buttons }, [], true);
    }
    case "question": {
      if (jp.answering_team_id) {
        const value = question ? stageValue(question, jp.stage) : 0;
        const minus = round?.minus_on_wrong ? `${MINUS}${value}` : "";
        // the team is in the key: judge(A) → judge(B) for the same value changes planKey and re-arms the guard
        const team = jp.answering_team_id;
        const ok = sendBtn(`judge_ok:${team}`, `✓ Верно +${value}`, { type: "judge", correct: true }, ["plus"], "ok");
        const no = sendBtn(`judge_no:${team}`, `✗ Неверно${minus ? " " + minus : ""}`, { type: "judge", correct: false }, ["minus"], "no");
        return plan({ kind: "judge", ok, no }, reveal, true);
      }
      const hint = nextHint("default");
      const withHint = hint ? [hint, ...reveal] : reveal;
      const wait = jeopardyWait(jp);
      if (wait === "revealing" || wait === "bar")
        return plan(slot(sendBtn("open_buttons", "Открыть кнопки", { type: "open_buttons" }, ["space"], "main")), withHint, true);
      // everyone is out at this stage: the host shows the next hint (or the answer)
      const mainHint = wait === "stage_over" ? nextHint("main") : null;
      if (mainHint) return plan(slot(mainHint), reveal, true);
      return plan(placeholder("Ждём нажатия…"), withHint, true);
    }
  }
  return plan(placeholder("Выберите вопрос в сетке"));
}

function freePlan(view: AdminView): ColumnPlan {
  const free = view.state.free;
  if (!free) return plan(placeholder(""));
  const last = freeTotal(view) - 1;
  // Space walks the review: «Начать разбор» → «Показать ответ» → «Следующий вопрос →» → … and stops
  // on «След. тур →» / «Завершить игру», which stay mouse only
  if (free.phase === "review") {
    if (!free.answer_shown) return plan(slot(sendBtn("review_show_answer", "Показать ответ", { type: "review_show_answer" }, ["space"], "main")));
    if (free.review_index < last) {
      const index = free.review_index + 1;
      return plan(slot(sendBtn(`review_goto:${index}`, "Следующий вопрос →", { type: "review_goto", index }, ["space"], "main")));
    }
    return plan(slot(nextOrFinish(view)));
  }
  const t = free.timer.status;
  const extra = [
    sendBtn("timer_add", "+10 с", { type: "timer_add" }, [], "default"),
    sendBtn("timer_finish", "Завершить", { type: "timer_finish" }, [], "default"),
  ];
  if (t === "running") return plan(slot(sendBtn("timer_pause", "⏸ Пауза", { type: "timer_pause" }, ["space"], "main")), extra);
  if (t === "paused") return plan(slot(sendBtn("timer_resume", "▶ Продолжить", { type: "timer_resume" }, ["space"], "main")), extra);
  if (t === "finished") {
    if (answerEach(view)) {
      const question = currentRound(view)?.questions[free.index];
      if (question && !free.revealed.includes(question.id))
        return plan(slot(sendBtn("show_answer", "Показать ответ", { type: "show_answer" }, [], "main")));
      if (free.index >= last) return plan(slot(nextOrFinish(view)));
    }
    if (free.index < last) {
      const index = free.index + 1;
      return plan(slot({ key: `free_goto:${index}`, label: "Следующий вопрос →", run: { type: "free_goto", index }, keys: ["space"], tone: "main" }));
    }
    // the last question is over: starting the review asks nothing (see stepConfirm), so Space may press it
    return plan(slot({ ...stepBtn("start_review", "Начать разбор"), keys: ["space"] }));
  }
  return plan(slot(sendBtn("timer_start", "▶ Запустить таймер", { type: "timer_start" }, ["space"], "main")));
}

/** What the console's right column shows: the main slot, the secondary buttons and whether
 * "Пропустить вопрос" is available. Pure: the component only renders it. */
export function columnPlan(view: AdminView): ColumnPlan {
  switch (view.state.stage) {
    case "lobby":
      return plan(slot(stepBtn("start_game", "Старт")));
    case "intro":
      // after a round the standings cover the intro: the next step takes them off, or the title would never be seen
      return view.state.overlay === "leaderboard"
        ? plan(slot(sendBtn("show_intro", "Показать заставку тура", { type: "set_overlay", overlay: null }, [], "main")))
        : plan(slot(stepBtn("start_round", "Начать тур")));
    case "jeopardy":
      return jeopardyPlan(view);
    case "free":
      return freePlan(view);
    case "finished":
      return plan(slot(stepBtn("close_game", "Закрыть игру")));
  }
}

/** Changes whenever the set of column actions changes (used for the double-press guard). */
export function planKey(p: ColumnPlan): string {
  return JSON.stringify(p);
}

/** Steps that are not the main button. */
export function menuItems(view: AdminView): MenuItem[] {
  const st = view.state;
  if (st.stage === "lobby") return [{ action: "close_game", label: "Закрыть игру" }];
  if (st.stage === "finished") return [];
  const main = columnPlan(view).main;
  const mainAction = main.kind === "button" && main.button.run.type === "step" ? main.button.run.action : null;
  const last = isLastRound(view);
  const items: MenuItem[] = [];
  if (st.stage === "intro") {
    if (st.overlay === "leaderboard") items.push({ action: "start_round", label: "Начать тур без заставки" });
    if (!last) items.push({ action: "next_round", label: "Пропустить тур" });
  } else if (st.stage === "free" && st.free?.phase === "question" && !answerEach(view)) {
    items.push({ action: "start_review", label: "Начать разбор" });
    if (!last) items.push({ action: "next_round", label: "След. тур без разбора" });
  } else if (!last) {
    items.push({ action: "next_round", label: "След. тур →" });
  }
  items.push({ action: "finish_game", label: "Завершить игру" });
  return items.filter((i) => i.action !== mainAction);
}

function unfinishedMessage(unchecked: number, question: string): string {
  return "Есть неразобранные ответы или несыгранные вопросы." + (unchecked > 0 ? ` Не проверено ответов: ${unchecked}.` : "") + " " + question;
}

export function stepConfirm(view: AdminView, action: StepAction): ConfirmSpec | null {
  const st = view.state;
  switch (action) {
    case "start_game": {
      const teams = st.teams;
      return teams.length === 0
        ? { title: "Начать игру без команд?", message: "Ещё ни одна команда не подключилась.", confirmLabel: "Старт", danger: true }
        : { title: "Начать игру?", message: `Подключилось команд: ${teams.length} (${teams.map((t) => t.name).join(", ")}).`, confirmLabel: "Старт" };
    }
    case "start_round":
      return null;
    case "next_round": {
      if (st.stage === "intro") return null;
      const { unchecked, unfinished } = roundProgress(view);
      return unfinished
        ? {
            title: "Тур не закончен",
            message: unfinishedMessage(unchecked, "Перейти к следующему туру? Вернуться будет нельзя."),
            confirmLabel: "Перейти",
            danger: true,
          }
        : { title: "Перейти к следующему туру?", confirmLabel: "Перейти" };
    }
    case "finish_game": {
      const { unchecked, unfinished } = roundProgress(view);
      return st.stage === "free" && unfinished
        ? {
            title: "Тур не закончен",
            message: unfinishedMessage(unchecked, "Завершить игру и показать победителя?"),
            confirmLabel: "Завершить",
            danger: true,
          }
        : { title: "Завершить игру и показать победителя?", confirmLabel: "Завершить" };
    }
    case "start_review": {
      const free = st.free;
      if (!free) return null;
      const t = free.timer.status;
      const early = free.index < freeTotal(view) - 1 || (t !== "finished" && t !== "idle");
      return early ? { title: "Начать разбор?", message: "Вернуться к вопросам этого тура будет нельзя.", confirmLabel: "Начать разбор" } : null;
    }
    case "close_game":
      return { title: "Закрыть игру?", message: "Экран и телефоны вернутся в ожидание.", confirmLabel: "Закрыть игру", danger: true };
  }
}
