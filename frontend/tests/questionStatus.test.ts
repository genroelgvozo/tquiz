import { test } from "node:test";
import assert from "node:assert/strict";
import type { QuestionData, RoundData } from "../src/lib/types.ts";
import { incompleteCount, missingParts } from "../src/admin/questionStatus.ts";

const AUDIO = { filename: "a.mp3", kind: "audio" as const, url: "/media/a.mp3" };
const q = (over: Partial<QuestionData> = {}) => ({ text: "Q", answer: "A", media: null, answer_media: null, options: [], correct_option: null, bonus: 0, bonus_answer: "", is_secret: false, stages: [], ...over });

test("filled question is complete", () => {
  assert.deepEqual(missingParts(q()), []);
});

test("no text and no media", () => {
  assert.deepEqual(missingParts(q({ text: "  " })), ["нет текста"]);
});

test("media without text is fine", () => {
  assert.deepEqual(missingParts(q({ text: "", media: AUDIO })), []);
});

test("empty answer", () => {
  assert.deepEqual(missingParts(q({ answer: " " })), ["нет ответа"]);
});

test("the answer's media stands for a written answer, not for the right option", () => {
  assert.deepEqual(missingParts(q({ answer: "", answer_media: AUDIO })), []);
  assert.deepEqual(missingParts(q({ options: ["x", "y"], answer: "", answer_media: AUDIO })), ["не отмечен верный вариант"]);
});

test("options without correct one", () => {
  assert.deepEqual(missingParts(q({ options: ["x", "y"], correct_option: null, answer: "" })), ["не отмечен верный вариант"]);
});

test("options with correct one need no text answer", () => {
  assert.deepEqual(missingParts(q({ options: ["x", "y"], correct_option: 1, answer: "" })), []);
});

test("several reasons are all listed", () => {
  assert.deepEqual(missingParts(q({ text: "", answer: "" })), ["нет текста", "нет ответа"]);
});

test("incompleteCount counts jeopardy categories and free questions", () => {
  const jeopardy = {
    kind: "jeopardy",
    categories: [{ questions: [q(), q({ answer: "" })] }, { questions: [q({ text: "" }), q()] }],
    questions: [],
  } as unknown as RoundData;
  assert.equal(incompleteCount(jeopardy), 2);
  const free = { kind: "free", categories: [], questions: [q(), q({ options: ["x"] }), q({ answer: "" })] } as unknown as RoundData;
  assert.equal(incompleteCount(free), 2);
});

test("bonus without its answer", () => {
  assert.deepEqual(missingParts(q({ bonus: 1, bonus_answer: " " })), ["нет доп. ответа"]);
  assert.deepEqual(missingParts(q({ bonus: 0, bonus_answer: "" })), []);
  assert.deepEqual(missingParts(q({ bonus: 1, bonus_answer: "1837" })), []);
});

test("an empty hint is named, a hint with only a text is filled", () => {
  const stages = [
    { media: AUDIO, text: "", value: 50 },
    { media: null, text: "  ", value: 25 },
  ];
  assert.deepEqual(missingParts(q({ stages })), ["пустая подсказка 2"]);
  assert.deepEqual(missingParts(q({ stages: [stages[1], stages[0]] })), ["пустая подсказка 1"]);
  assert.deepEqual(missingParts(q({ stages: [{ media: null, text: "Снят в 1994", value: 25 }] })), []);
  assert.deepEqual(missingParts(q({ stages, is_secret: true })), []);
});
