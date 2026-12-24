import { PlayerPhoto } from "./PlayerPhotos";
import type { RoomState, TeamId } from "@/lib/protocol";
import { TEAM_IDS } from "@/lib/protocol";

interface Props {
  state: RoomState;
  /** Highlights this player (the person holding the phone). */
  myPlayerId?: string;
  size?: "normal" | "large";
}

/** The two teams side by side, plus anyone who hasn't picked yet. */
export function TeamColumns({ state, myPlayerId, size = "normal" }: Props) {
  const playersOn = (team: TeamId | null) => state.players.filter((p) => p.team === team);
  const undecided = playersOn(null);

  return (
    <div className={`teams teams-${size}`}>
      <div className="team-grid">
        {TEAM_IDS.map((team) => (
          <section key={team} className={`team team-${team}`}>
            <h2>{state.teams[team].name}</h2>
            <ul>
              {playersOn(team).map((p) => (
                <li
                  key={p.id}
                  className={`${p.connected ? "" : "offline"} ${p.id === myPlayerId ? "me" : ""}`}
                >
                  <PlayerPhoto player={p} />
                  {p.name}
                  {p.id === myPlayerId && " (you)"}
                  {!p.connected && " 💤"}
                </li>
              ))}
              {playersOn(team).length === 0 && <li className="empty">No one yet</li>}
            </ul>
          </section>
        ))}
      </div>
      {undecided.length > 0 && (
        <p className="undecided">
          Picking a team: {undecided.map((p) => p.name + (p.id === myPlayerId ? " (you)" : "")).join(", ")}
        </p>
      )}
    </div>
  );
}
