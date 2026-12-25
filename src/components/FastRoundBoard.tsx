"use client";

// The Fast Round on the TV (and, smaller, on phones): two columns of five
// answers, the clock, and the running total against the 200-point target.
import type { RoomState } from "@/lib/protocol";
import { statusLine } from "@/lib/status";
import { PlayerPhoto, TurnPhoto } from "./PlayerPhotos";
import { useCountdown } from "./useCountdown";

interface Props {
  state: RoomState;
  compact?: boolean;
  /** Pop up the selfie of whoever's turn just started (TV only). */
  showTurn?: boolean;
}

export function FastRoundBoard({ state, compact = false, showTurn = false }: Props) {
  const fast = state.game.fast!;
  const secondsLeft = useCountdown(fast.stage === "answering" ? fast.clockEndsAt : null);
  const teamName = state.teams[fast.team].name;

  return (
    <div className={`fast-board ${compact ? "compact" : ""} ${fast.won ? "won" : ""}`}>
      <p className="eyebrow">Bonus game</p>
      <h2 className="fast-title">
        Fast Round <span className={`team-${fast.team}`}>· {teamName}</span>
      </h2>

      {secondsLeft !== null && (
        <div className={`fast-clock ${secondsLeft <= 5 ? "urgent" : ""}`} aria-label={`${secondsLeft} seconds left`}>
          {secondsLeft}
        </div>
      )}
      {fast.stage === "answering" && (
        <p className="round-label">
          Question {(fast.current ?? Math.min(fast.answered, 4)) + 1} of 5
        </p>
      )}

      {/* With nobody hosting, nobody reads the question out loud, so show it. */}
      {!compact && state.auto.mode !== "off" && fast.prompt && <p className="fast-prompt">{fast.prompt}</p>}

      <div className="fast-columns">
        {[0, 1].map((p) => (
          <div key={p} className={`fast-column ${fast.turn === p && fast.stage !== "done" ? "current" : ""}`}>
            <p className="fast-player">
              <PlayerPhoto player={state.players.find((x) => x.name === fast.players[p])} />
              {fast.players[p] ?? `Player ${p + 1}`}
            </p>
            <ol>
              {fast.rows.map((row, q) => {
                const cell = row[p];
                return cell ? (
                  <li key={`${q}-shown`} className="fast-cell revealed">
                    <span className="answer-text">{cell.text}</span>
                    <span className="answer-points">{cell.points}</span>
                  </li>
                ) : (
                  <li key={`${q}-hidden`} className="fast-cell hidden" />
                );
              })}
            </ol>
          </div>
        ))}
        {showTurn && <TurnPhoto key={state.game.lastEvent.seq} state={state} />}
      </div>

      <div className="fast-total">
        <span>Total</span>
        <strong>{fast.total}</strong>
        <span className="fast-target">/ {fast.target}</span>
      </div>

      <p className="status-banner">{statusLine(state)}</p>
    </div>
  );
}
