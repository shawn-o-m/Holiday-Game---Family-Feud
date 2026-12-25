import { describe, expect, it } from "vitest";
import { applyAction, createGame } from "./game";
import { publicGame } from "./rooms";
import { musicFor } from "./showMusic";

const view = (game: ReturnType<typeof createGame>) => publicGame(game, []);

describe("musicFor", () => {
  it("plays the theme in the lobby and nothing during a round", () => {
    const lobby = createGame();
    expect(musicFor(view(lobby))).toEqual({ kind: "theme" });
    const started = applyAction(lobby, { type: "startGame" });
    if (!started.ok) throw new Error(started.error);
    expect(musicFor(view(started.data))).toBeNull();
  });

  it("swaps the lobby theme for the host's welcome when the show starts", () => {
    expect(musicFor(view(createGame()), "welcome")).toEqual({ kind: "hostIntro" });
    expect(musicFor(view(createGame()), "walkOn")).toEqual({ kind: "walkOn" });
  });

  it("plays the victory song when the game is over", () => {
    const over = { ...createGame(), phase: "gameOver" as const, round: 4 };
    expect(musicFor(view(over))).toEqual({ kind: "winner" });
  });

  it("ticks the clock during the steal huddle", () => {
    const steal = { ...createGame(), phase: "steal" as const, round: 1, controllingTeam: "A" as const, stealEndsAt: 99_000 };
    expect(musicFor(view(steal))).toEqual({ kind: "clock", endsAt: 99_000 });
  });
});
