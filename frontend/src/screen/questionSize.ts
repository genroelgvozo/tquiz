// Font sizes of a question on the hall screen, in em of the screen's own font. That font follows the screen's width, so
// the numbers below hold on any 16:9 screen; a longer text is set smaller, so the answer and the timer stay in view.

const TEXT_SIZES = [2, 1.7, 1.45, 1.2];
const OPTION_SIZES = [2, 1.7, 1.45, 1.2, 1];
const OPTION_SIZES_BY_PICTURE = [1.5, 1.2, 1];

// letters in one line at 1em, measured with Nunito (another font needs its own numbers): the question's column and one of the two columns of options
const TEXT_LETTERS = 94;
const OPTION_LETTERS = 37;

// room in height, em: alone on the screen; above a picture or options; the options; the options under a picture
const TEXT_ROOM = 19;
const TEXT_ROOM_SHARED = 8;
const OPTIONS_ROOM = 15;
const OPTIONS_ROOM_BY_PICTURE = 7;

const lineCount = (text: string, letters: number) =>
  text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / letters)), 0);

/** How many letters of one word fit a card at this size, wide letters included; the letter A–D and the padding grow too. */
const wordLetters = (size: number) => 41 / size - 4.7;

/** The longest part that cannot break: a non-breaking space holds the words together, a hyphen lets them go. */
const longestWord = (options: string[]) => Math.max(0, ...options.flatMap((o) => o.split(/[ \t\n-]+/)).map((w) => w.length));

/** The largest size that fits, or the smallest one when none does. */
const largest = (sizes: number[], fits: (size: number) => boolean) => sizes.find(fits) ?? sizes[sizes.length - 1];

/** `shared`: the text stands above a picture or options and leaves the room to them. */
export function questionTextSize(text: string, shared: boolean): number {
  const room = shared ? TEXT_ROOM_SHARED : TEXT_ROOM;
  return largest(TEXT_SIZES, (size) => lineCount(text, TEXT_LETTERS / size) * size * 1.3 <= room);
}

/** One size for all the options, by the longest one and the longest word (it must not break in the middle): they stand in two columns of cards of the same height. */
export function optionsSize(options: string[], underPicture: boolean): number {
  const rows = Math.ceil(options.length / 2);
  const room = underPicture ? OPTIONS_ROOM_BY_PICTURE : OPTIONS_ROOM;
  const word = longestWord(options);
  return largest(underPicture ? OPTION_SIZES_BY_PICTURE : OPTION_SIZES, (size) => {
    const lines = Math.max(1, ...options.map((o) => lineCount(o, OPTION_LETTERS / size)));
    return rows * (lines * 1.25 + 1) * size <= room && word <= wordLetters(size); // 1: the card's padding and the gap
  });
}

/** The answer line. Under options a long answer is set smaller: it repeats the option marked right above it. */
export function answerSize(answer: string, underOptions: boolean): number {
  return underOptions && answer.length > 40 ? 1.2 : 2;
}

// The empty middle of the «Wanted» sheet, in em of the sheet's own font (it follows the sheet's height, see .scr-wanted).
const WANTED_SIZES = [3.4, 2.8, 2.2, 1.8, 1.5, 1.25, 1.05, 0.9];
const WANTED_LETTERS = 34;
const WANTED_ROOM = 13;
const WANTED_ROOM_BY_PICTURE = 4.5;

/** Lines of a narrow column, where words that do not fit go to the next line and leave much of theirs empty. */
function wrappedLines(text: string, letters: number): number {
  return text.split("\n").reduce((total, line) => {
    let lines = 1;
    let used = 0;
    for (const word of line.split(/[ \t]+/)) {
      if (used > 0 && used + 1 + word.length > letters) {
        lines += 1;
        used = word.length;
      } else used += (used > 0 ? 1 : 0) + word.length;
    }
    return total + lines;
  }, 0);
}

/** The text on the «Wanted» sheet: it fits the sheet's empty middle, and no word breaks. */
export function wantedTextSize(text: string, withPicture: boolean): number {
  const room = withPicture ? WANTED_ROOM_BY_PICTURE : WANTED_ROOM;
  const word = longestWord([text]);
  return largest(WANTED_SIZES, (size) => {
    const letters = WANTED_LETTERS / size;
    return word <= letters && wrappedLines(text, letters) * size * 1.25 <= room;
  });
}
