// Hint stages of a «Своя игра» question: stage 0 is the question itself, then its `stages`.
// Pure: tested with node:test.
import type { MediaRef, QuestionData } from "./types";

/** How many stages the question has; a secret never has hint stages. */
export function stageCount(q: Pick<QuestionData, "is_secret" | "stages">): number {
  return q.is_secret ? 1 : 1 + q.stages.length;
}

export function stageValue(q: Pick<QuestionData, "value" | "stages">, stage: number): number {
  return stage === 0 ? q.value : q.stages[stage - 1].value;
}

/** The media of a stage, as the server picks it: a hint without a file (only a text) keeps the media shown before it. */
export function stageMedia(q: Pick<QuestionData, "media" | "stages">, stage: number): MediaRef | null {
  for (let s = stage; s > 0; s--) {
    const media = q.stages[s - 1].media;
    if (media) return media;
  }
  return q.media;
}

/** The text of a hint stage; the question itself (stage 0) has none. */
export function stageText(q: Pick<QuestionData, "stages">, stage: number): string {
  return stage === 0 ? "" : q.stages[stage - 1].text;
}

/** What the hall screen shows: the answer's own media once the answer is shown, else the stage's (as the server picks it). */
export function mediaOnScreen(
  q: Pick<QuestionData, "media" | "stages" | "answer_media">,
  stage: number,
  answerShown: boolean,
): MediaRef | null {
  return answerShown && q.answer_media ? q.answer_media : stageMedia(q, stage);
}

/** Whether the hall screen's player has a track: the answer's own, or the stage's, also under the answer's picture. */
export function hasSoundOnScreen(
  q: Pick<QuestionData, "media" | "stages" | "answer_media">,
  stage: number,
  answerShown: boolean,
): boolean {
  return mediaOnScreen(q, stage, answerShown)?.kind === "audio" || stageMedia(q, stage)?.kind === "audio";
}

/** The price a new hint starts with: half of the last stage, rounded down. */
export function nextStageValue(q: Pick<QuestionData, "value" | "stages">): number {
  const last = q.stages.length > 0 ? q.stages[q.stages.length - 1].value : q.value;
  return Math.floor(last / 2);
}

/** «Кино · 200 · подсказка 1 из 2» on a hint, as the server titles the question; «Кино · 300» on the question itself:
 * it is not a hint, hints are numbered from 1. */
export function stageLabel(category: string, q: Pick<QuestionData, "value" | "stages" | "is_secret">, stage: number): string {
  const label = `${category} · ${stageValue(q, stage)}`;
  return stage > 0 ? `${label} · подсказка ${stage} из ${stageCount(q) - 1}` : label;
}
