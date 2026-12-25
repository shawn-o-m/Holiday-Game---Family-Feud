// The big survey board shown on the TV during a game.
import type { RoomState, TeamId } from "@/lib/protocol";
import type { Beat } from "@/lib/revealBeat";
import { statusLine } from "@/lib/status";
import { PlayerPhoto, TurnPhoto } from "./PlayerPhotos";
import { answerCount, hasHeard, Heard, Spotlight, StealHuddle } from "./ShowMoments";

/** The TV board always shows 8 slots, like a real game-show board; unused ones stay blank. */
const BOARD_SLOTS = 8;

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

interface GameBoardProps {
  state: RoomState;
  beat?: Beat | null;
  /** Pop up the selfie of whoever's turn just started (not right after the TV reloads). */
  showTurn?: boolean;
}

export function GameBoard({ state, beat = null, showTurn = false }: GameBoardProps) {
  const { game } = state;
  const showStrikes = game.phase === "play" || game.phase === "steal" ? game.strikes : 0;
  // The big X shown after a strike: one per strike during play (the third
  // strike moves the game to "steal"), otherwise a single X.
  const strikeFlashCount = game.phase === "play" || game.phase === "steal" ? game.strikes : 1;
  // While the "survey says…" beat runs, the answer being revealed stays covered.
  const covered = beat?.kind === "reveal" ? beat.index : -1;
  const slots = Array.from({ length: Math.max(BOARD_SLOTS, game.slots.length) }, (_, i) => i);

  return (
    <div className="game-board">
      <Scoreboard state={state} />
      {hasHeard(state) && !beat ? (
        <Heard state={state} />
      ) : (
        <p className="round-label">
          {game.suddenDeath ? "Sudden death" : `Round ${game.round}`}
          {game.multiplier > 1 && ` · ${game.multiplier === 2 ? "Double" : "Triple"} points`}
          {` · ${answerCount(game.slots.length)}`}
        </p>
      )}
      <h2 className="prompt">{game.prompt}</h2>

      <div className="board-row">
      <Podium state={state} team="A" />
      <ol className="answers">
        {slots.map((i) => {
          if (i >= game.slots.length) return <li key={`${i}-blank`} className="answer blank" aria-hidden="true" />;
          const slot = i === covered ? null : game.slots[i];
          return slot ? (
            // A new key when revealed makes React re-create the element, which replays the flip animation.
            <li key={`${i}-shown`} className="answer revealed">
              <span className="answer-rank">{i + 1}</span>
              <span className="answer-text">{slot.text}</span>
              <span className="answer-points">{slot.points}</span>
            </li>
          ) : (
            <li key={`${i}-hidden`} className={`answer hidden ${i === covered ? "suspense" : ""}`}>
              <span className="answer-number">{i + 1}</span>
            </li>
          );
        })}
      </ol>
      <Podium state={state} team="B" />
      {showTurn && <TurnPhoto key={game.lastEvent.seq} state={state} />}
      </div>

      <div className="board-footer">
        <div className="strikes" aria-label={`${showStrikes} strikes`}>
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className={
                i < showStrikes && !(beat?.kind === "strike" && i === showStrikes - 1) ? "strike on" : "strike"
              }
            >
              ✕
            </span>
          ))}
        </div>

        {game.phase === "steal" && game.stealEndsAt ? <StealHuddle state={state} /> : <Spotlight state={state} />}
      </div>
      <p className={`status-banner phase-${game.phase}`}>{statusLine(state)}</p>

      {beat && (
        <div key={beat.seq} className="survey-says" aria-live="polite">
          {hasHeard(state) && <Heard state={state} />}
          {hasHeard(state) && state.auto.heard!.text === null ? "Time's up!" : "Survey says…"}
        </div>
      )}

      {game.lastEvent.type === "strike" && !beat && (
        // Keyed by the event number so every strike replays the animation.
        <div key={game.lastEvent.seq} className="strike-flash" aria-hidden="true">
          {"✕".repeat(strikeFlashCount)}
        </div>
      )}
    </div>
  );
}

/**
 * The live board on each player's phone: revealed answers, strikes and the
 * round, so people at the back of the room can follow along. Like the TV, it
 * keeps an answer covered during the "survey says…" beat so phones don't spoil it.
 */
export function PhoneBoard({ state, beat = null }: { state: RoomState; beat?: Beat | null }) {
  const { game } = state;
  const strikes = game.phase === "play" || game.phase === "steal" ? game.strikes : 0;
  const covered = beat?.kind === "reveal" ? beat.index : -1;
  const shownStrikes = beat?.kind === "strike" ? Math.max(0, strikes - 1) : strikes;
  return (
    <section className="phone-board" aria-label="The board">
      <p className="phone-board-label">
        {game.suddenDeath ? "Sudden death" : `Round ${game.round}`}
        {game.multiplier > 1 && ` · ${game.multiplier === 2 ? "Double" : "Triple"} points`}
        {` · ${answerCount(game.slots.length)}`}
      </p>
      <ol className={`phone-answers ${game.slots.length > 4 ? "two-columns" : ""}`}>
        {game.slots.map((s, i) => {
          const slot = i === covered ? null : s;
          return slot ? (
            <li key={`${i}-shown`} className="phone-answer revealed">
              <span className="phone-answer-text">{slot.text}</span>
              <span className="phone-answer-points">{slot.points}</span>
            </li>
          ) : (
            <li key={`${i}-hidden`} className={`phone-answer hidden ${i === covered ? "suspense" : ""}`}>
              {i + 1}
            </li>
          );
        })}
      </ol>
      {(game.phase === "play" || game.phase === "steal") && (
        <p className="phone-strikes" aria-label={`${shownStrikes} strikes`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={i < shownStrikes ? "strike on" : "strike"}>
              ✕
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

/**
 * A family's "podium" beside the board, like the family lineups on the show:
 * every player's name, with whoever is up lit in the team color.
 */
export function Podium({ state, team }: { state: RoomState; team: TeamId }) {
  const { game, teams, players } = state;
  const roster = players.filter((p) => p.team === team);
  const stealing = game.phase === "steal" && game.controllingTeam !== null && game.controllingTeam !== team;
  const lit = (name: string): "answering" | "up" | null => {
    if (stealing) return "up"; // the whole family huddles
    if (game.phase === "faceoff" && !game.faceoff.winner && game.faceoffPlayers[team] === name) {
      return game.faceoff.turn === team ? "answering" : "up";
    }
    if (game.phase === "play" && game.controllingTeam === team && game.upNext === name) return "answering";
    return null;
  };
  return (
    <ul className={`podium team-${team} ${roster.length > 5 ? "crowded" : ""}`} aria-label={`${teams[team].name} players`}>
      {roster.map((p) => {
        const state = lit(p.name);
        return (
          <li key={p.id} className={`podium-player ${state ?? ""} ${p.connected ? "" : "away"}`}>
            <PlayerPhoto player={p} />
            <span>
              {state === "answering" && <span aria-hidden="true">🎤 </span>}
              {p.name}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
