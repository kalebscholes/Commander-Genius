import http from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { RaceRoom } from "./room.js";

const HOST = process.env.HOST ?? "0.0.0.0";
const PORT = Number(process.env.PORT ?? 1999);
const HEARTBEAT_INTERVAL_MS = 30_000;
const MAX_PAYLOAD_BYTES = 16 * 1024;

interface AliveWebSocket extends WebSocket {
  isAlive?: boolean;
}

const rooms = new Map<string, RaceRoom>();

function parseRoomId(pathname: string): string | null {
  const match = pathname.match(/^\/race\/([A-Za-z0-9_-]{1,32})\/?$/);
  if (!match) return null;
  return match[1].toUpperCase();
}

function getOrCreateRoom(roomId: string): RaceRoom {
  let room = rooms.get(roomId);
  if (!room) {
    room = new RaceRoom(roomId);
    rooms.set(roomId, room);
  }
  return room;
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "GET" && req.url?.startsWith("/health")) {
    let connections = 0;
    for (const room of rooms.values()) {
      connections += room.connectionCount;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: "ok",
        rooms: rooms.size,
        connections,
      })
    );
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain" });
  res.end("Not Found\n");
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_PAYLOAD_BYTES,
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const roomId = parseRoomId(url.pathname);
  if (!roomId) {
    socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    const aliveWs = ws as AliveWebSocket;
    aliveWs.isAlive = true;
    aliveWs.on("pong", () => {
      aliveWs.isAlive = true;
    });

    const room = getOrCreateRoom(roomId);
    const connId = room.addPeer(aliveWs);

    aliveWs.on("message", (data, isBinary) => {
      if (isBinary) return;
      room.handleMessage(connId, data.toString());
    });

    const cleanup = () => {
      room.removePeer(connId);
      if (room.isEmpty()) {
        rooms.delete(roomId);
      }
    };

    aliveWs.on("close", cleanup);
    aliveWs.on("error", cleanup);
  });
});

// Evict dead/half-open connections every 30 seconds
const heartbeatTimer = setInterval(() => {
  for (const client of wss.clients) {
    const aliveWs = client as AliveWebSocket;
    if (aliveWs.isAlive === false) {
      aliveWs.terminate();
      continue;
    }
    aliveWs.isAlive = false;
    aliveWs.ping();
  }
}, HEARTBEAT_INTERVAL_MS);

function shutdown() {
  clearInterval(heartbeatTimer);
  for (const client of wss.clients) {
    client.close(1001, "Server shutting down");
  }
  wss.close(() => {
    server.close(() => process.exit(0));
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

server.listen(PORT, HOST, () => {
  console.log(`[keen-ghost-race-server] Listening on ws://${HOST}:${PORT}/race/:roomId`);
});
