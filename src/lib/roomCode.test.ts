import { describe, expect, it } from "vitest";
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  generateRoomCode,
  normalizeRoomCode,
} from "./roomCode";

describe("generateRoomCode", () => {
  it("makes a code of the right length using only allowed letters", () => {
    for (let i = 0; i < 100; i++) {
      const code = generateRoomCode();
      expect(code).toHaveLength(ROOM_CODE_LENGTH);
      for (const char of code) {
        expect(ROOM_CODE_ALPHABET).toContain(char);
      }
    }
  });

  it("uses the random function it is given", () => {
    expect(generateRoomCode(() => 0)).toBe("BBBB");
    expect(generateRoomCode(() => 0.999)).toBe("ZZZZ");
  });
});

describe("normalizeRoomCode", () => {
  it("accepts lowercase and surrounding spaces", () => {
    expect(normalizeRoomCode("  gqzk ")).toBe("GQZK");
  });

  it("rejects codes of the wrong length", () => {
    expect(normalizeRoomCode("GQZ")).toBeNull();
    expect(normalizeRoomCode("GQZKX")).toBeNull();
  });

  it("rejects letters that are never used in codes", () => {
    expect(normalizeRoomCode("GQZO")).toBeNull();
    expect(normalizeRoomCode("1234")).toBeNull();
  });
});
