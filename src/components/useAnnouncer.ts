"use client";

// The TV's announcer: reads each new question, calls "Survey says!" during
// the suspense beat, sends the other family into the steal huddle and
// congratulates the winner. The host can switch it off from their screen.
import { useEffect, useRef } from "react";
import { AWARD_REVEAL_MS, AWARD_TITLES } from "@/lib/awards";
import { FIRST_QUESTION_MS } from "@/lib/opening";
import type { RoomState } from "@/lib/protocol";
import type { Beat } from "@/lib/revealBeat";
import { speak, stopSpeaking, voiceLines } from "@/lib/voice";

/** How long the TV's round card covers the board, so the question is read after it. */
const ROUND_CARD_MS = 2400;

export function useAnnouncer(state: RoomState | null, soundOn: boolean, beat: Beat | null) {
  const on = Boolean(state?.voice) && soundOn;
  const lastSeq = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const event = state?.game.lastEvent;

  // Keep the latest state for the delayed lines without re-running the effect.
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });

  useEffect(() => {
    if (!event || !state) return;
    const isNew = lastSeq.current !== null && event.seq !== lastSeq.current;
    lastSeq.current = event.seq;
    if (!isNew || !on) return;
    clearTimeout(timer.current);
    const { game, teams } = state;
    const later = (ms: number, line: () => string | null) => {
      timer.current = setTimeout(() => {
        const text = line();
        if (text) speak(text);
      }, ms);
    };

    if ((event.type === "start" || event.type === "skip") && game.phase === "faceoff" && game.prompt) {
      const wait = event.type === "skip" ? 400 : game.round === 1 ? FIRST_QUESTION_MS : ROUND_CARD_MS;
      // Read it from the latest state, in case the question changed while we waited.
      later(wait, () => {
        const g = latest.current?.game;
        return g?.prompt ? voiceLines.question(g.prompt, g.slots.length, g.suddenDeath) : null;
      });
      return;
    }
    if (beat?.seq === event.seq) {
      speak(voiceLines.surveySays);
      if (event.type === "strike" && game.phase === "steal" && game.controllingTeam) {
        const thieves = teams[game.controllingTeam === "A" ? "B" : "A"].name;
        later(2600, () => voiceLines.steal(thieves));
      }
      return;
    }
    const award = game.awards?.current;
    if (event.type === "trophy" && award) {
      speak(voiceLines.award(AWARD_TITLES[award.kind]));
      later(AWARD_REVEAL_MS + 200, () => `${award.winner}!`);
      return;
    }
    if (event.type === "end") {
      later(1800, () => voiceLines.winner(game.winner ? teams[game.winner].name : null));
    }
  }, [event, on, state, beat]);

  // Quiet when switched off, and when the board closes.
  useEffect(() => {
    if (!on) stopSpeaking();
  }, [on]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      stopSpeaking();
    },
    [],
  );
}
