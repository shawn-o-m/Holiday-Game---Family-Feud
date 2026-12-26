"use client";

// On the phone, after picking a team: an optional selfie for the TV, and a
// "dressing room" to put a hat, mask or costume on it.
import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import { LOOK_IDS, LOOKS, type LookId } from "@/lib/looks";
import { CENTERED, dragCrop, MAX_ZOOM, type Crop } from "@/lib/selfie";
import { drawSelfie, openPhoto, saveSelfie } from "@/lib/takeSelfie";
import { Dressed } from "./LookArt";
import { PlayerPhoto, usePlayerPhoto, type Pictured } from "./PlayerPhotos";

/** A selfie that's still being dressed up. Only on this phone until it's sent. */
export interface SelfieDraft {
  photo: HTMLCanvasElement;
  crop: Crop;
  look: LookId;
}

interface Props {
  player: Pictured;
  /** Sends the selfie (null removes it). Resolves to an error message, or null if it worked. */
  onSend: (photo: string | null, look?: LookId) => Promise<string | null>;
  draft: SelfieDraft | null;
  setDraft: (draft: SelfieDraft | null) => void;
  /** During the game: just a small link, out of the way of the board. */
  compact?: boolean;
  /** Points an arrow at the selfie button, until there's a selfie or a "No thanks". */
  nudge?: boolean;
  /** What the photo is for. */
  title?: string;
  hint?: string;
  /** The look a new selfie starts with. It's also first in the list. */
  firstLook?: LookId;
}

const PLAYER_HINT =
  "Take a selfie, then pick a hat or costume. It pops up when it's your turn, and we delete it when the game ends.";

export function SelfieCard({ player, onSend, draft, setDraft, compact = false, nudge = false, ...props }: Props) {
  const { title = "Want your face on the TV?", hint = PLAYER_HINT, firstLook = "none" } = props;
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = usePlayerPhoto(player);

  /** Runs one step at a time, and shows what went wrong if it fails. */
  const run = async (step: () => Promise<string | null | void>) => {
    setBusy(true);
    setError(null);
    try {
      setError((await step()) ?? null);
    } catch {
      setError("That photo didn't work. Try taking it again.");
    }
    setBusy(false);
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // so picking the same photo again still counts as a change
    const look = draft?.look ?? saved?.look ?? firstLook;
    if (file) run(async () => setDraft({ photo: await openPhoto(file), crop: CENTERED, look }));
  };

  const changeLook = () =>
    run(async () => {
      if (saved) setDraft({ photo: await openPhoto(saved.data), crop: CENTERED, look: saved.look });
    });

  const send = (ready: SelfieDraft) =>
    run(async () => {
      const problem = await onSend(saveSelfie(ready.photo, ready.crop), ready.look);
      if (!problem) setDraft(null);
      return problem;
    });

  // This opens the phone's own camera app, which works on every phone without
  // asking for permission, and already has a retake button.
  const camera = (label: string, className: string) => (
    <label className={`${className} selfie-button ${busy ? "busy" : ""}`}>
      {busy ? "One moment…" : label}
      <input type="file" accept="image/*" capture="user" onChange={onFile} disabled={busy} />
    </label>
  );
  const problem = error && <p className="error" role="alert">{error}</p>;

  if (draft) {
    return (
      <section className="selfie-card" aria-label="Dress up your selfie">
        <DressingRoom draft={draft} onChange={setDraft} firstLook={firstLook} />
        <button className="button selfie-send" onClick={() => send(draft)} disabled={busy}>
          {busy ? "Sending…" : "Put me on the TV"}
        </button>
        <div className="selfie-actions">
          {!busy && camera("Retake", "link-button")}
          <button className="link-button" onClick={() => setDraft(null)} disabled={busy}>
            Cancel
          </button>
        </div>
        {problem}
      </section>
    );
  }

  return (
    <section className={`selfie-card ${compact || skipped ? "compact" : ""}`} aria-label="Your selfie">
      <PlayerPhoto player={player} size={compact ? "small" : "big"} />
      {player.photo !== null ? (
        <div className="selfie-actions">
          <button className="link-button" onClick={changeLook} disabled={busy || !saved}>
            Change look
          </button>
          {camera("Retake", "link-button")}
          <button className="link-button" onClick={() => run(() => onSend(null))} disabled={busy}>
            Remove
          </button>
        </div>
      ) : compact || skipped ? (
        camera("📸 Add a selfie", "link-button")
      ) : (
        <>
          <p className="selfie-title">{title}</p>
          <p className="hint">{hint}</p>
          <div className="selfie-ask">
            {nudge && (
              <p className="selfie-nudge">
                Have some fun while you wait!
                <svg viewBox="0 0 24 28" aria-hidden="true">
                  <path d="M12 2 V24 M3 15 L12 25 L21 15" />
                </svg>
              </p>
            )}
            {camera("📸 Take a selfie", "button")}
            <button className="link-button" onClick={() => setSkipped(true)} disabled={busy}>
              No thanks
            </button>
          </div>
        </>
      )}
      {problem}
    </section>
  );
}

