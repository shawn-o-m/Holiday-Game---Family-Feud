"use client";

// One award, full screen on the TV: its name first, then the winner's selfie
// (or the whole team's, for a steal) and what they won it for.
import { AWARD_REVEAL_MS, AWARD_TITLES, type PublicAward } from "@/lib/awards";
import type { RoomState } from "@/lib/protocol";
import { PlayerPhoto } from "./PlayerPhotos";

const ICONS: Record<PublicAward["kind"], string> = { bestAnswer: "🏆", biggestSteal: "🕵️", funniestMiss: "😂" };

export function AwardCard({ state, award }: { state: RoomState; award: PublicAward }) {
  // Selfies are optional: anyone without one is simply named.
  const faces = state.players.filter((p) => award.playerIds.includes(p.id) && p.photo !== null);
  const size = faces.length > 4 ? "many" : faces.length > 1 ? "few" : "";
  return (
    <div className="award-card" aria-live="polite">
      <h1 className="award-title">
        {ICONS[award.kind]} {AWARD_TITLES[award.kind]}
      </h1>
      <div className={`award-winner team-${award.team}`} style={{ animationDelay: `${AWARD_REVEAL_MS}ms` }}>
        {faces.length > 0 && (
          <div className={`award-photos ${size}`}>
            {faces.map((p) => (
              <PlayerPhoto key={p.id} player={p} size="big" />
            ))}
          </div>
        )}
        <p className="award-name">{award.winner}</p>
        {award.answer && <p className="award-quote">&ldquo;{award.answer}&rdquo;</p>}
        <p className="award-detail">
          {award.kind === "bestAnswer" && `${award.points} of 100 people said it too · `}
          {award.kind === "biggestSteal" && `Stole ${award.points} points · `}
          {award.laughs > 0 && `😂 ${award.laughs} ${award.laughs === 1 ? "laugh" : "laughs"} · `}
          {award.prompt}
        </p>
      </div>
    </div>
  );
}
