import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdminView } from "../src/lib/types.ts";
import { answerLabel, bonusLabel, referenceAnswer, hasAnswer, markCommand, markLabels, owedMarks, uncheckedCount, withBonus } from "../src/admin/console/check.ts";

type Marks = Record<string, Record<string, boolean | null>>;
type Answers = Record<string, Record<string, { text: string; option: number | null; stake: boolean }>>;

function view(free: { answers: Answers; marks: Marks; opened: number[] } | null): AdminView {
  const ids = new Set<string>();
  for (const per of Object.values(free?.answers ?? {})) for (const id of Object.keys(per)) ids.add(id);
  return { state: { free, teams: [...ids].map((id) => ({ id })) } } as unknown as AdminView;
}
const ans = (text: string) => ({ text, option: null, stake: false });

test("answered with null mark is counted", () => {
  assert.equal(uncheckedCount(view({ answers: { "1": { a: ans("x") } }, marks: { "1": { a: null } }, opened: [1] })), 1);
});

test("answered with true or false mark is not counted", () => {
  const v = view({ answers: { "1": { a: ans("x"), b: ans("y") } }, marks: { "1": { a: true, b: false } }, opened: [1] });
  assert.equal(uncheckedCount(v), 0);
});

test("answered with missing mark key is counted", () => {
  assert.equal(uncheckedCount(view({ answers: { "1": { a: ans("x") } }, marks: {}, opened: [1] })), 1);
});

test("no answer is not counted", () => {
  const v = view({ answers: { "1": { a: ans("  "), b: { text: "", option: null, stake: true } } }, marks: { "1": {} }, opened: [1] });
  assert.equal(uncheckedCount(v), 0);
});

test("option answer counts as answered", () => {
  const v = view({ answers: { "1": { a: { text: "", option: 0, stake: false } } }, marks: {}, opened: [1] });
  assert.equal(uncheckedCount(v), 1);
});

test("questions not opened are not counted", () => {
  assert.equal(uncheckedCount(view({ answers: { "1": { a: ans("x") }, "2": { a: ans("y") } }, marks: {}, opened: [2] })), 1);
});

test("returns 0 when free is null", () => {
  assert.equal(uncheckedCount(view(null)), 0);
});

test("answers of deleted teams are not counted", () => {
  const v = {
    state: {
      teams: [{ id: "a" }],
      free: { answers: { "1": { a: ans("x"), gone: ans("y") } }, marks: { "1": {} }, opened: [1] },
    },
  } as unknown as AdminView;
  assert.equal(uncheckedCount(v), 1);
});

test("answerLabel: text as is, an option as «B. вариант»", () => {
  const q = { options: ["Москва", "Париж", "Рим"] };
  assert.equal(answerLabel(q, { text: "Лондон", option: null }), "Лондон");
  assert.equal(answerLabel(q, { text: "", option: 1 }), "B. Париж");
  assert.equal(answerLabel({ options: [] }, { text: "", option: null }), "");
});

test("markCommand: sets the mark, clicking the active one clears it, carries the answer", () => {
  const a = { text: "Париж", option: 1, extra: "", stake: true };
  const base = { type: "mark", question_id: 7, team_id: "a", text: "Париж", option: 1, extra: "", part: "main" };
  assert.deepEqual(markCommand(7, "a", a, null, true), { ...base, correct: true });
  assert.deepEqual(markCommand(7, "a", a, true, false), { ...base, correct: false });
  assert.deepEqual(markCommand(7, "a", a, true, true), { ...base, correct: null });
  assert.deepEqual(markCommand(7, "a", a, false, false), { ...base, correct: null });
});

function viewWithBonus(free: { answers: Answers; marks: Marks; bonus_marks: Marks; opened: number[] }, options: string[] = ["А", "Б"]): AdminView {
  const v = view(free) as unknown as { quiz: unknown; state: { round_index: number } };
  v.quiz = { rounds: [{ questions: [{ id: 1, bonus: 1, options }] }] };
  v.state.round_index = 0;
  return v as unknown as AdminView;
}

test("extra alone counts as an answer", () => {
  assert.equal(hasAnswer({ text: "", option: null, extra: "1837" }), true);
  assert.equal(hasAnswer({ text: "", option: null, extra: "  " }), false);
});

test("unchecked bonus of a question with options is counted on top of the main mark", () => {
  const v = viewWithBonus({ answers: { "1": { a: ans("x") } }, marks: { "1": { a: true } }, bonus_marks: { "1": { a: null } }, opened: [1] });
  assert.equal(uncheckedCount(v), 1);
});

test("undecided bonus of a text question is not counted", () => {
  const v = viewWithBonus({ answers: { "1": { a: ans("x") } }, marks: { "1": { a: true } }, bonus_marks: { "1": { a: null } }, opened: [1] }, []);
  assert.equal(uncheckedCount(v), 0);
});

test("owedMarks: the main mark, plus the bonus only with options", () => {
  const text = { bonus: 1, options: [] };
  const opts = { bonus: 1, options: ["А", "Б"] };
  const none = { bonus: 0, options: ["А", "Б"] };
  assert.equal(owedMarks(text, null, null), 1);
  assert.equal(owedMarks(text, true, null), 0);
  assert.equal(owedMarks(opts, null, null), 2);
  assert.equal(owedMarks(opts, true, null), 1);
  assert.equal(owedMarks(opts, false, false), 0);
  assert.equal(owedMarks(none, true, null), 0);
});

test("bonusLabel: undecided, given, not given", () => {
  assert.equal(bonusLabel(null), "бонус ?");
  assert.equal(bonusLabel(true), "бонус ✓");
  assert.equal(bonusLabel(false), "бонус ✗");
});

test("markLabels: a stake shows what ✓ and ✗ give, a plain answer only the marks", () => {
  assert.deepEqual(markLabels(3, true), { ok: "✓ +6", no: "✗ \u22123" });
  assert.deepEqual(markLabels(3, false), { ok: "✓", no: "✗" });
});

test("checked bonus and an unchecked main mark count once", () => {
  const v = viewWithBonus({ answers: { "1": { a: ans("x") } }, marks: { "1": { a: null } }, bonus_marks: { "1": { a: false } }, opened: [1] });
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

test("withBonus shows the alternatives of a text question before the bonus", () => {
  const q = { bonus: 0, bonus_answer: "", options: [], alt_answers: "Питер\n\n  СПб \r\n" };
  assert.equal(withBonus("Санкт-Петербург", q), "Санкт-Петербург · тоже: Питер, СПб");
  assert.equal(withBonus("Санкт-Петербург", { ...q, bonus: 1, bonus_answer: "1703" }), "Санкт-Петербург · тоже: Питер, СПб · доп.: 1703");
  // a question with options is scored by the option: its alternatives are not used
  assert.equal(withBonus("B. Au", { ...q, options: ["Ag", "Au"] }), "B. Au");
  assert.equal(withBonus("Москва", { ...q, alt_answers: " \n" }), "Москва");
});

test("referenceAnswer: the right option for a choice, else the text", () => {
  assert.equal(referenceAnswer({ answer: "", options: ["Ag", "Au"], correct_option: 1 }), "B. Au");
  assert.equal(referenceAnswer({ answer: "", options: ["Ag", "Au"], correct_option: null }), "—");
  assert.equal(referenceAnswer({ answer: "Пушкин", options: [], correct_option: null }), "Пушкин");
  assert.equal(referenceAnswer({ answer: "", options: [], correct_option: null }), "—");
});
