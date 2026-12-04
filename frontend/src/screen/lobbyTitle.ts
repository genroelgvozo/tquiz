/**
 * Font scale of the quiz title in the lobby: a long title is set smaller, so it fits the left column in two or three
 * lines next to the QR.
 */
export function lobbyTitleScale(title: string): number {
  const length = title.trim().length;
  if (length <= 16) return 1;
  if (length <= 26) return 0.8;
  return 0.66;
}
