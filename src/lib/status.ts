// One sentence describing what's happening, shared by the TV and phones.
import type { RoomState } from "./protocol";
import { otherTeam } from "./game";

export function statusLine(state: RoomState): string {
  const { game, teams } = state;
  const name = (team: "A" | "B") => teams[team].name;

  switch (game.phase) {
    case "lobby":
      return "Waiting for the host to start the game…";
    case "faceoff":
      return game.buzz ? `${game.buzz.name} buzzed in first!` : "Face-off! Buzz in if you know the top answer.";
    case "play":
      return `${name(game.controllingTeam!)} is playing.`;
    case "steal":
      return `${name(otherTeam(game.controllingTeam!))} can steal! Huddle up and pick one answer.`;
    case "roundOver": {
      const result = game.roundResult;
      if (!result) return "Round over.";
      const verb = result.stolen ? "steals" : "wins";
      return `${name(result.team)} ${verb} ${result.points} points!`;
    }
    case "gameOver": {
      const { A, B } = game.scores;
      if (A === B) return "It's a tie! 🎉";
      return `${name(A > B ? "A" : "B")} wins the game! 🎉`;
    }
  }
}
