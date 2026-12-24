import type { Piece } from "../../lib/markup";

/** A text with its marked pieces standing out. */
export function Marked({ list }: { list: Piece[] }) {
  return (
    <>
      {list.map((p, i) =>
        p.strong ? (
          <strong key={i} className="scr-mark">
            {p.text}
          </strong>
        ) : (
          p.text
        ),
      )}
    </>
  );
}
