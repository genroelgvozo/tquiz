import { ActionIcon, Box, Button, Divider, Drawer, Group, NumberInput, Stack, Text } from "@mantine/core";
import { Fragment, useState } from "react";
import { confirmDialog, promptDialog } from "../dialogs";
import { adjustHint, orderedTeams, scoreLine } from "./teams";
import type { PanelProps } from "./types";

export default function TeamsDrawer({ view, send, opened, onClose }: PanelProps & { opened: boolean; onClose: () => void }) {
  const { state } = view;
  const [deltas, setDeltas] = useState<Record<string, string | number>>({});
  const locked = state.score_adjust_round === null;

  const apply = (teamId: string) => {
    const delta = Number(deltas[teamId]);
    if (!Number.isFinite(delta) || delta === 0) return;
    send({ type: "adjust_score", team_id: teamId, delta });
    setDeltas({ ...deltas, [teamId]: "" });
  };

  return (
    <Drawer opened={opened} onClose={onClose} position="right" size={480} title="Команды">
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {adjustHint(view)}
        </Text>
        {state.teams.length === 0 && <Text c="dimmed">Пока никого</Text>}
        {orderedTeams(state.teams).map((t, i) => (
          <Fragment key={t.id}>
            {i > 0 && <Divider />}
            <Box>
              {/* the name gives way to the score: a long name is cut, the score line never breaks */}
              <Group justify="space-between" wrap="nowrap" gap="sm">
                <Text fw={600} truncate miw={0} title={t.name}>
                  {t.name}
                </Text>
                <Text size="sm" c="dimmed" flex="none">
                  {scoreLine(t)}
                </Text>
              </Group>
              <Group gap="xs" wrap="nowrap" mt="xs">
                <NumberInput
                  w={90}
                  hideControls
                  disabled={locked}
                  placeholder="±"
                  value={deltas[t.id] ?? ""}
                  onChange={(v) => setDeltas({ ...deltas, [t.id]: v })}
                  onKeyDown={(e) => e.key === "Enter" && apply(t.id)}
                />
                <Button variant="default" disabled={locked} onClick={() => apply(t.id)}>
                  Применить
                </Button>
                <Button
                  variant="subtle"
                  color="gray"
                  onClick={async () => {
                    const name = await promptDialog({ title: "Переименовать команду", label: "Название", initial: t.name });
                    if (name && name !== t.name) send({ type: "rename_team", team_id: t.id, name });
                  }}
                >
                  ✎ Переименовать
                </Button>
                <ActionIcon
                  variant="subtle"
                  color="red"
                  size="input-sm"
                  title="Удалить"
                  aria-label="Удалить"
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: `Удалить команду «${t.name}»?`,
                      message: "Команда пропадёт из игры вместе с очками.",
                      confirmLabel: "Удалить",
                      danger: true,
                    });
                    if (ok) send({ type: "delete_team", team_id: t.id });
                  }}
                >
                  ✕
                </ActionIcon>
              </Group>
            </Box>
          </Fragment>
        ))}
      </Stack>
    </Drawer>
  );
}
