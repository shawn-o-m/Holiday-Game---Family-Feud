"use client";

// The host's say over the walk-ons, in the lobby: on or off, and a look at
// the nicknames before the whole room sees them.
import type { HostAction, RoomState } from "@/lib/protocol";
import { TEAM_INTRO_MS, walkOnMs, walkOnOrder } from "@/lib/walkOn";

type Send = (action: HostAction, done?: string) => Promise<boolean>;

export function WalkOnSettings({ state, send }: { state: RoomState; send: Send }) {
  const on = state.walkOns;
  const count = walkOnOrder(state.players).length;
  const families = new Set(state.players.map((p) => p.team).filter(Boolean)).size;
  const introMs = state.host.photo === null ? 0 : families * TEAM_INTRO_MS;
  const seconds = Math.round((count * walkOnMs(count) + introMs) / 1000);
  const named = state.players.filter((p) => p.nickname);
  return (
    <section className="walk-on-settings">
      <button
        className={`host-speaker ${on ? "on" : ""}`}
        aria-pressed={on}
        onClick={() => send({ type: "setWalkOns", on: !on }, on ? "Walk-ons are off" : "Walk-ons are on")}
      >
        {on ? "🌟 Every player walks on before round 1 (tap to turn off)" : "🌟 Let every player walk on before round 1"}
      </button>
      {on && count > 0 && (
        <p className="hint">
          {count} {count === 1 ? "player" : "players"}, about {seconds} seconds. You can skip any of it.
        </p>
      )}
      {on && named.length > 0 && (
        <ul className="nickname-list" aria-label="Nicknames">
          {named.map((p) => (
            <li key={p.id}>
              <span>
                <strong>{p.name}:</strong> {p.nickname}
              </span>
              <button
                className="link-button"
                aria-label={`Remove ${p.name}'s nickname`}
                onClick={() => send({ type: "clearNickname", playerId: p.id }, "Nickname removed")}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
