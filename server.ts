// The game server.
//
// One Node.js process does two jobs:
//   1. Serves the Next.js web pages (board, host and player screens).
//   2. Runs Socket.IO, which keeps a live two-way connection open with every
//      phone and screen, so the server can push updates instantly.
//
// We need this "custom server" because Next.js on its own only answers
// one-off requests; it can't hold WebSocket connections open.
import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";
import { registerSocketHandlers, type GameServer } from "./src/server/socketHandlers";
import { serverVersion } from "./src/lib/version";

const port = parseInt(process.env.PORT || "3000", 10);
const dev = process.env.NODE_ENV !== "production";

const httpServer = createServer();
const app = next({ dev, httpServer });
const handle = app.getRequestHandler();

async function main() {
  await app.prepare();

  httpServer.on("request", (req, res) => {
    // Socket.IO answers its own requests (under /socket.io/); Next.js gets the rest.
    if (req.url?.startsWith("/socket.io/")) return;

    // Health check: the hosting service calls this to confirm the server is up.
    if (req.url === "/healthz") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      res.end(`ok ${serverVersion()}`);
      return;
    }

    handle(req, res);
  });

  const io: GameServer = new Server(httpServer);
  registerSocketHandlers(io);

  httpServer.listen(port, () => {
    console.log(
      `> Holiday Face-Off running at http://localhost:${port} (${dev ? "development" : "production"})`,
    );
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
