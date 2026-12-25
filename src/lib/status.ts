// One sentence describing what's happening, shared by the TV and phones.
import { FAST_EXTRA_SECONDS } from "./autopilot";
import { FAST_SECONDS } from "./fastRound";
import type { RoomState } from "./protocol";
import { otherTeam } from "./game";

/** How long the current Fast Round player gets. */
export const fastSeconds = ({ game, auto }: RoomState): number =>
  FAST_SECONDS[game.fast?.turn ?? 0] + (auto.mode === "off" ? 0 : FAST_EXTRA_SECONDS);

export function statusLine(state: RoomState): string {
  const { game, teams } = state;
  const name = (team: "A" | "B") => teams[team].name;

  if (state.auto.mode === "paused" && game.phase !== "lobby") return "⏸️ The game is paused. Back in a minute!";

  switch (game.phase) {
    case "lobby":
      if (state.walkOn) return "Here come the players!";
      return state.welcomePlayedMs !== null ? "The show is starting!" : "Waiting for the host to start the game…";
    case "faceoff": {
      const { turn, winner } = game.faceoff;
      if (winner) return `${name(winner)} won the face-off! Play or pass?`;
      if (game.buzz && turn === game.buzz.team) return `${game.buzz.name} buzzed in first!`;
      if (turn) return `${game.faceoffPlayers[turn] ?? name(turn)}, your answer for ${name(turn)}?`;
      const { A, B } = game.faceoffPlayers;
      if (game.suddenDeath) return `Sudden death! ${A && B ? `${A} vs ${B}: ` : ""}say the #1 answer to win the game.`;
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
      // Phones don't name the winner, so they never beat the TV to it.
      if (game.awards?.current) return "🏆 It's awards time! Watch the TV.";
      if (!game.winner) return "It's a tie! 🎉";
      return `${name(game.winner)} wins the game! 🎉`;
    }
    case "fastRound": {
      const f = game.fast!;
      const player = f.players[f.turn];
      switch (f.stage) {
        case "pickPlayer":
          return f.turn === 0
            ? `Fast Round for ${name(f.team)}! Who goes first?`
            : `Player 2 for ${name(f.team)}, step up! (Player 1, no hints!)`;
        case "ready":
          return `${player}, get ready: ${fastSeconds(state)} seconds on the clock.`;
        case "answering":
          return `${player} is answering…`;
        case "reveal":
          return `Let's see ${player}'s answers!`;
        case "done":
          return f.won ? `${name(f.team)} wins the Fast Round with ${f.total} points! 🎉` : `${f.total} points. So close!`;
      }
    }
  }
}
