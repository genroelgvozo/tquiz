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
  assert.equal(lobbyTitleScale(words(40)), 0.66);
  assert.equal(lobbyTitleScale(words(41)), 0.53);
  assert.equal(lobbyTitleScale(words(60)), 0.53);
  assert.equal(lobbyTitleScale(words(61)), 0.43); // with 8 teams the title still leaves room on the screen
  assert.equal(lobbyTitleScale(`  ${words(16)}  `), 1); // edge spaces don't count
  assert.equal(lobbyTitleScale(""), 1);
});

test("lobby title scale keeps the longest word on one line", () => {
  assert.equal(lobbyTitleScale("Шахматы"), 0.85); // 6 letters fit a line at scale 1, wide letters included
  assert.equal(lobbyTitleScale("Викторина"), 0.66);
  assert.equal(lobbyTitleScale("Интеллектуальный квиз"), 0.4); // min(0.8 by length, 6 / 16), not below 0.4
  assert.equal(lobbyTitleScale("Новогодний квиз для отдела продаж"), 0.6); // min(0.66 by length, 6 / 10)
  assert.equal(lobbyTitleScale("Новогоднийсуперквизотделапродаж2026"), 0.4); // never below 0.4, the word breaks
});
