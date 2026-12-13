"use client";

// Shows the page's version, and a reload banner if the server has a newer one.
import { useEffect, useState } from "react";
import { getSocket } from "@/lib/socket";
import { PAGE_VERSION } from "@/lib/version";

export function VersionFooter() {
  const [serverVersion, setServerVersion] = useState<string | null>(null);

  useEffect(() => {
    const socket = getSocket();
    socket.on("server:version", setServerVersion);
    return () => {
      socket.off("server:version", setServerVersion);
    };
  }, []);

  const outdated = serverVersion !== null && serverVersion !== PAGE_VERSION;

  return (
    <>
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
