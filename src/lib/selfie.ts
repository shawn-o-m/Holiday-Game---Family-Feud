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

/** The biggest centered square inside a width x height picture. */
export function centerSquare(width: number, height: number): { x: number; y: number; side: number } {
  const side = Math.min(width, height);
  return { x: (width - side) / 2, y: (height - side) / 2, side };
}
