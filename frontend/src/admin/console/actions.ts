// What the console's buttons do: the confirmations first, then the command.
import { api } from "../../lib/api";
import type { AdminView } from "../../lib/types";
import { confirmDialog } from "../dialogs";
import { notifyApiError } from "../notify";
import { freeNavConfirm } from "./freeNav";
import { stepConfirm, type Run, type StepAction } from "./step";
import type { PanelProps } from "./types";

export type Send = PanelProps["send"];

/** A game step («Старт», «След. тур →», «Начать разбор»…) after its usual confirmation.
 * «Закрыть игру» is not a socket command: it stops the game through the API, then `onClosed` runs
 * (the console goes to the quiz list: with no game it has nothing to show). */
export async function runStep(view: AdminView, action: StepAction, send: Send, onClosed?: () => void): Promise<void> {
  const spec = stepConfirm(view, action);
  if (spec && !(await confirmDialog(spec))) return;
  if (action !== "close_game") {
    send({ type: action });
    return;
  }
  try {
    await api("POST", "/api/game/stop");
  } catch (e) {
    notifyApiError(e, "Не удалось закрыть игру");
    return;
  }
  onClosed?.();
}

/** A button of the action column, or the centre's ← / → in a free round (`free_goto`, the one place
 * that asks `freeNavConfirm` before `open_question`). */
export async function runColumn(view: AdminView, run: Run, send: Send, onClosed?: () => void): Promise<void> {
  switch (run.type) {
    case "step":
      return runStep(view, run.action, send, onClosed);
    case "send":
      send(run.command);
      return;
    case "free_goto": {
      const spec = freeNavConfirm(view, run.index);
      if (spec && !(await confirmDialog(spec))) return;
      send({ type: "open_question", index: run.index });
      return;
    }
  }
}
