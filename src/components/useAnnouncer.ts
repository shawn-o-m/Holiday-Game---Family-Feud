"use client";

// The TV's announcer: reads each new question, calls "Survey says!" during
// the suspense beat, sends the other family into the steal huddle and
// congratulates the winner. The host can switch it off from their screen.
import { useEffect, useRef } from "react";
import { AWARD_REVEAL_MS, AWARD_TITLES } from "@/lib/awards";
import { FIRST_QUESTION_MS } from "@/lib/opening";
import { otherTeam } from "@/lib/game";
import type { RoomState } from "@/lib/protocol";
import type { Beat } from "@/lib/revealBeat";
import { fastSeconds } from "@/lib/status";
import { duckMusic } from "@/lib/sound";
import { speak, stopSpeaking, voiceLines } from "@/lib/voice";
import { walkOnLine } from "@/lib/walkOn";

/** How long the TV's round card covers the board, so the question is read after it. */
const ROUND_CARD_MS = 2400;

/** A walk-on tune gets a moment on its own before the name is called. */
const WALK_ON_NAME_MS = 700;
/** The fanfare for a family needs a bit longer. */
const FAMILY_NAME_MS = 1300;
/** About how long calling a name takes. */
const WALK_ON_NAME_SECONDS = 2.4;

/** After "Survey says!", when the answer has been shown. */
const AFTER_BEAT_MS = 2600;

/** With nobody hosting: who's up next, or how the round ended. */
function autoLine({ game, teams, auto }: RoomState): string | null {
  // Someone is already talking into their phone: don't talk over them.
  if (auto.mode !== "on" || auto.listening) return null;
  const { turn, winner } = game.faceoff;
  switch (game.phase) {
    case "faceoff":
      if (winner) return voiceLines.playOrPass(teams[winner].name);
      return turn ? voiceLines.yourTurn(game.faceoffPlayers[turn] ?? teams[turn].name) : null;
    case "play": {
      const player = game.upNext ?? teams[game.controllingTeam!].name;
      return game.strikes === 2 && game.lastEvent.type === "strike" ? voiceLines.twoStrikes(player) : voiceLines.yourTurn(player);
    }
    case "steal":
      return voiceLines.steal(teams[otherTeam(game.controllingTeam!)].name);
    case "roundOver": {
      const r = game.roundResult;
      return r && voiceLines.roundWon(teams[r.team].name, r.points, r.stolen);
    }
    default:
      return null;
  }
}

/** `hostTalking`: the host is on the microphone, so the announcer leaves the talking to them. */
export function useAnnouncer(state: RoomState | null, soundOn: boolean, beat: Beat | null, hostTalking = false) {
  const on = Boolean(state?.voice) && soundOn && !hostTalking;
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
    const auto = state.auto.mode === "on";
    if (beat?.seq === event.seq) {
      const timedOut = auto && state.auto.heard?.seq === event.seq && state.auto.heard.text === null;
      speak(timedOut ? voiceLines.timeUp : voiceLines.surveySays);
      if (auto) {
        later(AFTER_BEAT_MS, () => latest.current && autoLine(latest.current));
        return;
      }
      if (event.type === "strike" && game.phase === "steal" && game.controllingTeam) {
        const thieves = teams[game.controllingTeam === "A" ? "B" : "A"].name;
        later(AFTER_BEAT_MS, () => voiceLines.steal(thieves));
      }
      return;
    }
    const award = game.awards?.current;
    if (event.type === "trophy" && award) {
      speak(voiceLines.award(AWARD_TITLES[award.kind]));
      later(AWARD_REVEAL_MS + 200, () => `${award.winner}!`);
      return;
    }
    if (auto && event.type === "buzz" && game.buzz) {
      speak(voiceLines.buzzed(game.buzz.name));
      return;
    }
    if (auto && (event.type === "control" || event.type === "undo")) {
      later(400, () => latest.current && autoLine(latest.current));
      return;
    }
    const fast = game.fast;
    if (auto && fast) {
      const player = fast.players[fast.turn];
      if (fast.stage === "pickPlayer") speak(voiceLines.fastPlayer(teams[fast.team].name, fast.turn));
      else if (fast.stage === "ready" && player) speak(voiceLines.fastReady(player, fastSeconds(state)));
      else if (fast.stage === "done") later(800, () => voiceLines.fastDone(fast.won, fast.total));
      return;
    }
    if (event.type === "end") {
      later(1800, () => voiceLines.winner(game.winner ? teams[game.winner].name : null));
    }
  }, [event, on, state, beat]);

  // Introduces each family, and calls each player's name as they walk on.
  const walkOnId = state?.walkOn?.id ?? null;
  const nameDelay = state?.walkOn?.introducing ? FAMILY_NAME_MS : WALK_ON_NAME_MS;
  useEffect(() => {
    if (walkOnId === null || !on) return;
    const call = setTimeout(() => {
      const line = latest.current && walkOnLine(latest.current);
      if (!line) return;
      duckMusic(WALK_ON_NAME_SECONDS);
      speak(line);
    }, nameDelay);
    return () => {
      clearTimeout(call);
      stopSpeaking();
    };
  }, [walkOnId, nameDelay, on]);

  // Quiet while a player talks into their phone, so it hears them and not the TV.
  const listening = Boolean(state?.auto.listening);
  useEffect(() => {
    if (!listening) return;
    clearTimeout(timer.current);
    stopSpeaking();
  }, [listening]);

  // Quiet when switched off, and when the board closes.
  useEffect(() => {
    if (on) return;
    clearTimeout(timer.current);
    stopSpeaking();
  }, [on]);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      stopSpeaking();
    },
    [],
  );
}
