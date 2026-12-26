"use client";

// The phone screen: join with a room code and name, then pick a team.
// Rendered only in the browser (see page.tsx), because it reads localStorage.
import { useEffect, useState, type FormEvent } from "react";
import { AnswerPad, ChoicePad, MicTest } from "@/components/AnswerPad";
import { useWakeLock } from "@/components/TvTools";
import { FastRoundBoard } from "@/components/FastRoundBoard";
import { FaceoffClock } from "@/components/ShowMoments";
import { PhoneBoard, Scoreboard } from "@/components/GameBoard";
import { useRevealBeat } from "@/components/useRevealBeat";
import { SelfieCard, type SelfieDraft } from "@/components/SelfieCard";
import { WalkOnCard, WalkOnNotice } from "@/components/WalkOnCard";
import type { LookId } from "@/lib/looks";
import type { EntranceId } from "@/lib/walkOn";
import { YoureIn } from "@/components/YoureIn";
import { TeamColumns } from "@/components/TeamColumns";
import { enableSound, playBuzzIn } from "@/lib/sound";
import { CheerBar } from "@/components/Cheers";
import { statusLine } from "@/lib/status";
import type { Result, RoomState, TeamId } from "@/lib/protocol";
import { TEAM_IDS } from "@/lib/protocol";
import { getSocket } from "@/lib/socket";

const STORAGE_KEY = "hfo-player";

const patientSocket = () => getSocket().timeout(8000);
type PatientSocket = ReturnType<typeof patientSocket>;

interface SavedPlayer {
  code: string;
  name: string;
  playerToken: string;
}

function loadSaved(): SavedPlayer | null {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    return null;
  }
}

