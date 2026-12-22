import { test } from "node:test";
import assert from "node:assert/strict";
import type { QuizData } from "../src/lib/types.ts";
import { startProblems } from "../src/admin/startCheck.ts";

const q = (over: object = {}) => ({
  text: "Q",
  answer: "A",
  media: null,
  options: [],
  correct_option: null,
  bonus: 0,
  bonus_answer: "",
  is_secret: false,
  stages: [],
  value: 100,
  ...over,
});

test("a filled quiz has no problems", () => {
  const quiz = { rounds: [{ kind: "free", categories: [], questions: [q(), q()] }] } as unknown as QuizData;
  assert.deepEqual(startProblems(quiz), []);
});

test("lists incomplete questions with their place and reasons, and empty rounds", () => {
  const quiz = {
    rounds: [
      { kind: "free", categories: [], questions: [q(), q({ answer: "" }), q({ options: ["x", "y"], answer: "", bonus: 1 })] },
      {
        kind: "jeopardy",
        questions: [],
        categories: [
          { name: "Кино", questions: [q({ value: 100 }), q({ value: 200, text: "" })] },
          { name: "", questions: [q({ value: 300, answer: " " })] },
        ],
      },
      { kind: "free", categories: [], questions: [] },
    ],
  } as unknown as QuizData;
  assert.deepEqual(startProblems(quiz), [
    { place: "Тур 1 · вопрос 2", reasons: ["нет ответа"] },
    { place: "Тур 1 · вопрос 3", reasons: ["не отмечен верный вариант", "нет доп. ответа"] },
    { place: "Тур 2 · Кино · 200", reasons: ["нет текста"] },
    { place: "Тур 2 · без названия · 300", reasons: ["нет ответа"] },
    { place: "Тур 3", reasons: ["нет вопросов"] },
  ]);
});
