import { useState } from "react";

// the server sends its own limit; this is only the fallback
const NAME_MAX_DEFAULT = 40;
const COUNTER_FROM = 10; // the counter appears this many characters before the limit

export default function JoinView({
  quizTitle,
  nameMax = NAME_MAX_DEFAULT,
  onJoin,
  message,
}: {
  quizTitle: string;
  nameMax?: number;
  onJoin: (name: string) => void;
  message: string | null;
}) {
  const [name, setName] = useState("");
  return (
    <form
      className="play-center"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onJoin(name.trim());
      }}
    >
      <div className="play-stack">
        {quizTitle && <div className="play-title">{quizTitle}</div>}
        <div className="play-field">
          <label className="play-muted" htmlFor="team-name">
            Название команды
          </label>
          <input
            id="team-name"
            className="play-input"
            value={name}
            maxLength={nameMax}
            autoFocus
            onChange={(e) => setName(e.target.value)}
            placeholder="Например, Котики"
          />
          {name.length > nameMax - COUNTER_FROM && (
            <div className={`play-counter ${name.length >= nameMax ? "full" : ""}`}>
              {name.length} / {nameMax}
            </div>
          )}
        </div>
        {message && <div className="play-error">{message}</div>}
        <button className="play-btn" disabled={!name.trim()}>
          Войти
        </button>
      </div>
    </form>
  );
}
