"use client";

// A player's walk-on on the TV: a spotlight, their photo or initial, their
// nickname and their name. Each entrance style has its own colors and moves,
// all in CSS (see "walk-ons" in globals.css).
import type { CSSProperties } from "react";
import type { RoomState, WalkOn } from "@/lib/protocol";
import type { EntranceId } from "@/lib/walkOn";
import { PlayerPortrait } from "./PlayerPhotos";

/** What flies around the stage. */
const PIECES: Record<EntranceId, string[]> = {
  star: ["⭐", "✨", "🌟"],
  rock: ["🎸", "⚡", "🔥"],
  royal: ["👑", "🌹", "✨"],
  sleigh: ["❄️", "🔔", "❄️"],
  spy: ["❓", "🔍", "❔"],
  disco: ["🪩", "💜", "🎶"],
  hero: ["💥", "🔥", "💨"],
  silly: ["🍌", "🥧", "🎈"],
};
const PIECE_COUNT = 14;

/** Render it with a `key` per walk-on, so every entrance starts from the top. */
export function WalkOnStage({ state, walkOn }: { state: RoomState; walkOn: WalkOn }) {
  const player = state.players.find((p) => p.id === walkOn.playerId);
  if (!player?.team) return null;
  const pieces = PIECES[walkOn.entrance];
  return (
    <div className={`walk-on enter-${walkOn.entrance} team-${player.team}`} aria-live="polite">
      <div className="walk-on-lights" aria-hidden="true">
        <span className="walk-on-beam" />
        <span className="walk-on-beam" />
        {Array.from({ length: PIECE_COUNT }, (_, i) => (
          <i
            key={i}
            style={
              {
                // Spread out with arithmetic instead of Math.random, like the confetti.
                left: `${(i * 37 + 4) % 96}%`,
                fontSize: `${3 + (i % 3)}vh`,
                animationDelay: `${((i * 13) % 20) / 10}s`,
                animationDuration: `${3 + ((i * 7) % 15) / 10}s`,
              } as CSSProperties
            }
          >
            {pieces[i % pieces.length]}
          </i>
        ))}
      </div>
      <p className="walk-on-team">{state.teams[player.team].name}</p>
      <div className="walk-on-person">
        <PlayerPortrait player={player} />
      </div>
      <div className="walk-on-names">
        {player.nickname && <p className="walk-on-nickname">{player.nickname}</p>}
        <p className="walk-on-name">{player.name}</p>
      </div>
      <p className="walk-on-count">
        {walkOn.number} of {walkOn.total}
      </p>
    </div>
  );
}
