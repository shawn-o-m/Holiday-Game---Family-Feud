"use client";

// On the phone, in the lobby: pick how you walk on. All of it is optional,
// and everyone gets an entrance anyway. Changes save by themselves.
import { useState } from "react";
import type { PublicPlayer, RoomState, WalkOn } from "@/lib/protocol";
import { enableSound, playWalkOn } from "@/lib/sound";
import { ENTRANCE_IDS, ENTRANCES, MAX_NICKNAME_LENGTH, suggestNickname, type EntranceId } from "@/lib/walkOn";

interface Props {
  player: PublicPlayer;
  players: PublicPlayer[];
  /** Saves both choices. Resolves to an error message, or null if it worked. */
  onSave: (nickname: string, entrance: EntranceId | null) => Promise<string | null>;
}

export function WalkOnCard({ player, players, onSave }: Props) {
  // What's typed but not saved yet, or null to show what the server has.
  const [typed, setTyped] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const nickname = typed ?? player.nickname ?? "";

  const save = async (nextNickname: string, entrance: EntranceId | null) => {
    const problem = await onSave(nextNickname, entrance);
    setNote(problem ? { text: problem, bad: true } : { text: "Saved ✓", bad: false });
    // Keep anything typed while this was being saved.
    if (!problem) setTyped((now) => (now === nextNickname ? null : now));
  };
  const saveTyped = () => {
    if (typed !== null && typed.trim() !== (player.nickname ?? "")) void save(typed, player.entrance);
    else setTyped(null);
  };

  const choice = (id: EntranceId | null, icon: string, label: string) => (
    <button
      key={label}
      className={`walk-on-choice ${player.entrance === id ? "selected" : ""}`}
      aria-pressed={player.entrance === id}
      onClick={() => save(nickname, id)}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  );

  return (
    <section className="selfie-card walk-on-card" aria-label="Your walk-on">
      <p className="selfie-title">Your walk-on</p>
      <p className="hint">Before round 1, the TV announces every player. Add a nickname and pick your entrance, or let us surprise you.</p>
      <label className="walk-on-field">
        Nickname (the whole room will see it)
        <input
          value={nickname}
          maxLength={MAX_NICKNAME_LENGTH}
          placeholder="The Gravy Boss"
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => {
            setTyped(e.target.value);
            setNote(null);
          }}
          onBlur={saveTyped}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
      <button
        className="link-button"
        onClick={() => {
          const idea = suggestNickname(players.map((p) => p.nickname));
          setTyped(idea);
          void save(idea, player.entrance);
        }}
      >
        🎲 Give me a nickname
      </button>
      <div className="walk-on-choices" role="group" aria-label="Entrance">
        {choice(null, "🎁", "Surprise me")}
        {ENTRANCE_IDS.map((id) => choice(id, ENTRANCES[id].icon, ENTRANCES[id].label))}
      </div>
      {player.entrance && (
        <button
          className="link-button"
          onClick={() => {
            enableSound(); // must happen during the tap, or iPhones stay silent
            playWalkOn(player.entrance!);
          }}
        >
          ▶ Hear my tune
        </button>
      )}
      <p className={note?.bad ? "error" : "hint"} role="status">
        {note?.text}
      </p>
    </section>
  );
}

/** While players walk on: is it your turn? */
export function WalkOnNotice({
  walkOn,
  players,
  teams,
  playerId,
}: Pick<RoomState, "players" | "teams"> & { walkOn: WalkOn; playerId: string }) {
  const player = players.find((p) => p.id === walkOn.playerId);
  if (walkOn.introducing) {
    if (walkOn.playerId === playerId) return <p className="your-turn">Get ready, you&apos;re first!</p>;
    return <p className="status-banner">The host is introducing {player?.team ? teams[player.team].name : "a team"}. Give them a cheer!</p>;
  }
  if (walkOn.playerId === playerId) return <p className="your-turn">You&apos;re on! Take a bow! 🎉</p>;
  if (walkOn.nextPlayerId === playerId) return <p className="your-turn">Get ready, you&apos;re next!</p>;
  return <p className="status-banner">{player?.name} is walking on. Give them a cheer!</p>;
}
