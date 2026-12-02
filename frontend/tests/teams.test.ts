import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdminView, JeopardyPhase } from "../src/lib/types.ts";
import { canPickChooser, teamScore, teamTags } from "../src/admin/console/teams.ts";

function view(stage: string, phase?: JeopardyPhase, j: object = {}): AdminView {
  return {
    state: {
      stage,
      teams: [],
      jeopardy: phase ? { phase, chooser_team_id: "a", answering_team_id: null, excluded: [], ...j } : null,
    },
  } as unknown as AdminView;
}

test("tags: chooser only on board/answer, answering, excluded", () => {
  assert.deepEqual(teamTags(view("jeopardy", "board"), "a"), ["выбирает"]);
  assert.deepEqual(teamTags(view("jeopardy", "answer"), "a"), ["выбирает"]);
  assert.deepEqual(teamTags(view("jeopardy", "question"), "a"), []);
  assert.deepEqual(teamTags(view("jeopardy", "question", { answering_team_id: "b" }), "b"), ["отвечает"]);
  assert.deepEqual(teamTags(view("jeopardy", "question", { excluded: ["c"] }), "c"), ["уже отвечал"]);
  assert.deepEqual(teamTags(view("free"), "a"), []);
  assert.deepEqual(teamTags(view("lobby"), "a"), []);
});

test("score: round score during a round, total otherwise", () => {
  assert.deepEqual(teamScore({ id: "a", name: "Котики", round_score: 300, total: 500 }), { main: 300, total: 500 });
  assert.deepEqual(teamScore({ id: "a", name: "Котики", round_score: null, total: 500 }), { main: 500, total: null });
});

test("chooser can be picked on board and answer only", () => {
  assert.equal(canPickChooser(view("jeopardy", "board")), true);
  assert.equal(canPickChooser(view("jeopardy", "answer")), true);
  assert.equal(canPickChooser(view("jeopardy", "question")), false);
  assert.equal(canPickChooser(view("jeopardy", "secret")), false);
  assert.equal(canPickChooser(view("free")), false);
});