/** Pick a look, then drag and zoom the photo until the face fits it. */
function DressingRoom({
  draft,
  onChange,
  firstLook,
}: {
  draft: SelfieDraft;
  onChange: (draft: SelfieDraft) => void;
  firstLook: LookId;
}) {
  const { photo, crop, look } = draft;
  const canvas = useRef<HTMLCanvasElement>(null);
  const lastTouch = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    if (canvas.current) drawSelfie(canvas.current, photo, crop);
  }, [photo, crop]);

  const onDown = (e: PointerEvent<HTMLElement>) => {
    if (lastTouch.current) return; // ignore a second finger
    e.currentTarget.setPointerCapture(e.pointerId);
    lastTouch.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const last = lastTouch.current;
    if (last?.id !== e.pointerId) return;
    const width = e.currentTarget.clientWidth;
    const [dx, dy] = [(e.clientX - last.x) / width, (e.clientY - last.y) / width];
    lastTouch.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    onChange({ ...draft, crop: dragCrop(photo.width, photo.height, crop, dx, dy) });
  };
  const onUp = (e: PointerEvent<HTMLElement>) => {
    if (lastTouch.current?.id === e.pointerId) lastTouch.current = null;
  };

  return (
    <>
      <p className="selfie-title">{LOOKS[look].title ?? "Pick your look"}</p>
      <span
        className="player-photo big dressing-room"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <Dressed look={look}>
          <canvas ref={canvas} className="player-face" role="img" aria-label="Your selfie" />
        </Dressed>
      </span>
      <p className="hint">Drag your face and zoom until it fits.</p>
      <label className="zoom">
        Zoom
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.02}
          value={crop.zoom}
          onChange={(e) => onChange({ ...draft, crop: { ...crop, zoom: Number(e.target.value) } })}
        />
      </label>
      <div className="look-picker" role="group" aria-label="Looks">
        {[firstLook, ...LOOK_IDS.filter((id) => id !== firstLook)].map((id) => (
          <button
            key={id}
            className={`look-choice ${id === look ? "selected" : ""}`}
            aria-pressed={id === look}
            onClick={() => onChange({ ...draft, look: id })}
          >
            <span className="player-photo">
              <Dressed look={id}>
                <SampleFace />
              </Dressed>
            </span>
            {LOOKS[id].label}
          </button>
        ))}
      </div>
    </>
  );
}

/** A plain smiley, so the picker shows how each look sits on a face. */
function SampleFace() {
  return (
    <svg className="player-face" viewBox="0 0 100 100" aria-hidden="true">
      <rect width="100" height="100" fill="#3a5a8c" />
      <ellipse cx="50" cy="52" rx="28" ry="33" fill="#ffd9a8" />
      <circle cx="38" cy="47" r="4" fill="#222" />
      <circle cx="62" cy="47" r="4" fill="#222" />
      <path d="M38 66 C44 74 56 74 62 66" fill="none" stroke="#222" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}
