import { describe, expect, it } from "vitest";
import { CENTERED, cropSquare, dragCrop, isSelfieData, MAX_SELFIE_LENGTH } from "./selfie";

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

describe("cropping", () => {
  it("starts with the middle of tall and wide photos", () => {
    expect(cropSquare(3000, 4000, CENTERED)).toEqual({ x: 0, y: 500, side: 3000 });
    expect(cropSquare(4000, 3000, CENTERED)).toEqual({ x: 500, y: 0, side: 3000 });
  });

  it("zooms in around the chosen spot", () => {
    expect(cropSquare(1000, 1000, { x: 0.5, y: 0.5, zoom: 2 })).toEqual({ x: 250, y: 250, side: 500 });
  });

  it("follows a drag, but never past the photo's edge", () => {
    const zoomed = { x: 0.5, y: 0.5, zoom: 2 };
    // Dragging the photo right shows more of its left side.
    expect(cropSquare(1000, 1000, dragCrop(1000, 1000, zoomed, 0.1, 0)).x).toBe(200);
    const far = dragCrop(1000, 1000, zoomed, 5, -5);
    expect(cropSquare(1000, 1000, far)).toEqual({ x: 0, y: 500, side: 500 });
    // Dragging back works right away: there's no hidden overshoot to undo.
    expect(cropSquare(1000, 1000, dragCrop(1000, 1000, far, -0.1, 0)).x).toBe(50);
  });
});
