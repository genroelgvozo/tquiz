// What the console shows under the current free-input question: the question that comes next.
// Pure: tested with node:test.
import type { AdminView, QuestionData, RoundData } from "../../lib/types";

export type NextPreview =
  | { kind: "question"; number: number; question: QuestionData; autoTimer: boolean }
  | { kind: "last" };

/** Whether the question's timer starts by itself: its own setting, else the round's. */
export function autoTimer(round: Pick<RoundData, "auto_timer">, question: Pick<QuestionData, "auto_timer">): boolean {
  return question.auto_timer ?? round.auto_timer;
}

/** During the questions of a free round: the next question, or «last» on the last one.
 * On the intro of a free round: its first question. Elsewhere nothing.
 * `autoTimer` is what happens when that question opens: the server starts the timer by itself
 * only on its first open, so a question that was already open never gets the mark. */
export function nextPreview(view: AdminView): NextPreview | null {
  const st = view.state;
  const round = view.quiz.rounds[st.round_index];
  if (!round || round.kind !== "free") return null;
  const at = (index: number): NextPreview | null => {
    const question = round.questions[index];
    if (!question) return null;
    const opened = st.free?.opened.includes(question.id) ?? false;
    return { kind: "question", number: index + 1, question, autoTimer: autoTimer(round, question) && !opened };
  };
  if (st.stage === "intro") return at(0);
  if (st.stage === "free" && st.free?.phase === "question") return at(st.free.index + 1) ?? { kind: "last" };
  return null;
}
