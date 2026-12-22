import { Stack, Text } from "@mantine/core";
import { layoutBoard } from "../../lib/board";
import type { PanelProps } from "./types";

/** The jeopardy board filling the centre: click a cell to open its question. */
export default function BoardView({ view, send }: PanelProps) {
  const round = view.quiz.rounds[view.state.round_index];
  const j = view.state.jeopardy;
  if (!round || !j) return null;
  const { columns, rows } = layoutBoard(round.categories.map((c) => c.questions));
  const total = round.categories.reduce((n, c) => n + c.questions.length, 0);
  const last = view.state.round_index + 1 >= view.quiz.rounds.length;

  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        {j.played.length === total
          ? `Все вопросы сыграны: можно ${last ? "завершать игру" : "переходить к следующему туру"}.`
          : "Сетка · клик открывает вопрос"}
      </Text>
      {/* own layout: Mantine has no board of cells */}
      <div className="board-grid" style={{ gridTemplateColumns: `1.3fr repeat(${Math.max(1, columns.length)}, 1fr)` }}>
        {round.categories.map((c, ci) => (
          <div key={c.id} style={{ display: "contents" }}>
            <div className="cat" title={c.name}>
              {c.name}
            </div>
            {rows[ci].map((q, i) => {
              if (!q) return <span key={`empty-${i}`} />;
              const played = j.played.includes(q.id);
              return (
                <button
                  key={`q-${q.id}`}
                  className={played ? "played" : undefined}
                  disabled={played}
                  title={q.is_secret ? "секрет" : q.text}
                  onClick={() => send({ type: "open_cell", question_id: q.id })}
                >
                  {q.value}
                  {q.is_secret ? "🎁" : ""}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </Stack>
  );
}
