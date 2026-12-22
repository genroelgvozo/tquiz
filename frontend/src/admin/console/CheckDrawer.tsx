import { Badge, Button, Drawer, Group, Stack, Table, Text } from "@mantine/core";
import { answerLabel, bonusLabel, hasAnswer, markCommand, markLabels, referenceAnswer, withBonus } from "./check";
import type { PanelProps } from "./types";

/** The full check table: every opened question x team, with ✓ / ✗ per answer. */
function CheckTableBody({ view, send }: PanelProps) {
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
        <Table.ScrollContainer minWidth={240 + teams.length * 200}>
          <Table verticalSpacing="xs" horizontalSpacing="xs" layout="fixed">
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={240}>Вопрос</Table.Th>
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
                const bonusMarks = free.bonus_marks[String(q.id)] ?? {};
                return (
                  <Table.Tr key={q.id}>
                    <Table.Td>
                      <Stack gap={2}>
                        <Text size="sm" lineClamp={2} title={q.text}>
                          <b>
                            {i + 1}
                            {current && <span title="идёт сейчас"> ●</span>}
                            {shown && <span title="показан на экране"> ✔</span>}
                          </b>{" "}
                          {q.text || "(без текста)"}
                        </Text>
                        <Text size="sm" fw={600} c="green.8" lineClamp={2}>
                          {withBonus(referenceAnswer(q), q)}
                        </Text>
                      </Stack>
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
                      const bm = bonusMarks[t.id] ?? null;
                      const label = answerLabel(q, a);
                      const labels = markLabels(q.nominal, a.stake);
                      const cell = (
                        <Group gap={6} wrap="nowrap">
                          <Text size="sm" truncate flex={1} miw={0} title={label}>
                            {label}
                          </Text>
                          {a.stake && <Badge color="yellow">ставка</Badge>}
                          <Button
                            size="md"
                            color="green"
                            variant={m === true ? "filled" : "default"}
                            px="xs"
                            onClick={() => send(markCommand(q.id, t.id, a, m, true))}
                          >
                            {labels.ok}
                          </Button>
                          <Button
                            size="md"
                            color="red"
                            variant={m === false ? "filled" : "default"}
                            px="xs"
                            onClick={() => send(markCommand(q.id, t.id, a, m, false))}
                          >
                            {labels.no}
                          </Button>
                        </Group>
                      );
                      if (q.bonus <= 0) return <Table.Td key={t.id}>{cell}</Table.Td>;
                      return (
                        <Table.Td key={t.id}>
                          <Stack gap={4}>
                            {cell}
                            <Group gap={6} wrap="nowrap">
                              <Text size="sm" c="dimmed" truncate flex={1} miw={0} title={a.extra}>
                                {a.extra ? `${bonusLabel(bm)} · доп.: ${a.extra}` : bonusLabel(bm)}
                              </Text>
                              <Button
                                size="compact-md"
                                color="green"
                                variant={bm === true ? "filled" : "default"}
                                onClick={() => send(markCommand(q.id, t.id, a, bm, true, "bonus"))}
                              >
                                ✓
                              </Button>
                              <Button
                                size="compact-md"
                                color="red"
                                variant={bm === false ? "filled" : "default"}
                                onClick={() => send(markCommand(q.id, t.id, a, bm, false, "bonus"))}
                              >
                                ✗
                              </Button>
                            </Group>
                          </Stack>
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
