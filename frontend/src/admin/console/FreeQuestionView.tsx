import { ActionIcon, Anchor, Box, Group, List, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { PhaseTimerBar } from "../../components/PhaseTimerBar";
import { useServerClock } from "../../lib/clock";
import { hasSoundOnScreen, mediaOnScreen } from "../../lib/stages";
import { runColumn } from "./actions";
import AnswerCards from "./AnswerCards";
import { uncheckedCount, withBonus } from "./check";
import CheckDrawer from "./CheckDrawer";
import { AudioControls, MediaPreview, QuestionBox } from "./common";
import NextQuestion from "./NextQuestion";
import type { PanelProps } from "./types";
import { useActionGuard } from "./useActionGuard";
import { useConsoleHotkeys } from "./useConsoleHotkeys";

/** The open free-input question: arrows, text, answer, timer bar, team answers. Timer buttons live in the column. */
export default function FreeQuestionView({ view, send }: PanelProps) {
  const now = useServerClock(view.now);
  const [checkOpen, setCheckOpen] = useState(false);
  const round = view.quiz.rounds[view.state.round_index];
  const free = view.state.free;
  const index = free?.index ?? 0;
  const total = round?.questions.length ?? 0;

  // ← / → do what «Следующий вопрос →» does (asking first when the move closes a running timer or
  // reopens a question); the guard keyed on the question lets a quick double → open only one question
  const guard = useActionGuard(String(index));
  const go = (target: number) => guard(() => void runColumn(view, { type: "free_goto", index: target }, send));
  useConsoleHotkeys([
    ["arrowleft", free && index > 0 ? () => go(index - 1) : null],
    ["arrowright", free && index < total - 1 ? () => go(index + 1) : null],
  ]);

  if (!round || !free) return null;
  const q = round.questions[free.index];
  // the same media as on the screen: with the answer shown, the answer's own one
  const media = mediaOnScreen(q, 0, round.answer_each && free.revealed.includes(q.id));
  const hasSound = hasSoundOnScreen(q, 0, round.answer_each && free.revealed.includes(q.id));

  return (
    <Stack gap="md">
      <Group gap="sm">
        <ActionIcon size={40} variant="default" disabled={index === 0} title="Клавиша ←" onClick={() => go(index - 1)}>
          ‹
        </ActionIcon>
        <Text fw={700} fz="lg">
          Вопрос {index + 1} из {total} · номинал {q.nominal}
        </Text>
        <ActionIcon size={40} variant="default" disabled={index >= total - 1} title="Клавиша →" onClick={() => go(index + 1)}>
          ›
        </ActionIcon>
      </Group>

      {/* with options the ✓ in the list is the answer: only the bonus answer gets its own line */}
      <QuestionBox
        text={q.text}
        answer={q.options.length === 0 ? withBonus(q.answer || "—", q) : q.bonus > 0 ? q.bonus_answer || "—" : null}
        answerTitle={q.options.length === 0 ? undefined : "Доп. ответ"}
      >
        {q.options.length > 0 && (
          <List type="ordered" listStyleType="upper-alpha" size="md" mt="xs" style={{ whiteSpace: "normal" }}>
            {q.options.map((o, i) => (
              <List.Item key={i} fw={i === q.correct_option ? 700 : 400}>
                {o} {i === q.correct_option && "✓"}
              </List.Item>
            ))}
          </List>
        )}
      </QuestionBox>

      <MediaPreview media={media} />
      {hasSound && <AudioControls send={send} />}

      {/* the timer bar is shared with the hall screen; .light-timer recolours it for the light admin */}
      <Box className="light-timer">
        <PhaseTimerBar timer={free.timer} now={now} />
      </Box>

      <AnswerCards view={view} send={send} questionIndex={free.index} />
      <Anchor component="button" type="button" size="sm" ta="left" onClick={() => setCheckOpen(true)}>
        Вся таблица проверки · не проверено: {uncheckedCount(view)}
      </Anchor>
      <CheckDrawer view={view} send={send} opened={checkOpen} onClose={() => setCheckOpen(false)} />
      <NextQuestion view={view} />
    </Stack>
  );
}
