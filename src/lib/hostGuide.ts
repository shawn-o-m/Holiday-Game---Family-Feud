// Tells the host what to do next, in plain words, for every moment of the
// game. The host screen shows this as its big "next step" panel.
import { AWARD_TITLES } from "./awards";
import { otherTeam } from "./game";
import type { HostAction, RoomState, TeamId } from "./protocol";

export interface GuideAction {
  label: string;
  action: HostAction;
  /** The main thing to do now (bigger button, and the Enter key). */
  primary?: boolean;
  team?: TeamId;
}

export interface HostGuide {
  /** Short heading, e.g. "Face-off". */
  step: string;
  /** One or two sentences: what to say or tap now. */
  instruction: string;
  actions: GuideAction[];
  /** Can answers be tapped right now? */
  answersActive: boolean;
  /** Can the strike button be used right now? */
  strikeActive: boolean;
}

/** `soundHere`: this device is a backup speaker, so the welcome can be heard without the TV. */
export function hostGuide(state: RoomState, soundHere = false): HostGuide {
  const { game, teams, players } = state;
  const name = (team: TeamId) => teams[team].name;
  const base = { actions: [] as GuideAction[], answersActive: false, strikeActive: false };

  switch (game.phase) {
    case "lobby": {
      const countA = players.filter((p) => p.team === "A").length;
      const countB = players.filter((p) => p.team === "B").length;
      const canHear = state.tv.soundOn > 0 || soundHere;
      if (state.walkOn) {
        const { id, playerId, introducing, number, total } = state.walkOn;
        const player = players.find((p) => p.id === playerId);
        if (introducing) {
          return {
            ...base,
            step: "Meet the teams",
            instruction: `Your character is introducing ${player?.team ? name(player.team) : "a team"} on the TV. ${canHear ? "" : "The TV's sound is off, so say it yourself. "}Then its players walk on.`,
            actions: [
              { label: "Bring on the players", action: { type: "nextWalkOn", id } },
              { label: "Skip to round 1", action: { type: "startGame" } },
              { label: "Stop, not ready yet", action: { type: "cancelWelcome" } },
            ],
          };
        }
        return {
          ...base,
          step: `Walk-ons: ${number} of ${total}`,
          instruction: `${player?.name ?? "A player"} is walking on. ${canHear ? "" : "The TV's sound is off, so call the names yourself. "}Round 1 starts by itself after the last player.`,
          actions: [
            { label: number < total ? "Next player" : "Start round 1", action: { type: "nextWalkOn", id } },
            ...(number < total ? [{ label: "Skip to round 1", action: { type: "startGame" } } as GuideAction] : []),
            { label: "Stop, not ready yet", action: { type: "cancelWelcome" } },
          ],
        };
      }
      const walkOnsNext = state.walkOns && countA + countB > 0;
      if (state.welcomePlayedMs !== null) {
        const next = walkOnsNext ? "The players walk on when it ends." : "Round 1 starts by itself when it ends.";
        return {
          ...base,
          step: "Your welcome is playing",
          instruction:
            state.welcomeSound === "failed"
              ? "The TV couldn't play your recording. Say hello yourself, then skip ahead."
              : !canHear
                ? "The TV's sound is off, so nobody can hear it. Turn it on with the button on the TV screen."
                : state.welcomeSound === "playing"
                  ? `Your voice is on the TV now. ${next}`
                  : next,
          actions: [
            ...(walkOnsNext ? [{ label: "Skip to the walk-ons", action: { type: "startWalkOns" } } as GuideAction] : []),
            { label: "Skip to round 1", action: { type: "startGame" } },
            { label: "Stop, not ready yet", action: { type: "cancelWelcome" } },
          ],
        };
      }
      const undecided = players.filter((p) => p.connected && !p.team).map((p) => p.name);
      const bothTeams = countA > 0 && countB > 0;
      const ready = bothTeams && undecided.length === 0;
      return {
        ...base,
        step: "Get ready",
        instruction: ready && !canHear
          ? "Everyone's in, but the TV's sound is off, so nobody would hear your welcome. Turn it on at the TV first."
          : ready
          ? `${name("A")} has ${countA} and ${name("B")} has ${countB}. Start when everyone's in!`
          : bothTeams
            ? `Still picking a team: ${undecided.join(", ")}.`
            : "Waiting for players. Each team needs at least one person.",
        actions: [
          { label: "Start the game", action: { type: "playWelcome" }, primary: ready },
          // Never skip the welcome quietly: the host decides.
          ...(canHear ? [] : [{ label: "Start without the welcome", action: { type: walkOnsNext ? "startWalkOns" : "startGame" } } as GuideAction]),
        ],
      };
    }

    case "faceoff": {
      const { turn, winner } = game.faceoff;
      const { A, B } = game.faceoffPlayers;
      if (winner) {
        return {
          ...base,
          step: "Face-off won",
          instruction: `${name(winner)} won the face-off! Ask them: play this question, or pass it to ${name(otherTeam(winner))}?`,
          actions: [
            { label: `${name(winner)} plays`, action: { type: "playOrPass", choice: "play" }, primary: true, team: winner },
            { label: `Pass to ${name(otherTeam(winner))}`, action: { type: "playOrPass", choice: "pass" }, team: otherTeam(winner) },
          ],
          answersActive: false,
        };
      }
      if (turn) {
        const who = game.buzz && turn === game.buzz.team ? game.buzz.name : (game.faceoffPlayers[turn] ?? name(turn));
        const first = game.buzz && turn === game.buzz.team;
        return {
          ...base,
          step: "Face-off",
          instruction: `${first ? `${who} buzzed in first.` : `Now ${who} (${name(turn)}) answers.`} Tap their answer below, or Strike if it's not on the board.`,
          answersActive: true,
          strikeActive: true,
        };
      }
      // If nobody buzzes on a phone (they shouted, or a phone died), the host says who was first.
      const buzzedFirst: GuideAction[] = (["A", "B"] as const).map((team) => ({
        label: `${game.faceoffPlayers[team] ?? name(team)} buzzed first`,
        action: { type: "hostBuzz", team },
        team,
      }));
      return {
        ...base,
        actions: buzzedFirst,
        step: "Face-off",
        instruction: game.suddenDeath
          ? `Sudden death! ${A && B ? `${A} vs ${B}: ` : ""}read the question. Only the #1 answer is on the board: whoever says it wins the game.`
          : `${A && B ? `${A} vs ${B}: ` : ""}read the question out loud. The first to buzz on their phone answers.`,
        // Outside sudden death, the host can still reveal straight away if players shout.
        answersActive: !game.suddenDeath,
      };
    }

    case "play":
      return {
        ...base,
        step: "Play",
        instruction: `${name(game.controllingTeam!)} is playing (${game.strikes} of 3 strikes).${game.upNext ? ` ${game.upNext} answers next.` : ""} Tap their answer, or Strike.`,
        answersActive: true,
        strikeActive: true,
      };

    case "steal": {
      const thieves = name(otherTeam(game.controllingTeam!));
      return {
        ...base,
        step: "Steal",
        instruction: `${thieves} can steal! They huddle and give ONE answer. Tap it if it's on the board, or Strike if it's not.`,
        answersActive: true,
        strikeActive: true,
      };
    }

    case "roundOver": {
      const r = game.roundResult;
      return {
        ...base,
        step: "Round over",
        instruction: `${r ? `${name(r.team)} ${r.stolen ? "stole" : "won"} ${r.points} points. ` : ""}Tap any hidden answers to show them (no points), then continue.`,
        actions: [
          {
            label: game.decided ? "Finish the game" : "Next round",
            action: { type: "nextRound" },
            primary: true,
          },
        ],
        answersActive: true,
      };
    }

    case "gameOver": {
      const winner = game.winner;
      const award = game.awards?.current;
      const next = game.awards?.left[0];
      const result = !winner
        ? "It's a tie!"
        : `${name(winner)} wins the game, ${game.scores[winner]} to ${game.scores[otherTeam(winner)]}!`;
      const onTv = award ? `${AWARD_TITLES[award.kind]} is on the TV: ${award.winner}!` : result;
      const upNext = next ? ` Next award: ${AWARD_TITLES[next].toLowerCase()}.` : "";
      return {
        ...base,
        step: award ? "Awards" : "Game over",
        instruction: onTv + upNext,
        actions: [
          ...(next
            ? [{ label: `🏆 Show ${AWARD_TITLES[next].toLowerCase()}`, action: { type: "giveAward", award: next } as HostAction, primary: true }]
            : []),
          ...(award
            ? [{ label: "Back to the final scores", action: { type: "closeAwards" } as HostAction, primary: !next }]
            : []),
          ...(winner
            ? [{ label: "Play the Fast Round", action: { type: "startFastRound" } as HostAction, primary: !award && !next }]
            : (["A", "B"] as const).map((team) => ({
                label: `Fast Round for ${name(team)}`,
                action: { type: "startFastRound", team } as HostAction,
                team,
              }))),
          { label: "New game, same teams", action: { type: "newGame" } },
        ],
      };
    }

    case "fastRound": {
      // The Fast Round has its own host panel (FastRoundHost); this is the summary line.
      const f = game.fast!;
      const player = f.players[f.turn];
      const lines: Record<typeof f.stage, string> = {
        pickPlayer:
          f.turn === 0
            ? `Fast Round for ${name(f.team)}. Pick the first player below. The second player should leave the room!`
            : `Bring in the second player, and pick them below.`,
        ready: `Read each question out loud. ${player} has ${f.turn === 0 ? 20 : 25} seconds. Read the first question, then start the clock.`,
        answering: `Tap the answer that matches what ${player} says. If they pass, tap "Pass" to come back to it later. "No match" if it's not on the list.`,
        reveal: `Reveal ${player}'s answers one at a time on the TV. Read each one out, then its points.`,
        done: f.won ? `They won with ${f.total} points!` : `They got ${f.total} of ${f.target} points.`,
      };
      return {
        ...base,
        step: "Fast Round",
        instruction: lines[f.stage],
        actions:
          f.stage === "done" ? [{ label: "New game, same teams", action: { type: "newGame" }, primary: true }] : [],
      };
    }
  }
}
