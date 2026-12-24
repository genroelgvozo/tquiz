const enterFullscreen = () => void document.documentElement.requestFullscreen?.().catch(() => {});

/** The small icon at the top right. The sound has none: a click anywhere turns it on, and the console shows its state. */
export function FullscreenButton() {
  return (
    <div className="scr-controls">
      <button className="scr-icon" title="На весь экран" aria-label="На весь экран" onClick={enterFullscreen}>
        ⛶
      </button>
    </div>
  );
}
