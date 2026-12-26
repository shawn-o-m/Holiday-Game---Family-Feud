"use client";

// The host's screen: creates a room and shows who has joined.
// During a game it shows the host controls (see HostControls).
import Link from "next/link";
import { useEffect, useState } from "react";
import { HostControls } from "@/components/HostControls";
import { HostMicButton } from "@/components/HostMicButton";
import { HostSelfie } from "@/components/HostSelfie";
import { HostSpeaker } from "@/components/HostSpeaker";
import { PhotoProvider } from "@/components/PlayerPhotos";
import { TeamColumns } from "@/components/TeamColumns";
import type { HostFastView, HostSaid, RoomState } from "@/lib/protocol";
import type { Question } from "@/lib/questions";
import { forgetHost, loadHost, saveHost } from "@/lib/savedHost";
import { getSocket } from "@/lib/socket";

export default function HostPage() {
  return (
    <PhotoProvider>
      <HostScreen />
    </PhotoProvider>
  );
}

function HostScreen() {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [fastView, setFastView] = useState<HostFastView | null>(null);
  const [said, setSaid] = useState<HostSaid | null>(null);

  useEffect(() => {
    const socket = getSocket();

    const createRoom = async () => {
      const result = await socket.emitWithAck("host:create");
      if (!result.ok) return setError(result.error);
      saveHost(result.data);
    };

    // Runs on first connect and after every reconnect (e.g. laptop slept),
    // so the host always gets back into their room.
    const onConnect = async () => {
      setError(null);
      const saved = loadHost();
      if (saved) {
        const result = await socket.emitWithAck("host:resume", saved);
        if (result.ok) return;
        forgetHost(); // room expired: start fresh
      }
      await createRoom();
    };

    socket.on("connect", onConnect);
    socket.on("room:state", setState);
    socket.on("host:question", setQuestion);
    socket.on("host:fast", setFastView);
    socket.on("host:said", setSaid);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("room:state", setState);
      socket.off("host:question", setQuestion);
      socket.off("host:fast", setFastView);
      socket.off("host:said", setSaid);
    };
  }, []);

  const startNewRoom = async () => {
    if (state && state.game.phase !== "lobby" && !window.confirm("End this game and start a new room?")) return;
    forgetHost();
    setState(null);
    const result = await getSocket().emitWithAck("host:create");
    if (!result.ok) return setError(result.error);
    saveHost(result.data);
  };

  if (error) return <main className="screen"><p className="error">{error}</p></main>;
  if (!state) return <main className="screen"><p className="hint">Creating your room…</p></main>;

  return (
    <main className="screen">
      <p className="eyebrow">You&apos;re the host</p>
      <h1 className="room-code-label">
        Room code <span className="room-code">{state.code}</span>
      </h1>

      {state.game.phase === "lobby" ? (
        <>
          <ol className="steps">
        <li>
          Open the board on the TV:{" "}
          <Link href={`/board/${state.code}`} target="_blank">
            open board ↗
          </Link>{" "}
          (<Link href="/tv" target="_blank">how?</Link>)
        </li>
        <li>Everyone scans the QR code on the TV, or goes to this site and taps &quot;Join a game&quot;.</li>
        <li>When both teams are ready, tap Start. {state.auto.mode === "off" && "Keep this screen to yourself: it shows every answer!"}</li>
          </ol>
          <TeamColumns state={state} />
        </>
      ) : (
        <p className="hint">
          Board on the TV:{" "}
          <Link href={`/board/${state.code}`} target="_blank">
            open board ↗
          </Link>
        </p>
      )}
      <TvStatus state={state} />
      <HostSpeaker state={state} />
      <button
        className={`host-speaker ${state.voice ? "on" : ""}`}
        onClick={() => getSocket().emitWithAck("host:action", { type: "setVoice", on: !state.voice })}
        aria-pressed={state.voice}
      >
        {state.voice ? "🗣️ TV announcer reads the questions (tap to turn off)" : "🗣️ Turn on the TV announcer voice"}
      </button>
      {state.game.phase === "lobby" && <HostSelfie key={`selfie-${state.code}`} state={state} />}
      <HostControls state={state} question={question} fastView={fastView} said={said} />

      <button className="button button-secondary small" onClick={startNewRoom}>
        Start a new room
      </button>
      <HostMicButton key={state.code} state={state} />
    </main>
  );
}

/** Tells the host if the TV board isn't open, or is open with its sound off. */
function TvStatus({ state }: { state: RoomState }) {
  const { boards, soundOn } = state.tv;
  if (boards === 0) {
    return state.game.phase === "lobby" ? null : (
      <p className="tv-status warn" role="status">📺 The TV board isn&apos;t open. Open it with the link above.</p>
    );
  }
  if (soundOn === 0) {
    return (
      <p className="tv-status warn" role="status">
        🔇 The TV&apos;s sound is off or paused. Tap the TV screen to turn it on.
      </p>
    );
  }
  return (
    <p className="tv-status good">
      📺 TV is on, with sound 🔊{" "}
      <button className="link-button" onClick={() => getSocket().emit("host:soundCheck")}>
        Test the TV sound
      </button>
    </p>
  );
}
