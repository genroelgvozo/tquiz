import { ActionIcon, Stack } from "@mantine/core";
import { useRef, type ChangeEvent, type KeyboardEvent } from "react";
import { markEdit } from "../lib/markup";
import { nbspEdit, showNbsp, storeNbsp } from "./nbsp";

type Field = HTMLInputElement | HTMLTextAreaElement;

/**
 * Props that let a text field take non-breaking spaces: by the «␣» button, ⌥Space or Ctrl+Shift+Space.
 * The field draws them as «␣», `value` and `onChange` work with the stored text.
 * `marks`: the field also marks a piece of the text (**…**, bold on the screen) by the «Ж» button or ⌘B / Ctrl+B.
 */
export function useNbspField<E extends Field>(value: string, onChange: (value: string) => void, marks = false) {
  const ref = useRef<E>(null);

  const apply = (makeEdit: typeof markEdit) => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const edit = makeEdit(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length);
    if (!edit) return;
    el.setSelectionRange(edit.from, edit.to);
    // unlike setting the value, this keeps the browser's undo history; it fires onChange by itself
    document.execCommand("insertText", false, edit.insert);
  };
  const insert = () => apply(nbspEdit);
  const mark = () => apply(markEdit);

  const nbspButton = (
    <ActionIcon
      variant="subtle"
      color="gray"
      size="sm"
      tabIndex={-1}
      aria-label="Неразрывный пробел"
      title="Неразрывный пробел (⌥ Пробел или Ctrl+Shift+Пробел). Выдели слова, чтобы склеить их"
      onMouseDown={(e) => e.preventDefault()} // the field keeps its focus and selection
      onClick={insert}
    >
      ␣
    </ActionIcon>
  );

  return {
    ref,
    value: showNbsp(value),
    onChange: (e: ChangeEvent<E>) => {
      const el = e.currentTarget;
      const shown = showNbsp(el.value);
      if (shown !== el.value) {
        // a pasted non-breaking space: swap it here, or React's own update would throw the caret to the end
        const { selectionStart, selectionEnd } = el;
        el.value = shown;
        el.setSelectionRange(selectionStart, selectionEnd);
      }
      onChange(storeNbsp(shown));
    },
    onKeyDown: (e: KeyboardEvent<E>) => {
      if (marks && e.code === "KeyB" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        mark();
        return;
      }
      if (e.code !== "Space" || !(e.altKey || (e.ctrlKey && e.shiftKey))) return;
      e.preventDefault();
      insert();
    },
    rightSection: marks ? (
      <Stack gap={2}>
        {nbspButton}
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          fw={800}
          tabIndex={-1}
          aria-label="Выделить на экране"
          title="Выделить на экране жирным и цветом (⌘B или Ctrl+B): слово под курсором или выделенный кусок. Ещё раз: убрать"
          onMouseDown={(e) => e.preventDefault()}
          onClick={mark}
        >
          Ж
        </ActionIcon>
      </Stack>
    ) : (
      nbspButton
    ),
  };
}
