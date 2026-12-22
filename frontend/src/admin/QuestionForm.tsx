import {
  ActionIcon,
  Box,
  Button,
  FileButton,
  Group,
  Image,
  Input,
  NumberInput,
  Radio,
  Select,
  SimpleGrid,
  Stack,
  Textarea,
  TextInput,
} from "@mantine/core";
import { useRef, useState } from "react";
import { uploadMedia } from "../lib/api";
import { nextStageValue } from "../lib/stages";
import type { MediaKind, MediaRef, QuestionData, RoundData, StageData } from "../lib/types";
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
    <audio controls src={media.url} preload="none" />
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
  rounds,
  mutate,
  onDeleted,
  onSelect,
}: {
  question: QuestionData;
  round: RoundData;
  /** All rounds of the quiz: a free-input question can move to another free-input round. */
  rounds: RoundData[];
  mutate: Mutate;
  onDeleted: () => void;
  onSelect: (questionId: number) => void;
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
      stages: next.map((s) => ({
        media_filename: s.media?.filename ?? null,
        media_kind: s.media?.kind ?? null,
        text: s.text,
        value: s.value,
      })),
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

  const saveOptions = (next: string[], nextCorrect: number | null) => {
    const filled = next.map((o) => o.trim());
    if (filled.length > 0 && (filled.length < 2 || filled.some((o) => !o))) return; // wait until valid
    patch({ options: filled, correct_option: filled.length ? nextCorrect : null });
  };

  const textField = (label: string, key: "text" | "answer" | "bonus_answer" | "alt_answers", rows = 3) => (
    <Textarea
      label={label}
      rows={rows}
      resize="vertical"
      defaultValue={question[key]}
      onBlur={(e) => e.target.value !== question[key] && patch({ [key]: e.target.value })}
    />
  );

  const optionalNumber = (label: string, key: "discuss_seconds" | "input_seconds", fallback: number) => (
    <NumberInput
      label={label}
      min={0}
      placeholder={`как в туре (${fallback})`}
      defaultValue={question[key] ?? ""}
      onBlur={(e) => {
        const raw = e.currentTarget.value.trim();
        const v = raw === "" ? null : Number(raw);
        if (v !== question[key]) patch({ [key]: v });
      }}
    />
  );

  const integerField = (label: string, key: "value" | "nominal" | "bonus", min?: number) => (
    <NumberInput
      label={label}
      min={min}
      defaultValue={question[key]}
      onBlur={(e) => Number(e.currentTarget.value) !== question[key] && patch({ [key]: Number(e.currentTarget.value) })}
    />
  );

  // a free-input question is copied right after itself and the copy is selected; it moves to the end of another round
  const duplicate = async () => {
    const before = new Set(round.questions.map((q) => q.id));
    const payload = await mutate("POST", `${path}/duplicate`);
    const copy = payload?.quiz.rounds.find((r) => r.id === round.id)?.questions.find((q) => !before.has(q.id));
    if (copy) onSelect(copy.id);
  };
  const moveTargets = rounds.flatMap((r, i) =>
    r.kind === "free" && r.id !== round.id ? [{ value: String(r.id), label: `${i + 1}. ${r.title || "Без названия"}` }] : [],
  );

  return (
    <Stack>
      <Box>
        <SectionLabel>Вопрос</SectionLabel>
        {isJeopardy ? (
          <SimpleGrid cols={2}>
            <Select
              label="Тип"
              data={QUESTION_TYPES}
              allowDeselect={false}
              value={question.is_secret ? "secret" : "normal"}
              onChange={(v) => patch({ is_secret: v === "secret" })}
            />
            {integerField("Стоимость", "value")}
          </SimpleGrid>
        ) : (
          <SimpleGrid cols={2}>
            {integerField("Номинал", "nominal", 0)}
            {integerField("Бонус", "bonus", 0)}
          </SimpleGrid>
        )}
      </Box>

      {textField("Текст вопроса", "text", 4)}
      {textField("Правильный ответ (видишь только ты)", "answer", 2)}
      {!isJeopardy && options.length === 0 && textField("Тоже засчитывать (по одному в строке)", "alt_answers", 3)}
      {!isJeopardy && question.bonus > 0 && textField("Доп. ответ (видишь только ты)", "bonus_answer", 2)}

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

      {isJeopardy && !question.is_secret && (
        <Box>
          <SectionLabel>Подсказки</SectionLabel>
          <Stack gap="sm">
            {stages.map((stage, i) => (
              // the count is in the key: after a removal the rows remount with fresh prices
              <Stack key={`${stages.length}-${i}`} gap="xs">
                <Group gap="xs" align="end">
                  <NumberInput
                    label={`Подсказка ${i + 1}, стоимость`}
                    w={180}
                    defaultValue={stage.value}
                    onBlur={(e) => {
                      const value = Number(e.currentTarget.value);
                      if (value !== stage.value) changeStage(i, { value });
                    }}
                  />
                  <FileButton accept={MEDIA_ACCEPT} onChange={(file) => onStageUpload(i, file)}>
                    {(props) => (
                      <Button variant="default" loading={uploadingStage === i} {...props}>
                        {stage.media ? "Заменить файл" : "Загрузить файл"}
                      </Button>
                    )}
                  </FileButton>
                  {stage.media && (
                    <Button variant="default" onClick={() => changeStage(i, { media: null })}>
                      Убрать файл
                    </Button>
                  )}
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
                <Textarea
                  aria-label={`Подсказка ${i + 1}, текст`}
                  placeholder="Текст подсказки (необязательно, покажется на экране вместе с файлом)"
                  rows={2}
                  resize="vertical"
                  defaultValue={stage.text}
                  onBlur={(e) => e.target.value !== stage.text && changeStage(i, { text: e.target.value })}
                />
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
                    saveStages([...current, { media: null, text: "", value: nextStageValue({ value: question.value, stages: current }) }]);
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
                      saveOptions(options, i);
                    }}
                  />
                  <TextInput
                    flex={1}
                    value={opt}
                    placeholder={`Вариант ${String.fromCharCode(65 + i)}`}
                    onChange={(e) => setOptions(options.map((o, j) => (j === i ? e.currentTarget.value : o)))}
                    onBlur={() => saveOptions(options, correct)}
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
                      if (next.length === 0 || next.length >= 2) saveOptions(next, nextCorrect);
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
        </>
      )}

      <Group>
        {!isJeopardy && (
          <>
            <Button variant="default" onClick={duplicate}>
              Дублировать
            </Button>
            {moveTargets.length > 0 && (
              <Select
                aria-label="Перенести в тур"
                placeholder="Перенести в тур…"
                data={moveTargets}
                value={null}
                onChange={(v) => v && mutate("POST", `${path}/move-to-round`, { round_id: Number(v) })}
              />
            )}
          </>
        )}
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
