import type { AdminCommand, AdminView, Answer, QuestionData } from "../../lib/types";

/** Whether the team's answer has content (text, a chosen option or the additional answer). */
export function hasAnswer(a: { text: string; option: number | null; extra?: string } | undefined): boolean {
  return !!a && (a.text.trim() !== "" || a.option !== null || (a.extra ?? "").trim() !== "");
}

/** Marks the host still owes for one answer: the main mark while it is unchecked, plus the bonus mark
 * of a question with options (the team wrote the additional answer in its own field and it did not match).
 * A text question's bonus stays undecided («бонус ?», no points) until the host gives it: that one is
 * not owed, so he does not have to mark every card twice. */
export function owedMarks(q: Pick<QuestionData, "bonus" | "options">, main: boolean | null, bonus: boolean | null): number {
  let n = main === null ? 1 : 0;
  if (q.bonus > 0 && q.options.length > 0 && bonus === null) n++;
  return n;
}

/** The state of the bonus mark as the card shows it. */
export function bonusLabel(mark: boolean | null): string {
  return mark === null ? "бонус ?" : mark ? "бонус ✓" : "бонус ✗";
}

/** The main ✓ / ✗ buttons: with a stake they show what the mark gives (×2 for right, minus the value for wrong). */
export function markLabels(nominal: number, stake: boolean): { ok: string; no: string } {
  return stake ? { ok: `✓ +${nominal * 2}`, no: `✗ \u2212${nominal}` } : { ok: "✓", no: "✗" };
}

/** Marks the host still owes over the opened questions (see `owedMarks`). */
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
    const question = questions.find((q) => q.id === qid);
    const shape = { bonus: question?.bonus ?? 0, options: question?.options ?? [] };
    for (const [teamId, a] of Object.entries(answers)) {
      if (!teamIds.has(teamId) || !hasAnswer(a)) continue;
      n += owedMarks(shape, marks[teamId] ?? null, bonusMarks[teamId] ?? null);
    }
  }
  return n;
}

/** The alternatives the server also accepts for a text question: one per line in the editor, unused with options. */
export function alternatives(q: Partial<Pick<QuestionData, "options" | "alt_answers">>): string[] {
  if ((q.options?.length ?? 0) > 0) return [];
  return (q.alt_answers ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** The reference as the host reads it: the alternatives the server also accepts after it, then the bonus answer
 * when the question has a bonus. */
export function withBonus(
  answer: string,
  q: Pick<QuestionData, "bonus" | "bonus_answer"> & Partial<Pick<QuestionData, "options" | "alt_answers">>,
): string {
  const alts = alternatives(q);
  const main = alts.length > 0 ? `${answer} · тоже: ${alts.join(", ")}` : answer;
  return q.bonus > 0 ? `${main} · доп.: ${q.bonus_answer || "—"}` : main;
}

/** The answer as the host reads it: text, or «B. option text» for a choice. */
export function answerLabel(q: Pick<QuestionData, "options">, a: Pick<Answer, "text" | "option">): string {
  return a.option !== null ? `${String.fromCharCode(65 + a.option)}. ${q.options[a.option] ?? ""}` : a.text;
}

/** The right answer as the host reads it: «B. вариант» for a question with options, else the answer text. */
export function referenceAnswer(q: Pick<QuestionData, "answer" | "options" | "correct_option">): string {
  if (q.options.length > 0) return q.correct_option !== null ? answerLabel(q, { text: "", option: q.correct_option }) : "—";
  return q.answer || "—";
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
