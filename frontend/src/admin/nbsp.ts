// Non-breaking spaces in the editor's fields: stored as U+00A0, drawn as «␣» so the host sees where they are.
// Pure: tested with node:test.

const NBSP = "\u00a0";
/** Stands for a non-breaking space inside a field. */
export const NBSP_MARK = "␣";

/** The field's text for a stored value. The length stays the same, so caret positions match. */
export const showNbsp = (stored: string) => stored.replace(/\u00a0/g, NBSP_MARK);
/** The value to store for the field's text. */
export const storeNbsp = (shown: string) => shown.replace(/␣/g, NBSP);

/** Replace [from, to) of the field's text with `insert`. */
export interface NbspEdit {
  from: number;
  to: number;
  insert: string;
}

/**
 * What the non-breaking space key does to the field's text: with a selection it glues the selected words;
 * otherwise it takes the place of the plain space next to the caret, or goes in at the caret.
 */
export function nbspEdit(text: string, start: number, end: number): NbspEdit {
  if (start !== end) return { from: start, to: end, insert: text.slice(start, end).replace(/ /g, NBSP_MARK) };
  if (text[start - 1] === " ") return { from: start - 1, to: start, insert: NBSP_MARK };
  if (text[start] === " ") return { from: start, to: start + 1, insert: NBSP_MARK };
  return { from: start, to: start, insert: NBSP_MARK };
}
