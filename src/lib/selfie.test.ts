import { describe, expect, it } from "vitest";
import { centerSquare, isSelfieData, MAX_SELFIE_LENGTH } from "./selfie";

describe("isSelfieData", () => {
  it("accepts a small JPEG", () => {
    expect(isSelfieData("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe(true);
  });

  it("refuses anything else", () => {
    for (const bad of [
      null,
      42,
      "",
      "https://example.com/me.jpg",
      "data:image/svg+xml;base64,PHN2Zz4=",
      "data:image/jpeg;base64,PHN2Zz4=", // says JPEG, but isn't
      'data:image/jpeg;base64,/9j/"><script>',
      "data:image/jpeg;base64,/9j/" + "A".repeat(MAX_SELFIE_LENGTH),
    ]) {
      expect(isSelfieData(bad)).toBe(false);
    }
  });
});

describe("centerSquare", () => {
  it("cuts the middle out of tall and wide photos", () => {
    expect(centerSquare(3000, 4000)).toEqual({ x: 0, y: 500, side: 3000 });
    expect(centerSquare(4000, 3000)).toEqual({ x: 500, y: 0, side: 3000 });
  });
});
