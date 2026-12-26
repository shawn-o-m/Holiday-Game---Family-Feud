"use client";

// The "TV show" moments on the board: confetti, the title card and round
// cards, and the winner screen. All are pure CSS animations keyed by the
// game's event number, so each plays once and then gets out of the way.
import { useEffect, useState } from "react";
import { FAMILY_INTRO_MS } from "@/lib/opening";
import type { RoomState, TeamId } from "@/lib/protocol";
import { FaceoffPhotos, HostInCorner, PlayerPhoto, PlayerPortrait } from "./PlayerPhotos";
import { useCountdown } from "./useCountdown";

const CONFETTI_COLORS = ["#f5c542", "#e5484d", "#3e9bff", "#3ecf8e", "#ffffff"];

/** Falling confetti. `delay` (seconds) lets it wait for a "survey says…" beat. */
export function Confetti({ pieces = 80, delay = 0 }: { pieces?: number; delay?: number }) {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: pieces }, (_, i) => (
        <span
          key={i}
          style={{
            // Spread the pieces out with simple arithmetic instead of
            // Math.random, so the server and browser draw the same thing.
            left: `${(i * 37) % 100}%`,
            background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
            animationDelay: `${delay + ((i * 13) % 20) / 10}s`,
            animationDuration: `${2.5 + ((i * 7) % 15) / 10}s`,
            transform: `rotate(${(i * 47) % 360}deg)`,
          }}
        />
      ))}
    </div>
  );
}

/** A full-screen card that fades away: the title at the start, then one per round. */
export function RoundCard({ state }: { state: RoomState }) {
  const { round, multiplier, suddenDeath, slots } = state.game;
  const bonus = multiplier === 2 ? "Double points!" : multiplier === 3 ? "Triple points!" : null;
  if (suddenDeath) {
    return (
      <div key={state.game.lastEvent.seq} className="round-card sudden-death" aria-live="polite">
        <p className="round-card-round">Sudden death!</p>
        <p className="round-card-bonus">One face-off decides the game</p>
        <FaceoffPhotos state={state} />
      </div>
    );
  }
  return (
    <div key={state.game.lastEvent.seq} className={`round-card ${round === 1 ? "intro" : ""}`} aria-live="polite">
      {round === 1 && <p className="round-card-title">Holiday Face-Off</p>}
      <p className="round-card-round">Round {round}</p>
      {bonus && <p className="round-card-bonus">{bonus}</p>}
      <p className="round-card-count">{answerCount(slots.length)}</p>
      <FaceoffPhotos state={state} />
    </div>
  );
}

/**
 * Before round 1: "Meet the families!" Each team and its players get the
 * spotlight in turn, then the round 1 card plays.
 */
export function FamilyIntro({ state }: { state: RoomState }) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const first = setTimeout(() => setStep(1), FAMILY_INTRO_MS);
    const second = setTimeout(() => setStep(2), FAMILY_INTRO_MS * 2);
    return () => {
      clearTimeout(first);
      clearTimeout(second);
    };
  }, []);
  if (step === 2) return <RoundCard state={state} />;
  const team: TeamId = step === 0 ? "A" : "B";
  const roster = state.players.filter((p) => p.team === team);
  return (
    <div key={team} className={`family-intro team-${team}`} aria-live="polite">
      <p className="eyebrow">Meet the families</p>
      <p className="family-intro-name">{state.teams[team].name}</p>
      <ul className="family-intro-players">
        {roster.map((p, i) => (
          <li key={p.id} style={{ animationDelay: `${0.5 + i * 0.25}s` }}>
            <PlayerPhoto player={p} />
            {p.name}
          </li>
        ))}
      </ul>
      <HostInCorner state={state} />
    </div>
  );
}

/** "Top 6 answers on the board", like the show says for every question. */
export const answerCount = (n: number) => (n === 1 ? "Top answer on the board" : `Top ${n} answers on the board`);

/** Everyone on the winning team, dancing in their selfies and costumes. */
function WinningTeam({ state, team }: { state: RoomState; team: TeamId }) {
  const roster = state.players.filter((p) => p.team === team);
  const size = roster.length > 8 ? "many" : roster.length > 4 ? "some" : "few";
  return (
    <ul className={`winning-team team-${team} ${size}`}>
      {roster.map((p, i) => (
        <li key={p.id} style={{ animationDelay: `${0.8 + i * 0.25}s` }}>
          <span className="winning-face" style={{ animationDelay: `${(i % 2) * -0.33}s` }}>
            <PlayerPortrait player={p} />
          </span>
          {p.name}
        </li>
      ))}
    </ul>
  );
}

