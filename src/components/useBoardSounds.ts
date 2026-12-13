"use client";

// Plays the right sound when something happens in the game, and the theme
// music while waiting in the lobby. Used by the TV board.
import { useEffect, useRef } from "react";
import type { RoomState } from "@/lib/protocol";
import {
  playBuzzIn,
  playDing,
  playFanfare,
  playGameOver,
  playRoundStart,
  playStrike,
  playTheme,
  stopTheme,
} from "@/lib/sound";

export function useBoardSounds(state: RoomState | null, soundOn: boolean) {
  const lastSeq = useRef<number | null>(null);
  const event = state?.game.lastEvent;
  const phase = state?.game.phase;
  const hasBuzz = Boolean(state?.game.buzz);

  // Sound effects: one per new game event.
  useEffect(() => {
    if (!event) return;
    const isNew = lastSeq.current !== null && event.seq !== lastSeq.current;
    lastSeq.current = event.seq;
    // Skip the event that was already on screen when the board loaded.
    if (!isNew || !soundOn) return;
    switch (event.type) {
      case "reveal":
        return playDing();
      case "strike":
        return playStrike();
      case "buzz":
        if (hasBuzz) playBuzzIn(); // (clearing the buzzers is silent)
        return;
      case "award":
        return playFanfare();
      case "end":
        return playGameOver();
      case "start":
        if (phase === "faceoff") playRoundStart();
        return;
    }
  }, [event, phase, hasBuzz, soundOn]);

  // Theme music: plays in the lobby, stops once the game starts.
  useEffect(() => {
    if (soundOn && phase === "lobby") playTheme();
    else stopTheme();
  }, [soundOn, phase]);

  // Stop the music if the board is closed.
  useEffect(() => stopTheme, []);
}
