// The one mark of question texts: **a piece** stands out on the hall screen (bold, in the accent colour).
// Pure: tested with node:test.
import type { QuizData } from "./types";

const PAIR = /\*\*(.+?)\*\*/gs;

export interface Piece {
  text: string;
  strong: boolean;
}

/** The text cut into plain and marked pieces, without the asterisks; a lone ** stays as it is. */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(PAIR)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index), strong: false });
    out.push({ text: m[1], strong: true });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), strong: false });
  return out;
}

export const plainText = (text: string) => text.replace(PAIR, "$1");

/** Characters [from, to) of the pieces, counted without the asterisks. */
export function slicePieces(list: Piece[], from: number, to: number): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const p of list) {
    const text = p.text.slice(Math.max(0, from - at), Math.max(0, to - at));
    if (text) out.push({ text, strong: p.strong });
    at += p.text.length;
  }
  return out;
}

/** The quiz for the console: the host reads the texts without the asterisks. */
export function plainQuiz(quiz: QuizData): QuizData {
  const plain = <Q extends QuizData["rounds"][number]["questions"][number]>(q: Q): Q => ({
    ...q,
    text: plainText(q.text),
    answer: plainText(q.answer),
    bonus_answer: plainText(q.bonus_answer),
    stages: q.stages.map((s) => ({ ...s, text: plainText(s.text) })),
  });
  return {
    ...quiz,
    rounds: quiz.rounds.map((r) => ({
      ...r,
      questions: r.questions.map(plain),
      categories: r.categories.map((c) => ({ ...c, questions: c.questions.map(plain) })),
    })),
  };
}

/** Replace [from, to) of the field's text with `insert`. */
export interface MarkEdit {
  from: number;
  to: number;
  insert: string;
}

/**
 * What the «Ж» button does to the field's text: marks the selection (without the spaces at its ends) or, without one,
 * the word at the caret; a marked piece loses its mark. Null: nothing to mark.
 */
export function markEdit(text: string, start: number, end: number): MarkEdit | null {
  let from = start;
  let to = end;
  while (from < to && /\s/.test(text[from])) from++;
  while (to > from && /\s/.test(text[to - 1])) to--;
  // first of all the mark: right after marking the caret stands behind the closing asterisks, and the same key undoes it
  for (const m of text.matchAll(PAIR)) {
    const close = m.index + m[0].length;
    if (from >= m.index && to <= close) return { from: m.index, to: close, insert: m[1] };
  }
  if (from === to) {
    while (from > 0 && /[^\s␣*]/.test(text[from - 1])) from--;
    while (to < text.length && /[^\s␣*]/.test(text[to])) to++;
    if (from === to) return null;
  }
  return { from, to, insert: `**${text.slice(from, to).split("**").join("")}**` };
}
