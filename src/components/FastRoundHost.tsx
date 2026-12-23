"use client";

// The host's Fast Round controls: pick the player, start the clock, tap
// what they say for each of the 5 questions, then reveal answers on the TV.
import type { HostAction, HostFastView, RoomState } from "@/lib/protocol";
import { useCountdown } from "./useCountdown";

type Send = (action: HostAction, done?: string) => Promise<boolean>;

export function FastRoundHost({ state, view, send }: { state: RoomState; view: HostFastView | null; send: Send }) {
  const fast = state.game.fast!;
  const secondsLeft = useCountdown(fast.stage === "answering" ? fast.clockEndsAt : null);
  if (!view) return <p className="hint">Loading the Fast Round…</p>;

  const roster = state.players.filter((p) => p.team === fast.team && p.name !== fast.players[0]);
  const q = fast.current ?? fast.answered;
  const question = view.questions[q];
  const earlier = fast.turn === 1 ? view.answers[0][q] : undefined;
  const earlierText =
    earlier === undefined ? null : earlier === null ? "no match" : question?.answers[earlier]?.text;

  return (
    <div className="fast-host">
      {(fast.stage === "pickPlayer" || fast.stage === "ready") && (
        <>
          <p className="hint">Player {fast.turn + 1}:</p>
          <div className="team-buttons">
            {roster.map((p) => (
              <button
                key={p.id}
                className={`button team-button team-${fast.team} ${fast.players[fast.turn] === p.name ? "selected" : ""}`}
                onClick={() => send({ type: "fastPickPlayer", name: p.name })}
              >
                {p.name}
              </button>
            ))}
          </div>
        </>
      )}

      {fast.stage === "ready" && (
        <button className="button fast-start" onClick={() => send({ type: "fastStartClock" })}>
          ▶ Start the clock ({fast.turn === 0 ? 20 : 25}s)
        </button>
      )}

      {fast.stage === "answering" && question && (
        <>
          <div className="fast-host-top">
            <span className="round-label">
              Question {q + 1} of 5 · {fast.answered} answered
            </span>
            <span className={`fast-clock small ${secondsLeft !== null && secondsLeft <= 5 ? "urgent" : ""}`}>
              {secondsLeft}
            </span>
          </div>
          <h2 className="prompt small">{question.prompt}</h2>
          {earlierText && (
            <p className="fast-earlier">
              Player 1 said <strong>{earlierText}</strong>. If they repeat it, tap &quot;Said already&quot;.
            </p>
          )}
          <ol className="host-answers">
            {question.answers.map((answer, i) => (
              <li key={i}>
                <button
                  className="host-answer"
                  disabled={earlier === i}
                  onClick={() => send({ type: "fastAnswer", index: i })}
                >
                  <span className="host-answer-rank">{i + 1}</span>
                  <span className="host-answer-text">{answer.text}</span>
                  <span className="host-answer-points">{answer.points}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="fast-host-actions">
            <button className="button button-secondary" onClick={() => send({ type: "fastPass" })} disabled={fast.answered >= 4}>
              Pass (come back later)
            </button>
            <button className="button button-secondary" onClick={() => send({ type: "fastAnswer", index: null })}>
              No match
            </button>
            {fast.turn === 1 && (
              <button className="button button-secondary" onClick={() => send({ type: "fastDuplicate" })}>
                Said already (buzz)
              </button>
            )}
            <button className="button strike-button" onClick={() => send({ type: "fastTimeUp" })}>
              Time&apos;s up
            </button>
          </div>
        </>
      )}

      {fast.stage === "reveal" && (
        <>
          <button className="button fast-start" onClick={() => send({ type: "fastRevealNext" })}>
            {fast.turn === 0 && fast.rows.every((row) => row[0])
              ? "Cover the answers and bring in player 2"
              : `Reveal answer ${fast.rows.filter((row) => row[fast.turn]).length + 1} of 5 on the TV`}
          </button>
          <p className="hint">Total so far: {fast.total} of {fast.target}</p>
        </>
      )}

      {fast.stage === "done" && (
        <p className="next-step-text">
          {fast.won ? "🎉 " : ""}Final total: {fast.total} of {fast.target}
        </p>
      )}
    </div>
  );
}
