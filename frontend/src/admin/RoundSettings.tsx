import { Button, Checkbox, Group, Input, NumberInput, Select, SimpleGrid, Stack } from "@mantine/core";
import type { RoundData } from "../lib/types";
import { AutoNumberInput, AutoTextInput, useAutosaveField } from "./autosave";
import { formatCellValues, parseCellValues } from "./cellValues";
import { confirmDialog } from "./dialogs";
import MediaField from "./MediaField";
import { notifyError } from "./notify";
import type { Mutate } from "./QuizEditor";
import { SectionLabel } from "./ui";

const DISCUSS_PRESETS = [30, 60];

const BUZZER_MODES = [
  { value: "instant", label: "сразу" },
  { value: "bar", label: "после полоски" },
];

/** Whole number field that saves itself while typed; an empty field saves nothing. */
function NumberField(props: { label?: string; value: number; min?: number; onSave: (v: number) => Promise<boolean> }) {
  return (
    <AutoNumberInput
      label={props.label}
      min={props.min ?? 0}
      allowDecimal={false}
      allowNegative={false}
      value={props.value}
      onSave={(v) => (typeof v === "number" ? props.onSave(v) : undefined)}
    />
  );
}

/** The nominal all questions of the round share, or null while they differ. */
function commonNominal(round: RoundData): number | null {
  return new Set(round.questions.map((q) => q.nominal)).size === 1 ? round.questions[0].nominal : null;
}

/**
 * One nominal for every question of a free round. Empty while the questions differ: then overwriting them
 * asks first, once the field is left; while they share one nominal the field saves itself like the others.
 */
function RoundNominalField({ round, mutate }: { round: RoundData; mutate: Mutate }) {
  const common = commonNominal(round);
  const field = useAutosaveField<number | string>(common ?? "", (value, final) => {
    if (typeof value !== "number") return undefined;
    const send = () => mutate("POST", `/api/rounds/${round.id}/nominal`, { nominal: value }).then((p) => p !== null);
    if (common !== null) return send();
    if (!final) return undefined;
    // a refusal counts as done: the field shows the saved state again
    return confirmDialog({
      title: `Поставить номинал ${value} всем вопросам тура?`,
      message: "Сейчас у вопросов тура разный номинал.",
      confirmLabel: "Поставить",
    }).then((ok) => (ok ? send() : true));
  });

  return (
    <NumberInput
      label="Номинал всех вопросов"
      description="Ставится каждому вопросу тура, новый вопрос берёт номинал последнего"
      placeholder="разный"
      min={0}
      allowDecimal={false}
      allowNegative={false}
      value={field.value}
      onChange={field.onChange}
      onFocus={field.onFocus}
      onBlur={field.onBlur}
    />
  );
}

