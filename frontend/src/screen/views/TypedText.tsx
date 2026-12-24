import { useEffect, useState } from "react";
import type { TypingView } from "../../lib/types";
import { pieces, slicePieces } from "../../lib/markup";
import { caretOf, typedChars } from "../../lib/typing";
import { Marked } from "./Marked";

/** Re-renders the component on every frame while `active`. */
function useFrames(active: boolean): void {
  const [, setFrame] = useState(0);
  useEffect(() => {
    if (!active) return;
    let id = 0;
    const tick = () => {
      setFrame((f) => f + 1);
      id = window.requestAnimationFrame(tick);
    };
    id = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(id);
  }, [active]);
}

/**
 * A question printed letter by letter from the server's printing state: the printed part, the caret, and the rest kept
 * invisible so it holds its place and the layout never jumps. Without printing (`typing` null) the whole text.
 */
export function TypedText({ text, typing, now }: { text: string; typing: TypingView | null; now: () => number }) {
  const list = pieces(text);
  const length = list.reduce((n, p) => n + p.text.length, 0);
  const printed = typedChars(typing, now(), length);
  const caret = caretOf(typing, printed, length);
  useFrames(caret === "blink");
  if (typing === null || printed >= length) return <Marked list={list} />;
  return (
    <>
      <Marked list={slicePieces(list, 0, printed)} />
      {caret !== "none" && <span className={`scr-caret${caret === "still" ? " still" : ""}`} aria-hidden="true" />}
      <span className="scr-typed-rest"><Marked list={slicePieces(list, printed, length)} /></span>
    </>
  );
}
