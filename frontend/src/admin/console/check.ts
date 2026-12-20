import type { AdminCommand, AdminView, Answer, QuestionData } from "../../lib/types";

/** Whether the team's answer has content (text, a chosen option or the additional answer). */
export function hasAnswer(a: { text: string; option: number | null; extra?: string } | undefined): boolean {
  return !!a && (a.text.trim() !== "" || a.option !== null || (a.extra ?? "").trim() !== "");
}

/** Marks the host still owes: one per answered (opened question x team) pair without the main mark,
 * one more where the question has a bonus and its bonus mark is missing. */
export function uncheckedCount(view: AdminView): number {
  const free = view.state.free;
  if (!free) return 0;
  const questions = view.quiz?.rounds[view.state.round_index]?.questions ?? [];
  const teamIds = new Set(view.state.teams.map((t) => t.id));
  let n = 0;
  for (const qid of free.opened) {
    const answers = free.answers[String(qid)] ?? {};
    const marks = free.marks[String(qid)] ?? {};
    const bonusMarks = free.bonus_marks?.[String(qid)] ?? {};
    const withBonusMark = (questions.find((q) => q.id === qid)?.bonus ?? 0) > 0;
    for (const [teamId, a] of Object.entries(answers)) {
      if (!teamIds.has(teamId) || !hasAnswer(a)) continue;
      if ((marks[teamId] ?? null) === null) n++;
      if (withBonusMark && (bonusMarks[teamId] ?? null) === null) n++;
    }
  }
  return n;
}

/** The reference as the host reads it, with the bonus answer after it when the question has a bonus. */
export function withBonus(answer: string, q: Pick<QuestionData, "bonus" | "bonus_answer">): string {
  return q.bonus > 0 ? `${answer} · доп.: ${q.bonus_answer || "—"}` : answer;
}

/** The answer as the host reads it: text, or «B. option text» for a choice. */
export function answerLabel(q: Pick<QuestionData, "options">, a: Pick<Answer, "text" | "option">): string {
  return a.option !== null ? `${String.fromCharCode(65 + a.option)}. ${q.options[a.option] ?? ""}` : a.text;
}

/** The `mark` command for ✓ / ✗ of the main answer or the bonus: clicking the active mark clears it.
 * Carries the whole answer the host saw. */
export function markCommand(
  questionId: number,
  teamId: string,
  a: Answer,
  current: boolean | null,
  value: boolean,
  part: "main" | "bonus" = "main",
): AdminCommand {
  return {
    type: "mark",
    question_id: questionId,
    team_id: teamId,
    correct: current === value ? null : value,
    part,
    text: a.text,
    option: a.option,
    extra: a.extra,
  };
}
