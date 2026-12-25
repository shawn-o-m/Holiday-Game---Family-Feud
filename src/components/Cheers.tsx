"use client";

// Cheers: players tap "Good answer!" (or a clap, an "ooh" or a "ha ha") on
// their phones, and the TV shows it floating up with a sound, like a studio
// audience. Laughs also decide the funniest miss award (see lib/awards.ts).
import { useEffect, useRef, useState } from "react";
import { CHEERS, type Cheer, type CheerKind } from "@/lib/protocol";
import { getSocket } from "@/lib/socket";
import { playApplause, playOoh } from "@/lib/sound";

const LABELS: Record<CheerKind, string> = {
  good: "👏 Good answer!",
  clap: "🎉",
  ooh: "😬 Ooh!",
  haha: "😂 Ha ha!",
};

/** The cheer buttons on a phone. `kinds` picks which ones fit the moment. */
export function CheerBar({ kinds = CHEERS }: { kinds?: readonly CheerKind[] }) {
  const [cooling, setCooling] = useState(false);
  const send = (kind: CheerKind) => {
    if (cooling) return;
    getSocket().emit("player:cheer", { kind });
    navigator.vibrate?.(30);
    // Matches the server's one-per-second limit, so taps aren't silently dropped.
    setCooling(true);
    setTimeout(() => setCooling(false), 1000);
  };
  return (
    <div className="cheer-bar" aria-label="Cheer">
      {kinds.map((kind) => (
        <button key={kind} className={`cheer-button cheer-${kind}`} onClick={() => send(kind)} disabled={cooling}>
          {LABELS[kind]}
        </button>
      ))}
    </div>
  );
}

interface Bubble extends Cheer {
  id: number;
  left: number;
}

/** Cheers floating up the TV screen, with a little applause (or an "ooh"). */
export function CheerOverlay({ soundOn }: { soundOn: boolean }) {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const nextId = useRef(0);
  const lastSound = useRef(0);

  useEffect(() => {
    const socket = getSocket();
    const onCheer = (cheer: Cheer) => {
      const id = ++nextId.current;
      // Spread bubbles across the bottom of the screen without Math.random.
      const left = 8 + ((id * 37) % 84);
      setBubbles((list) => [...list.slice(-11), { ...cheer, id, left }]);
      setTimeout(() => setBubbles((list) => list.filter((b) => b.id !== id)), 3000);
      // Several people cheering at once shouldn't stack up into noise.
      const now = Date.now();
      if (soundOn && now - lastSound.current > 1200) {
        lastSound.current = now;
        if (cheer.kind === "ooh") playOoh();
        else playApplause(1.6, 0.8);
      }
    };
    socket.on("room:cheer", onCheer);
    return () => {
      socket.off("room:cheer", onCheer);
    };
  }, [soundOn]);

  return (
    <div className="cheer-overlay" aria-hidden="true">
      {bubbles.map((b) => (
        <div key={b.id} className={`cheer-bubble ${b.team ? `team-${b.team}` : ""}`} style={{ left: `${b.left}%` }}>
          <span className="cheer-text">{LABELS[b.kind]}</span>
          <span className="cheer-name">{b.name}</span>
        </div>
      ))}
    </div>
  );
}
