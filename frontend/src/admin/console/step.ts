// Pure rules for the console's flow row: the step button, the "⋯" menu and their confirmations.
// No React or Mantine here: tests run these with node:test.
import type { AdminCommand, AdminView, RoundData } from "../../lib/types";
import { ROUND_KINDS } from "../roundKinds.ts";
import { uncheckedCount } from "./check.ts";

export type StepAction = "start_game" | "start_round" | "next_round" | "start_review" | "finish_game" | "close_game";
export interface StepButton {
  action: StepAction;
  label: string;
  highlighted: boolean;
}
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
 * the review or while answers are unchecked. */
export function roundProgress(view: AdminView): { unchecked: number; unfinished: boolean } {
  const st = view.state;
  const round = currentRound(view);
  const unchecked = st.stage === "free" ? uncheckedCount(view) : 0;
  let unfinished = false;
  if (st.stage === "free") unfinished = st.free?.phase === "question" || unchecked > 0;
  else if (st.stage === "jeopardy" && round && st.jeopardy) {
    const cells = round.categories.reduce((n, c) => n + c.questions.length, 0);
    unfinished = st.jeopardy.played.length < cells || st.jeopardy.phase === "question" || st.jeopardy.phase === "secret";
  }
  return { unchecked, unfinished };
}

function freeTotal(view: AdminView): number {
  return currentRound(view)?.questions.length ?? 0;
}

function nextOrFinish(view: AdminView, highlighted: boolean): StepButton {
  return isLastRound(view)
    ? { action: "finish_game", label: "Завершить игру", highlighted }
    : { action: "next_round", label: "След. тур →", highlighted };
}

export function stepButton(view: AdminView): StepButton {
  const st = view.state;
  switch (st.stage) {
    case "lobby":
      return { action: "start_game", label: "Старт", highlighted: true };
    case "intro":
      return { action: "start_round", label: "Начать тур", highlighted: true };
    case "jeopardy":
      return nextOrFinish(view, !roundProgress(view).unfinished);
    case "free": {
      const free = st.free;
      const last = freeTotal(view) - 1;
      if (free?.phase === "review") return nextOrFinish(view, free.review_index === last && free.answer_shown);
      return { action: "start_review", label: "Начать разбор", highlighted: !!free && free.index === last && free.timer.status === "finished" };
    }
    case "finished":
      return { action: "close_game", label: "Закрыть игру", highlighted: true };
  }
}

export type HotkeyName = "space" | "escape" | "plus" | "minus";
export type Run =
  | { type: "step"; action: StepAction } // via stepConfirm; close_game goes through the API
  | { type: "send"; command: AdminCommand } // command as is
  | { type: "free_goto"; index: number }; // open_question via freeNavConfirm
export interface ColumnButton {
  /** Stable id: "timer_start", "free_goto:3", "recipient:b". */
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

function nextOrFinishButton(view: AdminView): ColumnButton {
  return isLastRound(view) ? stepBtn("finish_game", "Завершить игру") : stepBtn("next_round", "След. тур →");
}

function questionValue(round: RoundData | undefined, id: number | null): number {
  for (const c of round?.categories ?? []) for (const q of c.questions) if (q.id === id) return q.value;
  return 0;
}

function jeopardyPlan(view: AdminView): ColumnPlan {
  const jp = view.state.jeopardy;
  const round = currentRound(view);
  if (!jp) return plan(placeholder("Выберите вопрос в сетке"));
  const reveal = [sendBtn("reveal", "Показать ответ", { type: "reveal" }, [], "default")];
  switch (jp.phase) {
    case "board":
      return roundProgress(view).unfinished ? plan(placeholder("Выберите вопрос в сетке")) : plan(slot(nextOrFinishButton(view)));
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
        const value = questionValue(round, jp.question_id);
        const minus = round?.minus_on_wrong ? `${MINUS}${value}` : "";
        const ok = sendBtn("judge_ok", `✓ Верно +${value}`, { type: "judge", correct: true }, ["plus"], "ok");
        const no = sendBtn("judge_no", `✗ Неверно${minus ? " " + minus : ""}`, { type: "judge", correct: false }, ["minus"], "no");
        return plan({ kind: "judge", ok, no }, reveal, true);
      }
      if (jp.starts_at !== null || jp.buttons === "bar")
        return plan(slot(sendBtn("open_buttons", "Открыть кнопки", { type: "open_buttons" }, ["space"], "main")), reveal, true);
      return plan(placeholder("Ждём нажатия…"), reveal, true);
    }
  }
  return plan(placeholder("Выберите вопрос в сетке"));
}

function freePlan(view: AdminView): ColumnPlan {
  const free = view.state.free;
  if (!free) return plan(placeholder(""));
  const last = freeTotal(view) - 1;
  if (free.phase === "review") {
    if (!free.answer_shown) return plan(slot(sendBtn("review_show_answer", "Показать ответ", { type: "review_show_answer" }, [], "main")));
    if (free.review_index < last) {
      const index = free.review_index + 1;
      return plan(slot(sendBtn(`review_goto:${index}`, "Следующий вопрос →", { type: "review_goto", index }, ["space"], "main")));
    }
    return plan(slot(nextOrFinishButton(view)));
  }
  const t = free.timer.status;
  const extra = [
    sendBtn("timer_add", "+10 с", { type: "timer_add" }, [], "default"),
    sendBtn("timer_finish", "Завершить", { type: "timer_finish" }, [], "default"),
  ];
  if (t === "running") return plan(slot(sendBtn("timer_pause", "⏸ Пауза", { type: "timer_pause" }, ["space"], "main")), extra);
  if (t === "paused") return plan(slot(sendBtn("timer_resume", "▶ Продолжить", { type: "timer_resume" }, ["space"], "main")), extra);
  if (t === "finished") {
    if (free.index < last) {
      const index = free.index + 1;
      return plan(slot({ key: `free_goto:${index}`, label: "Следующий вопрос →", run: { type: "free_goto", index }, keys: ["space"], tone: "main" }));
    }
    return plan(slot(stepBtn("start_review", "Начать разбор")));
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
      return plan(slot(stepBtn("start_round", "Начать тур")));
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
    if (!last) items.push({ action: "next_round", label: "Пропустить тур" });
  } else if (st.stage === "free" && st.free?.phase === "question") {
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
    case "start_game":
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
