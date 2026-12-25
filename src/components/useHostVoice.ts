"use client";

// The TV's side of the host's microphone: answers the host's phone, and plays
// the voice that comes in.
import { useCallback, useEffect, useRef, useState } from "react";
import { MIC_VOLUME, MicPeer, type MicSignal } from "@/lib/micSignal";
import { getSocket } from "@/lib/socket";
import { playHostVoice, type HostVoice } from "@/lib/sound";

/**
 * `mute` silences the voice for a moment. Returns whether the host's
 * microphone is on, and `announce`: call it once this TV has joined the room.
 */
export function useHostVoice(soundOn: boolean, mute: boolean): { micOn: boolean; announce: () => void } {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [hostId, setHostId] = useState<string | null>(null);
  const [level, setLevel] = useState<number>(MIC_VOLUME.start);
  const voice = useRef<HostVoice | null>(null);

  useEffect(() => {
    const socket = getSocket();
    let host: { id: string; peer: MicPeer } | null = null;
    const hangUp = () => {
      host?.peer.close();
      host = null;
      setStream(null);
    };
    const onSignal = ({ from, signal }: { from: string; signal: MicSignal }) => {
      const send = (reply: MicSignal) => socket.emit("mic:signal", { to: from, signal: reply });
      switch (signal.kind) {
        case "hello":
          return send({ kind: "ready" });
        case "volume":
          return setLevel(signal.level);
        case "bye":
          return host?.id === from ? hangUp() : undefined;
        case "offer": {
          hangUp(); // a new call replaces the old one
          const peer = new MicPeer(send);
          host = { id: from, peer };
          const { pc } = peer;
          pc.ontrack = ({ track }) => {
            setHostId(from);
            setStream(new MediaStream([track]));
          };
          pc.onconnectionstatechange = () => {
            if (pc.connectionState === "failed" || pc.connectionState === "closed") hangUp();
          };
          return peer.receive(signal);
        }
        default:
          return host?.id === from ? host.peer.receive(signal) : undefined;
      }
    };
    socket.on("mic:signal", onSignal);
    return () => {
      socket.off("mic:signal", onSignal);
      hangUp();
    };
  }, []);

  // Plays it once there's a voice and this TV's sound is on, in either order.
  useEffect(() => {
    if (!stream || !soundOn) return;
    const playing = playHostVoice(stream);
    voice.current = playing;
    // Tell the host once their voice really comes out of here.
    const check = setInterval(() => {
      if (!playing?.isAudible()) return;
      clearInterval(check);
      getSocket().emit("mic:signal", { to: hostId, signal: { kind: "heard" } });
    }, 100);
    return () => {
      clearInterval(check);
      voice.current = null;
      playing?.stop();
    };
  }, [stream, soundOn, hostId]);

  useEffect(() => {
    voice.current?.setLevel(mute ? 0 : level);
  }, [level, mute, stream, soundOn]);

  // In case the host's microphone was already on when this TV joined.
  const announce = useCallback(() => {
    getSocket().emit("mic:signal", { to: null, signal: { kind: "ready" } });
  }, []);

  return { micOn: stream !== null, announce };
}
