import { AnimatePresence, motion } from "motion/react";
import { useCallback, useState, type ReactNode } from "react";
import type { ScreenQuestion, TypingView } from "../../lib/types";
import { partDelays, variants } from "../motion";
import type { Entrance } from "../scene";
import { SceneHeader } from "./SceneHeader";
import { TypedText } from "./TypedText";

/** Options as «A …», «B …»; once the answer is shown the right one stands out on the accent, the rest fade. */
function Options({ options, highlight }: { options: string[]; highlight: number | null }) {
  return (
    <ol className={`scr-options${highlight !== null ? " marked" : ""}`}>
      {options.map((o, i) => (
        <li key={i} className={i === highlight ? "correct" : undefined}>
          <span className="scr-opt-letter">{String.fromCharCode(65 + i)}</span>
          {o}
        </li>
      ))}
    </ol>
  );
}

/** A picture that fades in once loaded, so a slow file never pops in half drawn; one already loaded is there at once. */
function FadeInImage({ src }: { src: string }) {
  const [shown, setShown] = useState<"waiting" | "at-once" | "fade-in">("waiting");
  // a picture from the cache is complete before React sees its load event
  const ref = useCallback((img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth > 0) setShown("at-once");
  }, []);
  return (
    <motion.img
      ref={ref}
      src={src}
      alt=""
      onLoad={() => setShown((s) => (s === "waiting" ? "fade-in" : s))}
      initial={false}
      animate={{ opacity: shown === "waiting" ? 0 : 1 }}
      transition={{ duration: shown === "fade-in" ? 0.3 : 0 }}
    />
  );
}

/**
 * The question itself under the header: text, media, options, the answer line and the footer.
 * Its container (a flex column, see .scr-q-body) is up to the caller.
 */
export function QuestionBody({
  q,
  footer,
  typing = null,
  now,
  dimText = false,
}: {
  q: ScreenQuestion;
  footer?: ReactNode;
  /** Letter-by-letter printing of the text (needs `now`); null: the whole text. */
  typing?: TypingView | null;
  now?: () => number;
  /** The text steps back while the answer is shown. */
  dimText?: boolean;
}) {
  return (
    <>
      <motion.div
        className="scr-q-text"
        variants={variants.textStep}
        initial={false}
        animate={dimText ? "dim" : "normal"}
      >
        {typing && now ? <TypedText text={q.text ?? ""} typing={typing} now={now} /> : q.text}
      </motion.div>
      {/* the text of the open hint: the next hint slides its text in instead of the last one, like its media */}
      <AnimatePresence initial={false} mode="wait">
        {q.hint && (
          <motion.div key={q.hint} className="scr-q-hint" variants={variants.slide} initial="hidden" animate="visible" exit="exit">
            {q.hint}
          </motion.div>
        )}
      </AnimatePresence>
      {/*
        A picture gets a slot of its own: all the room the text, options and answer leave, there before the file loads.
        So the answer's picture, which comes with the answer, never moves the answer line. Inside, keyed by the file: the
        next hint stage of a jeopardy question (or the answer) slides its picture in instead of the last one.
      */}
      {q.media?.kind === "image" && (
        <div className="scr-q-media">
          <AnimatePresence initial={false} mode="wait">
            <motion.div key={q.media.url} className="scr-q-image" variants={variants.slide} initial="hidden" animate="visible" exit="exit">
              <FadeInImage src={q.media.url} />
            </motion.div>
          </AnimatePresence>
        </div>
      )}
      <AnimatePresence initial={false} mode="wait">
        {q.media?.kind === "audio" && (
          <motion.div key={q.media.url} className="scr-q-audio" variants={variants.slide} initial="hidden" animate="visible" exit="exit">
            ♪
          </motion.div>
        )}
      </AnimatePresence>
      {q.options.length > 0 && <Options options={q.options} highlight={q.highlight_option} />}
      {/* its own presence: an answer already there when the scene is drawn shows at once, a new one pops up */}
      <AnimatePresence initial={false}>
        {q.answer !== null && (
          <motion.div
            key="answer"
            className="scr-answer"
            variants={variants.pop}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            Ответ: <span className="scr-accent">{q.answer}</span>
            {q.bonus_answer !== null && (
              <div>
                Доп.: <span className="scr-accent">{q.bonus_answer}</span>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="scr-q-footer">{footer}</div>
    </>
  );
}

export default function QuestionView({
  q,
  head,
  footer,
  entrance = "none",
  typing = null,
  now,
  dimText = false,
}: {
  q: ScreenQuestion;
  /** Header next to the logo: `main` bold in the accent colour, `tail` muted. */
  head: { main: string; tail?: string; layoutId?: string };
  footer?: ReactNode;
  /** How the scene came in: after the cell expands or the title flies in, the header and the body come on their own. */
  entrance?: Entrance;
  /** Letter-by-letter printing of the text (needs `now`); null: the whole text. */
  typing?: TypingView | null;
  now?: () => number;
  /** The text steps back while the answer is shown. */
  dimText?: boolean;
}) {
  const delays = partDelays(entrance);
  return (
    <div className="scr-question">
      <motion.div className="scr-head-slot" variants={variants.part} custom={delays.head}>
        <SceneHeader main={head.main} tail={head.tail} layoutId={head.layoutId} tailDelay={delays.tail} />
      </motion.div>
      <motion.div className="scr-q-body" variants={variants.part} custom={delays.body}>
        <QuestionBody q={q} footer={footer} typing={typing} now={now} dimText={dimText} />
      </motion.div>
    </div>
  );
}
