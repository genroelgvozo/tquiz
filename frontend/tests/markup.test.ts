import assert from "node:assert/strict";
import { test } from "node:test";
import { markEdit, pieces, plainText, slicePieces } from "../src/lib/markup.ts";

const apply = (text: string, start: number, end = start) => {
  const e = markEdit(text, start, end);
  return e && text.slice(0, e.from) + e.insert + text.slice(e.to);
};

test("a text is cut into plain and marked pieces", () => {
  assert.deepEqual(pieces("Мороз и **солнце**!"), [
    { text: "Мороз и ", strong: false },
    { text: "солнце", strong: true },
    { text: "!", strong: false },
  ]);
  assert.deepEqual(pieces(""), []);
  assert.equal(plainText("**а\nб** и **в**"), "а\nб и в"); // a mark may span lines
  assert.equal(plainText("2 ** 3"), "2 ** 3"); // a lone pair of asterisks is just text
});

test("pieces are cut by characters without the asterisks", () => {
  const list = pieces("аб**вг**де");
  assert.deepEqual(slicePieces(list, 0, 3), [{ text: "аб", strong: false }, { text: "в", strong: true }]);
  assert.deepEqual(slicePieces(list, 3, 6), [{ text: "г", strong: true }, { text: "де", strong: false }]);
});

test("the button marks the selection or the word at the caret", () => {
  assert.equal(apply("день чудесный", 0, 5), "**день** чудесный"); // a double click may take the space along
  assert.equal(apply("день чудесный", 7), "день **чудесный**");
  assert.equal(apply("а **б** в", 0, 9), "**а б в**");
  assert.equal(apply("  ", 1), null);
});

test("the button takes the mark off", () => {
  assert.equal(apply("день **чудесный**", 7, 15), "день чудесный");
  assert.equal(apply("день **чудесный**", 9), "день чудесный");
  assert.equal(apply("день **чудесный**", 5, 17), "день чудесный");
  assert.equal(apply("**день** ок", 8), "день ок"); // the caret right after marking
});
