"use client";

// Player selfies: keeps the pictures the server sent to this screen, and draws
// them. Players without one simply show their name, so nothing here is required.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { PlayerPhoto as Photo, PublicPlayer, RoomState } from "@/lib/protocol";
import { getSocket } from "@/lib/socket";
import { LOOKS } from "@/lib/looks";
import { turnPhoto } from "@/lib/turnPhoto";
import { Dressed } from "./LookArt";

type Photos = Record<string, Photo>;
const PhotoContext = createContext<Photos>({});

/** Listens for selfies, and forgets each one as soon as the room no longer has it. */
export function PhotoProvider({ children }: { children: ReactNode }) {
  const [photos, setPhotos] = useState<Photos>({});

  useEffect(() => {
    const socket = getSocket();
    const onPhoto = (photo: Photo) => setPhotos((old) => ({ ...old, [photo.playerId]: photo }));
    const onState = ({ players }: RoomState) =>
      setPhotos((old) => {
        const kept = Object.values(old).filter((photo) =>
          players.some((p) => p.id === photo.playerId && p.photo === photo.version),
        );
        // Returning the same object tells React nothing changed.
        return kept.length === Object.keys(old).length
          ? old
          : Object.fromEntries(kept.map((photo) => [photo.playerId, photo]));
      });
    const onClosed = () => setPhotos({});
    socket.on("room:photo", onPhoto);
    socket.on("room:state", onState);
    socket.on("room:closed", onClosed);
    return () => {
      socket.off("room:photo", onPhoto);
      socket.off("room:state", onState);
      socket.off("room:closed", onClosed);
    };
  }, []);

  return <PhotoContext.Provider value={photos}>{children}</PhotoContext.Provider>;
}

/** The selfie this screen has for a player, if any. */
export function usePlayerPhoto(player: PublicPlayer | undefined): Photo | null {
  const photo = useContext(PhotoContext)[player?.id ?? ""];
  return photo && photo.version === player?.photo ? photo : null;
}

/** A player's round photo, dressed in their look, or nothing if they skipped it. Their name is always next to it. */
export function PlayerPhoto({ player, size = "small" }: { player: PublicPlayer | undefined; size?: "small" | "big" }) {
  const photo = usePlayerPhoto(player);
  if (!photo) return null;
  return (
    <span className={`player-photo ${size}`}>
      <Dressed look={photo.look}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the picture is already in memory, so there's nothing for next/image to optimize */}
        <img className="player-face" src={photo.data} alt="" />
      </Dressed>
    </span>
  );
}

/** Where everyone gets a spot (walk-ons, the winner screen): their selfie, or their initial if they skipped it. */
export function PlayerPortrait({ player }: { player: PublicPlayer }) {
  const photo = usePlayerPhoto(player);
  if (photo) return <PlayerPhoto player={player} size="big" />;
  return (
    <span className="player-photo big">
      <span className="player-face player-initial" aria-hidden="true">
        {[...player.name][0]?.toUpperCase()}
      </span>
    </span>
  );
}

/** Pops a player's face up big on the TV when their turn starts, then gets out of the way. */
export function TurnPhoto({ state }: { state: RoomState }) {
  const turn = turnPhoto(state);
  const photo = usePlayerPhoto(turn?.player);
  if (!turn || !photo) return null;
  // Their own nickname, or else their costume's name.
  const title = turn.player.nickname ?? LOOKS[photo.look].title;
  return (
    <div className={`turn-photo team-${turn.player.team}`} style={{ animationDelay: `${turn.delayMs}ms` }}>
      <PlayerPhoto player={turn.player} size="big" />
      <p className="turn-photo-name">
        {title && <span className="turn-photo-title">{title}</span>}
        {turn.player.name}, you&apos;re up!
      </p>
    </div>
  );
}

/** On the round card: the two players facing off, if either has a selfie. */
export function FaceoffPhotos({ state }: { state: RoomState }) {
  const { A, B } = state.game.faceoffPlayers;
  const left = state.players.find((p) => p.name === A);
  const right = state.players.find((p) => p.name === B);
  if (!left || !right || (left.photo === null && right.photo === null)) return null;
  return (
    <div className="faceoff-photos">
      <p className="team-A">
        <PlayerPhoto player={left} size="big" />
        {left.name}
      </p>
      <span>vs</span>
      <p className="team-B">
        <PlayerPhoto player={right} size="big" />
        {right.name}
      </p>
    </div>
  );
}
