import { test } from "node:test";
import assert from "node:assert/strict";
import { stakeLabel } from "../src/play/stake.ts";

test("stake label shows what a right and a wrong answer bring", () => {
  assert.equal(stakeLabel(3), "Ставка: верно +6, ошибка −3");
  assert.equal(stakeLabel(1), "Ставка: верно +2, ошибка −1");
});
