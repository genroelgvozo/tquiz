import { Alert, Box, Stack, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { BuzzBar } from "../../components/BuzzBar";
import { useServerClock, useTicker } from "../../lib/clock";
import { hasSoundOnScreen, mediaOnScreen, stageLabel, stageText } from "../../lib/stages";
import { typedChars } from "../../lib/typing";
import type { QuestionData, TypingView } from "../../lib/types";
import { AudioControls, MediaPreview, PrintingQuestionBox, QuestionBox } from "./common";
import { jeopardyWait } from "./step";
import type { PanelProps } from "./types";

/** The open «Своя игра» question: text, answer, media and one line of what is going on. No action buttons: they live in the column. */
export default function JeopardyQuestionView({ view, send }: PanelProps) {
  const now = useServerClock(view.now);
  const round = view.quiz.rounds[view.state.round_index];
  const j = view.state.jeopardy;
  if (!round || !j) return null;

  const teams = view.state.teams;
  const name = (id: string | null) => teams.find((t) => t.id === id)?.name ?? "—";
  let current: QuestionData | undefined;
  let currentCat = "";
  for (const c of round.categories) {
    const found = c.questions.find((q) => q.id === j.question_id);
    if (found) {
      current = found;
      currentCat = c.name;
    }
  }
  if (!current) return <Text c="dimmed">Выберите вопрос в сетке.</Text>;

  // the screen prints a plain question letter by letter, on its first stage only: the host sees how far it got
  const typing: TypingView | null =
    round.typewriter && j.phase === "question" && !current.is_secret && j.stage === 0
      ? { base: j.typed_base, since: j.typing_since, speed: round.type_speed }
      : null;
  const answer = current.answer || "—";
  // the same media as on the screen: the answer's own one replaces the question's once the answer is shown
  const media = mediaOnScreen(current, j.stage, j.phase === "answer");
  const hasSound = hasSoundOnScreen(current, j.stage, j.phase === "answer");
  // the open hint's text, as the screen shows it
  const hint = stageText(current, j.stage).trim();
  const firstAt = j.buzzes[0]?.at ?? 0;

  let status: ReactNode = null;
  let bar: ReactNode = null;
  if (j.phase === "question") {
    if (j.answering_team_id) {
      status = (
        <>
          Отвечает: <b>{name(j.answering_team_id)}</b>
          {j.buzzes.length > 1 && (
            <Text span c="dimmed" inherit>
              {" · "}
              {j.buzzes
                .slice(1)
                .map((b) => `${name(b.team_id)} +${(b.at - firstAt).toFixed(2).replace(".", ",")} с`)
                .join(", ")}
            </Text>
          )}
        </>
      );
    } else if (jeopardyWait(j) === "revealing") status = "Вопрос раскрывается на экране…";
    else if (jeopardyWait(j) === "bar") {
      // the same bar as on the hall screen, with the seconds left
      status = j.bar_ends_at !== null ? <BarSeconds endsAt={j.bar_ends_at} now={now} /> : "Полоска идёт…";
      if (j.bar_ends_at !== null)
        bar = (
          <Box className="light-timer" mt="sm">
            <BuzzBar endsAt={j.bar_ends_at} seconds={round.bar_seconds} now={now} />
          </Box>
        );
    }
    else if (jeopardyWait(j) === "stage_over") status = "Ошиблись все: покажи следующую подсказку или ответ";
    else
      status = (
        <>
          Кнопки открыты — ждём нажатия
          {j.excluded.length > 0 && (
            <Text span c="dimmed" inherit>
              {" "}
              (уже отвечали: {j.excluded.map(name).join(", ")})
            </Text>
          )}
        </>
      );
  }

  return (
    <Stack gap="md">
      <Text fw={600} c="dimmed">
        {stageLabel(currentCat, current, j.stage)}
        {current.is_secret && " · секрет"}
      </Text>
      {typing && typing.since !== null ? (
        <PrintingQuestionBox text={current.text} answer={answer} typing={typing} now={now} />
      ) : (
        <QuestionBox text={current.text} answer={answer} typed={typing ? typedChars(typing, now(), current.text.length) : undefined} />
      )}
      {hint && (
        <Text fz="lg" style={{ whiteSpace: "pre-wrap" }}>
          <b>Подсказка {j.stage}:</b> {hint}
        </Text>
      )}
      <MediaPreview media={media} />
      {hasSound && <AudioControls send={send} />}
      {status && (
        <Alert color="yellow" variant="light">
          <Text fz="xl" fw={600}>
            {status}
          </Text>
          {bar}
        </Alert>
      )}
    </Stack>
  );
}

/** «Полоска: кнопки откроются через 2,4 с», redrawn as the bar runs. */
function BarSeconds({ endsAt, now }: { endsAt: number; now: () => number }) {
  useTicker(100);
  const left = Math.max(0, endsAt - now());
  return <>Полоска: кнопки откроются через {left.toFixed(1).replace(".", ",")} с</>;
}
