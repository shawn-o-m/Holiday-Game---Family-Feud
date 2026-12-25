"use client";

// Answering on a player's phone: say it (or type it). With a person hosting it's
// an optional extra. With nobody hosting, players also choose play or pass here. The server decides whether the answer is on the board.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { canListen, listen, type ListenProblem } from "@/lib/listen";
import type { PlayerChoice, RoomState } from "@/lib/protocol";
import { getSocket } from "@/lib/socket";
import { enableSound } from "@/lib/sound";
import { fastSeconds } from "@/lib/status";
import { useCountdown } from "./useCountdown";

/** How long "I heard…" stays up before it's sent, so a mishearing can be fixed. */
const CHECK_MS = 2500;

const PROBLEMS: Record<ListenProblem, string> = {
  blocked: "This phone won't let the game listen. Type your answer instead.",
  silent: "I didn't catch that. Tap to try again, or type it.",
};

const ALREADY_SAID = "Player 1 already said that. Say another one!";

type Step = { kind: "idle" } | { kind: "listening"; words: string | null } | { kind: "check"; guesses: string[] } | { kind: "sent" } | { kind: "host" };

/**
 * `turn` is the event number this turn started with. Give the pad a new `key`
 * for each turn, so nothing is left over from the last one.
 */
export function AnswerPad({ state, playerId, turn }: { state: RoomState; playerId: string; turn: number }) {
  const { game, auto } = state;
  const fast = game.phase === "fastRound";
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [note, setNote] = useState(() => (game.lastEvent.type === "fastDuplicate" ? ALREADY_SAID : null));
  const [typed, setTyped] = useState("");
  const [micWorks, setMicWorks] = useState(canListen);
  const seconds = useCountdown(auto.answerBy);
  const stopListening = useRef<() => void>(undefined);
  useEffect(() => () => stopListening.current?.(), []);

  const talking = (on: boolean) => getSocket().emit("player:listening", { turn, on });

  const send = async (heard: string[]) => {
    setStep({ kind: "sent" });
    const result = await getSocket().emitWithAck("player:answer", { turn, heard });
    if (result.ok && result.data === "judged") return; // the board moves on, and so does this phone
    if (result.ok && result.data === "host") return setStep({ kind: "host" });
    setStep({ kind: "idle" });
    setTyped("");
    if (!result.ok) setNote(result.error);
    else if (result.data === "closer") setNote("You're close! Say it another way.");
    else setNote(fast ? ALREADY_SAID : `"${heard[0]}" is already on the board. Say another one!`);
  };
  // The countdown below sends whatever was heard, using the latest `send`.
  const latestSend = useRef(send);
  useEffect(() => {
    latestSend.current = send;
  });
  const checking = step.kind === "check" ? step.guesses : null;
  useEffect(() => {
    if (!checking) return;
    const timer = setTimeout(() => void latestSend.current(checking), CHECK_MS);
    return () => clearTimeout(timer);
  }, [checking]);

  const startListening = () => {
    setNote(null);
    setStep({ kind: "listening", words: null });
    talking(true);
    stopListening.current = listen({
      onWords: (words) => setStep({ kind: "listening", words }),
      onHeard: (guesses) => {
        // In the Fast Round every second counts, so it goes straight in.
        if (fast) void send(guesses);
        else setStep({ kind: "check", guesses });
      },
      onProblem: (problem) => {
        if (problem === "blocked") setMicWorks(false);
        setNote(PROBLEMS[problem]);
        setStep({ kind: "idle" });
        talking(false);
      },
    });
  };

  const sendTyped = (e: FormEvent) => {
    e.preventDefault();
    if (typed.trim()) void send([typed.trim()]);
  };

  if (!auto.speakerIds.includes(playerId)) return null;
  const captain = game.phase === "steal";

  return (
    <section className="answer-pad" aria-live="polite">
      {fast && <h2 className="prompt small">{game.fast!.prompt}</h2>}
      {auto.mode !== "off" && (
        <p className="your-turn">{captain ? "Talk it over, then give your family's answer!" : "You're up! What's your answer?"}</p>
      )}

      {step.kind === "idle" && (
        <>
          {seconds !== null && <p className="answer-clock">{seconds === 0 ? "Time!" : `${seconds} seconds left`}</p>}
          {micWorks && (
            <button className="button mic-button" onClick={startListening}>
              🎤 Tap and say it
            </button>
          )}
          {note && <p className="answer-note">{note}</p>}
          <form className="answer-type" onSubmit={sendTyped}>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onFocus={() => talking(true)}
              placeholder={micWorks ? "or type it here" : "Type your answer"}
              aria-label="Type your answer"
              maxLength={60}
              autoComplete="off"
              enterKeyHint="send"
            />
            <button className="button button-secondary" type="submit" disabled={!typed.trim()}>
              Send
            </button>
          </form>
          {fast && game.fast!.answered < 4 && (
            <button className="button button-secondary" onClick={() => send(["pass"])}>
              Pass
            </button>
          )}
        </>
      )}

      {step.kind === "listening" && (
        <p className="answer-heard listening">
          {step.words ? <>&ldquo;{step.words}&rdquo;</> : "🎤 Listening… say your answer"}
        </p>
      )}

      {step.kind === "check" && (
        <>
          <p className="answer-heard">
            I heard: <strong>&ldquo;{step.guesses[0]}&rdquo;</strong>
          </p>
          <div className="answer-check">
            <button className="button" onClick={() => send(step.guesses)}>
              Lock it in
            </button>
            <button
              className="button button-secondary"
              onClick={() => {
                setStep({ kind: "idle" });
                setNote("Sorry! Tap to say it again, or type it.");
              }}
            >
              That&apos;s not what I said
            </button>
          </div>
        </>
      )}

      {step.kind === "host" && (
        <>
          <p className="answer-heard">📱 Sent! The host is deciding…</p>
          <button className="button button-secondary" onClick={() => setStep({ kind: "idle" })}>
            Say something else
          </button>
        </>
      )}

      {step.kind === "sent" && <p className="answer-heard">Survey says…</p>}
    </section>
  );
}

