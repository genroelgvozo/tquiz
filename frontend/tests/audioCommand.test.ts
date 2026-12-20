import { test } from "node:test";
import assert from "node:assert/strict";
import { applyAudioCommand } from "../src/screen/audioCommand.ts";

function fakePlayer(state: { paused: boolean; ended: boolean; currentTime: number }) {
  const p = {
    ...state,
    plays: 0,
    play() {
      p.plays++;
      p.paused = false;
      return Promise.resolve();
    },
    pause() {
      p.paused = true;
    },
  };
  return p;
}

test("resume continues a track paused in the middle", () => {
  const p = fakePlayer({ paused: true, ended: false, currentTime: 12 });
  applyAudioCommand(p, "resume", () => {});
  assert.equal(p.plays, 1);
  assert.equal(p.currentTime, 12);
});

test("resume does nothing for an ended track", () => {
  const p = fakePlayer({ paused: true, ended: true, currentTime: 30 });
  applyAudioCommand(p, "resume", () => {});
  assert.equal(p.plays, 0);
});

test("resume does nothing for a playing track", () => {
  const p = fakePlayer({ paused: false, ended: false, currentTime: 5 });
  applyAudioCommand(p, "resume", () => {});
  assert.equal(p.plays, 0);
});

test("restart plays from the start, stop pauses and rewinds", () => {
  const p = fakePlayer({ paused: true, ended: false, currentTime: 9 });
  applyAudioCommand(p, "restart", () => {});
  assert.equal(p.plays, 1);
  assert.equal(p.currentTime, 0);
  p.currentTime = 4;
  applyAudioCommand(p, "stop", () => {});
  assert.equal(p.paused, true);
  assert.equal(p.currentTime, 0);
});
