"use client";

// The host's control panel. Built to be run one-handed from a phone while
// talking to the family: a "next step" panel says what to do, the answers
// are big tap targets, and Undo / Strike sit in a bar at the bottom.
// On a laptop, keyboard shortcuts do the same: 1-8 reveal, X strike,
// Z undo, Enter does the highlighted next step.
import { useCallback, useEffect, useRef, useState } from "react";
import { hostLine } from "@/lib/hostScript";
import { hostGuide } from "@/lib/hostGuide";
import { FACEOFF_SECONDS_CHOICES, type Phase } from "@/lib/game";
import type { HostAction, HostFastView, HostSaid, RoomState, TeamId } from "@/lib/protocol";
import { TEAM_IDS } from "@/lib/protocol";
import type { Question } from "@/lib/questions";
import { getSocket } from "@/lib/socket";
import Link from "next/link";
import { FAMILY_MODES, type FamilyMode } from "@/lib/familyQuestions";
import { useFamilyQuestions } from "@/lib/familyStore";
import { FastRoundHost } from "./FastRoundHost";
import { Scoreboard } from "./GameBoard";
import { AutoHostPanel, AutoHostSwitch, PhoneAnswersSwitch, SaidCard } from "./AutoHostPanel";
import { WalkOnSettings } from "./WalkOnSettings";
import { useSoundEnabled } from "./SoundButton";
import { FaceoffClock } from "./ShowMoments";

const STEPS: { phase: Phase[]; label: string }[] = [
  { phase: ["lobby"], label: "Lobby" },
  { phase: ["faceoff"], label: "Face-off" },
  { phase: ["play"], label: "Play" },
  { phase: ["steal"], label: "Steal" },
  { phase: ["roundOver", "gameOver"], label: "Round over" },
  { phase: ["fastRound"], label: "Fast Round" },
];

interface Toast {
  id: number;
  text: string;
  bad?: boolean;
}

