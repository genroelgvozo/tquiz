import { test } from "node:test";
import assert from "node:assert/strict";
import { hasSoundOnScreen, mediaOnScreen, nextStageValue, stageCount, stageLabel, stageMedia, stageText, stageValue } from "../src/lib/stages.ts";

const IMG = { filename: "a.png", kind: "image" as const, url: "/media/a.png" };
const q = {
  value: 300,
  media: null,
  is_secret: false,
  stages: [
    { media: IMG, text: "", value: 200 },
    { media: null, text: "Снят в 1994", value: 100 },
  ],
};

test("stage value, media, count and label", () => {
  assert.deepEqual([0, 1, 2].map((s) => stageValue(q, s)), [300, 200, 100]);
  assert.deepEqual([0, 1, 2].map((s) => stageMedia(q, s)), [null, IMG, IMG]);
  assert.equal(stageCount(q), 3);
  assert.equal(stageCount({ ...q, is_secret: true }), 1);
  // the question itself is not a hint: hints are numbered from 1
  assert.equal(stageLabel("Кино", q, 0), "Кино · 300");
  assert.equal(stageLabel("Кино", q, 1), "Кино · 200 · подсказка 1 из 2");
  assert.equal(stageLabel("Кино", q, 2), "Кино · 100 · подсказка 2 из 2");
  assert.equal(stageLabel("Кино", { ...q, stages: [] }, 0), "Кино · 300");
  assert.equal(stageLabel("Кино", { ...q, is_secret: true }, 0), "Кино · 300");
});

test("a hint stage's text; the question itself has none", () => {
  assert.deepEqual([0, 1, 2].map((s) => stageText(q, s)), ["", "", "Снят в 1994"]);
});

test("a hint without a file keeps the media shown before it", () => {
  const Q = { filename: "q.png", kind: "image" as const, url: "/media/q.png" };
  const textOnly = { media: Q, stages: [{ media: null, text: "Снят в 1994", value: 200 }, { media: IMG, text: "", value: 100 }, { media: null, text: "ещё", value: 50 }] };
  assert.deepEqual([0, 1, 2, 3].map((s) => stageMedia(textOnly, s)), [Q, Q, IMG, IMG]);
});

test("next stage value is half of the last one", () => {
  assert.equal(nextStageValue({ value: 300, stages: [] }), 150);
  assert.equal(nextStageValue({ value: 300, stages: [{ media: null, text: "", value: 75 }] }), 37);
});

test("the answer's media replaces the stage's once the answer is shown", () => {
  const ANS = { filename: "b.png", kind: "image" as const, url: "/media/b.png" };
  assert.equal(mediaOnScreen({ ...q, answer_media: ANS }, 1, false), IMG);
  assert.equal(mediaOnScreen({ ...q, answer_media: ANS }, 1, true), ANS);
  assert.equal(mediaOnScreen({ ...q, answer_media: null }, 1, true), IMG);
});

test("the question's track stays under the answer's picture", () => {
  const TRACK = { filename: "t.mp3", kind: "audio" as const, url: "/media/t.mp3" };
  const song = { media: TRACK, stages: [], answer_media: IMG };
  assert.equal(hasSoundOnScreen(song, 0, false), true);
  assert.equal(hasSoundOnScreen(song, 0, true), true);
  assert.equal(hasSoundOnScreen({ media: IMG, stages: [], answer_media: TRACK }, 0, false), false);
  assert.equal(hasSoundOnScreen({ media: IMG, stages: [], answer_media: TRACK }, 0, true), true);
});