export default function RoundSettings({
  round,
  mutate,
  onDeleted,
}: {
  round: RoundData;
  mutate: Mutate;
  onDeleted: () => void;
}) {
  type RoundPatch = Partial<RoundData> & {
    background_filename?: string | null;
    intro_music_filename?: string | null;
    think_music_filename?: string | null;
  };
  // true when saved: what the autosaving fields need
  const patch = (body: RoundPatch) => mutate("PATCH", `/api/rounds/${round.id}`, body).then((p) => p !== null);

  return (
    <Stack>
      <AutoTextInput label="Название" maxLength={200} value={round.title} onSave={(v) => patch({ title: v })} />

      {round.kind === "jeopardy" ? (
        <>
          <Checkbox
            label="Минус за неверный ответ"
            checked={round.minus_on_wrong}
            onChange={(e) => patch({ minus_on_wrong: e.currentTarget.checked })}
          />
          <AutoTextInput
            label="Стоимости"
            description="Для новых тем"
            value={formatCellValues(round.cell_values)}
            onSave={(text, final) => {
              const v = parseCellValues(text);
              // left with a wrong list: the field shows the saved values again
              if (v === null && final) notifyError("Стоимости — целые числа через пробел");
              return v === null ? undefined : patch({ cell_values: v });
            }}
          />
          <SimpleGrid cols={2}>
            <Select
              label="Кнопка"
              data={BUZZER_MODES}
              allowDeselect={false}
              value={round.buzzer_mode}
              onChange={(v) => v && patch({ buzzer_mode: v as RoundData["buzzer_mode"] })}
            />
            {round.buzzer_mode === "bar" && (
              <NumberField label="Полоска, секунд" value={round.bar_seconds} onSave={(v) => patch({ bar_seconds: v })} />
            )}
          </SimpleGrid>
          <Checkbox
            label="Печатать вопрос по буквам"
            checked={round.typewriter}
            onChange={(e) => patch({ typewriter: e.currentTarget.checked })}
          />
          {round.typewriter && (
            <NumberField
              label="Скорость печати, знаков в секунду"
              min={1}
              value={round.type_speed}
              onSave={(v) => patch({ type_speed: Math.min(100, Math.max(1, v)) })}
            />
          )}
        </>
      ) : (
        <>
          <Input.Wrapper label="Обсуждение, секунд">
            <Group gap="xs" mt={4} mb={6}>
              {DISCUSS_PRESETS.map((p) => (
                <Button
                  key={p}
                  size="compact-sm"
                  variant={round.discuss_seconds === p ? "filled" : "default"}
                  onClick={() => patch({ discuss_seconds: p })}
                >
                  {p}
                </Button>
              ))}
            </Group>
            <NumberField value={round.discuss_seconds} onSave={(v) => patch({ discuss_seconds: v })} />
          </Input.Wrapper>
          <NumberField label="Ввод ответа, секунд" value={round.input_seconds} onSave={(v) => patch({ input_seconds: v })} />
          {round.questions.length > 0 && <RoundNominalField round={round} mutate={mutate} />}
          <Checkbox
            label="Ставки (верно ×2, неверно −1 номинал)"
            checked={round.stakes}
            onChange={(e) => patch({ stakes: e.currentTarget.checked })}
          />
          <Checkbox
            label="Ответ сразу после вопроса"
            description="Ответ показывают на экране после каждого вопроса, общего разбора в конце тура нет"
            checked={round.answer_each}
            onChange={(e) => patch({ answer_each: e.currentTarget.checked })}
          />
          <Checkbox
            label="Таймер сразу"
            description="Таймер стартует, как только вопрос появился на экране"
            checked={round.auto_timer}
            onChange={(e) => patch({ auto_timer: e.currentTarget.checked })}
          />
        </>
      )}

      <Stack>
        <SectionLabel mb={0}>Оформление</SectionLabel>
        <MediaField
          label="Фон тура"
          description={
            round.kind === "jeopardy" ? "только в вопросах, на сетке фона нет; пусто — фон квиза" : "пусто — фон квиза"
          }
          kind="image"
          value={round.background}
          disabled={false}
          onChange={(f) => patch({ background_filename: f })}
        />
        <MediaField
          label="Музыка заставки"
          kind="audio"
          value={round.intro_music}
          disabled={false}
          onChange={(f) => patch({ intro_music_filename: f })}
        />
        {round.kind === "free" && (
          <MediaField
            label="Музыка размышления"
            description="играет, пока идёт таймер"
            kind="audio"
            value={round.think_music}
            disabled={false}
            onChange={(f) => patch({ think_music_filename: f })}
          />
        )}
      </Stack>

      <Group>
        <Button
          color="red"
          variant="outline"
          onClick={async () => {
            const ok = await confirmDialog({
              title: `Удалить тур «${round.title}»?`,
              message: "Вместе с ним удалятся все его вопросы.",
              confirmLabel: "Удалить",
              danger: true,
            });
            if (!ok) return;
            if (await mutate("DELETE", `/api/rounds/${round.id}`)) onDeleted();
          }}
        >
          Удалить тур
        </Button>
      </Group>
    </Stack>
  );
}
