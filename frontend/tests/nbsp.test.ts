import assert from "node:assert/strict";
import { test } from "node:test";
import { nbspEdit, showNbsp, storeNbsp } from "../src/admin/nbsp.ts";

const apply = (text: string, start: number, end = start) => {
  const e = nbspEdit(text, start, end);
  return text.slice(0, e.from) + e.insert + text.slice(e.to);
};

test("a stored non-breaking space is drawn as a mark and stored back", () => {
  assert.equal(showNbsp("в\u00a0доме и"), "в␣доме и");
  assert.equal(storeNbsp("в␣доме и"), "в\u00a0доме и");
});

test("the key inserts at the caret when there is no space beside it", () => {
  assert.equal(apply("в", 1), "в␣");
  assert.equal(apply("", 0), "␣");
});

test("the key replaces the plain space on either side of the caret", () => {
  assert.equal(apply("в доме", 2), "в␣доме");
  assert.equal(apply("в доме", 1), "в␣доме");
});

test("the key glues the selected words and keeps line breaks", () => {
  assert.equal(apply("а и б\nв г", 0, 7), "а␣и␣б\nв г");
});
