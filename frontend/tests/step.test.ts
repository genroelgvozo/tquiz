import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdminView, JeopardyState, RoundKind, TimerStatus } from "../src/lib/types.ts";
import { columnPlan, jeopardyWait, menuItems, planKey, roundProgress, stageTitle, stepConfirm } from "../src/admin/console/step.ts";
import type { ColumnButton } from "../src/admin/console/step.ts";

const TITLES = ["Разминка", "Литература", "Финал"];

function round(kind: RoundKind, i: number, answerEach = false) {
  if (kind === "jeopardy") {
    const qs = (base: number) => [1, 2, 3].map((n) => ({ id: base + n, value: n * 100, is_secret: false, stages: [] as unknown[] }));
    return { kind, title: TITLES[i], minus_on_wrong: true, categories: [{ questions: qs(i * 10) }, { questions: qs(i * 10 + 3) }], questions: [] };
  }
  return { kind, title: TITLES[i], answer_each: answerEach, categories: [], questions: [1, 2, 3].map((n) => ({ id: i * 10 + n })) };
}

interface Opts {
  stage: AdminView["state"]["stage"];
  round_index?: number;
  kinds?: RoundKind[];
  jeopardy?: Partial<JeopardyState>;
  free?: Partial<{
    phase: "question" | "review";
    index: number;
    timer: TimerStatus;
    review_index: number;
    answer_shown: boolean;
    unchecked: number;
    answerEach: boolean;
    revealed: number[];
  }>;
}

function view(o: Opts): AdminView {
  const kinds = o.kinds ?? ["jeopardy", "free", "jeopardy"];
  const f = o.free;
  const answers: Record<string, Record<string, { text: string; option: null; stake: boolean }>> = {};
  for (let i = 0; i < (f?.unchecked ?? 0); i++) answers[String(11 + i)] = { a: { text: "x", option: null, stake: false } };
  return {
    quiz: { title: "Демо-квиз", rounds: kinds.map((k, i) => round(k, i, f?.answerEach ?? false)) },
    state: {
      stage: o.stage,
      round_index: o.round_index ?? -1,
      teams: [
        { id: "a", name: "Котики" },
        { id: "b", name: "Бобры" },
        { id: "c", name: "Совы" },
      ],
      jeopardy: o.jeopardy
        ? { phase: "board", played: [], chooser_team_id: "a", question_id: null, answering_team_id: null, excluded: [], starts_at: null, buttons: "closed", stage: 0, ...o.jeopardy }
        : null,
      free: f
        ? {
            phase: f.phase ?? "question",
            index: f.index ?? 0,
            timer: { status: f.timer ?? "idle" },
            review_index: f.review_index ?? 0,
            answer_shown: f.answer_shown ?? false,
            answers,
            marks: {},
            opened: Object.keys(answers).map(Number),
            revealed: f.revealed ?? [],
          }
        : null,
    },
  } as unknown as AdminView;
}

const ALL_J = [1, 2, 3, 4, 5, 6];
const jView = (phase: string, played: number[], round_index = 0, extra: Partial<JeopardyState> = {}) =>
  view({ stage: "jeopardy", round_index, jeopardy: { phase, played, ...extra } as Partial<JeopardyState> });
const fView = (free: Opts["free"], round_index = 1, kinds?: RoundKind[]) => view({ stage: "free", round_index, free, kinds });

test("stageTitle: lobby, intro, jeopardy, review", () => {
  assert.equal(stageTitle(view({ stage: "lobby" })), "Лобби · Демо-квиз");
  assert.equal(stageTitle(view({ stage: "intro", round_index: 0 })), "Тур 1 из 3 · Заставка · Разминка");
  assert.equal(stageTitle(jView("board", [1, 2])), "Тур 1 из 3 · Своя игра · Разминка");
  assert.equal(stageTitle(fView({ phase: "review", review_index: 2, answer_shown: true })), "Тур 2 из 3 · Свободный ввод · Разбор · Литература");
});

test("round without a title is called Без названия", () => {
  const v = view({ stage: "intro", round_index: 0 });
  v.quiz.rounds[0].title = "";
  assert.equal(stageTitle(v), "Тур 1 из 3 · Заставка · Без названия");
});

