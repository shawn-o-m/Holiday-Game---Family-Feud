"use client";

// Player selfies: keeps the pictures the server sent to this screen, and draws
// them. Players without one simply show their name, so nothing here is required.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { PlayerPhoto as Photo, PublicPlayer, RoomState } from "@/lib/protocol";
import { getSocket } from "@/lib/socket";
import { turnPhoto } from "@/lib/turnPhoto";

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

/** A player's round photo, or nothing if they skipped it. Their name is always next to it. */
export function PlayerPhoto({ player, size = "small" }: { player: PublicPlayer | undefined; size?: "small" | "big" }) {
  const photos = useContext(PhotoContext);
  const photo = player && photos[player.id];
  if (!photo || photo.version !== player.photo) return null;
  // eslint-disable-next-line @next/next/no-img-element -- the picture is already in memory, so there's nothing for next/image to optimize
  return <img className={`player-photo ${size}`} src={photo.data} alt="" />;
}

/** Pops a player's face up big on the TV when their turn starts, then gets out of the way. */
export function TurnPhoto({ state }: { state: RoomState }) {
  const turn = turnPhoto(state);
  if (!turn || turn.player.photo === null) return null;
  return (
    <div className={`turn-photo team-${turn.player.team}`} style={{ animationDelay: `${turn.delayMs}ms` }}>
      <PlayerPhoto player={turn.player} size="big" />
      <p className="turn-photo-name">{turn.player.name}, you&apos;re up!</p>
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
