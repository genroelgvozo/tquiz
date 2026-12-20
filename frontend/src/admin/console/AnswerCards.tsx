import { Badge, Button, Group, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { answerLabel, hasAnswer, markCommand } from "./check";
import type { PanelProps } from "./types";

/** One card per team for a free-input question: its answer and ✓ / ✗ marks. */
export default function AnswerCards({ view, send, questionIndex }: PanelProps & { questionIndex: number }) {
  const round = view.quiz.rounds[view.state.round_index];
  const free = view.state.free;
  const q = round?.questions[questionIndex];
  if (!free || !q) return null;
  const answers = free.answers[String(q.id)] ?? {};
  const marks = free.marks[String(q.id)] ?? {};
  const bonusMarks = free.bonus_marks[String(q.id)] ?? {};
  const withBonusMark = q.bonus > 0;
  const waiting = free.phase === "question" && free.index === questionIndex && free.timer.status !== "finished";

  return (
    <SimpleGrid cols={{ base: 2, lg: 4 }} spacing="sm">
      {view.state.teams.map((t) => {
        const a = answers[t.id];
        const answered = !!a && hasAnswer(a);
        const m = marks[t.id] ?? null;
        const bm = bonusMarks[t.id] ?? null;
        const unmarked = answered && (m === null || (withBonusMark && bm === null));
        return (
          <Paper
            key={t.id}
            withBorder
            p="sm"
            bg={unmarked ? "yellow.0" : undefined}
            bd={unmarked ? "1px solid yellow.5" : undefined}
          >
            <Stack gap="xs">
              <Group gap="xs" justify="space-between" wrap="nowrap">
                <Text fw={700} truncate>
                  {t.name}
                </Text>
                {a?.stake && <Badge color="yellow">ставка</Badge>}
              </Group>
              {answered ? (
                <>
                  <Text fz="md" lh={1.3}>
                    {answerLabel(q, a)}
                  </Text>
                  {a.extra && (
                    <Text fz="md" lh={1.3} c="dimmed">
                      доп.: {a.extra}
                    </Text>
                  )}
                  <Group grow gap="xs">
                    <Button h={40} color="green" variant={m === true ? "filled" : "default"} onClick={() => send(markCommand(q.id, t.id, a, m, true))}>
                      ✓
                    </Button>
                    <Button h={40} color="red" variant={m === false ? "filled" : "default"} onClick={() => send(markCommand(q.id, t.id, a, m, false))}>
                      ✗
                    </Button>
                  </Group>
                  {withBonusMark && (
                    <Group grow gap="xs">
                      <Button
                        h={32}
                        color="green"
                        variant={bm === true ? "filled" : "default"}
                        onClick={() => send(markCommand(q.id, t.id, a, bm, true, "bonus"))}
                      >
                        бонус ✓
                      </Button>
                      <Button
                        h={32}
                        color="red"
                        variant={bm === false ? "filled" : "default"}
                        onClick={() => send(markCommand(q.id, t.id, a, bm, false, "bonus"))}
                      >
                        бонус ✗
                      </Button>
                    </Group>
                  )}
                </>
              ) : (
                <Text c="dimmed">{waiting ? "ждём…" : "—"}</Text>
              )}
            </Stack>
          </Paper>
        );
      })}
    </SimpleGrid>
  );
}