test("roundProgress: jeopardy unfinished while cells left or question open", () => {
  assert.equal(roundProgress(jView("board", [1, 2])).unfinished, true);
  for (const phase of ["question", "secret"]) assert.equal(roundProgress(jView(phase, ALL_J)).unfinished, true, phase);
  for (const phase of ["board", "answer"]) assert.equal(roundProgress(jView(phase, ALL_J)).unfinished, false, phase);
});

test("free questions title has no Разбор", () => {
  assert.equal(stageTitle(fView({ index: 0 })), "Тур 2 из 3 · Свободный ввод · Литература");
});

test("finished: title Игра окончена", () => {
  assert.equal(stageTitle(view({ stage: "finished", round_index: 2 })), "Игра окончена");
});

test("stepConfirm: next_round from intro is null", () => {
  assert.equal(stepConfirm(view({ stage: "intro", round_index: 0 }), "next_round"), null);
});

test("stepConfirm: next_round unfinished free round lists unchecked count", () => {
  const v = fView({ phase: "review", review_index: 2, answer_shown: true, unchecked: 2 });
  assert.deepEqual(roundProgress(v), { unchecked: 2, unfinished: true });
  assert.deepEqual(stepConfirm(v, "next_round"), {
    title: "Тур не закончен",
    message: "Есть неразобранные ответы или несыгранные вопросы. Не проверено ответов: 2. Перейти к следующему туру? Вернуться будет нельзя.",
    confirmLabel: "Перейти",
    danger: true,
  });
  assert.equal(
    stepConfirm(fView({ index: 0 }), "next_round")?.message,
    "Есть неразобранные ответы или несыгранные вопросы. Перейти к следующему туру? Вернуться будет нельзя.",
  );
});

test("stepConfirm: next_round finished round asks plainly", () => {
  const plain = { title: "Перейти к следующему туру?", confirmLabel: "Перейти" };
  assert.deepEqual(stepConfirm(jView("answer", ALL_J), "next_round"), plain);
  assert.deepEqual(stepConfirm(fView({ phase: "review", review_index: 2, answer_shown: true }), "next_round"), plain);
});

test("stepConfirm: finish_game warns only for unfinished free round", () => {
  assert.deepEqual(stepConfirm(fView({ phase: "review", unchecked: 1 }), "finish_game"), {
    title: "Тур не закончен",
    message: "Есть неразобранные ответы или несыгранные вопросы. Не проверено ответов: 1. Завершить игру и показать победителя?",
    confirmLabel: "Завершить",
    danger: true,
  });
  assert.equal(
    stepConfirm(fView({ index: 0 }), "finish_game")?.message,
    "Есть неразобранные ответы или несыгранные вопросы. Завершить игру и показать победителя?",
  );
  const plain = { title: "Завершить игру и показать победителя?", confirmLabel: "Завершить" };
  assert.deepEqual(stepConfirm(jView("board", [1], 2), "finish_game"), plain);
  assert.deepEqual(stepConfirm(view({ stage: "intro", round_index: 0 }), "finish_game"), plain);
});

test("stepConfirm: start_review early vs on time", () => {
  const early = { title: "Начать разбор?", message: "Вернуться к вопросам этого тура будет нельзя.", confirmLabel: "Начать разбор" };
  assert.deepEqual(stepConfirm(fView({ index: 1, timer: "finished" }), "start_review"), early);
  assert.deepEqual(stepConfirm(fView({ index: 2, timer: "running" }), "start_review"), early);
  assert.deepEqual(stepConfirm(fView({ index: 2, timer: "paused" }), "start_review"), early);
  assert.equal(stepConfirm(fView({ index: 2, timer: "finished" }), "start_review"), null);
  assert.equal(stepConfirm(fView({ index: 2, timer: "idle" }), "start_review"), null);
});

test("stepConfirm: close_game", () => {
  assert.deepEqual(stepConfirm(view({ stage: "lobby" }), "close_game"), {
    title: "Закрыть игру?",
    message: "Экран и телефоны вернутся в ожидание.",
    confirmLabel: "Закрыть игру",
    danger: true,
  });
});

