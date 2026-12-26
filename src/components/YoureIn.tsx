"use client";

// On the phone, right after picking a team: you're done, the rest is for fun.
// Goes away by itself, or with a tap.
import { useEffect, useEffectEvent } from "react";

const SHOWN_MS = 7000;

export function YoureIn({ onDone }: { onDone: () => void }) {
  const done = useEffectEvent(onDone);
  useEffect(() => {
    const timer = setTimeout(() => done(), SHOWN_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="youre-in" role="status">
      <button onClick={onDone}>
        <strong>You&apos;re in! 🎉</strong>
        That&apos;s all you need to play. Everything below is optional.
      </button>
    </div>
  );
}