export function PlayScreen() {
  // Pre-fill the form: code from the QR link, name from last time.
  const [fromLink] = useState(() => new URLSearchParams(window.location.search).get("code"));
  const [code, setCode] = useState(() => fromLink ?? loadSaved()?.code ?? "");
  const [name, setName] = useState(() => loadSaved()?.name ?? "");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [state, setState] = useState<RoomState | null>(null);

  const join = async (joinCode: string, joinName: string, playerToken?: string) => {
    setJoining(true);
    const result = await getSocket().emitWithAck("player:join", {
      code: joinCode,
      name: joinName,
      playerToken,
    });
    setJoining(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setError(null);
    setPlayerId(result.data.playerId);
    const saved: SavedPlayer = { code: joinCode.trim().toUpperCase(), name: joinName, playerToken: result.data.playerToken };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    return true;
  };

  useEffect(() => {
    const socket = getSocket();

    // After any (re)connect, quietly rejoin if this phone was already in this room.
    const onConnect = async () => {
      const current = loadSaved();
      if (!current || (fromLink && fromLink.toUpperCase() !== current.code)) return;
      const ok = await join(current.code, current.name, current.playerToken);
      if (!ok) {
        localStorage.removeItem(STORAGE_KEY);
        setError(null); // old room is gone; just show the form
      }
    };
    const onClosed = () => {
      localStorage.removeItem(STORAGE_KEY);
      setPlayerId(null);
      setState(null);
      setError("That room has closed. Ask the host for a new code.");
    };

    socket.on("connect", onConnect);
    socket.on("room:state", setState);
    socket.on("room:closed", onClosed);
    if (socket.connected) onConnect();
    return () => {
      socket.off("connect", onConnect);
      socket.off("room:state", setState);
      socket.off("room:closed", onClosed);
    };
  }, [fromLink]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const saved = loadSaved();
    const sameRoom = saved && saved.code === code.trim().toUpperCase();
    join(code, name, sameRoom ? saved.playerToken : undefined);
  };

  // The "You're in!" message is on screen. It takes itself away again.
  const [justIn, setJustIn] = useState(false);

  const pickTeam = async (team: TeamId) => {
    const result = await getSocket().emitWithAck("player:pickTeam", { team });
    if (!result.ok) return setError(result.error);
    setError(null);
    // Only the first pick in the lobby: switching teams, or coming back later, isn't news.
    if (!me?.team && g?.phase === "lobby") setJustIn(true);
  };

  // With a person hosting, answering on the phone is an extra: closed until a player opens it.
  const [phonePad, setPhonePad] = useState(false);

  // Players keep looking at the TV, so don't let the phone fall asleep before their turn.
  useWakeLock();

  // The selfie being dressed up. Kept here so it isn't lost if the game starts meanwhile.
  const [draft, setDraft] = useState<SelfieDraft | null>(null);

  // Sends one of this player's choices. Returns what went wrong, if anything.
  const sendAsMe = async (step: (socket: PatientSocket) => Promise<Result<null>>, failed: string): Promise<string | null> => {
    const saved = loadSaved();
    if (!saved) return "Join a room first.";
    // Phones often drop the connection while the camera app is open. Joining
    // again first (as the same player) makes sure the server knows who this is.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const socket = patientSocket();
        const joined = await socket.emitWithAck("player:join", saved);
        if (!joined.ok) return joined.error;
        const result = await step(socket);
        return result.ok ? null : result.error;
      } catch {
        // Timed out or lost the connection: try once more.
      }
    }
    return failed;
  };

  /** With null, removes the selfie. */
  const sendPhoto = (photo: string | null, look?: LookId) =>
    sendAsMe(
      (socket) => socket.emitWithAck("player:setPhoto", { photo, look }),
      "Couldn't send your photo. Check your connection and try again.",
    );
  const sendWalkOn = (nickname: string, entrance: EntranceId | null) =>
    sendAsMe(
      (socket) => socket.emitWithAck("player:setWalkOn", { nickname, entrance }),
      "Couldn't save that. Check your connection and try again.",
    );

  // Buzz the phone when it becomes this player's turn (face-off, answering, or the Fast Round).
  const me = state?.players.find((p) => p.id === playerId);
  const g = state?.game;
  const myTurn = Boolean(
    g &&
      me?.team &&
      ((g.phase === "faceoff" &&
        !g.faceoff.winner &&
        g.faceoffPlayers[me.team] === me.name &&
        // Time to buzz, or to answer (but not a second nudge for whoever just buzzed).
        (g.faceoff.turn ? g.faceoff.turn === me.team && g.buzz?.playerId !== me.id : !g.buzz)) ||
        (g.phase === "play" && g.controllingTeam === me.team && g.upNext === me.name) ||
        (g.phase === "fastRound" && g.fast?.stage === "ready" && g.fast.players[g.fast.turn] === me.name)),
  );
  useEffect(() => {
    if (myTurn) navigator.vibrate?.([150, 80, 150]);
  }, [myTurn]);
  // Same "survey says…" pause as the TV, so the phone board never spoils a reveal.
  const beat = useRevealBeat(state?.game ?? null);

  const buzz = async () => {
    // Turn sound on right away, while the tap is still "fresh". iPhones only
    // allow sound to start during the tap itself, not after waiting for the
    // server, which is why phone buzzers used to be silent.
    enableSound();
    const result = await getSocket().emitWithAck("player:buzz");
    if (!result.ok) return;
    navigator.vibrate?.(200); // a little buzz on phones that support it
    playBuzzIn();
  };

  if (playerId && state && state.game.phase === "fastRound" && state.game.fast) {
    const me = state.players.find((p) => p.id === playerId);
    const fast = state.game.fast;
    const myTurn = fast.players[fast.turn] === me?.name && fast.stage !== "done" && fast.stage !== "pickPlayer";
    return (
      <main className="screen phone">
        <p className="eyebrow">
          {me?.name} · {me?.team ? state.teams[me.team].name : "Watching"}
        </p>
        {state.auto.mode === "off" && myTurn && <p className="your-turn">You&apos;re up! Listen to the host.</p>}
        <AnswerPad key={state.game.lastEvent.seq} state={state} playerId={playerId} turn={state.game.lastEvent.seq} />
        <ChoicePad state={state} playerId={playerId} />
        <FastRoundBoard state={state} compact />
        {!myTurn && <CheerBar />}
      </main>
    );
  }

  if (playerId && state && state.game.phase !== "lobby") {
    const me = state.players.find((p) => p.id === playerId);
    const { game } = state;
    const iBuzzed = game.buzz?.playerId === playerId;
    // The server only accepts a buzz from this round's face-off player, so
    // everyone else sees who is up instead of a buzzer that would fail.
    const facingOff = me?.team ? game.faceoffPlayers[me.team] : null;
    const facingOffHere = state.players.some((p) => p.name === facingOff && p.connected);
    const iFaceOff = facingOff === null || facingOff === me?.name || !facingOffHere;
    const buzzerLive = game.buzz === null && game.faceoff.winner === null;
    // Players answer on their phones once the TV has shown the last answer. With a
    // person hosting that's optional, so everything else stays as it was.
    const autoOn = state.auto.mode !== "off";
    const maySpeak = state.auto.speakerIds.includes(playerId) && !beat;
    const iAnswer = autoOn && maySpeak;
    const iAmUp = game.phase === "play" && game.controllingTeam === me?.team && game.upNext === me?.name;
    return (
      <main className="screen phone">
        <p className="eyebrow">
          {me?.name} · {me?.team ? state.teams[me.team].name : "No team"}
        </p>
        <Scoreboard state={state} />
        {game.prompt && <h2 className="prompt small">{game.prompt}</h2>}

        {/* The buzzer comes first, right under the question, so it's easy to find. */}
        {game.phase === "faceoff" && !game.faceoff.winner && me?.team && iFaceOff && !iAnswer && (
          <div className="buzzer-zone">
            {/* Once the buzz is used up, players answer in turn: the other side after the
                first answer, or the next teammates after a pair both miss. */}
            {game.faceoff.turn && game.faceoff.turn !== game.buzz?.team ? (
              <p className="your-turn">
                {game.faceoff.turn === me.team
                  ? autoOn
                    ? "Get ready, you're next!"
                    : "Your turn: say your answer out loud!"
                  : `${game.faceoffPlayers[game.faceoff.turn] ?? "The other team"} is answering…`}
              </p>
            ) : (
              <>
                <p className="your-turn">You&apos;re facing off!</p>
                <button
                  className={`buzzer ${iBuzzed ? "won" : ""} ${buzzerLive ? "live" : ""}`}
                  disabled={!buzzerLive}
                  onClick={buzz}
                >
                  {iBuzzed ? "You're first!" : game.buzz ? "Too late!" : "BUZZ"}
                </button>
              </>
            )}
            {iBuzzed && <FaceoffClock endsAt={game.faceoff.clockEndsAt} />}
          </div>
        )}
        {game.phase === "faceoff" && me?.team && !iFaceOff && facingOff && (
          <p className="hint">
            {facingOff} is facing off for your team. No shouting out answers!
          </p>
        )}
        {iAmUp && !autoOn && <p className="your-turn">You&apos;re up! Give your answer.</p>}
        {maySpeak && !autoOn && !phonePad && (
          <button className="button button-secondary small" onClick={() => setPhonePad(true)}>
            🎤 Too loud? Answer on your phone
          </button>
        )}
        {(iAnswer || (maySpeak && phonePad)) && (
          <AnswerPad key={game.lastEvent.seq} state={state} playerId={playerId} turn={game.lastEvent.seq} />
        )}
        {!beat && <ChoicePad state={state} playerId={playerId} />}

        <PhoneBoard state={state} beat={beat} />
        <p className="status-banner">{statusLine(state)}</p>
        {!me?.team && (
          <>
            <p className="hint">The game has started. Pick a team to jump in:</p>
            <div className="team-buttons">
              {TEAM_IDS.map((team) => (
                <button key={team} className={`button team-button team-${team}`} onClick={() => pickTeam(team)}>
                  {state.teams[team].name}
                </button>
              ))}
            </div>
            {error && <p className="error">{error}</p>}
          </>
        )}
        {me?.team && game.phase !== "gameOver" && <SelfieCard player={me} onSend={sendPhoto} draft={draft} setDraft={setDraft} compact />}
        {!(game.phase === "faceoff" && iFaceOff && me?.team) && <CheerBar />}
      </main>
    );
  }

  if (playerId && state) {
    const me = state.players.find((p) => p.id === playerId);
    const hosted = state.auto.mode === "off";
    const micTest = me?.team && (!hosted || state.auto.phoneAnswers) && <MicTest optional={hosted} />;
    return (
      <main className="screen phone">
        <p className="eyebrow">Room {state.code}</p>
        <h1>Hi, {me?.name}! 👋</h1>
        {state.walkOn && (
          <>
            <WalkOnNotice walkOn={state.walkOn} players={state.players} teams={state.teams} playerId={playerId} />
            <CheerBar kinds={["clap", "haha"]} />
          </>
        )}
        <p className="hint">{me?.team ? "You can switch teams until the game starts." : "Pick your team:"}</p>
        <div className="team-buttons">
          {TEAM_IDS.map((team) => (
            <button
              key={team}
              className={`button team-button team-${team} ${me?.team === team ? "selected" : ""}`}
              onClick={() => pickTeam(team)}
            >
              {state.teams[team].name}
            </button>
          ))}
        </div>
        {error && <p className="error">{error}</p>}
        {justIn && <YoureIn onDone={() => setJustIn(false)} />}
        {/* Without a host, everyone answers on their phone, so the microphone comes first.
            With one it's an extra, so it waits below the fun parts. */}
        {!hosted && micTest}
        {me?.team && <SelfieCard player={me} onSend={sendPhoto} draft={draft} setDraft={setDraft} nudge={!state.walkOn} />}
        {me?.team && state.walkOns && <WalkOnCard player={me} players={state.players} onSave={sendWalkOn} />}
        {hosted && micTest}
        <TeamColumns state={state} myPlayerId={playerId} />
      </main>
    );
  }

  return (
    <main className="screen phone">
      <h1 className="title small">Holiday Face-Off</h1>
      <form className="join-form" onSubmit={onSubmit}>
        <label>
          Room code
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCD"
            maxLength={4}
            autoCapitalize="characters"
            autoComplete="off"
            inputMode="text"
            required
          />
        </label>
        <label>
          Your name
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Aunt Linda"
            maxLength={16}
            autoComplete="nickname"
            required
          />
        </label>
        <button className="button" type="submit" disabled={joining}>
          {joining ? "Joining…" : "Join"}
        </button>
      </form>
      {error && <p className="error">{error}</p>}
    </main>
  );
}
