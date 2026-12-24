// The timing of round 1's opening, in one place so the pictures, the music
// and the announcer stay in step:
//
//   0.0 s  first family    ┐
//   3.2 s  second family   │ theme music (INTRO_MUSIC_SECONDS in sound.ts)
//   6.4 s  round 1 card    ┘
//   9.8 s  the announcer reads the first question

/** How long each family is shown on the TV. */
export const FAMILY_INTRO_MS = 3200;

/** When the first question is read. By now the music must have finished. */
export const FIRST_QUESTION_MS = 9800;
