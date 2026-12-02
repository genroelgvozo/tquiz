import { Anchor, Badge, Box, Divider, Group, Text, Title } from "@mantine/core";
import { Link } from "react-router-dom";
import type { SocketStatus } from "../../lib/socket";
import FlowMenu from "./FlowMenu";
import ScreenMenu from "./ScreenMenu";
import { stageTitle } from "./step";
import type { PanelProps } from "./types";

/** The console's only top row: where we are in the game, the warnings the host must not miss, «Экран ▾» and «⋯». */
export default function TopBar({ view, send, status }: PanelProps & { status: SocketStatus }) {
  const title = stageTitle(view);
  return (
    <Box bg="white">
      <Group h={52} px="md" gap="sm" wrap="nowrap">
        <Title order={4}>TQuiz</Title>
        <Anchor component={Link} to="/admin" c="dimmed">
          ‹ Квизы
        </Anchor>
        <Text fw={700} fz="md" ml="sm" truncate flex={1} miw={0} title={title}>
          {title}
        </Text>
        {status !== "open" && (
          // filled (the admin theme makes badges light by default): the console must not look live
          <Badge color="red" size="lg" variant="filled">
            Нет связи с сервером
          </Badge>
        )}
        {view.screen_sound === "off" && (
          <Badge color="red" size="lg">
            Нет звука на экране — кликните по нему
          </Badge>
        )}
        <ScreenMenu view={view} send={send} />
        <FlowMenu view={view} send={send} />
      </Group>
      <Divider />
    </Box>
  );
}
