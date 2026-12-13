// One shared Socket.IO connection per browser tab. Every screen uses this.
import { io, type Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "./protocol";

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: GameSocket | undefined;

export function getSocket(): GameSocket {
  socket ??= io();
  return socket;
}
