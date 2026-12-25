// iPhones and iPads want to know what a page uses sound for. "Playback" keeps
// sound on when the silent switch is on, but doesn't allow the microphone.
// "Play and record" allows both. This keeps track of what the page is doing
// and picks the right one. Browsers without this setting ignore it.
let wantsPlayback = false;
let usesMicrophone = false;

/** Tells the browser. Returns false if it doesn't have this setting. */
function apply(): boolean {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session) return false;
  try {
    session.type = usesMicrophone ? "play-and-record" : wantsPlayback ? "playback" : "auto";
  } catch {
    // Not allowed here. Sound still works, but the silent switch may mute it.
  }
  return true;
}

export function preferPlayback(): boolean {
  wantsPlayback = true;
  return apply();
}

export function setMicrophoneInUse(inUse: boolean): void {
  usesMicrophone = inUse;
  apply();
}
