import { motion } from "motion/react";
import { useRef } from "react";
import { variants } from "../motion";

/**
 * «Ответили 2 из 3» above the timer while answers are accepted. Its row keeps its place for the whole question, so the
 * picture above does not move when the count fades out with the end of input.
 */
export function AnsweredCount({ answered, teams }: { answered: number | null; teams: number }) {
  const last = useRef(answered ?? 0);
  if (answered !== null) last.current = answered;
  const shown = answered !== null && teams > 0;
  const count = Math.min(last.current, teams);
  return (
    <motion.div
      className={`scr-answered${count >= teams ? " all" : ""}`}
      variants={variants.fade}
      initial={false}
      animate={shown ? "visible" : "hidden"}
      aria-hidden={!shown}
    >
      Ответили <b>{count}</b> из {teams}
    </motion.div>
  );
}