export function HostControls({
  state,
  question,
  fastView = null,
  said = null,
}: {
  state: RoomState;
  question: Question | null;
  fastView?: HostFastView | null;
  said?: HostSaid | null;
}) {
  const { game } = state;
  const guide = hostGuide(state, useSoundEnabled());
  const line = hostLine(state);
  const [toast, setToast] = useState<Toast | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const toastId = useRef(0);

  const showToast = useCallback((text: string, bad = false) => {
    const id = ++toastId.current;
    setToast({ id, text, bad });
    setTimeout(() => setToast((t) => (t?.id === id ? null : t)), 2500);
  }, []);

  const send = useCallback(
    async (action: HostAction, done?: string) => {
      const result = await getSocket().emitWithAck("host:action", action);
      if (!result.ok) showToast(result.error, true);
      else if (done) showToast(done);
      return result.ok;
    },
    [showToast],
  );

  const reveal = useCallback(
    (index: number) => {
      // In the Fast Round, number keys record the player's answer instead.
      if (game.phase === "fastRound" && game.fast?.stage === "answering") {
        send({ type: "fastAnswer", index });
        return;
      }
      const answer = question?.answers[index];
      if (!answer || !guide.answersActive || game.slots[index] !== null) return;
      send({ type: "reveal", index }, `Revealed "${answer.text}"`);
    },
    [question, guide.answersActive, game.slots, game.phase, game.fast?.stage, send],
  );
  const strike = useCallback(() => {
    if (guide.strikeActive) send({ type: "strike" }, "✕ Strike!");
  }, [guide.strikeActive, send]);
  const undo = useCallback(() => send({ type: "undo" }, "Undone"), [send]);
  const primary = guide.actions.find((a) => a.primary);

  // Once the game hosts itself, this screen only has a few buttons.
  const autoHost = state.auto.mode !== "off" && game.phase !== "lobby";

  // Keyboard shortcuts for hosting from a laptop.
  useEffect(() => {
    if (autoHost) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();
      if (/^[1-8]$/.test(key)) reveal(Number(key) - 1);
      else if (key === "x") strike();
      else if (key === "z") undo();
      else if (key === "enter" && primary && !(e.target instanceof HTMLButtonElement)) send(primary.action);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reveal, strike, undo, primary, send, autoHost]);

  const inRound = game.phase === "faceoff" || game.phase === "play" || game.phase === "steal";
  const strikeLabel = game.phase === "steal" ? "✕ Steal failed" : game.phase === "faceoff" ? "✕ Wrong" : "✕ Strike";

  if (autoHost) {
    return (
      <div className="host-controls">
        <Scoreboard state={state} />
        <AutoHostPanel state={state} send={send} />
        {toast && (
          <p key={toast.id} className={`toast ${toast.bad ? "toast-bad" : ""}`} role="status">
            {toast.text}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="host-controls">
      <ol className="phase-stepper" aria-label="Game progress">
        {STEPS.map((step) => (
          <li key={step.label} className={step.phase.includes(game.phase) ? "current" : ""}>
            {step.label}
          </li>
        ))}
      </ol>

      {game.phase !== "lobby" && game.phase !== "fastRound" && <Scoreboard state={state} />}

      <section className="next-step" aria-live="polite">
        <p className="next-step-label">
          {guide.step}
          {game.phase !== "lobby" && game.phase !== "gameOver" && game.phase !== "fastRound" && (
            <span>
              {" "}
              · Round {game.round} · points x{game.multiplier}
            </span>
          )}
        </p>
        <p className="next-step-text">
          {guide.instruction} {game.phase === "faceoff" && <FaceoffClock endsAt={game.faceoff.clockEndsAt} />}
        </p>
        {line && (
          <p className="host-line">
            <span className="host-line-label">🎤 Say</span> &ldquo;{line}&rdquo;
          </p>
        )}
        {guide.actions.length > 0 && (
          <div className="next-step-actions">
            {guide.actions.map((a) => (
              <button
                key={a.label}
                className={`button ${a.primary ? "" : "button-secondary"} ${a.team ? `team-button team-${a.team}` : ""}`}
                onClick={() => send(a.action)}
              >
                {a.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {game.phase === "lobby" && (
        <>
          <PhoneAnswersSwitch state={state} send={send} />
          <AutoHostSwitch state={state} send={send} />
          <WalkOnSettings state={state} send={send} />
        </>
      )}
      {game.phase === "lobby" && <TeamNames state={state} send={send} />}
      {game.phase === "lobby" && <FamilyPicker state={state} send={send} />}

      {game.phase === "fastRound" && <FastRoundHost state={state} view={fastView} send={send} />}

      {question && game.phase !== "lobby" && game.phase !== "gameOver" && game.phase !== "fastRound" && (
        <>
          <h2 className="prompt small">{question.prompt}</h2>
          <SaidCard state={state} said={said} question={question} send={send} />
          <ol className="host-answers">
            {question.answers.map((answer, i) => {
              const shown = game.slots[i] !== null;
              return (
                <li key={i}>
                  <button
                    className={`host-answer ${shown ? "shown" : ""}`}
                    disabled={!guide.answersActive || shown}
                    onClick={() => reveal(i)}
                  >
                    <span className="host-answer-rank">{i + 1}</span>
                    <span className="host-answer-text">{answer.text}</span>
                    <span className="host-answer-points">{answer.points}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="hint shortcuts">Keyboard: 1-8 reveal · X strike · Z undo · Enter next step</p>
        </>
      )}

      {moreOpen && <MoreMenu state={state} inRound={inRound} send={send} close={() => setMoreOpen(false)} />}

      {game.phase !== "lobby" && (
        <div className="host-bar">
          <button className="button button-secondary" onClick={undo}>
            ↶ Undo
          </button>
          <button className="button strike-button" onClick={strike} disabled={!guide.strikeActive}>
            {strikeLabel}
          </button>
          <button
            className="button button-secondary"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
          >
            {moreOpen ? "Close" : "More…"}
          </button>
        </div>
      )}

      {toast && (
        <p key={toast.id} className={`toast ${toast.bad ? "toast-bad" : ""}`} role="status">
          {toast.text}
        </p>
      )}
    </div>
  );
}

type Send = (action: HostAction, done?: string) => Promise<boolean>;

/** Lobby: let the host give the teams family names, like "The Smiths", and set the face-off clock. */
function TeamNames({ state, send }: { state: RoomState; send: Send }) {
  return (
    <form className="team-names" onSubmit={(e) => e.preventDefault()}>
      <label className="team-name-field timer-field">
        Face-off answer clock
        <select
          value={state.game.faceoffSeconds}
          onChange={(e) => send({ type: "setFaceoffTimer", seconds: Number(e.target.value) }, "Clock updated")}
        >
          {FACEOFF_SECONDS_CHOICES.map((s) => (
            <option key={s} value={s}>
              {s === 0 ? "Off" : `${s} seconds after buzzing`}
            </option>
          ))}
        </select>
      </label>
      {TEAM_IDS.map((team) => (
        <label key={team} className={`team-name-field team-${team}`}>
          Team name
          <input
            key={state.teams[team].name}
            defaultValue={state.teams[team].name}
            maxLength={20}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== state.teams[team].name)
                send({ type: "renameTeam", team, name }, `Renamed to ${name}`);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </label>
      ))}
    </form>
  );
}

/** Lobby: play the family's own questions (saved on this device by the question editor). */
function FamilyPicker({ state, send }: { state: RoomState; send: Send }) {
  const saved = useFamilyQuestions();
  const { count, mode } = state.game.family;
  const labels: Record<FamilyMode, string> = {
    off: "Don't use them",
    first: "Play them first, then the regular questions",
    only: "Only family questions",
  };
  return (
    <section className="family-picker">
      <label className="team-name-field">
        Family questions ({saved.length} saved on this device)
        <select
          value={mode}
          disabled={saved.length === 0 && mode === "off"}
          onChange={(e) => {
            const next = e.target.value as FamilyMode;
            send(
              { type: "useFamilyQuestions", questions: saved, mode: next },
              next === "off" ? "Family questions off" : `Using ${saved.length} family questions`,
            );
          }}
        >
          {FAMILY_MODES.map((m) => (
            <option key={m} value={m}>
              {labels[m]}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">
        {mode !== "off" && `${count} family question${count === 1 ? "" : "s"} in this game. `}
        <Link href="/questions" target="_blank">
          {saved.length ? "Edit family questions ↗" : "Write family questions ↗"}
        </Link>
        {mode !== "off" && count !== saved.length && " (pick again to include your latest edits)"}
      </p>
    </section>
  );
}

/** Rarely needed fixes, tucked away so they can't be tapped by accident. */
function MoreMenu({
  state,
  inRound,
  send,
  close,
}: {
  state: RoomState;
  inRound: boolean;
  send: Send;
  close: () => void;
}) {
  const { game, teams } = state;
  const [amount, setAmount] = useState(10);
  const run = async (action: HostAction, done: string) => {
    if (await send(action, done)) close();
  };
  const adjust = (team: TeamId, sign: 1 | -1) =>
    send({ type: "adjustScore", team, delta: sign * amount }, `${teams[team].name} ${sign > 0 ? "+" : "−"}${amount}`);

  return (
    <section className="more-menu" aria-label="More host options">
      {inRound && (
        <button
          className="button button-secondary"
          onClick={() => run({ type: "skipQuestion" }, "New question loaded")}
        >
          ⤼ Skip this question
        </button>
      )}
      {game.phase === "faceoff" && (
        <>
          {game.buzz && (
            <button className="button button-secondary" onClick={() => run({ type: "clearBuzz" }, "Buzzers reset")}>
              Reset buzzers
            </button>
          )}
          <p className="hint">Skip the face-off and give the question to:</p>
          <div className="team-buttons">
            {TEAM_IDS.map((team) => (
              <button
                key={team}
                className={`button team-button team-${team}`}
                onClick={() => run({ type: "giveControl", team }, `${teams[team].name} is playing`)}
              >
                {teams[team].name}
              </button>
            ))}
          </div>
        </>
      )}
      <PhoneAnswersSwitch state={state} send={send} />
      <AutoHostSwitch state={state} send={send} />
      <p className="hint">Fix a score:</p>
      <label className="score-amount">
        Points
        <input
          type="number"
          inputMode="numeric"
          min={1}
          value={amount}
          onChange={(e) => setAmount(Math.max(1, Math.round(Number(e.target.value)) || 1))}
        />
      </label>
      {TEAM_IDS.map((team) => (
        <div key={team} className="score-fix">
          <span className={`team-${team}`}>
            {teams[team].name}: {game.scores[team]}
          </span>
          <button className="button button-secondary small" onClick={() => adjust(team, -1)}>
            −{amount}
          </button>
          <button className="button button-secondary small" onClick={() => adjust(team, 1)}>
            +{amount}
          </button>
        </div>
      ))}
    </section>
  );
}
