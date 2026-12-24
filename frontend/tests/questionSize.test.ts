import { test } from "node:test";
import assert from "node:assert/strict";
import { answerSize, optionsSize, questionTextSize, wantedTextSize } from "../src/screen/questionSize.ts";

const lines = (n: number) => Array(n).fill("Мороз и солнце; день чудесный!").join("\n");

test("question text: a long poem is set smaller", () => {
  assert.equal(questionTextSize("Кто автор?", false), 2);
  assert.equal(questionTextSize("", false), 2);
  assert.equal(questionTextSize(lines(7), false), 2);
  assert.equal(questionTextSize(lines(8), false), 1.7);
  assert.equal(questionTextSize(lines(40), false), 1.2);
});

test("question text above a picture or options gets less room", () => {
  assert.equal(questionTextSize(lines(3), true), 2);
  assert.equal(questionTextSize(lines(4), true), 1.45);
});

test("options: short ones are the largest, the longest one sets the size for all", () => {
  assert.equal(optionsSize(["Сидней", "Мельбурн", "Канберра", "Перт"], false), 2);
  assert.equal(optionsSize(["Город построен специально как столица между двумя крупными городами", "Нет", "Да"], false), 1.45);
  assert.equal(optionsSize(["Первый", "Второй", "Третий", "Четвертый"], true), 1.5);
});

test("answer line: a long one under options is set smaller", () => {
  assert.equal(answerSize("Канберра", true), 2);
  assert.equal(answerSize("а".repeat(67), true), 1.2);
  assert.equal(answerSize("а".repeat(67), false), 2);
});

test("options: a long word is set smaller instead of breaking", () => {
  assert.equal(optionsSize(["Электростанция", "Да"], false), 2); // 14 letters
  assert.equal(optionsSize(["Достопримечательность", "Да"], false), 1.45); // 21 letters
  assert.equal(optionsSize(["Человеконенавистничество", "Да"], false), 1.2); // 24 letters
  assert.equal(optionsSize(["Санкт-Петербургский", "Да"], false), 2); // breaks at the hyphen
  assert.equal(optionsSize(["Александр\u00a0Сергеевич", "Да"], false), 1.7); // held together, 19 letters
});

test("the text on the «Wanted» sheet shrinks with its length, its longest word and a picture", () => {
  assert.equal(wantedTextSize("Гринч", false), 3.4);
  assert.equal(wantedTextSize("достопримечательность", false), 1.5);
  const long = "слово ".repeat(25).trim();
  assert.ok(wantedTextSize(long, false) < 2.2);
  assert.ok(wantedTextSize(long, true) < wantedTextSize(long, false));
});
