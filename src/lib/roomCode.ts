// Letters that are hard to mix up when read off a TV across the room.
// No I/1/L, O/0, and no vowels, so codes can't spell real words by accident.
export const ROOM_CODE_ALPHABET = "BCDFGHJKMNPQRSTVWXZ";
export const ROOM_CODE_LENGTH = 4;

/**
 * Makes a random room code such as "GQZK" that players type on their phones.
 * `random` is a parameter so tests can pass a predictable one.
 */
export function generateRoomCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const index = Math.floor(random() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[index];
  }
  return code;
}

/** Cleans up what a player typed ("  gqzk ") and checks it could be a room code. */
export function normalizeRoomCode(input: string): string | null {
  const code = input.trim().toUpperCase();
  if (code.length !== ROOM_CODE_LENGTH) return null;
  for (const char of code) {
    if (!ROOM_CODE_ALPHABET.includes(char)) return null;
  }
  return code;
}