test("stepConfirm: start_game names the teams that joined", () => {
  assert.deepEqual(stepConfirm(view({ stage: "lobby" }), "start_game"), {
    title: "Начать игру?",
    message: "Подключилось команд: 3 (Котики, Бобры, Совы).",
    confirmLabel: "Старт",
  });
  const empty = view({ stage: "lobby" });
  empty.state.teams = [];
  assert.deepEqual(stepConfirm(empty, "start_game"), {
    title: "Начать игру без команд?",
    message: "Ещё ни одна команда не подключилась.",
    confirmLabel: "Старт",
    danger: true,
  });
});

test("the standings cover the intro: the main button shows it first", () => {
  const v = view({ stage: "intro", round_index: 1 });
  v.state.overlay = "leaderboard";
  const m = columnPlan(v).main;
  assert.deepEqual(m.kind === "button" && [m.button.label, m.button.run, m.button.keys], [
    "Показать заставку тура",
    { type: "send", command: { type: "set_overlay", overlay: null } },
    [],
  ]);
  assert.deepEqual(menuItems(v).map((i) => i.label), ["Начать тур без заставки", "Пропустить тур", "Завершить игру"]);
});

test("stepConfirm: start_round is null", () => {
  assert.equal(stepConfirm(view({ stage: "intro", round_index: 0 }), "start_round"), null);
});

// ---------- column plan ----------

const main = (v: AdminView) => columnPlan(v).main;
const btn = (key: string, label: string, run: ColumnButton["run"], keys: ColumnButton["keys"], tone: ColumnButton["tone"] = "main"): ColumnButton => ({ key, label, run, keys, tone });
const step = (action: string) => ({ type: "step", action }) as ColumnButton["run"];
const send = (command: object) => ({ type: "send", command }) as ColumnButton["run"];
const stepSlot = (action: string, label: string) => ({ kind: "button", button: btn(action, label, step(action), []) });

test("lobby / intro / finished: step buttons without keys", () => {
  assert.deepEqual(main(view({ stage: "lobby" })), stepSlot("start_game", "Старт"));
  assert.deepEqual(main(view({ stage: "intro", round_index: 0 })), stepSlot("start_round", "Начать тур"));
  assert.deepEqual(main(view({ stage: "finished", round_index: 2 })), stepSlot("close_game", "Закрыть игру"));
  for (const v of [view({ stage: "lobby" }), view({ stage: "intro", round_index: 0 }), view({ stage: "finished", round_index: 2 })]) {
    assert.deepEqual(columnPlan(v).secondary, []);
    assert.equal(columnPlan(v).skipQuestion, false);
  }
});

test("jeopardy board: placeholder while cells are left, step when all played", () => {
  assert.deepEqual(main(jView("board", [1, 2])), { kind: "placeholder", text: "Выберите вопрос в сетке" });
  assert.deepEqual(main(jView("board", ALL_J)), stepSlot("next_round", "След. тур →"));
  assert.deepEqual(main(jView("board", [21, 22, 23, 24, 25, 26], 2)), stepSlot("finish_game", "Завершить игру"));
});

test("jeopardy answer: К сетке → on Space and Esc, even when all played", () => {
  for (const played of [[1], ALL_J])
    assert.deepEqual(main(jView("answer", played)), { kind: "button", button: btn("to_board", "К сетке →", send({ type: "to_board" }), ["space", "escape"]) });
});

test("jeopardy question: open buttons while revealing or bar, placeholder when open", () => {
  const q = { question_id: 2 };
  const open = { kind: "button", button: btn("open_buttons", "Открыть кнопки", send({ type: "open_buttons" }), ["space"]) };
  assert.deepEqual(main(jView("question", [2], 0, { ...q, starts_at: 100 })), open);
  assert.deepEqual(main(jView("question", [2], 0, { ...q, buttons: "bar" })), open);
  assert.deepEqual(main(jView("question", [2], 0, { ...q, buttons: "open" })), { kind: "placeholder", text: "Ждём нажатия…" });
});

