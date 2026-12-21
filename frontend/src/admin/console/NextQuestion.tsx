import { Badge, Group, Image, Paper, Stack, Text } from "@mantine/core";
import { mediaOnScreen } from "../../lib/stages";
import { SectionLabel } from "../ui";
import { answerLabel, withBonus } from "./check";
import { nextPreview } from "./nextPreview";
import type { PanelProps } from "./types";

/** The question that comes next, dimmed under the current one: the host prepares what to say before it. */
export default function NextQuestion({ view }: Pick<PanelProps, "view">) {
  const preview = nextPreview(view);
  if (!preview) return null;
  if (preview.kind === "last")
    return (
      <Text c="dimmed" fz="sm">
        Это последний вопрос тура
      </Text>
    );
  const q = preview.question;
  const media = mediaOnScreen(q, 0, false);
  // a question with options may have no answer text: then its correct option is the answer
  const answer = q.answer || (q.correct_option !== null ? answerLabel(q, { text: "", option: q.correct_option }) : "—");
  return (
    <Paper withBorder p="sm">
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <Stack gap={4} miw={0}>
          <Group gap="xs">
            <SectionLabel mb={0}>
              Дальше · вопрос {preview.number} · номинал {q.nominal}
            </SectionLabel>
            {preview.autoTimer && (
              <Badge size="sm" variant="light" color="gray">
                таймер сразу
              </Badge>
            )}
          </Group>
          <Text c="dimmed" lineClamp={3} style={{ whiteSpace: "pre-wrap" }}>
            {q.text || "(без текста)"}
          </Text>
          <Text c="dimmed" fz="sm">
            Ответ: {withBonus(answer, q)}
          </Text>
          {media?.kind === "audio" && (
            <Text c="dimmed" fz="sm">
              аудио
            </Text>
          )}
        </Stack>
        {media?.kind === "image" && <Image src={media.url} h={48} w="auto" fit="contain" alt="" />}
      </Group>
    </Paper>
  );
}
