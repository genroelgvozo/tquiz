import { Box, Button, Center, Flex, Paper, ScrollArea, Stack, Text, Title } from "@mantine/core";
import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { useSocket } from "../../lib/socket";
import { plainQuiz } from "../../lib/markup";
import type { AdminCommand, AdminView, ServerMessage } from "../../lib/types";
import { notifyError } from "../notify";
import ActionColumn from "./ActionColumn";
import CenterPanel from "./CenterPanel";
import "./console.css";
import RejoinBanners from "./RejoinBanners";
import TeamList from "./TeamList";
import TeamsDrawer from "./TeamsDrawer";
import TopBar from "./TopBar";
import { blurActive } from "./useConsoleHotkeys";

/** The host's console: the whole window, no page scroll. Top bar; centre = what the hall sees plus
 * the answer (scrolls by itself); right = the action column with the main button. */
export default function Console() {
  const [view, setView] = useState<AdminView | null | undefined>(undefined);
  const [teamsOpen, setTeamsOpen] = useState(false);

  const onMessage = useCallback((m: ServerMessage<AdminView>) => {
    if (m.type === "state") setView(m.view && { ...m.view, quiz: plainQuiz(m.view.quiz) });
    else if (m.type === "error") notifyError(m.message);
  }, []);
  const { send: rawSend, status } = useSocket<AdminView>("/ws/admin", onMessage);
  const send = useCallback(
    (cmd: AdminCommand) => {
      if (!rawSend(cmd)) notifyError("Нет связи с сервером — команда не отправлена");
    },
    [rawSend],
  );

  if (status === "unauthorized")
    return (
      <Box p="md">
        <Text>Требуется вход</Text>
      </Box>
    );
  if (view === undefined)
    return (
      <Box p="md">
        <Text c="dimmed">Подключаемся…</Text>
      </Box>
    );
  // no game (closed here or in another tab, or a reload after it ended): the console page has no admin
  // header, so the way back must be a real button
  if (view === null)
    return (
      <Center h="100dvh" bg="gray.0" fz="sm" p="md">
        <Paper withBorder p="xl" maw={420} w="100%">
          <Stack gap="md" align="flex-start">
            <Title order={3}>Игра не идёт</Title>
            <Text>Чтобы провести игру, выберите квиз в списке и нажмите «Начать игру».</Text>
            <Button component={Link} to="/admin" size="md">
              К списку квизов
            </Button>
          </Stack>
        </Paper>
      </Center>
    );

  const rejoin = view.state.rejoin_requests.length > 0;
  return (
    // A mouse click leaves no focus on a console button: otherwise a later Space/Enter presses it
    // again (a second undo, the main button, «Открыть окно экрана» reloading the screen window).
    // detail > 0 means a pointer click; keyboard activation keeps focus.
    <Stack h="100dvh" gap={0} bg="gray.0" fz="sm" onClickCapture={(e) => e.detail > 0 && blurActive()}>
      <TopBar view={view} send={send} status={status} />
      <Flex flex={1} mih={0} gap="md" p="md">
        <Paper withBorder flex={1} miw={0}>
          {/* the rejoin banners stay above the scrolling centre: visible however far it is scrolled */}
          <Stack h="100%" gap={0}>
            {rejoin && (
              <Box px="lg" pt="lg" pb="sm">
                <RejoinBanners view={view} send={send} />
              </Box>
            )}
            <ScrollArea flex={1} mih={0}>
              <Box px="lg" pb="lg" pt={rejoin ? "sm" : "lg"}>
                <CenterPanel view={view} send={send} />
              </Box>
            </ScrollArea>
          </Stack>
        </Paper>
        <ActionColumn
          view={view}
          send={send}
          offline={status !== "open"}
          teams={(guard) => <TeamList view={view} send={send} guard={guard} onEdit={() => setTeamsOpen(true)} />}
        />
      </Flex>
      <TeamsDrawer view={view} send={send} opened={teamsOpen} onClose={() => setTeamsOpen(false)} />
    </Stack>
  );
}
