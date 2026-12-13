"use client";

// The host's screen: creates a room and shows who has joined.
// Gameplay controls (reveal, strike...) arrive in Milestone 5.
import Link from "next/link";
import { useEffect, useState } from "react";
import { TeamColumns } from "@/components/TeamColumns";
import type { RoomState } from "@/lib/protocol";
import { getSocket } from "@/lib/socket";

const STORAGE_KEY = "hfo-host";

interface SavedHost {
  code: string;
  hostToken: string;
}

export default function HostPage() {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const socket = getSocket();

    const createRoom = async () => {
      const result = await socket.emitWithAck("host:create");
      if (!result.ok) return setError(result.error);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(result.data));
    };

    // Runs on first connect and after every reconnect (e.g. laptop slept),
    // so the host always gets back into their room.
    const onConnect = async () => {
      setError(null);
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const { code, hostToken } = JSON.parse(saved) as SavedHost;
        const result = await socket.emitWithAck("host:resume", { code, hostToken });
        if (result.ok) return;
        sessionStorage.removeItem(STORAGE_KEY); // room expired: start fresh
      }
      await createRoom();
    };

    socket.on("connect", onConnect);
    socket.on("room:state", setState);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("room:state", setState);
    };
  }, []);

  const startNewRoom = async () => {
    sessionStorage.removeItem(STORAGE_KEY);
    setState(null);
    const result = await getSocket().emitWithAck("host:create");
    if (!result.ok) return setError(result.error);
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(result.data));
  };

  if (error) return <main className="screen"><p className="error">{error}</p></main>;
  if (!state) return <main className="screen"><p className="hint">Creating your room…</p></main>;

  return (
    <main className="screen">
      <p className="eyebrow">You&apos;re the host</p>
      <h1 className="room-code-label">
        Room code <span className="room-code">{state.code}</span>
      </h1>

      <ol className="steps">
        <li>
          Open the board on the TV:{" "}
          <Link href={`/board/${state.code}`} target="_blank">
            open board ↗
          </Link>
        </li>
        <li>Everyone scans the QR code on the TV, or goes to this site and taps &quot;Join a game&quot;.</li>
        <li>Gameplay arrives in the next update. For now, watch the teams fill up!</li>
      </ol>

      <TeamColumns state={state} />

      <button className="button button-secondary small" onClick={startNewRoom}>
        Start a new room
      </button>
    </main>
  );
}
