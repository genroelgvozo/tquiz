import { createElement } from "react";
import { api, ApiError } from "../lib/api";
import type { EditorPayload } from "../lib/types";
import { confirmDialog } from "./dialogs";
import { startProblems } from "./startCheck";
import StartProblemsList from "./StartProblemsList";

/** Starts a game: asks first when questions are not filled in, then before replacing a running game.
 * Returns true when started. */
export async function startGame(quizId: number): Promise<boolean> {
  const { quiz } = await api<EditorPayload>("GET", `/api/quizzes/${quizId}`);
  const problems = startProblems(quiz);
  if (problems.length > 0) {
    const ok = await confirmDialog({
      title: "Не все вопросы заполнены",
      message: createElement(StartProblemsList, { problems }),
      confirmLabel: "Начать как есть",
      danger: true,
    });
    if (!ok) return false;
  }
  try {
    await api("POST", "/api/game/start", { quiz_id: quizId });
    return true;
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      const ok = await confirmDialog({
        title: "Уже идёт игра",
        message: "Завершить её и начать новую? Счёт текущей игры пропадёт.",
        confirmLabel: "Начать новую",
        danger: true,
      });
      if (!ok) return false;
      await api("POST", "/api/game/start", { quiz_id: quizId, force: true });
      return true;
    }
    throw err;
  }
}
