// The big survey board shown on the TV during a game.
import type { RoomState, TeamId } from "@/lib/protocol";
import { statusLine } from "@/lib/status";

export function Scoreboard({ state }: { state: RoomState }) {
  const { game, teams } = state;
  const team = (id: TeamId) => (
    <div className={`score team-${id} ${game.controllingTeam === id ? "in-control" : ""}`}>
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
        {game.multiplier > 1 && <span className="multiplier">x{game.multiplier}</span>}
      </div>
      {team("B")}
    </div>
  );
}

export function GameBoard({ state }: { state: RoomState }) {
  const { game } = state;
  const rows = Math.ceil(game.slots.length / 2);
  const showStrikes = game.phase === "play" || game.phase === "steal" ? game.strikes : 0;
  // The big X shown after a strike: one per strike during play (the third
  // strike moves the game to "steal"), otherwise a single X.
  const strikeFlashCount = game.phase === "play" || game.phase === "steal" ? game.strikes : 1;

  return (
    <div className="game-board">
      <Scoreboard state={state} />
      <p className="round-label">
        Round {game.round}
        {game.multiplier > 1 && ` · ${game.multiplier === 2 ? "Double" : "Triple"} points`}
      </p>
      <h2 className="prompt">{game.prompt}</h2>

      <ol className="answers" style={{ gridTemplateRows: `repeat(${rows}, 1fr)` }}>
        {game.slots.map((slot, i) =>
          slot ? (
            // A new key when revealed makes React re-create the element, which replays the flip animation.
            <li key={`${i}-shown`} className="answer revealed">
              <span className="answer-text">{slot.text}</span>
              <span className="answer-points">{slot.points}</span>
            </li>
          ) : (
            <li key={`${i}-hidden`} className="answer hidden">
              <span className="answer-number">{i + 1}</span>
            </li>
          ),
        )}
      </ol>

      <div className="strikes" aria-label={`${showStrikes} strikes`}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={i < showStrikes ? "strike on" : "strike"}>
            ✕
          </span>
        ))}
      </div>

      <p className={`status-banner phase-${game.phase}`}>{statusLine(state)}</p>

      {game.lastEvent.type === "strike" && (
        // Keyed by the event number so every strike replays the animation.
        <div key={game.lastEvent.seq} className="strike-flash" aria-hidden="true">
          {"✕".repeat(strikeFlashCount)}
        </div>
      )}
    </div>
  );
}
