// The host's script: a game-show line to read out loud at each moment, so
// whoever hosts sounds like they've done it for years. Shown on the host
// screen under the "next step" panel. Our own words, in a game-show style.
import { AWARD_TITLES } from "./awards";
import { otherTeam } from "./game";
import type { RoomState, TeamId } from "./protocol";
import { walkOnLine } from "./walkOn";

export function hostLine(state: RoomState): string | null {
  const { game, teams, players } = state;
  const name = (team: TeamId) => teams[team].name;
  const answers = game.slots.length;
  const count = `${answers === 1 ? "The top answer is" : `The top ${answers} answers are`} on the board.`;

  switch (game.phase) {
    case "lobby": {
      // The TV calls the names, unless it can't.
      if (state.walkOn) return state.voice && state.tv.soundOn > 0 ? null : walkOnLine(state);
      // The recorded welcome says hello for the host.
      if (state.tv.soundOn > 0 || state.welcomePlayedMs !== null) return null;
      const ready = players.some((p) => p.team === "A") && players.some((p) => p.team === "B");
      return ready
        ? `Welcome to Holiday Face-Off! Tonight it's ${name("A")} against ${name("B")}. Let's play!`
        : null;
    }

    case "faceoff": {
      const { turn, winner } = game.faceoff;
      if (game.suddenDeath && !turn && !winner) {
        return `It all comes down to this: sudden death! Only the number one answer is on the board. Hands on your buzzers… ${game.prompt}`;
      }
      if (winner) return `${name(winner)}, you won the face-off! Will you play, or pass?`;
      if (turn) {
        const who = game.buzz && turn === game.buzz.team ? game.buzz.name : (game.faceoffPlayers[turn] ?? name(turn));
        return `${who}, what's your answer? … Survey says!`;
      }
      const { A, B } = game.faceoffPlayers;
      const lineup = A && B ? `${A} and ${B}, hands on your buzzers. ` : "";
      return `${lineup}We asked 100 people. ${count} ${game.prompt}`;
    }

    case "play": {
      const team = game.controllingTeam!;
      if (game.strikes === 2) {
        return `Careful, ${name(team)}! One more strike and ${name(otherTeam(team))} can steal it all.${game.upNext ? ` ${game.upNext}?` : ""}`;
      }
      return `${game.upNext ? `${game.upNext}, ` : ""}give me an answer! … Survey says!`;
    }

    case "steal": {
      const thieves = name(otherTeam(game.controllingTeam!));
      const prize = game.bank * game.multiplier;
      return `${thieves}, huddle up! One answer, for ${prize} points. What do you say? … Survey says!`;
    }

    case "roundOver": {
      const r = game.roundResult;
      if (!r) return null;
      if (game.suddenDeath) return `${name(r.team)} wins sudden death, and the game!`;
      return `${name(r.team)} ${r.stolen ? "steals" : "takes"} ${r.points} points! Let's see what else was up there.`;
    }

    case "gameOver": {
      const award = game.awards?.current;
      if (award) return `The award for ${AWARD_TITLES[award.kind].toLowerCase()} goes to… ${award.winner}!`;
      if (game.awards?.left.length) return "What a game! And now, it's time for the awards!";
      const winner = game.winner;
      if (!winner) return "What a game! It's a tie!";
      return `Congratulations, ${name(winner)}! Now, who's ready for the Fast Round?`;
    }

    case "fastRound": {
      const f = game.fast!;
      const player = f.players[f.turn];
      switch (f.stage) {
        case "pickPlayer":
          return f.turn === 0
            ? `${name(f.team)}, who's going first? The other player, off you go, no peeking!`
            : `Let's bring back our second player!`;
        case "ready":
          return `${player}, ${f.turn === 0 ? 20 : 25} seconds on the clock. Five questions. Ready? Here we go!`;
        case "answering":
          return null;
        case "reveal":
          return `${player}, you said… Survey says!`;
        case "done":
          return f.won ? `You did it! ${f.total} points! Merry Christmas!` : `${f.total} points! So close. Great job!`;
      }
    }
  }
  return null;
}
