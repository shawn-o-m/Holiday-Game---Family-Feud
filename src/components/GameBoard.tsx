// The big survey board shown on the TV during a game.
import type { RoomState, TeamId } from "@/lib/protocol";
import type { Beat } from "@/lib/revealBeat";
import { statusLine } from "@/lib/status";
import { Spotlight } from "./ShowMoments";

/** The TV board always shows 8 slots, like a real game-show board; unused ones stay blank. */
const BOARD_SLOTS = 8;

export function Scoreboard({ state }: { state: RoomState }) {
  const { game, teams } = state;
  const team = (id: TeamId) => (
    <div
      className={`score team-${id} ${game.controllingTeam === id ? "in-control" : ""}`}
    >
      <span className="score-name">{teams[id].name}</span>
      <span className="score-value">{game.scores[id]}</span>
    </div>
  );
  return (
    <div className="scoreboard">
      {team("A")}
      <div className="bank">
        <span className="bank-label">Bank</span>
        <span className="bank-value">{game.bank}</span>
        {game.multiplier > 1 && (
          <span className="multiplier">x{game.multiplier}</span>
        )}
      </div>
      {team("B")}
    </div>
  );
}

export function GameBoard({
  state,
  beat = null,
}: {
  state: RoomState;
  beat?: Beat | null;
}) {
  const { game } = state;
  const showStrikes =
    game.phase === "play" || game.phase === "steal" ? game.strikes : 0;
  // The big X shown after a strike: one per strike during play (the third
  // strike moves the game to "steal"), otherwise a single X.
  const strikeFlashCount =
    game.phase === "play" || game.phase === "steal" ? game.strikes : 1;
  // While the "survey says…" beat runs, the answer being revealed stays covered.
  const covered = beat?.kind === "reveal" ? beat.index : -1;
  const slots = Array.from(
    { length: Math.max(BOARD_SLOTS, game.slots.length) },
    (_, i) => i,
  );

  return (
    <div className="game-board">
      <Scoreboard state={state} />
      <p className="round-label">
        Round {game.round}
        {game.multiplier > 1 &&
          ` · ${game.multiplier === 2 ? "Double" : "Triple"} points`}
      </p>
      <h2 className="prompt">{game.prompt}</h2>

      <ol className="answers">
        {slots.map((i) => {
          if (i >= game.slots.length)
            return (
              <li
                key={`${i}-blank`}
                className="answer blank"
                aria-hidden="true"
              />
            );
          const slot = i === covered ? null : game.slots[i];
          return slot ? (
            // A new key when revealed makes React re-create the element, which replays the flip animation.
            <li key={`${i}-shown`} className="answer revealed">
              <span className="answer-rank">{i + 1}</span>
              <span className="answer-text">{slot.text}</span>
              <span className="answer-points">{slot.points}</span>
            </li>
          ) : (
            <li
              key={`${i}-hidden`}
              className={`answer hidden ${i === covered ? "suspense" : ""}`}
            >
              <span className="answer-number">{i + 1}</span>
            </li>
          );
        })}
      </ol>

      <div className="board-footer">
        <div className="strikes" aria-label={`${showStrikes} strikes`}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={
                i < showStrikes &&
                !(beat?.kind === "strike" && i === showStrikes - 1)
                  ? "strike on"
                  : "strike"
              }
            >
              ✕
            </span>
          ))}
        </div>

        <Spotlight state={state} />
      </div>
      <p className={`status-banner phase-${game.phase}`}>{statusLine(state)}</p>

      {beat && (
        <div key={beat.seq} className="survey-says" aria-live="polite">
          Survey says…
        </div>
      )}

      {game.lastEvent.type === "strike" && !beat && (
        // Keyed by the event number so every strike replays the animation.
        <div
          key={game.lastEvent.seq}
          className="strike-flash"
          aria-hidden="true"
        >
          {"✕".repeat(strikeFlashCount)}
        </div>
      )}
    </div>
  );
}
