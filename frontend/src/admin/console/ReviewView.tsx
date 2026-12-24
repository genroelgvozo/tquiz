import { ActionIcon, Anchor, Badge, Group, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { hasSoundOnScreen, mediaOnScreen } from "../../lib/stages";
import AnswerCards from "./AnswerCards";
import { answerLabel, uncheckedCount, withBonus } from "./check";
import CheckDrawer from "./CheckDrawer";
import { AudioControls, MediaPreview, QuestionBox } from "./common";
import type { PanelProps } from "./types";
import { useActionGuard } from "./useActionGuard";
import { useConsoleHotkeys } from "./useConsoleHotkeys";

/** Review of a free-input round: arrows drive the hall screen; «Показать ответ» is in the column. */
export default function ReviewView({ view, send }: PanelProps) {
  const [checkOpen, setCheckOpen] = useState(false);
  const round = view.quiz.rounds[view.state.round_index];
  const free = view.state.free;
  const index = free?.review_index ?? 0;
  const total = round?.questions.length ?? 0;
  // keyed on the question: a quick double → moves one question, not two
  const guard = useActionGuard(String(index));
  const goto = (target: number) => () => guard(() => send({ type: "review_goto", index: target }));
  useConsoleHotkeys([
    ["arrowleft", free && index > 0 ? goto(index - 1) : null],
    ["arrowright", free && index < total - 1 ? goto(index + 1) : null],
  ]);

  if (!round || !free) return null;
  const q = round.questions[index];
  // the same media as on the screen: with the answer shown, the answer's own one
  const media = mediaOnScreen(q, 0, free.answer_shown);
  const hasSound = hasSoundOnScreen(q, 0, free.answer_shown);
  // the right answer as the host reads a team's: «B. вариант» for a choice, else the text
  const reference = answerLabel(q, { text: q.answer || "—", option: q.options.length > 0 ? q.correct_option : null });

  return (
    <Stack gap="md">
      <Group gap="sm">
        <ActionIcon size={40} variant="default" disabled={index === 0} title="Клавиша ←" onClick={goto(index - 1)}>
          ‹
        </ActionIcon>
        <Text fw={700} fz="lg">
          Разбор · вопрос {index + 1} из {total} · номинал {q.nominal}
        </Text>
        <ActionIcon size={40} variant="default" disabled={index >= total - 1} title="Клавиша →" onClick={goto(index + 1)}>
          ›
        </ActionIcon>
        <Badge size="lg" variant="light" color={free.answer_shown ? "green" : "gray"}>
          На экране: вопрос {free.answer_shown ? "с ответом" : "без ответа"}
        </Badge>
      </Group>

      <QuestionBox text={q.text} answer={withBonus(reference, q)} />
      <MediaPreview media={media} />
      {hasSound && <AudioControls send={send} />}

      <AnswerCards view={view} send={send} questionIndex={index} />
      <Anchor component="button" type="button" size="sm" ta="left" onClick={() => setCheckOpen(true)}>
        Вся таблица проверки · не проверено: {uncheckedCount(view)}
      </Anchor>
      <CheckDrawer view={view} send={send} opened={checkOpen} onClose={() => setCheckOpen(false)} />
    </Stack>
  );
}
