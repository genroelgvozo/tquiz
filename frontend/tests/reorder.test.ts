import { test } from "node:test";
import assert from "node:assert/strict";
import { moveItem } from "../src/admin/reorder.ts";

test("moveItem moves down, up and keeps the original list", () => {
  const list = ["a", "b", "c", "d"];
  assert.deepEqual(moveItem(list, 0, 2), ["b", "c", "a", "d"]);
  assert.deepEqual(moveItem(list, 3, 0), ["d", "a", "b", "c"]);
  assert.deepEqual(moveItem(list, 1, 1), ["a", "b", "c", "d"]);
  assert.deepEqual(list, ["a", "b", "c", "d"]);
});
