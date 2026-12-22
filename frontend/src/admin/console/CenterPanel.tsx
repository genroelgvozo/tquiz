import { Badge, Button, Group, Stack, Switch, Table, Text, Title } from "@mantine/core";
import { leadersAndRanks } from "../../lib/standings";
import { ROUND_KINDS } from "../roundKinds";
import { SectionLabel } from "../ui";
import BoardView from "./BoardView";
import FreeQuestionView from "./FreeQuestionView";
import JeopardyQuestionView from "./JeopardyQuestionView";
import ReviewView from "./ReviewView";
import { roundOverview } from "./roundOverview";
import type { PanelProps } from "./types";

function LobbyView({ view, send }: PanelProps) {
  const st = view.state;
  return (
    <Stack gap="md" align="flex-start">
      <Text fz="lg">
        Команды входят по QR на общем экране или по ссылке <b>{view.join_url}</b>
      </Text>
      <Switch
        size="lg"
        label="QR входа на экране"
        checked={st.qr_visible}
        onChange={() => send({ type: "show_qr", visible: !st.qr_visible })}
      />
      <Switch
        size="lg"
        label="Музыка"
        checked={st.music !== null && !st.music_paused}
        disabled={st.music === null}
        onChange={() => send({ type: "music_toggle" })}
      />
      <Text c="dimmed" fz="lg">
        Подключилось команд: {st.teams.length}
      </Text>
    </Stack>
  );
}

function IntroView({ view, send }: PanelProps) {
  const st = view.state;
  const round = view.quiz.rounds[st.round_index];
  if (!round) return null;
  return (
    <Stack gap="md" align="flex-start">
      <Text fw={600} c="dimmed">
        Тур {st.round_index + 1} из {view.quiz.rounds.length} · {ROUND_KINDS[round.kind].title} · {round.title}
      </Text>
      <Text fz="lg">На экране: {st.overlay === "leaderboard" ? "сводная таблица" : "заставка тура"}</Text>
      {st.overlay === "leaderboard" && (
        <Button variant="default" onClick={() => send({ type: "set_overlay", overlay: null })}>
          Показать заставку тура
        </Button>
      )}
      <RoundOverview view={view} />
    </Stack>
  );
}

/** Every question of the coming round with its answer: the host skims them before «Начать тур». */
function RoundOverview({ view }: Pick<PanelProps, "view">) {
  const round = view.quiz.rounds[view.state.round_index];
  if (!round) return null;
  const groups = roundOverview(round);
  return (
    <Stack gap="md" w="100%">
      {groups.map((g, gi) => (
        <Stack key={gi} gap={4}>
          <SectionLabel mb={0}>{g.title ?? "Вопросы тура"}</SectionLabel>
          {g.items.length === 0 ? (
            <Text c="dimmed">Вопросов нет</Text>
          ) : (
            <Table verticalSpacing={6} horizontalSpacing="sm" layout="fixed">
              <Table.Tbody>
                {g.items.map((it) => (
                  <Table.Tr key={it.id}>
                    <Table.Td w={56} fw={700} valign="top">
                      {it.label}
                    </Table.Td>
                    <Table.Td valign="top">
                      <Text lineClamp={2} title={it.text}>
                        {it.text || "(без текста)"}
                      </Text>
                    </Table.Td>
                    <Table.Td w="32%" valign="top">
                      <Text fw={600} c="green.8" lineClamp={2} title={it.answer}>
                        {it.answer}
                      </Text>
                      {it.marks.length > 0 && (
                        <Group gap={4} mt={4}>
                          {it.marks.map((m) => (
                            <Badge key={m} size="sm">
                              {m}
                            </Badge>
                          ))}
                        </Group>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
        </Stack>
      ))}
    </Stack>
  );
}

function FinishedView({ view }: Pick<PanelProps, "view">) {
  const standings = view.state.standings;
  const { leaders } = leadersAndRanks(standings);
  const winners = standings.rows.filter((r) => leaders.includes(r.team_id));
  return (
    <Stack gap="md">
      {winners.length > 0 && (
        <Title order={3}>
          {winners.length === 1 ? "Победитель" : "Победители"}: {winners.map((w) => w.name).join(", ")} ({winners[0].total})
        </Title>
      )}
      <Table.ScrollContainer minWidth={420}>
        <Table verticalSpacing="xs" horizontalSpacing="sm" fz="md">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Команда</Table.Th>
              {standings.columns.map((c) => (
                <Table.Th key={c.index}>{c.title}</Table.Th>
              ))}
              <Table.Th>Итого</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {standings.rows.map((r) => (
              <Table.Tr key={r.team_id}>
                <Table.Td fw={600}>{r.name}</Table.Td>
                {standings.columns.map((c, i) => (
                  <Table.Td key={c.index}>{c.closed ? (r.rounds[i] ?? "—") : "—"}</Table.Td>
                ))}
                <Table.Td fw={700}>{r.total}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
}

/** Everything in the console centre: what the hall screen shows, plus the answer. */
export default function CenterPanel({ view, send }: PanelProps) {
  const st = view.state;
  switch (st.stage) {
    case "lobby":
      return <LobbyView view={view} send={send} />;
    case "intro":
      return <IntroView view={view} send={send} />;
    case "jeopardy":
      return st.jeopardy?.phase === "board" ? <BoardView view={view} send={send} /> : <JeopardyQuestionView view={view} send={send} />;
    case "free":
      return st.free?.phase === "review" ? <ReviewView view={view} send={send} /> : <FreeQuestionView view={view} send={send} />;
    case "finished":
      return <FinishedView view={view} />;
    default:
      return null;
  }
}
