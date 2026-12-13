"use client";

// Plays the right sound when something happens in the game, and the theme
// music while waiting in the lobby. Used by the TV board.
import { useEffect, useRef } from "react";
import type { RoomState } from "@/lib/protocol";
import { BEAT_MS, type Beat } from "@/lib/revealBeat";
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

export function useBoardSounds(state: RoomState | null, soundOn: boolean, beat: Beat | null = null) {
  const lastSeq = useRef<number | null>(null);
  const delayed = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const event = state?.game.lastEvent;
  const phase = state?.game.phase;
  const hasBuzz = Boolean(state?.game.buzz);

  // Sound effects: one per new game event.
  useEffect(() => {
    if (!event) return;
    const isNew = lastSeq.current !== null && event.seq !== lastSeq.current;
    lastSeq.current = event.seq;
    // A newer event (e.g. Undo) cancels a sound still waiting on its beat.
    if (isNew) clearTimeout(delayed.current);
    // Skip the event that was already on screen when the board loaded.
    if (!isNew || !soundOn) return;
    // During a "survey says…" beat, the sound waits for the reveal.
    if (beat?.seq === event.seq) {
      const { kind } = beat;
      const won = event.type === "award";
      delayed.current = setTimeout(() => {
        if (kind === "strike") return playStrike();
        playDing();
        if (won) delayed.current = setTimeout(playFanfare, 500);
      }, BEAT_MS);
      return;
    }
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
      case "fastStart":
      case "fastClock":
        return playRoundStart();
      case "fastReveal":
      case "fastEnd":
        return playDing();
      case "fastDuplicate":
        return playStrike();
      case "fastWin":
        playDing();
        setTimeout(playFanfare, 500);
        return;
    }
  }, [event, phase, hasBuzz, soundOn, beat]);

  // A buzzer when a clock runs out: the face-off answer clock or the Fast Round clock.
  const clockEndsAt =
    state?.game.phase === "faceoff"
      ? state.game.faceoff.clockEndsAt
      : state?.game.fast?.stage === "answering"
        ? state.game.fast.clockEndsAt
        : null;
  useEffect(() => {
    if (!soundOn || clockEndsAt === null) return;
    const wait = clockEndsAt - Date.now();
    if (wait < 0) return;
    const timer = setTimeout(playStrike, wait);
    return () => clearTimeout(timer);
  }, [clockEndsAt, soundOn]);

  // Theme music: plays in the lobby, stops once the game starts.
  useEffect(() => {
    if (soundOn && phase === "lobby") playTheme();
    else stopTheme();
  }, [soundOn, phase]);

  // Stop the music if the board is closed.
  useEffect(
    () => () => {
      stopTheme();
      clearTimeout(delayed.current);
    },
    [],
  );
}
