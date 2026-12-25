"use client";

// The host's screen when the game hosts itself. It never shows the answers,
// so whoever set up the game can play too.
import type { HostAction, RoomState } from "@/lib/protocol";
import { statusLine } from "@/lib/status";

type Send = (action: HostAction, done?: string) => Promise<boolean>;

/** Lets the game host itself. In the lobby, or any time later if the host wants to join in. */
export function AutoHostSwitch({ state, send }: { state: RoomState; send: Send }) {
  const on = state.auto.mode !== "off";
  return (
    <section className="auto-switch">
      <button
        className={`host-speaker ${on ? "on" : ""}`}
        aria-pressed={on}
        onClick={() => send({ type: "setAuto", mode: on ? "off" : "on" }, on ? "You're the host" : "The game will host itself")}
      >
        {on ? "🤖 The game hosts itself (tap to host it yourself)" : "🤖 Let the game host itself"}
      </button>
      {on && (
        <>
          <p className="hint">
            Players say their answers into their own phones, and the game gives the points and the strikes. You can play
            too: <PlayTooLink state={state} />
          </p>
          {!state.voice && <p className="hint">Turn on the TV announcer above, so someone reads the questions.</p>}
        </>
      )}
    </section>
  );
}

function PlayTooLink({ state }: { state: RoomState }) {
  // A plain link in a new tab: this tab stays open as the host's.
  return (
    <a href={`/play?code=${state.code}`} target="_blank" rel="noreferrer">
      join on this phone ↗
    </a>
  );
}

export function AutoHostPanel({ state, send }: { state: RoomState; send: Send }) {
  const { game, auto } = state;
  const paused = auto.mode === "paused";
  const over = game.phase === "gameOver" || game.fast?.stage === "done";
  return (
    <section className="next-step auto-panel" aria-live="polite">
      <p className="next-step-label">🤖 {paused ? "Paused" : "The game is hosting itself"}</p>
      <p className="next-step-text">{statusLine(state)}</p>
      <div className="next-step-actions">
        <button
          className={`button ${paused ? "" : "button-secondary"}`}
          onClick={() => send({ type: "setAuto", mode: paused ? "on" : "paused" }, paused ? "Back to the game" : "Paused")}
        >
          {paused ? "▶ Keep playing" : "⏸ Pause"}
        </button>
        {auto.canUndoCall && (
          <button className="button button-secondary" onClick={() => send({ type: "undoCall" }, "Taken back. They can answer again")}>
            ↶ Wrong call? Take it back
          </button>
        )}
        {(game.phase === "faceoff" || game.phase === "play") && (
          <button className="button button-secondary" onClick={() => send({ type: "skipQuestion" }, "New question loaded")}>
            ⤼ Skip this question
          </button>
        )}
        {over && (
          <button className="button" onClick={() => send({ type: "newGame" })}>
            New game, same teams
          </button>
        )}
        <button
          className="button button-secondary"
          onClick={() => {
            if (window.confirm("Take over as the host? This screen will show every answer.")) void send({ type: "setAuto", mode: "off" });
          }}
        >
          🎤 Take over as host
        </button>
      </div>
      <p className="hint">
        Playing too? <PlayTooLink state={state} />
      </p>
    </section>
  );
}
