import { test } from "node:test";
import assert from "node:assert/strict";
import { Debouncer, INITIAL_SAVE_STATE, saveLabel, saveReducer, type SaveResult, type Timers } from "../src/admin/saving.ts";

/** Manual clock: `tick` runs the timer if it is still set. */
function fakeTimers() {
  let next: { fn: () => void; ms: number } | null = null;
  const timers: Timers = {
    set: (fn, ms) => (next = { fn, ms }),
    clear: (handle) => {
      if (handle === next) next = null;
    },
  };
  return {
    timers,
    get armed() {
      return next !== null;
    },
    tick() {
      const t = next;
      next = null;
      t?.fn();
    },
  };
}

function recorder(result: (value: string, final: boolean) => SaveResult = () => Promise.resolve(true)) {
  const calls: [string, boolean][] = [];
  const waiting: boolean[] = [];
  const clock = fakeTimers();
  const d = new Debouncer<string>(
    (value, final) => {
      calls.push([value, final]);
      return result(value, final);
    },
    (w) => waiting.push(w),
    500,
    clock.timers,
  );
  return { d, calls, waiting, clock };
}

test("Debouncer saves only the last edit after the pause", () => {
  const { d, calls, waiting, clock } = recorder();
  d.schedule("a");
  d.schedule("ab");
  d.schedule("abc");
  assert.deepEqual(calls, []);
  assert.equal(d.hasPending, true);
  clock.tick();
  assert.deepEqual(calls, [["abc", false]]);
  assert.equal(d.hasPending, false);
  assert.equal(waiting.at(-1), false);
});

test("Debouncer flush sends at once and cancels the timer", () => {
  const { d, calls, clock } = recorder();
  d.schedule("x");
  const result = d.flush();
  assert.ok(result instanceof Promise);
  assert.deepEqual(calls, [["x", true]]);
  assert.equal(clock.armed, false);
  clock.tick();
  assert.equal(d.flush(), undefined, "nothing left to send");
  assert.equal(calls.length, 1);
});

test("Debouncer keeps an edit that is not valid yet for the final flush", () => {
  // an empty number: nothing to send while typing, dropped on blur
  const { d, calls, clock } = recorder((value) => (value === "" ? undefined : Promise.resolve(true)));
  d.schedule("");
  clock.tick();
  assert.equal(d.hasPending, true);
  assert.equal(d.flush(), undefined);
  assert.equal(d.hasPending, false);
  assert.deepEqual(calls, [
    ["", false],
    ["", true],
  ]);
});

test("Debouncer: a newer edit replaces the one kept back", () => {
  const { d, calls, clock } = recorder((value) => (value === "" ? undefined : Promise.resolve(true)));
  d.schedule("");
  clock.tick();
  d.schedule("5");
  clock.tick();
  assert.deepEqual(calls.at(-1), ["5", false]);
  assert.equal(d.hasPending, false);
});

test("saveReducer and saveLabel: saving, saved, and an error that stays until a save succeeds", () => {
  let s = INITIAL_SAVE_STATE;
  assert.equal(saveLabel(s), null);
  s = saveReducer(s, { type: "waiting", count: 1 });
  assert.deepEqual(saveLabel(s), { text: "сохраняю…", error: false });
  s = saveReducer(s, { type: "waiting", count: 0 });
  s = saveReducer(s, { type: "sent" });
  assert.deepEqual(saveLabel(s), { text: "сохраняю…", error: false });
  s = saveReducer(s, { type: "done", ok: true });
  assert.deepEqual(saveLabel(s), { text: "сохранено", error: false });

  s = saveReducer(s, { type: "sent" });
  s = saveReducer(s, { type: "done", ok: false });
  assert.deepEqual(saveLabel(s), { text: "не сохранено", error: true });
  s = saveReducer(s, { type: "waiting", count: 1 });
  s = saveReducer(s, { type: "sent" });
  assert.deepEqual(saveLabel(s), { text: "не сохранено", error: true }, "still red while the retry is on its way");
  s = saveReducer(s, { type: "done", ok: true });
  assert.equal(saveLabel(s)?.error, false);
});
