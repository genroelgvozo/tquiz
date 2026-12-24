/**
 * Autosave for the editor's fields: a field saves itself a moment after the host stops typing,
 * at once on blur, and when its form closes (picking another question in the list does not blur the field).
 * A field shows its own text while it is edited or its save is on the way, so the server's answer never
 * overwrites what is being typed. Build a new text or number field from these and it saves the same way.
 */
import {
  NumberInput,
  Text,
  Textarea,
  TextInput,
  type NumberInputProps,
  type TextareaProps,
  type TextInputProps,
} from "@mantine/core";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useNbspField } from "./useNbspField";
import { Debouncer, saveLabel, type SaveFn, type SaveState } from "./saving";

/** The editor's view of all fields: which of them wait for their timer, and how to flush them all when the page goes. */
export interface SaveTracker {
  setWaiting(key: object, waiting: boolean): void;
  /** Registers a flush for page unload; returns the unregister. */
  register(flush: () => void): () => void;
}

const NO_TRACKER: SaveTracker = { setWaiting: () => {}, register: () => () => {} };

export const SaveTrackerContext = createContext<SaveTracker>(NO_TRACKER);

/** A debounced save that flushes when the component unmounts and when the page unloads. */
export function useDebouncedSave<T>(save: SaveFn<T>): Debouncer<T> {
  const tracker = useContext(SaveTrackerContext);
  const saveRef = useRef(save);
  saveRef.current = save;
  const [debouncer] = useState(() => {
    const key = {};
    return new Debouncer<T>(
      (value, final) => saveRef.current(value, final),
      (waiting) => tracker.setWaiting(key, waiting),
    );
  });
  useEffect(() => {
    const unregister = tracker.register(() => void debouncer.flush());
    return () => {
      unregister();
      // the form closes: its last edit still goes to the server
      void debouncer.flush();
    };
  }, [tracker, debouncer]);
  return debouncer;
}

export interface AutosaveField<D> {
  value: D;
  onChange: (value: D) => void;
  onFocus: () => void;
  onBlur: () => void;
}

/**
 * Local state of one autosaved field over the saved value. `save` returns undefined while the text
 * is not a valid value; on blur such a text is dropped and the field shows the saved value again.
 */
export function useAutosaveField<D>(saved: D, save: SaveFn<D>): AutosaveField<D> {
  const [draft, setDraft] = useState<{ value: D } | null>(null);
  const focused = useRef(false);
  const inFlight = useRef(0);
  // a failed save keeps the typed text on screen until the next edit
  const failed = useRef(false);
  const saveRef = useRef(save);
  saveRef.current = save;

  // back to the saved value once the field is left and nothing of its own is on the way
  const release = () => {
    if (!focused.current && !debouncer.hasPending && inFlight.current === 0 && !failed.current) setDraft(null);
  };

  const debouncer = useDebouncedSave<D>((value, final) => {
    const result = saveRef.current(value, final);
    if (result === undefined) {
      if (final) release();
      return result;
    }
    inFlight.current += 1;
    void result.then((ok) => {
      inFlight.current -= 1;
      if (!ok) failed.current = true;
      release();
    });
    return result;
  });

  return {
    value: draft ? draft.value : saved,
    onChange: (value) => {
      failed.current = false;
      setDraft({ value });
      debouncer.schedule(value);
    },
    onFocus: () => {
      focused.current = true;
    },
    onBlur: () => {
      focused.current = false;
      void debouncer.flush();
      release();
    },
  };
}

type Controlled = "value" | "defaultValue" | "onChange" | "onFocus" | "onBlur";

export function AutoTextarea({
  value,
  onSave,
  ...props
}: Omit<TextareaProps, Controlled> & { value: string; onSave: SaveFn<string> }) {
  const field = useAutosaveField(value, onSave);
  return (
    <Textarea
      {...props}
      value={field.value}
      onChange={(e) => field.onChange(e.currentTarget.value)}
      onFocus={field.onFocus}
      onBlur={field.onBlur}
    />
  );
}

/** A textarea for a text the screen shows: it also takes non-breaking spaces and marks. */
export function AutoNbspTextarea({
  value,
  onSave,
  ...props
}: Omit<TextareaProps, Controlled> & { value: string; onSave: SaveFn<string> }) {
  const field = useAutosaveField(value, onSave);
  const nbsp = useNbspField<HTMLTextAreaElement>(field.value, field.onChange, true);
  return <Textarea {...props} {...nbsp} onFocus={field.onFocus} onBlur={field.onBlur} />;
}

export function AutoTextInput({
  value,
  onSave,
  ...props
}: Omit<TextInputProps, Controlled> & { value: string; onSave: SaveFn<string> }) {
  const field = useAutosaveField(value, onSave);
  return (
    <TextInput
      {...props}
      value={field.value}
      onChange={(e) => field.onChange(e.currentTarget.value)}
      onFocus={field.onFocus}
      onBlur={field.onBlur}
    />
  );
}

/** Number field; `onSave` gets a number, or a string while the field is empty or holds a part of a number. */
export function AutoNumberInput({
  value,
  onSave,
  ...props
}: Omit<NumberInputProps, Controlled> & { value: number | string; onSave: SaveFn<number | string> }) {
  const field = useAutosaveField<number | string>(value, onSave);
  return <NumberInput {...props} value={field.value} onChange={field.onChange} onFocus={field.onFocus} onBlur={field.onBlur} />;
}

/** Quiet save status in a fixed spot: dimmed text, red while the last save failed. */
export function SaveIndicator({ state }: { state: SaveState }) {
  const label = saveLabel(state);
  return (
    <Text size="xs" c={label?.error ? "red.7" : "dimmed"} miw={90} ta="right" aria-live="polite">
      {label?.text}
    </Text>
  );
}
