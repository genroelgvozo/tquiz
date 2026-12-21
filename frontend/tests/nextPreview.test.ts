import { test } from "node:test";
import assert from "node:assert/strict";
import type { AdminView, RoundKind } from "../src/lib/types.ts";
import { autoTimer, nextPreview } from "../src/admin/console/nextPreview.ts";

interface Q {
  id: number;
  auto_timer?: boolean | null;
}

function round(kind: RoundKind, questions: Q[], roundAuto = false) {
  return { kind, auto_timer: roundAuto, categories: [], questions: questions.map((q) => ({ auto_timer: null, ...q })) };
}

function freeView(o: { index: number; questions: Q[]; roundAuto?: boolean; phase?: "question" | "review"; opened?: number[] }): AdminView {
  const opened = o.opened ?? o.questions.slice(0, o.index + 1).map((q) => q.id);
  return {
    quiz: { rounds: [round("free", o.questions, o.roundAuto)] },
    state: { stage: "free", round_index: 0, free: { phase: o.phase ?? "question", index: o.index, opened } },
  } as unknown as AdminView;
}

function introView(o: { kind: RoundKind; questions: Q[] }): AdminView {
  return { quiz: { rounds: [round(o.kind, o.questions)] }, state: { stage: "intro", round_index: 0, free: null } } as unknown as AdminView;
}

function lobbyView(): AdminView {
  return { quiz: { rounds: [round("free", [{ id: 1 }])] }, state: { stage: "lobby", round_index: 0, free: null } } as unknown as AdminView;
}

test("free question: the next one with its number and auto timer", () => {
  const p = nextPreview(freeView({ index: 0, roundAuto: true, questions: [{ id: 1 }, { id: 2, auto_timer: null }] }));
  assert.ok(p?.kind === "question");
  assert.deepEqual([p.number, p.question.id, p.autoTimer], [2, 2, true]);
});

test("a question that was already open gets no auto timer mark: reopening never starts it", () => {
  const p = nextPreview(freeView({ index: 0, roundAuto: true, questions: [{ id: 1 }, { id: 2 }], opened: [1, 2] }));
  assert.ok(p?.kind === "question");
  assert.equal(p.autoTimer, false);
});

test("question override wins over the round", () => {
  assert.equal(autoTimer({ auto_timer: true }, { auto_timer: false }), false);
  assert.equal(autoTimer({ auto_timer: false }, { auto_timer: true }), true);
  assert.equal(autoTimer({ auto_timer: true }, { auto_timer: null }), true);
});

test("last question and a one-question round give «last»", () => {
  assert.deepEqual(nextPreview(freeView({ index: 2, questions: [{ id: 1 }, { id: 2 }, { id: 3 }] })), { kind: "last" });
  assert.deepEqual(nextPreview(freeView({ index: 0, questions: [{ id: 1 }] })), { kind: "last" });
});

test("intro of a free round previews the first question", () => {
  const p = nextPreview(introView({ kind: "free", questions: [{ id: 7 }] }));
  assert.ok(p?.kind === "question");
  assert.deepEqual([p.number, p.question.id, p.autoTimer], [1, 7, false]);
});

test("nothing for review, jeopardy, an empty free round's intro, lobby", () => {
  assert.equal(nextPreview(freeView({ index: 0, phase: "review", questions: [{ id: 1 }, { id: 2 }] })), null);
  assert.equal(nextPreview(introView({ kind: "jeopardy", questions: [] })), null);
  assert.equal(nextPreview(introView({ kind: "free", questions: [] })), null);
  assert.equal(nextPreview(lobbyView()), null);
});
