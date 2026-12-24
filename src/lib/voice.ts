// The TV's announcer voice, using the browser's built-in text-to-speech
// (the Web Speech API). It reads each question and calls "Survey says!".
// Free, nothing to download, and it uses the nicest English voice the
// device has.

/** What the announcer says at each moment. Plain functions, so they're easy to test. */
export const voiceLines = {
  question(prompt: string, answers: number, suddenDeath: boolean): string {
    if (suddenDeath) return `Sudden death! Only the number one answer is on the board. ${prompt}`;
    const count = answers === 1 ? "The top answer is" : `The top ${answers} answers are`;
    return `We surveyed 100 people. ${count} on the board. ${prompt}`;
  },
  surveySays: "Survey says!",
  steal: (team: string) => `${team}, huddle up! You have one answer to steal the points.`,
  award: (title: string) => `The award for ${title.toLowerCase()} goes to…`,
  winner: (team: string | null) => (team ? `Congratulations, ${team}! You win!` : "It's a tie! What a game!"),
};

// Voices that sound good, best first. Whatever exists on the device wins.
const PREFERRED = ["Daniel", "Alex", "Aaron", "Google US English", "Google UK English Male", "Samantha", "Microsoft Guy", "Microsoft David"];

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  for (const name of PREFERRED) {
    const voice = voices.find((v) => v.name.startsWith(name));
    if (voice) return voice;
  }
  return voices.find((v) => v.lang.startsWith("en")) ?? null;
}

export function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** Says `text` out loud, cutting off anything still being said. */
export function speak(text: string) {
  if (!canSpeak()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const voice = pickVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = voice?.lang ?? "en-US";
  utterance.rate = 1.02;
  utterance.pitch = 0.95;
  synth.speak(utterance);
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}

/**
 * Some browsers (Safari especially) only allow speech that starts from a
 * tap. Saying nothing during the "Tap to start the show" tap unlocks it.
 */
export function unlockSpeech() {
  if (!canSpeak()) return;
  const silent = new SpeechSynthesisUtterance(" ");
  silent.volume = 0;
  window.speechSynthesis.speak(silent);
}
