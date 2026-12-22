import { Text } from "@mantine/core";
import type { StartProblem } from "./startCheck";

const SHOWN = 8;

/** The body of the «Не все вопросы заполнены» confirmation: where and what is missing. It sits inside the
 * dialog's text paragraph, so every line is a block span. */
export default function StartProblemsList({ problems }: { problems: StartProblem[] }) {
  const shown = problems.slice(0, SHOWN);
  return (
    <>
      {shown.map((p) => (
        <Text span display="block" key={p.place}>
          <b>{p.place}</b>: {p.reasons.join(", ")}
        </Text>
      ))}
      {problems.length > shown.length && (
        <Text span display="block" c="dimmed">
          и ещё {problems.length - shown.length}
        </Text>
      )}
      <Text span display="block" mt="sm">
        Их можно дописать в редакторе. Начать игру как есть?
      </Text>
    </>
  );
}
