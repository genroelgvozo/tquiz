import { test } from "node:test";
import assert from "node:assert/strict";
import { lobbyTitleScale } from "../src/screen/lobbyTitle.ts";

// n characters of four-letter words: «аааа аааа ааа…», never ending with a space
const words = (n: number) => Array.from({ length: n }, (_, i) => (i % 5 === 4 ? " " : "а")).join("");

test("lobby title scale by length", () => {
  assert.equal(lobbyTitleScale("Свояк и ЧГК"), 1);
  assert.equal(lobbyTitleScale(words(16)), 1);
  assert.equal(lobbyTitleScale(words(17)), 0.8);
  assert.equal(lobbyTitleScale(words(26)), 0.8);
  assert.equal(lobbyTitleScale(words(27)), 0.66);
  assert.equal(lobbyTitleScale(`  ${words(16)}  `), 1); // edge spaces don't count
  assert.equal(lobbyTitleScale(""), 1);
});

test("lobby title scale keeps the longest word on one line", () => {
  assert.equal(lobbyTitleScale("Викторина"), 0.77); // 7 letters fit a line at scale 1
  assert.equal(lobbyTitleScale("Интеллектуальный квиз"), 0.43); // min(0.8 by length, 7 / 16)
  assert.equal(lobbyTitleScale("Новогодний квиз для отдела продаж"), 0.66); // the length rule is smaller here
  assert.equal(lobbyTitleScale("Новогоднийсуперквизотделапродаж2026"), 0.4); // never below 0.4, the word breaks
});
