import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaOnScreen, nextStageValue, stageCount, stageLabel, stageMedia, stageValue } from "../src/lib/stages.ts";

const IMG = { filename: "a.png", kind: "image" as const, url: "/media/a.png" };
const q = { value: 300, media: null, is_secret: false, stages: [{ media: IMG, value: 200 }, { media: null, value: 100 }] };

test("stage value, media, count and label", () => {
  assert.deepEqual([0, 1, 2].map((s) => stageValue(q, s)), [300, 200, 100]);
  assert.deepEqual([0, 1, 2].map((s) => stageMedia(q, s)), [null, IMG, null]);
  assert.equal(stageCount(q), 3);
  assert.equal(stageCount({ ...q, is_secret: true }), 1);
  assert.equal(stageLabel("Кино", q, 1), "Кино · 200 · подсказка 2 из 3");
  assert.equal(stageLabel("Кино", { ...q, stages: [] }, 0), "Кино · 300");
  assert.equal(stageLabel("Кино", { ...q, is_secret: true }, 0), "Кино · 300");
});

test("next stage value is half of the last one", () => {
  assert.equal(nextStageValue({ value: 300, stages: [] }), 150);
  assert.equal(nextStageValue({ value: 300, stages: [{ media: null, value: 75 }] }), 37);
});

test("the answer's media replaces the stage's once the answer is shown", () => {
  const ANS = { filename: "b.png", kind: "image" as const, url: "/media/b.png" };
  assert.equal(mediaOnScreen({ ...q, answer_media: ANS }, 1, false), IMG);
  assert.equal(mediaOnScreen({ ...q, answer_media: ANS }, 1, true), ANS);
  assert.equal(mediaOnScreen({ ...q, answer_media: null }, 1, true), IMG);
});
