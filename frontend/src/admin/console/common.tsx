import { Button, Group, Image, Paper, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { useTicker } from "../../lib/clock";
import { typedChars } from "../../lib/typing";
import type { MediaRef, TypingView } from "../../lib/types";
import type { PanelProps } from "./types";

/**
 * Question text with the host-only answer underneath.
 * `typed`: how much of the text the screen has printed so far; the rest is dimmed.
 * `answer` null: no answer line (the options with ✓ already show it); `answerTitle` names the line.
 */
export function QuestionBox(props: { text: string; answer: ReactNode | null; answerTitle?: string; typed?: number; children?: ReactNode }) {
  const { text, typed } = props;
  return (
    <Paper bg="gray.0" p="md" fz={24} lh={1.35} style={{ whiteSpace: "pre-wrap" }}>
      {!text ? (
        <Text span c="dimmed" inherit>
          (без текста)
        </Text>
      ) : typed === undefined ? (
        text
      ) : (
        <>
          {text.slice(0, typed)}
          <Text span c="dimmed" inherit>
            {text.slice(typed)}
          </Text>
        </>
      )}
      {props.children}
      {props.answer !== null && (
        <Text fz="lg" fw={700} c="green.8" mt="xs" lh={1.35}>
          {props.answerTitle ?? "Ответ"}: {props.answer}
        </Text>
      )}
    </Paper>
  );
}

/** The question while the screen is printing it: redrawn as the printed part grows. */
export function PrintingQuestionBox(props: { text: string; answer: ReactNode; typing: TypingView; now: () => number }) {
  useTicker(100);
  const typed = typedChars(props.typing, props.now(), props.text.length);
  return <QuestionBox text={props.text} answer={props.answer} typed={typed} />;
}

/** Small preview of the question picture. Audio has no picture: AudioControls drives it. */
export function MediaPreview({ media }: { media: MediaRef | null }) {
  if (!media || media.kind !== "image") return null;
  return <Image src={media.url} mah={160} w="auto" fit="contain" alt="" />;
}

/** Play / pause / restart for the question's audio on the hall screen. */
export function AudioControls({ send }: Pick<PanelProps, "send">) {
  return (
    <Group gap="xs">
      <Button variant="default" onClick={() => send({ type: "audio", action: "play" })}>
        ▶ Музыка
      </Button>
      <Button variant="default" onClick={() => send({ type: "audio", action: "pause" })}>
        ⏸
      </Button>
      <Button variant="default" onClick={() => send({ type: "audio", action: "restart" })}>
        ↺ С начала
      </Button>
    </Group>
  );
}
