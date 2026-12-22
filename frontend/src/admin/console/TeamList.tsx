import { Anchor, Badge, Box, Group, Paper, Stack, Text, UnstyledButton } from "@mantine/core";
import { SectionLabel } from "../ui";
import { canPickChooser, orderedTeams, teamScore, teamTags } from "./teams";
import type { PanelProps } from "./types";
import type { Guard } from "./useActionGuard";

/** Compact team list for the action column, by total (`orderedTeams`): the order changes between rounds
 * only, never during one. A click on a row goes through the column's `guard`: a double click on
 * «Показать ответ» must not land on the team row that moves up under the cursor and change the chooser. */
export default function TeamList({ view, send, onEdit, guard }: PanelProps & { onEdit: () => void; guard: Guard }) {
  const teams = orderedTeams(view.state.teams);
  const online = new Set(view.online_team_ids);
  const pick = canPickChooser(view);

  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <SectionLabel mb={0}>Команды</SectionLabel>
        <Anchor component="button" type="button" size="xs" onClick={onEdit}>
          править
        </Anchor>
      </Group>
      {teams.length === 0 && <Text c="dimmed">Пока никого</Text>}
      {teams.map((t) => {
        const { main, total } = teamScore(t);
        const tags = teamTags(view, t.id);
        const row = (
          <Group gap="xs" wrap="nowrap" px="xs" mih={44}>
            <Box
              w={8}
              h={8}
              bdrs="xl"
              bg={online.has(t.id) ? "green.6" : "gray.4"}
              flex="none"
              title={online.has(t.id) ? "онлайн" : "не на связи"}
            />
            <Text flex={1} miw={0} truncate title={t.name}>
              {t.name}
            </Text>
            {tags.map((tag) => (
              <Badge key={tag} size="xs" variant="light" color={tag === "уже отвечал" ? "gray" : "blue"}>
                {tag}
              </Badge>
            ))}
            {/* «в туре 6» over «до тура 0» in a round, the total alone outside: the words say which is which */}
            <Box ta="right" flex="none">
              <Text fw={700} fz="lg" lh={1.1}>
                {total !== null && (
                  <Text span fz="xs" fw={400} c="dimmed">
                    в туре{" "}
                  </Text>
                )}
                {main}
              </Text>
              {total !== null && (
                <Text fz="xs" c="dimmed" lh={1.1}>
                  до тура {total}
                </Text>
              )}
            </Box>
          </Group>
        );
        return (
          <Paper key={t.id} withBorder>
            {pick ? (
              <UnstyledButton w="100%" onClick={() => guard(() => send({ type: "set_chooser", team_id: t.id }))}>
                {row}
              </UnstyledButton>
            ) : (
              row
            )}
          </Paper>
        );
      })}
      {pick && teams.length > 0 && (
        <Text size="xs" c="dimmed">
          Клик по команде — она выбирает
        </Text>
      )}
    </Stack>
  );
}
