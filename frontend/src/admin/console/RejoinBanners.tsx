import { Alert, Button, Group, Stack, Text } from "@mantine/core";
import type { PanelProps } from "./types";

export default function RejoinBanners({ view, send }: PanelProps) {
  const requests = view.state.rejoin_requests;
  if (requests.length === 0) return null;
  return (
    <Stack gap="xs" mb="md">
      {requests.map((r) => (
        <Alert key={r.id} color="yellow" variant="light">
          <Group justify="space-between" gap="md">
            <Text>«{r.team_name}» хочет войти с нового устройства</Text>
            <Group gap="xs">
              <Button color="green" h={44} onClick={() => send({ type: "approve_rejoin", request_id: r.id })}>
                Пустить
              </Button>
              <Button variant="default" h={44} onClick={() => send({ type: "reject_rejoin", request_id: r.id })}>
                Отклонить
              </Button>
            </Group>
          </Group>
        </Alert>
      ))}
    </Stack>
  );
}
