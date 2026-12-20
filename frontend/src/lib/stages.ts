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

export function stageMedia(q: Pick<QuestionData, "media" | "stages">, stage: number): MediaRef | null {
  return stage === 0 ? q.media : q.stages[stage - 1].media;
}

/** What the hall screen shows: the answer's own media once the answer is shown, else the stage's (as the server picks it). */
export function mediaOnScreen(
  q: Pick<QuestionData, "media" | "stages" | "answer_media">,
  stage: number,
  answerShown: boolean,
): MediaRef | null {
  return answerShown && q.answer_media ? q.answer_media : stageMedia(q, stage);
}

/** The price a new hint starts with: half of the last stage, rounded down. */
export function nextStageValue(q: Pick<QuestionData, "value" | "stages">): number {
  const last = q.stages.length > 0 ? q.stages[q.stages.length - 1].value : q.value;
  return Math.floor(last / 2);
}

/** «Кино · 200 · подсказка 2 из 3», as the server titles the question; «Кино · 300» without stages. */
export function stageLabel(category: string, q: Pick<QuestionData, "value" | "stages" | "is_secret">, stage: number): string {
  const label = `${category} · ${stageValue(q, stage)}`;
  const count = stageCount(q);
  return count > 1 ? `${label} · подсказка ${stage + 1} из ${count}` : label;
}
