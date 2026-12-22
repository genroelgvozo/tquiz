import type { AdminTeam, AdminView } from "../../lib/types";

export type TeamTag = "выбирает" | "отвечает" | "уже отвечал";

/** Chooser can be changed on the board and on the answer screen only. */
export function canPickChooser(view: AdminView): boolean {
  const j = view.state.jeopardy;
  return view.state.stage === "jeopardy" && j !== null && (j.phase === "board" || j.phase === "answer");
}

export function teamTags(view: AdminView, teamId: string): TeamTag[] {
  const j = view.state.jeopardy;
  if (view.state.stage !== "jeopardy" || !j) return [];
  const tags: TeamTag[] = [];
  if (canPickChooser(view) && j.chooser_team_id === teamId) tags.push("выбирает");
  // after ✓ or «Показать ответ» the server keeps who answered: the tags would lie on the answer screen
  if (j.phase === "question") {
    if (j.answering_team_id === teamId) tags.push("отвечает");
    if (j.excluded.includes(teamId)) tags.push("уже отвечал");
  }
  return tags;
}

/** In a round: main = round score, total = overall. Outside a round: main = overall. */
export function teamScore(team: AdminTeam): { main: number; total: number | null } {
  return team.round_score === null ? { main: team.total, total: null } : { main: team.round_score, total: team.total };
}

/** The score in words: «в туре 6 · до тура 0» in a round, «всего 200» outside one.
 * The total counts the closed rounds, so during a round it is the sum before the round. */
export function scoreLine(team: AdminTeam): string {
  return team.round_score === null ? `всего ${team.total}` : `в туре ${team.round_score} · до тура ${team.total}`;
}

/** The order of the team list: by total, highest first, ties in join order. The total counts closed rounds
 * only, so it never changes during a round and the rows do not move under the host's hand; they reorder
 * between rounds and after the game. */
export function orderedTeams<T extends Pick<AdminTeam, "total">>(teams: T[]): T[] {
  return teams
    .map((team, i) => ({ team, i }))
    .sort((a, b) => b.team.total - a.team.total || a.i - b.i)
    .map((x) => x.team);
}

/** The hint in the «править» drawer: which round a manual ± goes to (the server picks
 * `score_adjust_round`: the current round in a round, the last closed one between rounds and after the game). */
export function adjustHint(view: AdminView): string {
  const st = view.state;
  if (st.score_adjust_round === null) return "Правка счёта доступна после начала первого тура";
  if ((st.stage === "jeopardy" || st.stage === "free") && st.score_adjust_round === st.round_index)
    return "Правка идёт в счёт текущего тура";
  return "Правка идёт в счёт последнего сыгранного тура";
}
