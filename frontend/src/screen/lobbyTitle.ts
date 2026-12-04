// About this many letters of the lobby title (Unbounded) fit one line of the left column at scale 1, on any screen
// up to 16:9: the font and the column both follow the screen's width.
const LETTERS_PER_LINE = 7;
const MIN_SCALE = 0.4;

/**
 * Font scale of the quiz title in the lobby. A long title is set smaller, so it fits the left column in two or three
 * lines next to the QR; a long word is set smaller still, so it is not broken in the middle. Below MIN_SCALE the
 * title would stop being the screen's headline, so a very long word does break there.
 */
export function lobbyTitleScale(title: string): number {
  const text = title.trim();
  const byLength = text.length <= 16 ? 1 : text.length <= 26 ? 0.8 : 0.66;
  const longestWord = Math.max(0, ...text.split(/\s+/).map((w) => w.length));
  const byWord = longestWord > 0 ? Math.floor((LETTERS_PER_LINE / longestWord) * 100) / 100 : 1;
  return Math.max(MIN_SCALE, Math.min(byLength, byWord));
}
