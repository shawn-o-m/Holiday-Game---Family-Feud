// The host's microphone goes straight from their phone to the TV page
// (WebRTC), because a detour through our server would add delay. The two
// browsers first have to find each other, though, and these small messages,
// passed on by the server, are how they do it. The voice itself never
// reaches the server.

export type MicSignal =
  /** Host to TVs: my microphone is on, who's there? */
  | { kind: "hello" }
  /** TV to host: I'm here. */
  | { kind: "ready" }
  /** The host's proposal for the connection, and the TV's reply (in a standard text format, "SDP"). */
  | { kind: "offer"; sdp: string }
  | { kind: "answer"; sdp: string }
  /** One network address where the sender can be reached. */
  | { kind: "ice"; candidate: string; mid: string | null; line: number | null }
  /** Host to TV: how loud to play it (see MIC_VOLUME). */
  | { kind: "volume"; level: number }
  /** TV to host: your voice is really coming out of here (sent once). */
  | { kind: "heard" }
  /** Host to TVs: the microphone is off. */
  | { kind: "bye" };

/** The host's volume slider, from quiet to loud. */
export const MIC_VOLUME = { min: 1, max: 5, start: 3 } as const;

/** How much to amplify the voice at each step. Phone microphones are quiet without automatic volume. */
export const micGain = (level: number) => 2 ** (level - 1);

const MAX_SDP = 20_000;
const MAX_CANDIDATE = 1_000;

const text = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

/** Rebuilds a signal from known fields, because browsers can send anything. */
export function parseMicSignal(input: unknown): MicSignal | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  switch (raw.kind) {
    case "hello":
    case "ready":
    case "heard":
    case "bye":
      return { kind: raw.kind };
    case "offer":
    case "answer":
      return text(raw.sdp, MAX_SDP) ? { kind: raw.kind, sdp: raw.sdp } : null;
    case "ice":
      return text(raw.candidate, MAX_CANDIDATE)
        ? {
            kind: "ice",
            candidate: raw.candidate,
            mid: text(raw.mid, 100) ? raw.mid : null,
            line: Number.isInteger(raw.line) ? (raw.line as number) : null,
          }
        : null;
    case "volume": {
      const level = raw.level;
      return typeof level === "number" && level >= MIC_VOLUME.min && level <= MIC_VOLUME.max ? { kind: "volume", level } : null;
    }
    default:
      return null;
  }
}

/**
 * On the same Wi-Fi the phone and the TV find each other directly. This free
 * Google service tells each one its internet address, which can also connect
 * them when they're on different networks. It never gets the sound.
 */
const CONNECTION: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };

/** One end of a phone-to-TV connection. Handles signals strictly one at a time, in order. */
export class MicPeer {
  readonly pc = new RTCPeerConnection(CONNECTION);
  private queue: Promise<void> = Promise.resolve();

  constructor(private send: (signal: MicSignal) => void) {
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate) send({ kind: "ice", candidate: candidate.candidate, mid: candidate.sdpMid, line: candidate.sdpMLineIndex });
    };
  }

  offer() {
    this.next(async () => {
      await this.pc.setLocalDescription(await this.pc.createOffer());
      this.send({ kind: "offer", sdp: this.pc.localDescription!.sdp });
    });
  }

  receive(signal: MicSignal) {
    this.next(async () => {
      if (signal.kind === "offer") {
        await this.pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
        await this.pc.setLocalDescription(await this.pc.createAnswer());
        this.send({ kind: "answer", sdp: this.pc.localDescription!.sdp });
      } else if (signal.kind === "answer") {
        await this.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
      } else if (signal.kind === "ice") {
        await this.pc.addIceCandidate({ candidate: signal.candidate, sdpMid: signal.mid, sdpMLineIndex: signal.line });
      }
    });
  }

  close() {
    this.pc.onicecandidate = null;
    this.pc.onconnectionstatechange = null;
    this.pc.ontrack = null;
    this.pc.close();
  }

  private next(step: () => Promise<void>) {
    this.queue = this.queue.then(step).catch((error) => {
      if (this.pc.signalingState !== "closed") console.error("Host microphone connection", error);
    });
  }
}
