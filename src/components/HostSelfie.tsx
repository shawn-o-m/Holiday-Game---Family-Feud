"use client";

// In the lobby, on the host's screen: an optional selfie. With one, the host's
// character is on the TV during the welcome and introduces each family.
import { useState } from "react";
import type { LookId } from "@/lib/looks";
import type { RoomState } from "@/lib/protocol";
import { loadHost } from "@/lib/savedHost";
import { getSocket } from "@/lib/socket";
import { SelfieCard, type SelfieDraft } from "./SelfieCard";

const FAILED = "Couldn't send your photo. Check your connection and try again.";

export function HostSelfie({ state }: { state: RoomState }) {
  const [draft, setDraft] = useState<SelfieDraft | null>(null);

  const send = async (photo: string | null, look?: LookId): Promise<string | null> => {
    const host = loadHost();
    if (!host) return FAILED;
    // The connection often drops while the camera is open, so try twice.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await getSocket().timeout(8000).emitWithAck("host:setPhoto", { ...host, photo, look });
        return result.ok ? null : result.error;
      } catch {
        // Timed out or lost the connection.
      }
    }
    return FAILED;
  };

  return (
    <SelfieCard
      player={state.host}
      onSend={send}
      draft={draft}
      setDraft={setDraft}
      // Small once it has done its job, so "Start the game" stays easy to reach.
      compact={state.host.photo !== null || state.welcomePlayedMs !== null || state.walkOn !== null}
      firstLook="showhost"
      title="Be the star of the opening?"
      hint="Take a selfie and dress up as the show host. Your character welcomes everyone on the TV and introduces each team. We delete it when the game ends."
    />
  );
}
