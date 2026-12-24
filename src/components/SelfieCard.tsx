"use client";

// On the phone, after picking a team: an optional selfie for the TV.
import { useState, type ChangeEvent } from "react";
import type { PublicPlayer } from "@/lib/protocol";
import { makeSelfie } from "@/lib/takeSelfie";
import { PlayerPhoto } from "./PlayerPhotos";

interface Props {
  player: PublicPlayer;
  /** Sends the selfie (null removes it). Resolves to an error message, or null if it worked. */
  onSend: (photo: string | null) => Promise<string | null>;
  /** During the game: just a small link, out of the way of the board. */
  compact?: boolean;
}

export function SelfieCard({ player, onSend, compact = false }: Props) {
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasPhoto = player.photo !== null;

  const send = async (makePhoto: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      setError(await onSend(await makePhoto()));
    } catch {
      setError("That photo didn't work. Try taking it again.");
    }
    setBusy(false);
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so picking the same photo again still counts as a change
    if (file) send(() => makeSelfie(file));
  };

  // This opens the phone's own camera app, which works on every phone without
  // asking for permission, and already has a retake button.
  const camera = (label: string, className: string) => (
    <label className={`${className} selfie-button ${busy ? "busy" : ""}`}>
      {busy ? "Sending…" : label}
      <input type="file" accept="image/*" capture="user" onChange={onFile} disabled={busy} />
    </label>
  );

  return (
    <section className={`selfie-card ${compact || skipped ? "compact" : ""}`} aria-label="Your selfie">
      <PlayerPhoto player={player} size={compact ? "small" : "big"} />
      {hasPhoto ? (
        <div className="selfie-actions">
          {camera("Retake", "link-button")}
          <button className="link-button" onClick={() => send(async () => null)} disabled={busy}>
            Remove
          </button>
        </div>
      ) : compact || skipped ? (
        camera("📸 Add a selfie", "link-button")
      ) : (
        <>
          <p className="selfie-title">Want your face on the TV?</p>
          <p className="hint">It pops up when it&apos;s your turn. We delete it when the game ends.</p>
          <div className="selfie-actions">
            {camera("📸 Take a selfie", "button small")}
            <button className="link-button" onClick={() => setSkipped(true)} disabled={busy}>
              No thanks
            </button>
          </div>
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
