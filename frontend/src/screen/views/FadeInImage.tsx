import { motion } from "motion/react";
import { useCallback, useState } from "react";

/** A picture that fades in once loaded, so a slow file never pops in half drawn; one already loaded is there at once. */
export function FadeInImage({ src }: { src: string }) {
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
