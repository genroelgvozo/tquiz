// Drag and drop in the editor. Pure: tested with node:test.

/** A copy of `items` with the element at `from` put at `to`, as a sortable list shows it after a drop. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const result = items.slice();
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}
