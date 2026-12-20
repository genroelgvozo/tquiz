// How the hall screen's question player follows a host audio command.
// Only type imports: tests load this file under node --experimental-strip-types.
import type { AudioAction } from "../lib/types";

export type AudioPlayer = Pick<HTMLAudioElement, "paused" | "ended" | "currentTime" | "play" | "pause">;

/** The browser refused to play because the page has no permission to make sound (no user gesture yet). */
export const isBlocked = (e: unknown) => (e as { name?: string } | null)?.name === "NotAllowedError";

/**
 * Applies one command to the player. `resume` goes on from where the track was paused and never
 * restarts a track that has played to the end; `play` on an ended track starts it over (browser behaviour).
 */
export function applyAudioCommand(player: AudioPlayer, action: AudioAction, onBlocked: () => void): void {
  const play = () =>
    void player.play().catch((e: unknown) => {
      if (isBlocked(e)) onBlocked();
    });
  if (action === "play") {
    play();
  } else if (action === "resume") {
    if (player.paused && !player.ended) play();
  } else if (action === "pause") {
    player.pause();
  } else if (action === "restart") {
    player.currentTime = 0;
    play();
  } else {
    player.pause();
    player.currentTime = 0;
  }
}