test("jeopardy question: judge pair with value, minus only when on", () => {
  const v = jView("question", [2], 0, { question_id: 2, buttons: "locked", answering_team_id: "b" });
  const plan = columnPlan(v);
  assert.equal(plan.main.kind, "judge");
  if (plan.main.kind !== "judge") return;
  assert.deepEqual(plan.main.ok, btn("judge_ok:b", "✓ Верно +200", send({ type: "judge", correct: true }), ["plus"], "ok"));
  assert.deepEqual(plan.main.no, btn("judge_no:b", "✗ Неверно \u2212200", send({ type: "judge", correct: false }), ["minus"], "no"));
  v.quiz.rounds[0].minus_on_wrong = false;
  const plain = columnPlan(v).main;
  assert.equal(plain.kind === "judge" && plain.no.label, "✗ Неверно");
});

test("jeopardy question: secondary is the same in all question states", () => {
  const reveal = [btn("reveal", "Показать ответ", send({ type: "reveal" }), [], "default")];
  const states: Partial<JeopardyState>[] = [
    { question_id: 2, starts_at: 100 },
    { question_id: 2, buttons: "open" },
    { question_id: 2, buttons: "locked", answering_team_id: "b" },
  ];
  for (const extra of states) {
    const plan = columnPlan(jView("question", [2], 0, extra));
    assert.deepEqual(plan.secondary, reveal);
    assert.equal(plan.skipQuestion, true);
  }
});

test("jeopardy secret: recipients exclude the chooser", () => {
  const plan = columnPlan(jView("secret", [2], 0, { question_id: 2, chooser_team_id: "a" }));
  assert.equal(plan.main.kind, "recipients");
  if (plan.main.kind !== "recipients") return;
  assert.deepEqual(plan.main.buttons.map((b) => b.label), ["Бобры", "Совы"]);
  assert.deepEqual(plan.main.buttons[0], btn("recipient:b", "Бобры", send({ type: "set_secret_recipient", team_id: "b" }), [], "default"));
  assert.deepEqual(plan.main.buttons[1].run, send({ type: "set_secret_recipient", team_id: "c" }));
  assert.deepEqual(plan.secondary, []);
  assert.equal(plan.skipQuestion, true);
});

test("free questions: timer cycle, then next question or review", () => {
  const idle = columnPlan(fView({ index: 0, timer: "idle" }));
  assert.deepEqual(idle.main, { kind: "button", button: btn("timer_start", "▶ Запустить таймер", send({ type: "timer_start" }), ["space"]) });
  assert.deepEqual(idle.secondary, []);
  const sec = [
    btn("timer_add", "+10 с", send({ type: "timer_add" }), [], "default"),
    btn("timer_finish", "Завершить", send({ type: "timer_finish" }), [], "default"),
  ];
  const running = columnPlan(fView({ index: 2, timer: "running" }));
  assert.deepEqual(running.main, { kind: "button", button: btn("timer_pause", "⏸ Пауза", send({ type: "timer_pause" }), ["space"]) });
  assert.deepEqual(running.secondary, sec);
  const paused = columnPlan(fView({ index: 2, timer: "paused" }));
  assert.deepEqual(paused.main, { kind: "button", button: btn("timer_resume", "▶ Продолжить", send({ type: "timer_resume" }), ["space"]) });
  assert.deepEqual(paused.secondary, sec);
  assert.deepEqual(main(fView({ index: 0, timer: "finished" })), {
    kind: "button",
    button: btn("free_goto:1", "Следующий вопрос →", { type: "free_goto", index: 1 }, ["space"]),
  });
  assert.deepEqual(main(fView({ index: 2, timer: "finished" })), {
    kind: "button",
    button: btn("start_review", "Начать разбор", step("start_review"), ["space"]),
  });
});

test("review: show answer, next question, then next round", () => {
  assert.deepEqual(main(fView({ phase: "review", review_index: 0, answer_shown: false })), {
    kind: "button",
    button: btn("review_show_answer", "Показать ответ", send({ type: "review_show_answer" }), ["space"]),
  });
  assert.deepEqual(main(fView({ phase: "review", review_index: 0, answer_shown: true })), {
    kind: "button",
    button: btn("review_goto:1", "Следующий вопрос →", send({ type: "review_goto", index: 1 }), ["space"]),
  });
  assert.deepEqual(main(fView({ phase: "review", review_index: 2, answer_shown: true })), stepSlot("next_round", "След. тур →"));
  assert.deepEqual(main(fView({ phase: "review", review_index: 2, answer_shown: true }, 2, ["jeopardy", "jeopardy", "free"])), stepSlot("finish_game", "Завершить игру"));
});

