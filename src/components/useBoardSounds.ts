"use client";

// Plays the right sound when something happens in the game, and the music:
// the theme in the lobby, the host's welcome when the show starts,
// each player's walk-on tune, the intro at round 1, the clock in the Fast Round
// and the victory song at the end. Used by the TV board.
import { useEffect, useRef } from "react";
import { AWARD_REVEAL_MS } from "@/lib/awards";
import type { RoomState } from "@/lib/protocol";
import { BEAT_MS, type Beat } from "@/lib/revealBeat";
import { musicFor } from "@/lib/showMusic";
import {
  currentMusic,
  duckMusic,
  loadHostIntro,
  playBuzzIn,
  playDing,
  playDuplicate,
  playFanfare,
  playGameOver,
  playHostIntro,
  playMusic,
  playOoh,
  playRoundStart,
  playStrike,
  playTopAnswer,
  playWalkOn,
  stopMusic,
} from "@/lib/sound";

/** How long the game-over fanfare plays before the victory song starts. */
const WINNER_MUSIC_DELAY_MS = 3500;
/** Later than this, a walk-on tune would run into the next one. */
const WALK_ON_LATE_MS = 800;

export function useBoardSounds(state: RoomState | null, soundOn: boolean, beat: Beat | null = null, onWelcome?: (playing: boolean) => void) {
  const lastSeq = useRef<number | null>(null);
  const delayed = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const event = state?.game.lastEvent;
  const phase = state?.game.phase;
  const round = state?.game.round;
  const hasBuzz = Boolean(state?.game.buzz);

  // Music. Declared before the sound effects so that, when the game starts,
  // the lobby theme stops first and then the intro can begin.
  const choice = state ? musicFor(state.game, state.walkOn ? "walkOn" : state.welcomePlayedMs !== null ? "welcome" : null) : null;
  const musicKind = choice?.kind ?? null;
  // When the welcome started, on this device's own clock.
  const playedMs = state?.welcomePlayedMs ?? null;
  const welcomeStart = useRef(0);
  useEffect(() => {
    if (playedMs !== null) welcomeStart.current = performance.now() - playedMs;
  }, [playedMs]);
  const reportWelcome = useRef(onWelcome);
  useEffect(() => {
    reportWelcome.current = onWelcome;
  });
  // Download the welcome while people are joining, so it starts on time.
  useEffect(() => {
    if (soundOn && phase === "lobby") void loadHostIntro().catch(() => {});
  }, [soundOn, phase]);
  const clockEnd = choice?.kind === "clock" ? choice.endsAt : null;
  useEffect(() => {
    if (!soundOn || !musicKind) {
      // The intro is left alone: it stops by itself once round 1 is under way.
      if (!soundOn || currentMusic() !== "intro") stopMusic();
      return;
    }
    if (musicKind === "winner") {
      stopMusic();
      const timer = setTimeout(() => playMusic("winner"), WINNER_MUSIC_DELAY_MS);
      return () => clearTimeout(timer);
    }
    if (musicKind === "hostIntro") {
      void playHostIntro(performance.now() - welcomeStart.current).then((playing) => {
        if (playing !== null) reportWelcome.current?.(playing);
      });
      return;
    }
    if (musicKind === "walkOn") return; // see below
    playMusic(musicKind, clockEnd ? { endsAt: clockEnd } : {});
  }, [musicKind, clockEnd, soundOn]);

  // Each player's walk-on tune, once, and a fanfare when the host introduces a family.
  const walkOn = state?.walkOn ?? null;
  const walkOnId = walkOn?.id ?? null;
  const latestWalkOn = useRef(walkOn);
  useEffect(() => {
    latestWalkOn.current = walkOn;
  });
  useEffect(() => {
    const now = latestWalkOn.current;
    if (!soundOn || walkOnId === null || !now) return;
    // A TV that was reloaded halfway through waits for the next player.
    if (now.playedMs > WALK_ON_LATE_MS) return stopMusic();
    if (now.introducing) {
      stopMusic();
      return playFanfare();
    }
    playWalkOn(now.entrance, now.ms / 1000);
  }, [walkOnId, soundOn]);

  // Sound effects: one per new game event.
  useEffect(() => {
    if (!event) return;
    const isNew = lastSeq.current !== null && event.seq !== lastSeq.current;
    lastSeq.current = event.seq;
    // A newer event (e.g. Undo) cancels a sound still waiting on its beat.
    if (isNew) clearTimeout(delayed.current);
    // Skip the event that was already on screen when the board loaded.
    if (!isNew || !soundOn) return;
    const top = event.type === "reveal" && event.index === 0;
    // During a "survey says…" beat, the sound waits for the reveal.
    if (beat?.seq === event.seq) {
      const { kind } = beat;
      const won = event.type === "award";
      const isTop = kind === "reveal" && beat.index === 0;
      const lostControl = kind === "strike" && phase === "steal";
      delayed.current = setTimeout(() => {
        if (kind === "strike") {
          playStrike();
          if (lostControl) delayed.current = setTimeout(playOoh, 700);
          return;
        }
        if (isTop) playTopAnswer();
        else playDing();
        if (won) delayed.current = setTimeout(playFanfare, 500);
      }, BEAT_MS);
      return;
    }
    switch (event.type) {
      case "reveal":
        // After the round, the leftover answers just ding (no applause).
        if (phase === "roundOver") return playDing(false);
        return top ? playTopAnswer() : playDing();
      case "strike":
        return playStrike();
      case "buzz":
        if (hasBuzz) playBuzzIn(); // (clearing the buzzers is silent)
        return;
      case "award":
        return playFanfare();
      case "end":
        return playGameOver();
      case "trophy":
        // The TV names the award first; the fanfare is for the winner.
        duckMusic(AWARD_REVEAL_MS / 1000 + 3);
        delayed.current = setTimeout(playFanfare, AWARD_REVEAL_MS);
        return;
      case "start":
        if (phase !== "faceoff") return;
        // Round 1 opens with the theme; later rounds get a short sting.
        if (round === 1) playMusic("intro");
        else playRoundStart();
        return;
      case "skip":
      case "fastStart":
        return playRoundStart();
      case "fastReveal":
      case "fastEnd":
        return playDing(false);
      case "fastDuplicate":
        return playDuplicate();
      case "fastWin":
        playTopAnswer();
        delayed.current = setTimeout(playGameOver, 600);
        return;
    }
  }, [event, phase, round, hasBuzz, soundOn, beat]);

  // A buzzer when a clock runs out: the face-off answer clock, the steal huddle or the Fast Round clock.
  // The automatic host gives a strike when time is up, which makes its own sound.
  const autoHost = state !== null && state.auto.mode !== "off";
  const clockEndsAt =
    autoHost && state.game.phase !== "fastRound"
      ? null
      : state?.game.phase === "faceoff"
      ? state.game.faceoff.clockEndsAt
      : state?.game.phase === "steal"
        ? state.game.stealEndsAt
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

  // Stop the music if the board is closed.
  useEffect(
    () => () => {
      stopMusic();
      clearTimeout(delayed.current);
    },
    [],
  );
}
