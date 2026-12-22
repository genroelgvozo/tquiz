import {
  ActionIcon,
  Box,
  Button,
  FileButton,
  Group,
  Image,
  Input,
  Radio,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  TextInput,
} from "@mantine/core";
import { useRef, useState } from "react";
import { uploadMedia } from "../lib/api";
import { nextStageValue } from "../lib/stages";
import type { MediaKind, MediaRef, QuestionData, RoundData, StageData } from "../lib/types";
import { AutoNumberInput, AutoTextarea, useDebouncedSave } from "./autosave";
import { confirmDialog } from "./dialogs";
import { notifyApiError } from "./notify";
import type { Mutate } from "./QuizEditor";
import { SectionLabel } from "./ui";

const MAX_OPTIONS = 4;
const MAX_STAGES = 2; // with the question itself, three stages

const MEDIA_ACCEPT = "image/*,audio/*,.mp3,.m4a,.ogg,.wav";

function MediaThumb({ media }: { media: MediaRef }) {
  return media.kind === "image" ? (
    <Image src={media.url} alt="" maw={260} mah={160} w="auto" fit="contain" radius="sm" />
  ) : (
    <audio controls src={media.url} preload="metadata" />
  );
}

/** Upload, replace and remove for one media file of the question: its own or its answer's. */
function QuestionMedia({
  label,
  media,
  onChange,
}: {
  label: string;
  media: MediaRef | null;
  onChange: (file: { filename: string; kind: MediaKind } | null) => Promise<unknown>;
}) {
  const [uploading, setUploading] = useState(false);
  const onUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadMedia(file);
      await onChange({ filename: uploaded.filename, kind: uploaded.kind });
    } catch (e) {
      notifyApiError(e, "Не удалось загрузить файл");
    } finally {
      setUploading(false);
    }
  };
  return (
    <Input.Wrapper label={label}>
      <Group gap="xs" mt={4}>
        <FileButton accept={MEDIA_ACCEPT} onChange={onUpload}>
          {(props) => (
            <Button variant="default" loading={uploading} {...props}>
              {media ? "Заменить файл" : "Загрузить файл"}
            </Button>
          )}
        </FileButton>
        {media && (
          <Button variant="default" onClick={() => onChange(null)}>
            Убрать
          </Button>
        )}
      </Group>
      {media && (
        <Box mt="xs">
          <MediaThumb media={media} />
        </Box>
      )}
    </Input.Wrapper>
  );
}

const QUESTION_TYPES = [
  { value: "normal", label: "обычный" },
  { value: "secret", label: "секрет" },
];

/** «Запуск таймера» of a free-input question: null follows the round. */
const AUTO_TIMER_VALUE = { round: null, auto: true, manual: false } as const;
type AutoTimerChoice = keyof typeof AUTO_TIMER_VALUE;
function autoTimerChoice(value: boolean | null): AutoTimerChoice {
  return value === null ? "round" : value ? "auto" : "manual";
}