test("step actions have no keys, except «Начать разбор» after the last question's timer", () => {
  const views = [
    view({ stage: "lobby" }),
    view({ stage: "intro", round_index: 0 }),
    jView("board", ALL_J),
    jView("board", [21, 22, 23, 24, 25, 26], 2),
    fView({ index: 2, timer: "finished" }),
    fView({ phase: "review", review_index: 2, answer_shown: true }),
    view({ stage: "finished", round_index: 2 }),
  ];
  for (const v of views) {
    const p = columnPlan(v);
    const all = [...p.secondary, ...(p.main.kind === "button" ? [p.main.button] : [])];
    for (const b of all) if (b.run.type === "step" && b.key !== "start_review") assert.deepEqual(b.keys, [], b.key);
  }
});

test("Space walks the whole review: start, answer, next, …, then stops before the next round", () => {
  // what Space presses at each point of a 3-question round, in order
  const spaceKey = (v: AdminView) => {
    const m = columnPlan(v).main;
    return m.kind === "button" && m.button.keys.includes("space") ? m.button.key : null;
  };
  const walk = [
    fView({ index: 2, timer: "finished" }),
    fView({ phase: "review", review_index: 0, answer_shown: false }),
    fView({ phase: "review", review_index: 0, answer_shown: true }),
    fView({ phase: "review", review_index: 1, answer_shown: false }),
    fView({ phase: "review", review_index: 1, answer_shown: true }),
    fView({ phase: "review", review_index: 2, answer_shown: false }),
    fView({ phase: "review", review_index: 2, answer_shown: true }),
  ].map(spaceKey);
  assert.deepEqual(walk, ["start_review", "review_show_answer", "review_goto:1", "review_show_answer", "review_goto:2", "review_show_answer", null]);
  // «Начать разбор» on Space needs no confirmation there: the round is over
  assert.equal(stepConfirm(fView({ index: 2, timer: "finished" }), "start_review"), null);
});

test("planKey changes on every review step, so a double Space makes one step", () => {
  const keys = [
    fView({ index: 2, timer: "finished" }),
    fView({ phase: "review", review_index: 0, answer_shown: false }),
    fView({ phase: "review", review_index: 0, answer_shown: true }),
    fView({ phase: "review", review_index: 1, answer_shown: false }),
  ].map((v) => planKey(columnPlan(v)));
  for (let i = 1; i < keys.length; i++) assert.notEqual(keys[i], keys[i - 1]);
});

test("planKey changes when another team answers for the same value", () => {
  const judge = (team: string) => planKey(columnPlan(jView("question", [2], 0, { question_id: 2, buttons: "locked", answering_team_id: team })));
  assert.notEqual(judge("b"), judge("c"));
  assert.equal(judge("b"), judge("b"));
});

test("planKey changes when the timer finishes by itself", () => {
  assert.notEqual(planKey(columnPlan(fView({ index: 2, timer: "running" }))), planKey(columnPlan(fView({ index: 2, timer: "finished" }))));
  assert.equal(planKey(columnPlan(fView({ index: 0 }))), planKey(columnPlan(fView({ index: 0 }))));
});

