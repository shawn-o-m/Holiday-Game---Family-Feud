"use client";

// The TV screen: big room code, a QR code to join, and the team lineups.
import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { AwardCard } from "@/components/AwardCard";
import { CheerOverlay } from "@/components/Cheers";
import { FastRoundBoard } from "@/components/FastRoundBoard";
import { GameBoard } from "@/components/GameBoard";
import { AWARD_REVEAL_MS } from "@/lib/awards";
import { BEAT_MS } from "@/lib/revealBeat";
import { Confetti, FamilyIntro, RoundCard, WinnerScreen } from "@/components/ShowMoments";
import { HostPortrait } from "@/components/PlayerPhotos";
import { SoundButton, useSoundBlocked, useSoundEnabled } from "@/components/SoundButton";
import { FullscreenButton, useWakeLock } from "@/components/TvTools";
import Link from "next/link";
import { useAnnouncer } from "@/components/useAnnouncer";
import { useBoardSounds } from "@/components/useBoardSounds";
import { useHostVoice } from "@/components/useHostVoice";
import { useRevealBeat } from "@/components/useRevealBeat";
import { TeamColumns } from "@/components/TeamColumns";
import { WalkOnStage } from "@/components/WalkOn";
import type { RoomState } from "@/lib/protocol";
import { getSocket } from "@/lib/socket";
import { enableSound, isSoundBlocked, isSoundEnabled, playSoundCheck } from "@/lib/sound";

/** Tells the host whether their recorded welcome is really playing here. */
const reportWelcome = (playing: boolean) => getSocket().emit("board:welcome", { playing });

