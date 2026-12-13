// One sentence describing what's happening, shared by the TV and phones.
import type { RoomState } from "./protocol";
import { otherTeam } from "./game";

export function statusLine(state: RoomState): string {
  const { game, teams } = state;
  const name = (team: "A" | "B") => teams[team].name;

  switch (game.phase) {
    case "lobby":
      return "Waiting for the host to start the game…";
    case "faceoff": {
      const { turn, winner } = game.faceoff;
      if (winner) return `${name(winner)} won the face-off! Play or pass?`;
      if (game.buzz && turn === game.buzz.team) return `${game.buzz.name} buzzed in first!`;
      if (turn) return `${game.faceoffPlayers[turn] ?? name(turn)}, your answer for ${name(turn)}?`;
      const { A, B } = game.faceoffPlayers;
      return A && B ? `Face-off: ${A} vs ${B}! Buzz in first.` : "Face-off! Buzz in if you know the top answer.";
    }
    case "play": {
      const team = name(game.controllingTeam!);
      return game.upNext ? `${team} is playing. ${game.upNext}, you're up!` : `${team} is playing.`;
    }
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
