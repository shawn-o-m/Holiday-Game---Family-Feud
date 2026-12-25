// The host's side of the microphone: asks for the microphone, then connects
// it to every TV board in the room.
import { setMicrophoneInUse } from "./audioSession";
import { MIC_VOLUME, MicPeer, type MicSignal } from "./micSignal";
import type { GameSocket } from "./socket";

export type MicProblem =
  /** The browser or the person said no to the microphone. */
  | "blocked"
  /** No microphone, or this browser can't do it. */
  | "unavailable"
  /** No TV answered. */
  | "noTv"
  /** A TV is there, but the sound can't get to it. */
  | "noConnection"
  /** The phone took the microphone away (a call, or the page was closed for too long). */
  | "stopped";

export interface MicStatus {
  phase: "off" | "asking" | "connecting" | "live";
  /** A TV has confirmed that the voice comes out of it. */
  heard: boolean;
  /** On, but the phone is holding the sound back for now (a call, or another app on screen). */
  held: boolean;
  volume: number;
  /** Why it went off, if it wasn't the host's choice. */
  problem: MicProblem | null;
}

/** How long to wait for a TV before giving up. */
export const CONNECT_LIMIT_MS = 12_000;

/**
 * The phone's own voice settings. Automatic volume is off because it turns
 * quiet moments up until the microphone hears the TV, and then it squeals.
 * Echo cancellation is off because it only removes sound the phone itself
 * plays, and on iPhones it switches to phone call quality.
 */
const VOICE: MediaTrackConstraints = { echoCancellation: false, noiseSuppression: true, autoGainControl: false };

export class HostMic {
  private status: MicStatus = { phase: "off", heard: false, held: false, volume: MIC_VOLUME.start, problem: null };
  private listeners = new Set<() => void>();
  private stream: MediaStream | null = null;
  private peers = new Map<string, MicPeer>();
  private limit: ReturnType<typeof setTimeout> | undefined;
  /** Goes up at every start and stop, so a slow "allow microphone?" answer can't switch it on after all. */
  private attempt = 0;
  private rejoining = false;

  constructor(private socket: GameSocket) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getStatus = () => this.status;

  private set(change: Partial<MicStatus>) {
    this.status = { ...this.status, ...change };
    this.listeners.forEach((l) => l());
  }

  /** Listens to the server. Returns a function that switches everything off. */
  connect = () => {
    const { socket } = this;
    socket.on("mic:signal", this.onSignal);
    socket.on("connect", this.onReconnect);
    socket.on("room:state", this.onRoom);
    return () => {
      socket.off("mic:signal", this.onSignal);
      socket.off("connect", this.onReconnect);
      socket.off("room:state", this.onRoom);
      this.stop();
    };
  };

  /** Call from a tap: browsers only ask for the microphone then. */
  start = async () => {
    if (this.status.phase !== "off") return;
    const attempt = ++this.attempt;
    this.set({ phase: "asking", held: false, problem: null });
    let stream: MediaStream;
    try {
      if (typeof RTCPeerConnection === "undefined") throw new Error("This browser has no WebRTC");
      setMicrophoneInUse(true);
      stream = await navigator.mediaDevices.getUserMedia({ audio: VOICE });
    } catch (error) {
      if (attempt !== this.attempt) return;
      this.stop(error instanceof DOMException && error.name === "NotAllowedError" ? "blocked" : "unavailable");
      return;
    }
    if (attempt !== this.attempt) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.stream = stream;
    const [track] = stream.getAudioTracks();
    track.onended = () => this.stop("stopped");
    track.onmute = () => this.set({ held: true });
    track.onunmute = () => this.set({ held: false });
    this.callTvs();
  };

  stop = (problem: MicProblem | null = null) => {
    this.attempt += 1;
    clearTimeout(this.limit);
    if (this.stream) this.socket.emit("mic:signal", { to: null, signal: { kind: "bye" } });
    this.peers.forEach((peer) => peer.close());
    this.peers.clear();
    this.stream?.getTracks().forEach((track) => {
      track.onended = track.onmute = track.onunmute = null;
      track.stop();
    });
    this.stream = null;
    setMicrophoneInUse(false);
    this.set({ phase: "off", held: false, problem });
  };

  setVolume = (volume: number) => {
    this.set({ volume });
    this.peers.forEach((_, to) => this.send(to, { kind: "volume", level: volume }));
  };

  private send(to: string | null, signal: MicSignal) {
    this.socket.emit("mic:signal", { to, signal });
  }

  /** Asks which TVs are there, and gives them a while to get connected. */
  private callTvs() {
    this.set({ phase: "connecting", heard: false });
    this.send(null, { kind: "hello" });
    clearTimeout(this.limit);
    this.limit = setTimeout(() => this.stop(this.peers.size ? "noConnection" : "noTv"), CONNECT_LIMIT_MS);
  }

  private onSignal = ({ from, signal }: { from: string; signal: MicSignal }) => {
    if (!this.stream) return;
    if (signal.kind === "ready") this.addTv(from, this.stream);
    else if (signal.kind === "heard") this.set({ heard: this.peers.has(from) || this.status.heard });
    else this.peers.get(from)?.receive(signal);
  };

  // After a dropped connection the server has to let us back into the room
  // first. The next room state means that it has.
  private onReconnect = () => {
    this.rejoining = true;
  };
  private onRoom = () => {
    if (!this.rejoining) return;
    this.rejoining = false;
    if (this.stream) this.send(null, { kind: "hello" });
  };

  private addTv(id: string, stream: MediaStream) {
    this.peers.get(id)?.close(); // the same TV, starting over
    const peer = new MicPeer((signal) => this.send(id, signal));
    this.peers.set(id, peer);
    peer.pc.onconnectionstatechange = () => {
      const { connectionState } = peer.pc;
      if (connectionState === "failed" || connectionState === "closed") {
        peer.close();
        this.peers.delete(id);
      }
      this.checkLive();
    };
    stream.getTracks().forEach((track) => peer.pc.addTrack(track, stream));
    this.send(id, { kind: "volume", level: this.status.volume });
    peer.offer();
  }

  private checkLive() {
    const live = [...this.peers.values()].some((peer) => peer.pc.connectionState === "connected");
    if (live) {
      clearTimeout(this.limit);
      if (this.status.phase !== "live") this.set({ phase: "live" });
    } else if (this.status.phase === "live") {
      this.callTvs(); // lost the last TV: try to get it back
    }
  }
}
