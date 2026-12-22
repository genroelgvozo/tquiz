import { Button, Center, Group, Kbd, ScrollArea, SimpleGrid, Stack, Text, type ButtonProps } from "@mantine/core";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { confirmDialog } from "../dialogs";
import { runColumn } from "./actions";
import { columnPlan, planKey, type ColumnButton, type HotkeyName, type MainSlot } from "./step";
import type { PanelProps } from "./types";
import { useActionGuard, type Guard } from "./useActionGuard";
import { useConsoleHotkeys } from "./useConsoleHotkeys";

// The main slot is always this tall, whatever is in it (except the list of secret recipients),
// so the secondary buttons below never move under the cursor.
const MAIN_H = 72;
const SECONDARY_H = 56;

const KEY_HINT: Record<HotkeyName, string> = { space: "Space", escape: "Esc", plus: "+", minus: "−" };

const TONE: Record<ColumnButton["tone"], ButtonProps> = {
  main: { variant: "filled", color: "dark" },
  ok: { variant: "filled", color: "green" },
  no: { variant: "filled", color: "red" },
  default: { variant: "default" },
};

function slotButtons(main: MainSlot): ColumnButton[] {
  if (main.kind === "button") return [main.button];
  if (main.kind === "judge") return [main.ok, main.no];
  if (main.kind === "recipients") return main.buttons;
  return [];
}

/** The right column: the main button in a fixed place, the secondary buttons, the teams, undo and «Пропустить вопрос».
 * What is in it comes from `columnPlan`; every press, a click on a team row included, goes through one
 * double-press guard. `teams` gets that guard: after «Показать ответ» the list moves up under the cursor.
 * `offline`: no connection, the column is dimmed so the console does not look live. */
export default function ActionColumn({
  view,
  send,
  offline,
  teams,
}: PanelProps & { offline: boolean; teams: (guard: Guard) => ReactNode }) {
  const navigate = useNavigate();
  const plan = columnPlan(view);
  const guard = useActionGuard(planKey(plan));
  // after «Закрыть игру» the console has nothing to show: back to the quiz list
  const press = (b: ColumnButton) => () => guard(() => void runColumn(view, b.run, send, () => navigate("/admin")));
  // undo has its own guard: not re-armed by a plan change (a wrong press can be undone at once),
  // only by an accepted undo, so a double click does not undo two actions
  const undoGuard = useActionGuard("undo");

  // keys belong to the buttons of the main slot only: Space/Esc to the main button, +/− to ✓/✗
  const byKey = (name: HotkeyName) => {
    const b = slotButtons(plan.main).find((x) => x.keys.includes(name));
    return b ? press(b) : null;
  };
  const plus = byKey("plus");
  const minus = byKey("minus");
  const undoLabel = view.undo_label;
  const undo = () => undoGuard(() => send({ type: "undo" }));
  useConsoleHotkeys([
    ["space", byKey("space")],
    ["escape", byKey("escape")],
    ["equal", plus],
    ["shift+equal", plus],
    ["numpadadd", plus],
    ["minus", minus],
    ["numpadsubtract", minus],
    ["mod+z", undoLabel === null ? null : undo],
  ]);

  const skipQuestion = async () => {
    const ok = await confirmDialog({
      title: "Пропустить вопрос?",
      message: "Ответ не покажется, ячейка будет сыграна.",
      confirmLabel: "Пропустить",
      danger: true,
    });
    if (ok) send({ type: "to_board" });
  };

  const undoText = undoLabel ? `↶ Отменить: ${undoLabel}` : "↶ Отменить";

  return (
    <Stack w={340} flex="none" gap="sm" opacity={offline ? 0.4 : undefined}>
      <MainSlotView main={plan.main} press={press} />

      {plan.secondary.length > 0 && (
        <Group grow gap="sm" wrap="nowrap">
          {plan.secondary.map((b) => (
            <ColumnBtn key={b.key} button={b} h={SECONDARY_H} fz="lg" px="sm" onClick={press(b)} />
          ))}
        </Group>
      )}

      <ScrollArea flex={1} mih={0} mt="xs">
        {teams(guard)}
      </ScrollArea>

      <Stack gap={4}>
        <Button
          variant="default"
          size="md"
          fullWidth
          justify="space-between"
          disabled={undoLabel === null}
          onClick={undo}
          title={undoText}
          rightSection={<Kbd size="xs">⌘Z</Kbd>}
        >
          <Text inherit truncate>
            {undoText}
          </Text>
        </Button>
        {plan.skipQuestion && (
          <Button variant="subtle" color="gray" fullWidth justify="flex-start" onClick={() => guard(() => void skipQuestion())}>
            Пропустить вопрос
          </Button>
        )}
      </Stack>
    </Stack>
  );
}

function MainSlotView({ main, press }: { main: MainSlot; press: (b: ColumnButton) => () => void }) {
  switch (main.kind) {
    case "button":
      return <ColumnBtn button={main.button} h={MAIN_H} fz="xl" onClick={press(main.button)} />;
    case "judge":
      // ✓ and ✗ side by side in the one slot: «Показать ответ» below stays where it was
      return (
        <Group grow gap="sm" wrap="nowrap" h={MAIN_H}>
          <ColumnBtn button={main.ok} h={MAIN_H} fz="xl" px="sm" onClick={press(main.ok)} />
          <ColumnBtn button={main.no} h={MAIN_H} fz="xl" px="sm" onClick={press(main.no)} />
        </Group>
      );
    case "placeholder":
      return (
        <Center h={MAIN_H} bd="2px dashed gray.4" bdrs="md" px="md">
          <Text c="dimmed" fz="lg" ta="center">
            {main.text}
          </Text>
        </Center>
      );
    case "recipients": {
      // more than 4 go in two columns: 9 recipients still fit a 1280×700 window without page scroll
      const two = main.buttons.length > 4;
      return (
        <Stack gap="sm">
          <Text fw={600} fz="lg">
            Кому отдать секрет?
          </Text>
          <SimpleGrid cols={two ? 2 : 1} spacing="sm" verticalSpacing="sm">
            {main.buttons.map((b) => (
              <ColumnBtn key={b.key} button={b} h={SECONDARY_H} fz="lg" px={two ? "sm" : undefined} onClick={press(b)} />
            ))}
          </SimpleGrid>
        </Stack>
      );
    }
  }
}

/** A column button: colour from its tone, the key hint from its first key. A label that does not fit
 * breaks into two lines («Следующая подсказка · 50» next to «Показать ответ», «✓ Верно» / «+200», a long
 * team name among the secret recipients); a longer one ends with «…», the whole label is in the tooltip. */
function ColumnBtn(props: { button: ColumnButton; h: number; fz: "lg" | "xl"; px?: "sm"; onClick: () => void }) {
  const { button: b } = props;
  const key = b.keys[0];
  return (
    <Button
      {...TONE[b.tone]}
      fullWidth
      h={props.h}
      fz={props.fz}
      px={props.px}
      onClick={props.onClick}
      title={b.label}
      rightSection={key ? <Kbd size="sm">{KEY_HINT[key]}</Kbd> : undefined}
      styles={{ label: { whiteSpace: "normal", lineHeight: 1.2, textAlign: "center" } }}
    >
      <Text inherit lineClamp={2}>
        {b.label}
      </Text>
    </Button>
  );
}
