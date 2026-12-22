import { test } from "node:test";
import assert from "node:assert/strict";
import type { RoundData } from "../src/lib/types.ts";
import { roundOverview } from "../src/admin/console/roundOverview.ts";

const img = { filename: "a.png", kind: "image", url: "/media/a.png" };
const snd = { filename: "a.mp3", kind: "audio", url: "/media/a.mp3" };

function q(id: number, extra: object = {}) {
  return {
    id,
    text: `Вопрос ${id}`,
    answer: `Ответ ${id}`,
    media: null,
    answer_media: null,
    value: id * 100,
    is_secret: false,
    bonus: 0,
    bonus_answer: "",
    options: [],
    correct_option: null,
    auto_timer: null,
    stages: [],
    ...extra,
  };
}

test("free round: numbered questions with answers, options, bonus, media and auto timer", () => {
  const round = {
    kind: "free",
    auto_timer: false,
    categories: [],
    questions: [
      q(1, { media: img }),
      q(2, { answer: "", options: ["Ag", "Au"], correct_option: 1, bonus: 1, bonus_answer: "79" }),
      q(3, { answer_media: snd, auto_timer: true }),
    ],
  } as unknown as RoundData;
  assert.deepEqual(roundOverview(round), [
    {
      title: null,
      items: [
        { id: 1, label: "1", text: "Вопрос 1", answer: "Ответ 1", marks: ["картинка"] },
        { id: 2, label: "2", text: "Вопрос 2", answer: "B. Au · доп.: 79", marks: [] },
        { id: 3, label: "3", text: "Вопрос 3", answer: "Ответ 3", marks: ["аудио в ответе", "таймер сразу"] },
      ],
    },
  ]);
});

test("jeopardy round: a group per category, the price as the label, secret and hint stages", () => {
  const round = {
    kind: "jeopardy",
    categories: [
      { id: 1, name: "Кино", questions: [q(1, { stages: [{ media: img, value: 50 }, { media: img, value: 25 }], media: img }), q(2, { is_secret: true })] },
      { id: 2, name: "Музыка", questions: [q(3, { media: snd, answer: "" })] },
    ],
    questions: [],
  } as unknown as RoundData;
  assert.deepEqual(roundOverview(round), [
    {
      title: "Кино",
      items: [
        { id: 1, label: "100", text: "Вопрос 1", answer: "Ответ 1", marks: ["подсказок 3", "картинка"] },
        { id: 2, label: "200", text: "Вопрос 2", answer: "Ответ 2", marks: ["секрет"] },
      ],
    },
    { title: "Музыка", items: [{ id: 3, label: "300", text: "Вопрос 3", answer: "—", marks: ["аудио"] }] },
  ]);
});