test("menu: steps that are not the main button", () => {
  const item = (action: string, label: string) => ({ action, label });
  const finish = item("finish_game", "Завершить игру");
  const next = item("next_round", "След. тур →");
  const noReview = item("next_round", "След. тур без разбора");
  const review = item("start_review", "Начать разбор");
  assert.deepEqual(menuItems(view({ stage: "lobby" })), [item("close_game", "Закрыть игру")]);
  assert.deepEqual(menuItems(view({ stage: "intro", round_index: 0 })), [item("next_round", "Пропустить тур"), finish]);
  assert.deepEqual(menuItems(view({ stage: "intro", round_index: 2 })), [finish]);
  assert.deepEqual(menuItems(jView("board", [1, 2])), [next, finish]);
  assert.deepEqual(menuItems(jView("board", ALL_J)), [finish]);
  assert.deepEqual(menuItems(jView("board", [21], 2)), [finish]);
  assert.deepEqual(menuItems(jView("board", [21, 22, 23, 24, 25, 26], 2)), []);
  assert.deepEqual(menuItems(fView({ index: 0 })), [review, noReview, finish]);
  assert.deepEqual(menuItems(fView({ index: 2, timer: "finished" })), [noReview, finish]);
  assert.deepEqual(menuItems(fView({ index: 0 }, 2, ["jeopardy", "jeopardy", "free"])), [review, finish]);
  assert.deepEqual(menuItems(fView({ phase: "review", review_index: 0 })), [next, finish]);
  assert.deepEqual(menuItems(fView({ phase: "review", review_index: 2, answer_shown: true })), [finish]);
  assert.deepEqual(menuItems(fView({ phase: "review", review_index: 2, answer_shown: true }, 2, ["jeopardy", "jeopardy", "free"])), []);
  assert.deepEqual(menuItems(view({ stage: "finished", round_index: 2 })), []);
});

// ---------- the answer right after each question ----------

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

/** Question 1 of the first round gets hint stages with these prices. */
function withStages(v: AdminView, ...values: number[]): AdminView {
  v.quiz.rounds[0].categories[0].questions[0].stages = values.map((value) => ({ media: null, value }));
  return v;
}
const nextHint = (value: number, stage = 0, tone: ColumnButton["tone"] = "default") =>
  btn(`next_stage:${stage}`, `Следующая подсказка · ${value}`, send({ type: "next_stage" }), [], tone);

test("jeopardy question: judge shows the price of the current stage", () => {
  const v = withStages(jView("question", [1], 0, { question_id: 1, buttons: "locked", answering_team_id: "b", stage: 1 }), 50);
  const plan = columnPlan(v);
  assert.equal(plan.main.kind === "judge" && plan.main.ok.label, "✓ Верно +50");
  assert.equal(plan.main.kind === "judge" && plan.main.no.label, "✗ Неверно \u221250");
});

test("jeopardy question: next hint is a secondary button while waiting for a buzz", () => {
  const plan = columnPlan(withStages(jView("question", [1], 0, { question_id: 1, buttons: "open" }), 50));
  assert.deepEqual(plan.main, { kind: "placeholder", text: "Ждём нажатия…" });
  assert.deepEqual(plan.secondary[0], nextHint(50));
  assert.equal(plan.secondary[1].key, "reveal");
});

test("jeopardy question: next hint is the main button when everyone is out", () => {
  const plan = columnPlan(withStages(jView("question", [1], 0, { question_id: 1, buttons: "closed", excluded: ["a", "b", "c"] }), 50, 25));
  assert.deepEqual(plan.main, { kind: "button", button: nextHint(50, 0, "main") });
  assert.deepEqual(plan.secondary.map((b) => b.key), ["reveal"]);
});

test("jeopardy question: no next hint on the last stage or while a team answers", () => {
  const keys = (v: AdminView) => {
    const plan = columnPlan(v);
    return [...(plan.main.kind === "button" ? [plan.main.button.key] : []), ...plan.secondary.map((b) => b.key)];
  };
  assert.ok(!keys(withStages(jView("question", [1], 0, { question_id: 1, buttons: "open", stage: 1 }), 50)).some((k) => k.startsWith("next_stage")));
  assert.ok(!keys(withStages(jView("question", [1], 0, { question_id: 1, buttons: "locked", answering_team_id: "b" }), 50)).some((k) => k.startsWith("next_stage")));
});

test("jeopardyWait: revealing, bar, open buttons, everyone out at this stage", () => {
  assert.equal(jeopardyWait({ starts_at: 100, buttons: "closed" }), "revealing");
  assert.equal(jeopardyWait({ starts_at: null, buttons: "bar" }), "bar");
  assert.equal(jeopardyWait({ starts_at: null, buttons: "open" }), "open");
  assert.equal(jeopardyWait({ starts_at: null, buttons: "closed" }), "stage_over");
});
