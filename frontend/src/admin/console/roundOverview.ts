// What the console shows on a round's intro: every question of the round with its answer, for the host
// to skim before the start. Pure: tested with node:test.
import type { MediaRef, QuestionData, RoundData } from "../../lib/types";
import { referenceAnswer, withBonus } from "./check.ts";
import { autoTimer } from "./nextPreview.ts";

export interface OverviewItem {
  id: number;
  /** The question number in a free round, its price in «Своя игра». */
  label: string;
  text: string;
  answer: string;
  /** Short marks after the answer: media, hint stages, a secret, a timer that starts by itself. */
  marks: string[];
}

export interface OverviewGroup {
  /** The category in «Своя игра»; null for a free round. */
  title: string | null;
  items: OverviewItem[];
}

const KIND: Record<MediaRef["kind"], string> = { image: "картинка", audio: "аудио" };

function mediaMarks(q: QuestionData): string[] {
  const marks: string[] = [];
  if (q.media) marks.push(KIND[q.media.kind]);
  if (q.answer_media) marks.push(`${KIND[q.answer_media.kind]} в ответе`);
  return marks;
}

export function roundOverview(round: RoundData): OverviewGroup[] {
  if (round.kind === "free") {
    const items = round.questions.map((q, i) => ({
      id: q.id,
      label: String(i + 1),
      text: q.text,
      answer: withBonus(referenceAnswer(q), q),
      marks: [...mediaMarks(q), ...(autoTimer(round, q) ? ["таймер сразу"] : [])],
    }));
    return [{ title: null, items }];
  }
  return round.categories.map((c) => ({
    title: c.name,
    items: c.questions.map((q) => ({
      id: q.id,
      label: String(q.value),
      text: q.text,
      answer: q.answer || "—",
      marks: [
        ...(q.is_secret ? ["секрет"] : []),
        ...(!q.is_secret && q.stages.length > 0 ? [`подсказок ${q.stages.length + 1}`] : []),
        ...mediaMarks(q),
      ],
    })),
  }));
}