/** Play or pass, and stepping up for the Fast Round: whatever the host used to ask out loud. */
export function ChoicePad({ state, playerId }: { state: RoomState; playerId: string }) {
  const { deciding } = state.auto;
  const [error, setError] = useState<string | null>(null);
  if (!deciding?.playerIds.includes(playerId)) return null;
  const choose = async (choice: PlayerChoice) => {
    const result = await getSocket().emitWithAck("player:choose", { turn: state.game.lastEvent.seq, choice });
    setError(result.ok ? null : result.error);
  };
  return (
    <section className="answer-pad" aria-live="polite">
      {deciding.kind === "playOrPass" && (
        <>
          <p className="your-turn">You won the face-off! Play this question, or pass it?</p>
          <div className="answer-check">
            <button className="button" onClick={() => choose("play")}>
              We&apos;ll play
            </button>
            <button className="button button-secondary" onClick={() => choose("pass")}>
              Pass it
            </button>
          </div>
        </>
      )}
      {deciding.kind === "fastPlayer" && (
        <>
          <p className="your-turn">
            {state.game.fast?.turn === 0 ? "Who goes first in the Fast Round?" : "Who's player 2? (No peeking at the TV!)"}
          </p>
          <button className="button" onClick={() => choose("fastPlayer")}>
            I&apos;ll do it!
          </button>
        </>
      )}
      {deciding.kind === "fastStart" && (
        <>
          <p className="your-turn">Five questions, {fastSeconds(state)} seconds. The questions show up here.</p>
          <button className="button" onClick={() => choose("fastStart")}>
            ▶ Start my clock
          </button>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </section>
  );
}

/** In the lobby: try the microphone, so the "allow" pop-ups don't come up in the middle of a turn. */
export function MicTest({ optional }: { optional: boolean }) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef<() => void>(undefined);
  useEffect(() => () => stop.current?.(), []);

  const test = () => {
    enableSound(); // like a buzz does, so this tries the microphone the way it's used in the game
    setBusy(true);
    setStatus("Say something…");
    stop.current = listen({
      onWords: (words) => setStatus(`“${words}”`),
      onHeard: ([words]) => {
        setBusy(false);
        setStatus(`✓ I heard “${words}”. Try it twice to be sure.`);
      },
      onProblem: (problem) => {
        setBusy(false);
        setStatus(
          problem === "blocked"
            ? "This phone won't let the game listen. That's fine: you can type your answers."
            : "I didn't hear anything. Try again, or just type your answers in the game.",
        );
      },
    });
  };

  return (
    <section className="mic-test">
      <p>
        {optional ? (
          <>
            <strong>Loud room?</strong> On your turn you can also say your answer into this phone. It&apos;s up to you.
          </>
        ) : (
          <>
            <strong>No host today!</strong> When it&apos;s your turn, tap the microphone on this phone and say your answer.
          </>
        )}
      </p>
      {canListen() ? (
        <button className="button button-secondary" onClick={test} disabled={busy}>
          🎤 Test my microphone
        </button>
      ) : (
        <p className="hint">This browser can&apos;t listen, so you&apos;ll type your answers instead.</p>
      )}
      {status && <p className="answer-note">{status}</p>}
      <p className="hint">
        The microphone is only on after you tap it. Your browser turns your voice into words, and may use Apple&apos;s or
        Google&apos;s service to do it. The game only gets the words.
      </p>
    </section>
  );
}
