// Autosave of the editor: a debounced save per field and the state of the save indicator. Pure: tested with node:test.

/** A field saves this long after the last keystroke. */
export const SAVE_DELAY_MS = 500;

/**
 * What a field's save returns: the request, or undefined while there is nothing valid to send
 * (an empty number, an unconfirmed bulk change). `final` is set when the edit has to go now:
 * on blur, when the form closes, when the page unloads.
 */
export type SaveResult = Promise<boolean> | undefined;
export type SaveFn<T> = (value: T, final: boolean) => SaveResult;

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const browserTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Holds the latest edit of one field and saves it after a pause in typing, or at once on flush.
 * `onWaiting` reports whether a timer is running, for the «сохраняю…» indicator.
 */
export class Debouncer<T> {
  private pending: { value: T } | null = null;
  private handle: unknown = null;
  // plain fields, not parameter properties: node:test strips types only
  private readonly save: SaveFn<T>;
  private readonly onWaiting: (waiting: boolean) => void;
  private readonly delay: number;
  private readonly timers: Timers;

  constructor(save: SaveFn<T>, onWaiting: (waiting: boolean) => void = () => {}, delay = SAVE_DELAY_MS, timers = browserTimers) {
    this.save = save;
    this.onWaiting = onWaiting;
    this.delay = delay;
    this.timers = timers;
  }

  /** An edit not sent yet. */
  get hasPending(): boolean {
    return this.pending !== null;
  }

  schedule(value: T): void {
    this.pending = { value };
    this.stopTimer();
    this.handle = this.timers.set(() => {
      this.handle = null;
      this.run(false);
    }, this.delay);
    this.onWaiting(true);
  }

  /** Sends the pending edit now; undefined when there was nothing to send. */
  flush(): SaveResult {
    this.stopTimer();
    return this.run(true);
  }

  private stopTimer(): void {
    if (this.handle !== null) this.timers.clear(this.handle);
    this.handle = null;
  }

  private run(final: boolean): SaveResult {
    const pending = this.pending;
    this.onWaiting(false);
    if (!pending) return undefined;
    this.pending = null;
    const result = this.save(pending.value, final);
    // not valid yet: keep it for the final flush, which either sends it or drops it
    if (result === undefined && !final) this.pending = pending;
    return result;
  }
}

/** The editor's save indicator: edits waiting for their timer, requests in flight, and how the last one ended. */
export interface SaveState {
  waiting: number;
  inFlight: number;
  failed: boolean;
  saved: boolean;
}

export const INITIAL_SAVE_STATE: SaveState = { waiting: 0, inFlight: 0, failed: false, saved: false };

export type SaveEvent = { type: "waiting"; count: number } | { type: "sent" } | { type: "done"; ok: boolean };

export function saveReducer(state: SaveState, event: SaveEvent): SaveState {
  switch (event.type) {
    case "waiting":
      return { ...state, waiting: event.count };
    case "sent":
      return { ...state, inFlight: state.inFlight + 1 };
    case "done":
      return {
        ...state,
        inFlight: Math.max(0, state.inFlight - 1),
        // an error stays until a save succeeds
        failed: !event.ok,
        saved: state.saved || event.ok,
      };
  }
}

/** Text of the indicator; null before the first edit. */
export function saveLabel(state: SaveState): { text: string; error: boolean } | null {
  if (state.failed) return { text: "не сохранено", error: true };
  if (state.waiting > 0 || state.inFlight > 0) return { text: "сохраняю…", error: false };
  if (state.saved) return { text: "сохранено", error: false };
  return null;
}
