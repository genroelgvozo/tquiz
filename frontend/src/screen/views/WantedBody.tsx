import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { pieces, plainText } from "../../lib/markup";
import type { ScreenQuestion, TypingView } from "../../lib/types";
import { variants } from "../motion";
import { wantedTextSize } from "../questionSize";
import { FadeInImage } from "./FadeInImage";
import { Marked } from "./Marked";
import { TypedText } from "./TypedText";

const SHEET_URL = new URL("../wanted.webp", import.meta.url).href;
// loaded with the screen, so the first question on the sheet does not wait for it
new Image().src = SHEET_URL;

/**
 * A question on the «Wanted» sheet: the text, the open hint and the picture stand in the sheet's empty middle, and the
 * answer comes there instead of them. The footer lies over the sheet's bottom edge, so the sheet keeps its size.
 */
export function WantedBody({
  q,
  footer,
  typing,
  now,
}: {
  q: ScreenQuestion;
  footer?: ReactNode;
  typing: TypingView | null;
  now?: () => number;
}) {
  const picture = q.media?.kind === "image" ? q.media : null;
  const answered = q.answer !== null;
  // an answer given only as a picture leaves the sheet to it; without one (a sound) the question stays
  const text = (q.answer_in_place ? q.answer : answered && picture ? "" : q.text) ?? "";
  const hint = answered ? null : q.hint;
  const size = wantedTextSize(plainText(hint ? `${text}\n${hint}` : text), picture !== null);
  return (
    <>
      <div className="scr-wanted">
        <img className="scr-wanted-sheet" src={SHEET_URL} alt="" />
        <AnimatePresence initial={false} mode="wait">
          <motion.div
            key={answered ? "answer" : "question"}
            className="scr-wanted-room"
            variants={answered ? variants.pop : variants.fade}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            {text && (
              <div className={`scr-wanted-text${q.text_left && !answered ? " left" : ""}`} style={{ fontSize: `${size}em` }}>
                {typing && now ? <TypedText text={text} typing={typing} now={now} /> : <Marked list={pieces(text)} />}
              </div>
            )}
            {hint && (
              <div className="scr-wanted-text scr-wanted-hint" style={{ fontSize: `${size}em` }}>
                <Marked list={pieces(hint)} />
              </div>
            )}
            {picture && (
              <div className="scr-q-media">
                <div key={picture.url} className="scr-q-image">
                  <FadeInImage src={picture.url} />
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="scr-q-footer scr-wanted-footer">{footer}</div>
    </>
  );
}
