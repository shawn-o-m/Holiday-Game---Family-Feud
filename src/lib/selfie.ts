// The rules for player selfies, shared by the phone (which makes them) and
// the server (which checks them, because anyone can tamper with a browser).

/** Selfies are square, this many pixels on each side. Plenty for a big TV close-up. */
export const SELFIE_SIZE = 480;
/** The longest selfie the server accepts, in characters (about 110 KB of picture). */
export const MAX_SELFIE_LENGTH = 150_000;

const PREFIX = "data:image/jpeg;base64,";
/** Every JPEG file starts with the bytes FF D8 FF, which is "/9j/" in base64. */
const JPEG_START = "/9j/";

/** Is this really a small JPEG, and nothing else? */
export function isSelfieData(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_SELFIE_LENGTH &&
    value.startsWith(PREFIX + JPEG_START) &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value.slice(PREFIX.length))
  );
}

/** Which part of the photo to use: where its middle is (0 to 1 each way), and how far in to zoom. */
export interface Crop {
  x: number;
  y: number;
  zoom: number;
}
export const CENTERED: Crop = { x: 0.5, y: 0.5, zoom: 1 };
export const MAX_ZOOM = 3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The square to cut out of a width x height photo. */
export function cropSquare(width: number, height: number, crop: Crop): { x: number; y: number; side: number } {
  const side = Math.min(width, height) / clamp(crop.zoom, 1, MAX_ZOOM);
  return {
    x: clamp(crop.x * width - side / 2, 0, width - side),
    y: clamp(crop.y * height - side / 2, 0, height - side),
    side,
  };
}

/**
 * The crop after dragging the photo by (dx, dy), measured in widths of the
 * preview. The photo can't be dragged past its own edges.
 */
export function dragCrop(width: number, height: number, crop: Crop, dx: number, dy: number): Crop {
  const { x, y, side } = cropSquare(width, height, crop);
  return {
    ...crop,
    x: clamp(x + side / 2 - dx * side, side / 2, width - side / 2) / width,
    y: clamp(y + side / 2 - dy * side, side / 2, height - side / 2) / height,
  };
}