/** The end of the main game: the winning family, big. */
export function WinnerScreen({ state }: { state: RoomState }) {
  const { scores } = state.game;
  const tie = state.game.winner === null;
  const winner = state.game.winner ?? "A";
  return (
    <div className="winner-screen">
      <p className="eyebrow">Final scores</p>
      {tie ? (
        <h1 className="winner-name">It&apos;s a tie!</h1>
      ) : (
        <>
          <h1 className={`winner-name team-${winner}`}>🏆 {state.teams[winner].name} wins!</h1>
          <WinningTeam state={state} team={winner} />
        </>
      )}
      <div className="winner-scores">
        {(["A", "B"] as const).map((team) => (
          <div key={team} className={`winner-score team-${team} ${!tie && team === winner ? "top" : ""}`}>
            <span>{state.teams[team].name}</span>
            <strong>{scores[team]}</strong>
          </div>
        ))}
      </div>
      <p className="hint">
        {state.game.awards?.left.length ? "Up next: the awards!" : "Up next, maybe: the Fast Round bonus game!"}
      </p>
    </div>
  );
}

/** The face-off answer clock, while it runs. */
export function FaceoffClock({ endsAt }: { endsAt: number | null }) {
  const seconds = useCountdown(endsAt);
  if (seconds === null) return null;
  return (
    <span className={`faceoff-clock ${seconds <= 2 ? "urgent" : ""}`} aria-label={`${seconds} seconds to answer`}>
      {seconds === 0 ? "Time!" : seconds}
    </span>
  );
}

/**
 * The steal: the other family huddles to agree on one answer, with a
 * 15-second clock on the TV (the host can take their answer any time).
 */
export function StealHuddle({ state }: { state: RoomState }) {
  const seconds = useCountdown(state.game.stealEndsAt);
  const captain = state.auto.mode === "on" && state.players.find((p) => p.id === state.auto.speakerIds[0])?.name;
  const thieves: TeamId = state.game.controllingTeam === "A" ? "B" : "A";
  if (seconds === null) return null;
  return (
    <div className={`steal-huddle team-${thieves}`} aria-live="polite">
      <span className="steal-huddle-title">🕵️ {state.teams[thieves].name}, huddle up!{captain && ` ${captain} answers`}</span>
      {state.auto.mode === "on" && state.auto.listening ? (
        <span className="listening-now">🎤 Listening…</span>
      ) : (
        <span className={`steal-huddle-clock ${seconds <= 5 ? "urgent" : ""}`}>{seconds === 0 ? "Time!" : seconds}</span>
      )}
      <span className="steal-huddle-hint">One answer steals {state.game.bank * state.game.multiplier} points</span>
    </div>
  );
}

/** Did the latest event come from something a player said on their phone (or didn't say in time)? */
export const hasHeard = ({ auto, game }: RoomState) => auto.heard?.seq === game.lastEvent.seq;

/** What the game heard, so everyone can see why it was right or wrong. */
export function Heard({ state }: { state: RoomState }) {
  const { heard } = state.auto;
  if (!heard) return null;
  return (
    <p key={heard.seq} className="heard" aria-live="polite">
      {heard.text === null ? (
        <>⏱️ {heard.name ? `${heard.name} ran` : "They ran"} out of time</>
      ) : (
        <>
          {heard.name}: <strong>&ldquo;{heard.text}&rdquo;</strong>
        </>
      )}
    </p>
  );
}

/** Who is answering right now, shown on the TV under the board. */
export function Spotlight({ state }: { state: RoomState }) {
  const { game, teams } = state;
  const clock =
    state.auto.mode === "off" ? (
      game.phase === "faceoff" && <FaceoffClock endsAt={game.faceoff.clockEndsAt} />
    ) : state.auto.listening ? (
      <span className="listening-now">is answering…</span>
    ) : (
      <FaceoffClock endsAt={state.auto.answerBy} />
    );
  let text: string | null = null;
  let team: "A" | "B" | null = null;
  if (game.phase === "faceoff" && !game.faceoff.winner) {
    if (game.buzz && game.faceoff.turn === game.buzz.team) {
      text = `🎤 ${game.buzz.name}`;
      team = game.buzz.team;
    } else if (game.faceoff.turn) {
      text = `🎤 ${game.faceoffPlayers[game.faceoff.turn] ?? teams[game.faceoff.turn].name}`;
      team = game.faceoff.turn;
    } else if (game.faceoffPlayers.A && game.faceoffPlayers.B) {
      return (
        <p className="spotlight versus">
          <span className="team-A">{game.faceoffPlayers.A}</span> vs{" "}
          <span className="team-B">{game.faceoffPlayers.B}</span>
        </p>
      );
    }
  } else if (game.phase === "play" && game.upNext) {
    text = `🎤 ${game.upNext}`;
    team = game.controllingTeam;
  } else if (game.phase === "steal" && game.controllingTeam) {
    const thieves = game.controllingTeam === "A" ? "B" : "A";
    text = `🕵️ ${teams[thieves].name}, steal it!`;
    team = thieves;
  }
  if (!text) return null;
  return (
    <p key={text} className={`spotlight ${team ? `team-${team}` : ""}`}>
      {text} {clock}
    </p>
  );
}
