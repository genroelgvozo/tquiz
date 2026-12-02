import { Badge, Button, Drawer, Group, Table, Text } from "@mantine/core";
import { answerLabel, hasAnswer, markCommand } from "./check";
import type { PanelProps } from "./types";

/** The full check table: every opened question x team, with ✓ / ✗ per answer. */
export function CheckTableBody({ view, send }: PanelProps) {
  const round = view.state.round_index >= 0 ? view.quiz.rounds[view.state.round_index] : undefined;
  const free = view.state.free;
  if (!round || !free) return null;
  const teams = view.state.teams;
  const rows = round.questions.map((q, i) => ({ q, i })).filter(({ q }) => free.opened.includes(q.id));

  return (
    <>
      {rows.length === 0 ? (
        <Text c="dimmed">Пока ни один вопрос не открыт.</Text>
      ) : (
        <Table.ScrollContainer minWidth={420}>
          <Table verticalSpacing="xs" horizontalSpacing="xs" layout="fixed">
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={64} />
                {teams.map((t) => (
                  <Table.Th key={t.id}>{t.name}</Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map(({ q, i }) => {
                const current = free.phase === "question" && free.index === i;
                const shown = free.revealed.includes(q.id);
                const answers = free.answers[String(q.id)] ?? {};
                const marks = free.marks[String(q.id)] ?? {};
                return (
                  <Table.Tr key={q.id}>
                    <Table.Td fw={700}>
                      {i + 1} {current && <span title="идёт сейчас">●</span>}
                      {shown && <span title="показан на экране"> ✔</span>}
                    </Table.Td>
                    {teams.map((t) => {
                      const a = answers[t.id];
                      if (!a || !hasAnswer(a)) {
                        const waiting = current && free.timer.status !== "finished";
                        return (
                          <Table.Td key={t.id}>
                            <Group gap={6} wrap="nowrap">
                              <Text c="dimmed">{waiting ? "ждём…" : "—"}</Text>
                              {a?.stake && <Badge color="yellow">ставка</Badge>}
                            </Group>
                          </Table.Td>
                        );
                      }
                      const m = marks[t.id] ?? null;
                      const label = answerLabel(q, a);
                      return (
                        <Table.Td key={t.id}>
                          <Group gap={6} wrap="nowrap">
                            <Text size="sm" truncate flex={1} miw={0} title={label}>
                              {label}
                            </Text>
                            {a.stake && <Badge color="yellow">ставка</Badge>}
                            <Button
                              size="md"
                              color="green"
                              variant={m === true ? "filled" : "default"}
                              onClick={() => send(markCommand(q.id, t.id, a, m, true))}
                            >
                              ✓
                            </Button>
                            <Button
                              size="md"
                              color="red"
                              variant={m === false ? "filled" : "default"}
                              onClick={() => send(markCommand(q.id, t.id, a, m, false))}
                            >
                              ✗
                            </Button>
                          </Group>
                        </Table.Td>
                      );
                    })}
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      <Text c="dimmed" size="xs" mt="xs">
        ✔ — показан на экране · ● — идёт сейчас
      </Text>
    </>
  );
}

export default function CheckDrawer({ view, send, opened, onClose }: PanelProps & { opened: boolean; onClose: () => void }) {
  return (
    <Drawer opened={opened} onClose={onClose} position="right" size="80%" title="Проверка">
      <CheckTableBody view={view} send={send} />
    </Drawer>
  );
}
