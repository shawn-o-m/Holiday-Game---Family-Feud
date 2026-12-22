"use client";

// A backup speaker: the host's own phone or laptop can play the game's
// sounds and music too. Handy when the TV is quiet or its browser won't
// play sound (for example over AirPlay), because the host's device is
// always in someone's hand and awake.
import type { RoomState } from "@/lib/protocol";
import { disableSound, enableSound } from "@/lib/sound";
import { useSoundEnabled } from "./SoundButton";
import { useBoardSounds } from "./useBoardSounds";
import { useRevealBeat } from "./useRevealBeat";

export function HostSpeaker({ state }: { state: RoomState }) {
  const on = useSoundEnabled();
  // Same timing as the TV, so "survey says…" lands at the same moment.
  const beat = useRevealBeat(state.game);
  useBoardSounds(state, on, beat);
  return (
    <button
      className={`host-speaker ${on ? "on" : ""}`}
      onClick={() => (on ? disableSound() : enableSound())}
      aria-pressed={on}
    >
      {on ? "🔊 Game sounds play on this device too (tap to stop)" : "🔈 Also play game sounds on this device"}
    </button>
  );
}
