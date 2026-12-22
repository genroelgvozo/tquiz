import { test } from "node:test";
import assert from "node:assert/strict";
import type { Standings } from "../src/lib/types.ts";
import { leadersAndRanks, roundCell } from "../src/lib/standings.ts";

function st(totals: number[], closed = true): Standings {
  return {
    columns: [{ index: 0, title: "t", closed, current: false }],
    rows: totals.map((total, i) => ({ team_id: `t${i}`, name: `T${i}`, rounds: [total], total })),
  };
}

test("tie at the top: two leaders, ranks 1,1,3", () => {
  assert.deepEqual(leadersAndRanks(st([10, 10, 5])), { leaders: ["t0", "t1"], ranks: [1, 1, 3] });
});

test("tie in the middle: ranks 1,2,2,4", () => {
  assert.deepEqual(leadersAndRanks(st([10, 7, 7, 1])), { leaders: ["t0"], ranks: [1, 2, 2, 4] });
});

test("single leader", () => {
  assert.deepEqual(leadersAndRanks(st([3, 2])), { leaders: ["t0"], ranks: [1, 2] });
});

test("empty rows", () => {
  assert.deepEqual(leadersAndRanks(st([])), { leaders: [], ranks: [] });
});

test("no closed rounds: no leaders", () => {
  assert.deepEqual(leadersAndRanks(st([0, 0], false)), { leaders: [], ranks: [1, 1] });
});

test("round cell: a score, «идёт» for the round being played without one, a dash otherwise", () => {
  const col = (closed: boolean, current: boolean) => ({ index: 0, title: "t", closed, current });
  assert.equal(roundCell(col(true, false), 120), 120);
  assert.equal(roundCell(col(false, true), 200), 200);
  assert.equal(roundCell(col(false, true), null), "идёт");
  assert.equal(roundCell(col(false, false), null), "—");
  assert.equal(roundCell(col(true, false), 0), 0);
});
