"use client";

// The host's 🎤 button. It floats above the other controls, so it's always one
// tap away. While it's on, a bar shows that everyone can hear them.
import { useEffect, useState, useSyncExternalStore } from "react";
import { HostMic, type MicProblem } from "@/lib/hostMic";
import { MIC_VOLUME } from "@/lib/micSignal";
import type { RoomState } from "@/lib/protocol";
import { getSocket } from "@/lib/socket";
import { useWakeLock } from "./TvTools";

const PROBLEMS: Record<MicProblem, string> = {
  blocked: "This browser isn't allowed to use the microphone. Allow it in the browser's settings for this site, then try again.",
  unavailable: "No microphone was found, or another app is using it.",
  noTv: "The TV board isn't open, so there's nowhere to play your voice. Open it, then try again.",
  noConnection:
    "Your phone couldn't reach the TV page. Put both on the same Wi-Fi, and if the TV page asks about devices on your network, choose Allow.",
  stopped: "Your phone switched the microphone off. Tap to turn it back on.",
};

export function HostMicButton({ state }: { state: RoomState }) {
  const [mic] = useState(() => new HostMic(getSocket()));
  const status = useSyncExternalStore(mic.subscribe, mic.getStatus, mic.getStatus);
  useEffect(() => mic.connect(), [mic]);
  const [dismissed, setDismissed] = useState<MicProblem | null>(null);

  if (status.phase === "off") {
    const problem = status.problem !== dismissed ? status.problem : null;
    return (
      <div className="mic-dock">
        {problem && (
          <p className="mic-problem" role="alert">
            {PROBLEMS[problem]}{" "}
            <button className="link-button" onClick={() => setDismissed(problem)}>
              OK
            </button>
          </p>
        )}
        <button
          className="host-mic-button"
          onClick={() => {
            setDismissed(null);
            void mic.start();
          }}
        >
          🎤 Mic
        </button>
      </div>
    );
  }

  const live = status.phase === "live";
  const tvSilent = state.tv.boards > 0 && state.tv.soundOn === 0;
  const message = !live
    ? status.phase === "asking"
      ? "Allow the microphone…"
      : "Connecting to the TV…"
    : tvSilent
      ? "The TV's sound is off. Tap the TV."
      : status.held
        ? "Paused by your phone"
        : state.auto.listening
          ? "Muted while a player answers"
          : status.heard
            ? "On the TV"
            : "Say something!";
  const audible = live && !tvSilent && !status.held && !state.auto.listening;

  return (
    <section className={`mic-dock mic-bar ${audible && status.heard ? "live" : ""}`} aria-label="Microphone">
      <KeepAwake />
      <p className="mic-status" role="status">
        <span className="mic-dot" aria-hidden="true" /> {message}
      </p>
      {audible && (
        <input
          className="mic-volume"
          type="range"
          aria-label="How loud your voice is on the TV"
          min={MIC_VOLUME.min}
          max={MIC_VOLUME.max}
          step={0.5}
          value={status.volume}
          onChange={(e) => mic.setVolume(Number(e.target.value))}
        />
      )}
      <button className="button small" onClick={() => mic.stop()}>
        Turn off
      </button>
      {live && state.game.phase === "lobby" && <p className="mic-tip">The slider is your volume. Squealing? Turn it down, or step away from the TV.</p>}
    </section>
  );
}

/** The microphone stops when a phone locks itself, so keep the screen on while it's in use. */
function KeepAwake() {
  useWakeLock();
  return null;
}