export function BoardScreen({ code }: { code: string }) {
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const soundOn = useSoundEnabled();
  const soundBlocked = useSoundBlocked();
  // What the host should hear about: sound is on AND actually playing.
  const soundWorking = soundOn && !soundBlocked;
  useWakeLock();
  const beat = useRevealBeat(state?.game ?? null);
  // The event that was on screen when the board opened: big moments only
  // play for events after it (not when someone reloads the TV mid-game).
  const [firstSeq, setFirstSeq] = useState<number | null>(null);
  if (firstSeq === null && state) setFirstSeq(state.game.lastEvent.seq);
  useBoardSounds(state, soundOn, beat, reportWelcome);
  // While a player talks into their phone, it should hear them and not the host.
  const answering = Boolean(state?.auto.listening);
  const { micOn, announce } = useHostVoice(soundOn, answering);
  useAnnouncer(state, soundWorking, beat, micOn);
  const micBadge = micOn && !answering && soundOn && <p className="on-air">🎤 The host is talking</p>;
  // The site address, for the QR code. Empty during server rendering; that's
  // fine because the QR only shows once the room state arrives in the browser.
  const [origin] = useState(() => (typeof window === "undefined" ? "" : window.location.origin));

  useEffect(() => {
    const socket = getSocket();
    const onConnect = async () => {
      const result = await socket.emitWithAck("board:watch", { code, soundOn: isSoundEnabled() && !isSoundBlocked() });
      setError(result.ok ? null : result.error);
      if (result.ok) announce();
    };
    const onClosed = () => setError("This room has closed. Start a new one from the host screen.");
    socket.on("connect", onConnect);
    socket.on("room:state", setState);
    socket.on("room:closed", onClosed);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("room:state", setState);
      socket.off("room:closed", onClosed);
    };
  }, [code, announce]);

  // Tell the server whether this TV's sound is on, so the host can be warned.
  useEffect(() => {
    getSocket().emit("board:sound", { on: soundWorking });
  }, [soundWorking]);

  // If the browser paused the sound, any tap on the TV brings it back.
  useEffect(() => {
    if (!soundBlocked) return;
    window.addEventListener("pointerdown", enableSound);
    return () => window.removeEventListener("pointerdown", enableSound);
  }, [soundBlocked]);

  // The host's "Test the TV sound" button.
  useEffect(() => {
    const socket = getSocket();
    const onCheck = () => playSoundCheck();
    socket.on("room:soundCheck", onCheck);
    return () => {
      socket.off("room:soundCheck", onCheck);
    };
  }, []);

  // The "tap to start the show" screen: one tap turns on sound and full screen.
  const [started, setStarted] = useState(false);
  const startScreen =
    !started && !soundOn ? (
      <StartShow
        onStart={() => {
          enableSound();
          document.documentElement.requestFullscreen?.().catch(() => {});
          setStarted(true);
        }}
        onSkip={() => setStarted(true)}
      />
    ) : soundBlocked ? (
      <SoundPaused onTap={enableSound} />
    ) : null;

  if (error) return <main className="screen board"><p className="error">{error}</p></main>;
  if (!state) return <main className="screen board"><p className="hint">Loading board…</p></main>;

  const joinUrl = `${origin}/play?code=${state.code}`;
  const host = origin.replace(/^https?:\/\//, "");

  if (state.game.phase !== "lobby") {
    const { game } = state;
    const fresh = firstSeq !== null && game.lastEvent.seq !== firstSeq;
    const event = fresh ? game.lastEvent.type : null;
    const celebrate = event === "award" || event === "end" || event === "fastWin" || event === "trophy";
    return (
      <main className="screen board">
        <div className="board-tools">
          <FullscreenButton />
          <SoundButton />
        </div>
        {game.phase === "fastRound" ? (
          <FastRoundBoard state={state} showTurn={fresh} />
        ) : game.awards?.current ? (
          <AwardCard key={`award-${game.lastEvent.seq}`} state={state} award={game.awards.current} />
        ) : game.phase === "gameOver" ? (
          <WinnerScreen state={state} />
        ) : (
          <GameBoard state={state} beat={beat} showTurn={fresh} />
        )}
        {event === "start" &&
          game.phase === "faceoff" &&
          (game.round === 1 ? (
            <FamilyIntro key={game.lastEvent.seq} state={state} />
          ) : (
            <RoundCard state={state} />
          ))}
        {celebrate && (
          <Confetti key={`confetti-${game.lastEvent.seq}`} delay={(event === "trophy" ? AWARD_REVEAL_MS : beat?.seq === game.lastEvent.seq ? BEAT_MS : 0) / 1000} />
        )}
        <CheerOverlay soundOn={soundOn} />
        {micBadge}
        {startScreen}
        <p className="corner-code">
          Join: {host}/play · <strong>{state.code}</strong>
        </p>
      </main>
    );
  }

  return (
    <main className="screen board">
      <div className="board-tools">
        <FullscreenButton />
        <SoundButton />
      </div>
      <h1 className="title">Holiday Face-Off</h1>
      <div className="join-panel">
        {origin && <QRCodeSVG value={joinUrl} size={180} marginSize={2} className="qr" />}
        <div>
          <p className="join-instructions">
            Scan to join, or go to <strong>{host}/play</strong>
          </p>
          <p className="room-code-label">
            Room code <span className="room-code huge">{state.code}</span>
          </p>
        </div>
      </div>
      <TeamColumns state={state} size="large" />
      {state.welcomePlayedMs !== null && <Welcome state={state} />}
      {state.walkOn && <WalkOnStage key={state.walkOn.id} state={state} walkOn={state.walkOn} />}
      {state.walkOn && <CheerOverlay soundOn={soundOn} />}
      {micBadge}
      {startScreen}
      {!state.hostConnected && <p className="hint">Waiting for the host to reconnect…</p>}
      <p className="hint tv-help-link">
        Not on the TV yet? <Link href="/tv">How to put this on your TV</Link>
      </p>
    </main>
  );
}

/** Fills the TV while the host's recorded welcome plays, just before round 1. */
function Welcome({ state }: { state: RoomState }) {
  return (
    <div className="family-intro show-welcome" aria-live="polite">
      <p className="eyebrow">Welcome to</p>
      <p className="family-intro-name">Holiday Face-Off</p>
      <HostPortrait state={state} />
    </div>
  );
}

/** Covers the TV until someone taps it, because browsers only allow sound after a tap. */
function StartShow({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  return (
    <div className="start-show" role="dialog" aria-label="Start the show">
      <button className="start-show-tap" onClick={onStart} autoFocus>
        <span className="start-show-title">Holiday Face-Off</span>
        <span className="start-show-cta">🔊 Tap to start the show</span>
        <span className="hint">Turns on the music and sound, and goes full screen</span>
      </button>
      <button className="link-button" onClick={onSkip}>
        Continue without sound
      </button>
    </div>
  );
}

/** The browser paused the sound mid-game: one tap anywhere brings it back. */
function SoundPaused({ onTap }: { onTap: () => void }) {
  return (
    <button className="sound-paused" onClick={onTap}>
      🔇 The sound was paused by the browser. Tap anywhere to bring it back.
    </button>
  );
}
