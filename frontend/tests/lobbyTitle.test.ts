import { test } from "node:test";
import assert from "node:assert/strict";
import { lobbyTitleScale } from "../src/screen/lobbyTitle.ts";

test("lobby title scale by length", () => {
  assert.equal(lobbyTitleScale("Свояк и ЧГК"), 1);
  assert.equal(lobbyTitleScale("а".repeat(16)), 1);
  assert.equal(lobbyTitleScale("а".repeat(17)), 0.8);
  assert.equal(lobbyTitleScale("а".repeat(26)), 0.8);
  assert.equal(lobbyTitleScale("а".repeat(27)), 0.66);
  assert.equal(lobbyTitleScale("Новогодний квиз для отдела продаж"), 0.66);
  assert.equal(lobbyTitleScale(`  ${"а".repeat(16)}  `), 1); // edge spaces don't count
  assert.equal(lobbyTitleScale(""), 1);
});
