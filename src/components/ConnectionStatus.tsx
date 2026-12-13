"use client";

// Shows whether this screen has a live connection to the game server.
// It's our first proof that real-time messaging works end to end.
import { useEffect, useState } from "react";
import { io } from "socket.io-client";

type Status = "connecting" | "connected" | "disconnected";

const LABELS: Record<Status, string> = {
  connecting: "Connecting to game server…",
  connected: "Connected to game server",
  disconnected: "Not connected, retrying…",
};

export function ConnectionStatus() {
  const [status, setStatus] = useState<Status>("connecting");

  useEffect(() => {
    const socket = io();
    socket.on("connect", () => setStatus("connected"));
    socket.on("disconnect", () => setStatus("disconnected"));
    socket.on("connect_error", () => setStatus("disconnected"));
    return () => {
      socket.disconnect();
    };
  }, []);

  return (
    <p className={`status status-${status}`} role="status">
      <span className="status-dot" aria-hidden="true" /> {LABELS[status]}
    </p>
  );
}
