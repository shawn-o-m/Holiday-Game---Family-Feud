"use client";

// The host's controls for phone answers: the optional extra while a person
// hosts, and the screen for when the game hosts itself. That one never shows
// the answers, so whoever set up the game can play too.
import type { HostAction, HostSaid, RoomState } from "@/lib/protocol";
import type { Question } from "@/lib/questions";
import { statusLine } from "@/lib/status";

type Send = (action: HostAction, done?: string) => Promise<boolean>;

/** While a person hosts: may players also send their answers from their phones? */
export function PhoneAnswersSwitch({ state, send }: { state: RoomState; send: Send }) {
  if (state.auto.mode !== "off") return null;
  const on = state.auto.phoneAnswers;
  return (
    <button
      className={`host-speaker ${on ? "on" : ""}`}
      aria-pressed={on}
      onClick={() => send({ type: "setPhoneAnswers", on: !on }, on ? "Phone answers are off" : "Phone answers are on")}
    >
      {on ? "📱 Players can also answer on their phones (tap to turn off)" : "📱 Let players also answer on their phones"}
    </button>
  );
}

/**
 * While a person hosts: what a player said into their phone. If the game isn't
 * certain, the host decides. If it is, this says what it did. It floats at the
 * top of the screen, so the answer buttons never move under the host's thumb.
 */
export function SaidCard({ state, said, question, send }: { state: RoomState; said: HostSaid | null; question: Question; send: Send }) {
  const { heard } = state.auto;
  if (!said) {
    if (heard?.seq !== state.game.lastEvent.seq || heard.text === null || state.game.lastEvent.type === "strike") return null;
    return (
      <p className="said-card said-note" role="status">
        📱 {heard.name} said &ldquo;{heard.text}&rdquo;, and it&apos;s on the board. Not right? Tap Undo.
      </p>
    );
  }
  const closest = said.closest === null ? null : question.answers[said.closest];
  return (
    <section className="said-card" role="status">
      <p>
        📱 {said.name} said <strong>&ldquo;{said.text}&rdquo;</strong>
      </p>
      <p className="hint">{closest ? "Is that close enough?" : "I don't see a match. You decide: tap an answer below, or Strike."}</p>
      {closest && (
        <div className="answer-check">
          <button className="button" onClick={() => send({ type: "reveal", index: said.closest! }, `Revealed "${closest.text}"`)}>
            Count it as &ldquo;{closest.text}&rdquo;
          </button>
          <button className="button button-secondary" onClick={() => send({ type: "strike" }, "✕ Strike!")}>
            No, strike
          </button>
        </div>
      )}
    </section>
  );
}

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
