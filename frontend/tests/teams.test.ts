import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdminView, JeopardyPhase } from "../src/lib/types.ts";
import { adjustHint, canPickChooser, orderedTeams, scoreLine, teamScore, teamTags } from "../src/admin/console/teams.ts";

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

test("tags: «отвечает» and «уже отвечал» only while the question is open", () => {
  const answered = { answering_team_id: "b", excluded: ["c"] };
  assert.deepEqual(teamTags(view("jeopardy", "answer", answered), "b"), []);
  assert.deepEqual(teamTags(view("jeopardy", "answer", answered), "c"), []);
  assert.deepEqual(teamTags(view("jeopardy", "answer", answered), "a"), ["выбирает"]);
  assert.deepEqual(teamTags(view("jeopardy", "board", answered), "b"), []);
  assert.deepEqual(teamTags(view("jeopardy", "board"), "b"), []);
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

function adjustView(stage: string, round_index: number, score_adjust_round: number | null): AdminView {
  return { state: { stage, round_index, score_adjust_round } } as unknown as AdminView;
}

test("drawer hint: which round a manual score edit goes to", () => {
  assert.equal(adjustHint(adjustView("lobby", -1, null)), "Правка счёта доступна после начала первого тура");
  assert.equal(adjustHint(adjustView("intro", 0, null)), "Правка счёта доступна после начала первого тура");
  assert.equal(adjustHint(adjustView("jeopardy", 0, 0)), "Правка идёт в счёт текущего тура");
  assert.equal(adjustHint(adjustView("free", 1, 1)), "Правка идёт в счёт текущего тура");
  assert.equal(adjustHint(adjustView("intro", 1, 0)), "Правка идёт в счёт последнего сыгранного тура");
  assert.equal(adjustHint(adjustView("finished", 2, 2)), "Правка идёт в счёт последнего сыгранного тура");
});

test("scoreLine: round and total in a round, the total alone outside", () => {
  assert.equal(scoreLine({ id: "a", name: "Котики", round_score: 6, total: 0 }), "в туре 6 · до тура 0");
  assert.equal(scoreLine({ id: "a", name: "Котики", round_score: null, total: 200 }), "всего 200");
});

test("orderedTeams: by total, highest first, ties keep join order", () => {
  const t = (id: string, total: number) => ({ id, total });
  assert.deepEqual(
    orderedTeams([t("котики", 63), t("ёжики", 200), t("совы", 63), t("бобры", 100)]).map((x) => x.id),
    ["ёжики", "бобры", "котики", "совы"],
  );
  assert.deepEqual(orderedTeams([t("a", 0), t("b", 0), t("c", 0)]).map((x) => x.id), ["a", "b", "c"]);
});
