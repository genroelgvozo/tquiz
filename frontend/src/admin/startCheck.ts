// What «Начать игру» warns about before it starts. Pure: tested with node:test.
import type { QuizData } from "../lib/types";
import { missingParts } from "./questionStatus.ts";

export interface StartProblem {
  /** «Тур 1 · вопрос 3», «Тур 2 · Кино · 200», «Тур 3». */
  place: string;
  reasons: string[];
}

/** Questions that are not filled in (see `missingParts`) and rounds with no questions, in play order. */
export function startProblems(quiz: QuizData): StartProblem[] {
  const problems: StartProblem[] = [];
  quiz.rounds.forEach((round, ri) => {
    const tour = `Тур ${ri + 1}`;
    const before = problems.length;
    let count = 0;
    if (round.kind === "jeopardy") {
      for (const c of round.categories)
        for (const q of c.questions) {
          count++;
          const reasons = missingParts(q);
          if (reasons.length > 0) problems.push({ place: `${tour} · ${c.name || "без названия"} · ${q.value}`, reasons });
        }
    } else {
      round.questions.forEach((q, qi) => {
        count++;
        const reasons = missingParts(q);
        if (reasons.length > 0) problems.push({ place: `${tour} · вопрос ${qi + 1}`, reasons });
      });
    }
    if (count === 0) problems.splice(before, 0, { place: tour, reasons: ["нет вопросов"] });
  });
  return problems;
}
