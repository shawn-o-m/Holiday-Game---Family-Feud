"use client";

// The host's control panel during a game. The host sees every answer and
// taps what the players say; the server applies the rules.
import { useState } from "react";
import type { HostAction, RoomState, TeamId } from "@/lib/protocol";
import { TEAM_IDS } from "@/lib/protocol";
import type { Question } from "@/lib/questions";
import { statusLine } from "@/lib/status";
import { getSocket } from "@/lib/socket";
import { Scoreboard } from "./GameBoard";

export function HostControls({ state, question }: { state: RoomState; question: Question | null }) {
  const [error, setError] = useState<string | null>(null);
  const { game, teams } = state;

  const send = async (action: HostAction) => {
    const result = await getSocket().emitWithAck("host:action", action);
    setError(result.ok ? null : result.error);
  };

  const teamButton = (team: TeamId, label: string) => (
    <button key={team} className={`button team-button team-${team}`} onClick={() => send({ type: "giveControl", team })}>
      {label}
    </button>
  );

  const canReveal = game.phase !== "lobby" && game.phase !== "gameOver";
  const strikeLabel =
    game.phase === "steal" ? "✕ Steal failed" : game.phase === "faceoff" ? "✕ Wrong (face-off)" : "✕ Strike";

  return (
    <div className="host-controls">
      <Scoreboard state={state} />
      <p className="status-banner">{statusLine(state)}</p>

      {question && (
        <>
          <p className="round-label">
            Round {game.round} · points x{game.multiplier} · {game.questionsLeft} questions left
          </p>
          <h2 className="prompt small">{question.prompt}</h2>
          <p className="hint">Tap the answer a player says. Tap Strike if it&apos;s not on the board.</p>
          <ol className="host-answers">
            {question.answers.map((answer, i) => {
              const shown = game.slots[i] !== null;
              return (
                <li key={i}>
                  <button
                    className={`host-answer ${shown ? "shown" : ""}`}
                    disabled={!canReveal || shown}
                    onClick={() => send({ type: "reveal", index: i })}
                  >
                    <span>
                      {i + 1}. {answer.text}
                    </span>
                    <span>{answer.points}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      )}

      <div className="host-actions">
        {game.phase === "lobby" && (
          <button className="button" onClick={() => send({ type: "startGame" })}>
            Start the game
          </button>
        )}

        {(game.phase === "faceoff" || game.phase === "play" || game.phase === "steal") && (
          <button className="button strike-button" onClick={() => send({ type: "strike" })}>
            {strikeLabel}
          </button>
        )}

        {game.phase === "faceoff" && (
          <>
            {game.buzz && (
              <button className="button button-secondary" onClick={() => send({ type: "clearBuzz" })}>
                Reset buzzers
              </button>
            )}
            <p className="hint">Who plays this question? (The face-off winner chooses play or pass.)</p>
            <div className="team-buttons">{TEAM_IDS.map((t) => teamButton(t, `${teams[t].name} plays`))}</div>
          </>
        )}

        {game.phase === "steal" && (
          <p className="hint">
            If their steal answer is on the board, tap it. If not, tap &quot;Steal failed&quot;.
          </p>
        )}

        {game.phase === "roundOver" && (
          <>
            <p className="hint">Tap any hidden answers to show them (no points), then:</p>
            <button className="button" onClick={() => send({ type: "nextRound" })}>
              {game.decided ? "Finish the game" : "Next round"}
            </button>
          </>
        )}

        {game.phase === "gameOver" && (
          <button className="button" onClick={() => send({ type: "newGame" })}>
            New game, same teams
          </button>
        )}
      </div>

      {error && <p className="error">{error}</p>}
    </div>
  );
}
