"use client";

// Shows the page's version, a reload banner if the server has a newer one,
// and a banner while the connection to the game server is down.
import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";
import { PAGE_VERSION } from "@/lib/version";

/** How long a connection problem lasts before we mention it (short blips are normal). */
const PROBLEM_AFTER_MS = 3000;

type Link = "ok" | "waking" | "lost";

export function VersionFooter() {
  const [serverVersion, setServerVersion] = useState<string | null>(null);
  const [link, setLink] = useState<Link>("ok");

  useEffect(() => {
    const socket = getSocket();
    let everConnected = socket.connected;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Only complain if the problem lasts a few seconds.
    const watch = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!socket.connected) setLink(everConnected ? "lost" : "waking");
      }, PROBLEM_AFTER_MS);
    };
    const onConnect = () => {
      everConnected = true;
      clearTimeout(timer);
      setLink("ok");
    };
    socket.on("server:version", setServerVersion);
    socket.on("connect", onConnect);
    socket.on("disconnect", watch);
    if (!socket.connected) watch();
    return () => {
      clearTimeout(timer);
      socket.off("server:version", setServerVersion);
      socket.off("connect", onConnect);
      socket.off("disconnect", watch);
    };
  }, []);

  const outdated = serverVersion !== null && serverVersion !== PAGE_VERSION;

  return (
    <>
      {link !== "ok" && (
        <div className="connection-banner" role="status">
          {link === "waking"
            ? "Waking up the game server… After a quiet spell this can take up to a minute."
            : "Lost the connection to the game. Reconnecting…"}
        </div>
      )}
      {outdated && (
        <div className="update-banner" role="alert">
          A new version of the game is available.
          <button className="button small" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      )}
      <p className="version">v {PAGE_VERSION}</p>
    </>
  );
}