export default function QuestionForm({
  question,
  round,
  mutate,
  onDeleted,
}: {
  question: QuestionData;
  round: RoundData;
  mutate: Mutate;
  onDeleted: () => void;
}) {
  const path = `/api/questions/${question.id}`;
  const patch = (body: Record<string, unknown>) => mutate("PATCH", path, body);
  const isJeopardy = round.kind === "jeopardy";

  // options are edited locally and saved as a whole (server validates 2–4 non-empty)
  const [options, setOptions] = useState<string[]>(question.options);
  const [correct, setCorrect] = useState<number | null>(question.correct_option);
  const [uploadingStage, setUploadingStage] = useState<number | null>(null);

  // stages are edited locally and saved as a whole list, like the options. Every change starts from the
  // latest local list (the ref), so a price typed just before «+ подсказка» or an upload that finishes
  // seconds later never overwrites what the host did in between.
  const [stages, setStages] = useState<StageData[]>(question.stages);
  const latestStages = useRef(stages);
  const saveStages = (next: StageData[]) => {
    latestStages.current = next;
    setStages(next);
    return patch({
      stages: next.map((s) => ({ media_filename: s.media?.filename ?? null, media_kind: s.media?.kind ?? null, value: s.value })),
    });
  };
  const changeStage = (i: number, change: Partial<StageData>) =>
    saveStages(latestStages.current.map((s, j) => (j === i ? { ...s, ...change } : s)));

  const onStageUpload = async (i: number, file: File | null) => {
    if (!file) return;
    setUploadingStage(i);
    try {
      const media = await uploadMedia(file);
      await changeStage(i, { media: { filename: media.filename, kind: media.kind, url: media.url } });
    } catch (e) {
      notifyApiError(e, "Не удалось загрузить файл");
    } finally {
      setUploadingStage(null);
    }
  };

  // the options go as a whole list once it is valid (2–4, none empty): typing saves after a pause, a click at once
  const optionsSaver = useDebouncedSave<{ options: string[]; correct: number | null }>(
    ({ options: next, correct: nextCorrect }) => {
      const filled = next.map((o) => o.trim());
      if (filled.length > 0 && (filled.length < 2 || filled.some((o) => !o))) return undefined; // wait until valid
      return patch({ options: filled, correct_option: filled.length ? nextCorrect : null });
    },
  );
  const saveOptions = (next: string[], nextCorrect: number | null, now = false) => {
    optionsSaver.schedule({ options: next, correct: nextCorrect });
    if (now) void optionsSaver.flush();
  };

  // Field helpers: each field saves itself while typed (see autosave.tsx). A new field built the same way autosaves too.
  const textField = (label: string, key: "text" | "answer" | "bonus_answer", rows = 3, description?: string) => (
    <AutoTextarea
      label={label}
      description={description}
      rows={rows}
      resize="vertical"
      value={question[key]}
      onSave={(v) => patch({ [key]: v })}
    />
  );

  const optionalNumber = (label: string, key: "discuss_seconds" | "input_seconds", fallback: number) => (
    <AutoNumberInput
      label={label}
      min={0}
      max={3600}
      clampBehavior="strict"
      allowDecimal={false}
      allowNegative={false}
      placeholder={`как в туре (${fallback})`}
      value={question[key] ?? ""}
      // empty: as in the round
      onSave={(v) => (typeof v === "number" ? patch({ [key]: v }) : v === "" ? patch({ [key]: null }) : undefined)}
    />
  );

  const integerField = (label: string, key: "value" | "nominal" | "bonus", min?: number) => (
    <AutoNumberInput
      label={label}
      min={min}
      allowDecimal={false}
      allowNegative={min === undefined}
      value={question[key]}
      // an empty field saves nothing and shows the saved number again on blur
      onSave={(v) => (typeof v === "number" ? patch({ [key]: v }) : undefined)}
    />
  );

  return (
    <Stack>
      {textField("Текст вопроса", "text", 4)}
      {textField(
        "Правильный ответ (видишь только ты)",
        "answer",
        2,
        // with options the marked one is the answer; this text, if any, is what the screen shows as the answer
        options.length > 0
          ? "Необязательно, правильным считается отмеченный вариант. Если заполнить, экран покажет этот текст как ответ"
          : undefined,
      )}

      <QuestionMedia
        label="Медиа (картинка или аудио)"
        media={question.media}
        onChange={(file) => patch({ media_filename: file?.filename ?? null, media_kind: file?.kind ?? null })}
      />
      <QuestionMedia
        label="Медиа ответа (покажется на экране вместо медиа вопроса)"
        media={question.answer_media}
        onChange={(file) => patch({ answer_media_filename: file?.filename ?? null, answer_media_kind: file?.kind ?? null })}
      />

      {isJeopardy && (
        <Box>
          <SectionLabel>Настройки</SectionLabel>
          <SimpleGrid cols={2}>
            <Input.Wrapper label="Тип">
              <SegmentedControl
                fullWidth
                data={QUESTION_TYPES}
                value={question.is_secret ? "secret" : "normal"}
                onChange={(v) => patch({ is_secret: v === "secret" })}
              />
            </Input.Wrapper>
            {integerField("Стоимость", "value")}
          </SimpleGrid>
        </Box>
      )}

      {isJeopardy && !question.is_secret && (
        <Box>
          <SectionLabel>Подсказки</SectionLabel>
          <Stack gap="sm">
            {stages.map((stage, i) => (
              // the count is in the key: after a removal the rows remount with fresh prices
              <Stack key={`${stages.length}-${i}`} gap="xs">
                <Group gap="xs" align="end">
                  <AutoNumberInput
                    label={`Подсказка ${i + 2}, стоимость`}
                    w={180}
                    allowDecimal={false}
                    value={stage.value}
                    onSave={(v) => (typeof v === "number" ? changeStage(i, { value: v }) : undefined)}
                  />
                  <FileButton accept={MEDIA_ACCEPT} onChange={(file) => onStageUpload(i, file)}>
                    {(props) => (
                      <Button variant="default" loading={uploadingStage === i} {...props}>
                        {stage.media ? "Заменить файл" : "Загрузить файл"}
                      </Button>
                    )}
                  </FileButton>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="input-sm"
                    title="Убрать подсказку"
                    onClick={() => saveStages(latestStages.current.filter((_, j) => j !== i))}
                  >
                    ✕
                  </ActionIcon>
                </Group>
                {stage.media && <MediaThumb media={stage.media} />}
              </Stack>
            ))}
            {stages.length < MAX_STAGES && (
              <Box>
                <Button
                  size="compact-sm"
                  variant="default"
                  onClick={() => {
                    const current = latestStages.current;
                    if (current.length >= MAX_STAGES) return; // a second click before the re-render
                    saveStages([...current, { media: null, value: nextStageValue({ value: question.value, stages: current }) }]);
                  }}
                >
                  + подсказка
                </Button>
              </Box>
            )}
          </Stack>
        </Box>
      )}

      {!isJeopardy && (
        <>
          <Input.Wrapper label="Варианты ответа (необязательно, до 4) — отметь правильный">
            <Stack gap={6} mt={4}>
              {options.map((opt, i) => (
                <Group key={i} gap="xs" wrap="nowrap">
                  <Radio
                    name={`correct-${question.id}`}
                    aria-label={`Вариант ${String.fromCharCode(65 + i)} правильный`}
                    checked={correct === i}
                    onChange={() => {
                      setCorrect(i);
                      saveOptions(options, i, true);
                    }}
                  />
                  <TextInput
                    flex={1}
                    value={opt}
                    placeholder={`Вариант ${String.fromCharCode(65 + i)}`}
                    onChange={(e) => {
                      const next = options.map((o, j) => (j === i ? e.currentTarget.value : o));
                      setOptions(next);
                      saveOptions(next, correct);
                    }}
                    onBlur={() => void optionsSaver.flush()}
                  />
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="input-sm"
                    title="Убрать вариант"
                    onClick={() => {
                      const next = options.filter((_, j) => j !== i);
                      const nextCorrect = correct === null || correct === i ? null : correct > i ? correct - 1 : correct;
                      setOptions(next);
                      setCorrect(nextCorrect);
                      saveOptions(next, nextCorrect, true);
                    }}
                  >
                    ✕
                  </ActionIcon>
                </Group>
              ))}
              {options.length < MAX_OPTIONS && (
                <Box>
                  <Button size="compact-sm" variant="default" onClick={() => setOptions([...options, ""])}>
                    + вариант
                  </Button>
                </Box>
              )}
            </Stack>
          </Input.Wrapper>
          <Box>
            <SectionLabel>Настройки</SectionLabel>
            <Stack>
              <SimpleGrid cols={2}>
                {integerField("Номинал", "nominal", 0)}
                {integerField("Бонус", "bonus", 0)}
              </SimpleGrid>
              {/* right under the bonus: setting one makes the field appear without moving the bonus itself */}
              {question.bonus > 0 && textField("Доп. ответ (видишь только ты)", "bonus_answer", 2)}
              <SimpleGrid cols={2}>
                {optionalNumber("Своё время обсуждения, с", "discuss_seconds", round.discuss_seconds)}
                {optionalNumber("Своё время ввода, с", "input_seconds", round.input_seconds)}
                <Select
                  label="Запуск таймера"
                  allowDeselect={false}
                  data={[
                    { value: "round", label: `как в туре (${round.auto_timer ? "сразу" : "вручную"})` },
                    { value: "auto", label: "сразу" },
                    { value: "manual", label: "вручную" },
                  ]}
                  value={autoTimerChoice(question.auto_timer)}
                  onChange={(v) => v && patch({ auto_timer: AUTO_TIMER_VALUE[v as AutoTimerChoice] })}
                />
              </SimpleGrid>
            </Stack>
          </Box>
        </>
      )}

      <Group>
        <Button
          color="red"
          variant="outline"
          onClick={async () => {
            if (!(await confirmDialog({ title: "Удалить вопрос?", confirmLabel: "Удалить", danger: true }))) return;
            if (await mutate("DELETE", path)) onDeleted();
          }}
        >
          Удалить вопрос
        </Button>
      </Group>
    </Stack>
  );
}
