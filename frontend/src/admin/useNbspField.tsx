import { ActionIcon } from "@mantine/core";
import { useRef, type ChangeEvent, type KeyboardEvent } from "react";
import { nbspEdit, showNbsp, storeNbsp } from "./nbsp";

type Field = HTMLInputElement | HTMLTextAreaElement;

/**
 * Props that let a text field take non-breaking spaces: by the «␣» button, ⌥Space or Ctrl+Shift+Space.
 * The field draws them as «␣», `value` and `onChange` work with the stored text.
 */
export function useNbspField<E extends Field>(value: string, onChange: (value: string) => void) {
  const ref = useRef<E>(null);

  const insert = () => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const edit = nbspEdit(el.value, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length);
    el.setSelectionRange(edit.from, edit.to);
    // unlike setting the value, this keeps the browser's undo history; it fires onChange by itself
    document.execCommand("insertText", false, edit.insert);
  };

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
      if (e.code !== "Space" || !(e.altKey || (e.ctrlKey && e.shiftKey))) return;
      e.preventDefault();
      insert();
    },
    rightSection: (
      <ActionIcon
        variant="subtle"
        color="gray"
        tabIndex={-1}
        aria-label="Неразрывный пробел"
        title="Неразрывный пробел (⌥ Пробел или Ctrl+Shift+Пробел). Выдели слова, чтобы склеить их"
        onMouseDown={(e) => e.preventDefault()} // the field keeps its focus and selection
        onClick={insert}
      >
        ␣
      </ActionIcon>
    ),
  };
}
