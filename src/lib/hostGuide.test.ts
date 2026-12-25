import { describe, expect, it } from "vitest";
import { createGame } from "./game";
import { hostGuide } from "./hostGuide";
import type { RoomState } from "./protocol";
import { publicGame } from "./rooms";

function room(overrides: Partial<RoomState["game"]>, players: RoomState["players"] = []): RoomState {
  return {
    code: "GQZK",
    hostConnected: true,
    voice: true,
    welcomePlayedMs: null,
    welcomeSound: null,
    tv: { boards: 1, soundOn: 1 },
    auto: { mode: "off", phoneAnswers: true, speakerIds: [], answerBy: null, listening: false, heard: null, deciding: null, canUndoCall: false },
    players,
    teams: { A: { name: "Tinsel" }, B: { name: "Snowflake" } },
    game: { ...publicGame(createGame(), []), ...overrides },
  };
}

const player = (name: string, team: "A" | "B") => ({ id: name, name, team, connected: true, photo: null });

describe("hostGuide", () => {
  it("only makes Start the main action once both teams have players", () => {
    expect(hostGuide(room({ phase: "lobby" })).actions[0].primary).toBe(false);
    const ready = hostGuide(room({ phase: "lobby" }, [player("Ann", "A"), player("Bob", "B")]));
    expect(ready.actions[0]).toMatchObject({ label: "Start the game", primary: true });
  });

  it("starts with the welcome when it can be heard, and waits for everyone to pick a team", () => {
    const both = [player("Ann", "A"), player("Bob", "B")];
    const lobby = room({ phase: "lobby" }, both);
    expect(hostGuide(lobby).actions[0].action).toEqual({ type: "playWelcome" });
    const silent = { ...lobby, tv: { boards: 1, soundOn: 0 } };
    expect(hostGuide(silent).instruction).toMatch(/sound is off/);
    expect(hostGuide(silent).actions.map((a) => a.action.type)).toEqual(["playWelcome", "startGame"]);
    expect(hostGuide(silent, true).actions[0].action).toEqual({ type: "playWelcome" });

    const waiting = hostGuide(room({ phase: "lobby" }, [...both, { ...player("Cy", "A"), team: null }]));
    expect(waiting.instruction).toBe("Still picking a team: Cy.");
    expect(waiting.actions[0].primary).toBe(false);

    const playing = hostGuide({ ...lobby, welcomePlayedMs: 5000 });
    expect(playing.actions.map((a) => a.action.type)).toEqual(["startGame", "cancelWelcome"]);
    const failed = hostGuide({ ...lobby, welcomePlayedMs: 5000, welcomeSound: "failed" });
    expect(failed.instruction).toMatch(/couldn't play/);
  });

  it("walks through the face-off", () => {
    const waiting = hostGuide(room({ phase: "faceoff", faceoffPlayers: { A: "Ann", B: "Bob" } }));
    expect(waiting.instruction).toMatch(/^Ann vs Bob/);
    expect(waiting.strikeActive).toBe(false);
    expect(waiting.actions.map((a) => [a.label, a.action])).toEqual([
      ["Ann buzzed first", { type: "hostBuzz", team: "A" }],
      ["Bob buzzed first", { type: "hostBuzz", team: "B" }],
    ]);
    expect(waiting.answersActive).toBe(true);
    const sudden = hostGuide(room({ phase: "faceoff", suddenDeath: true, faceoffPlayers: { A: "Ann", B: "Bob" } }));
    expect(sudden.answersActive).toBe(false); // say who buzzed first, then reveal

    const buzzed = hostGuide(
      room({
        phase: "faceoff",
        buzz: { playerId: "x", name: "Bob", team: "B" },
        faceoff: { turn: "B", winner: null, clockEndsAt: null, misses: 0 },
      }),
    );
    expect(buzzed.instruction).toMatch(/^Bob buzzed in first/);
    expect(buzzed.strikeActive).toBe(true);

    const won = hostGuide(room({ phase: "faceoff", faceoff: { turn: null, winner: "B", clockEndsAt: null, misses: 0 } }));
    expect(won.actions.map((a) => a.action)).toEqual([
      { type: "playOrPass", choice: "play" },
      { type: "playOrPass", choice: "pass" },
    ]);
  });

  it("explains play, the steal and the end of the round", () => {
    expect(hostGuide(room({ phase: "play", controllingTeam: "A", strikes: 1, upNext: "Ann" })).instruction).toBe(
      "Tinsel is playing (1 of 3 strikes). Ann answers next. Tap their answer, or Strike.",
    );
    expect(hostGuide(room({ phase: "steal", controllingTeam: "A" })).instruction).toMatch(/^Snowflake can steal/);
    const over = hostGuide(
      room({ phase: "roundOver", decided: true, roundResult: { team: "B", points: 90, stolen: true } }),
    );
    expect(over.instruction).toMatch(/^Snowflake stole 90 points/);
    expect(over.actions[0].label).toBe("Finish the game");
  });
});
