import http from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { HighScoreStore, type HighScoreInput } from "./highScores.js";
import type { VorticonEpisode } from "./protocol.js";
import { RaceRoom } from "./room.js";
import { PlayStatsStore } from "./stats.js";

const HOST = process.env.HOST ?? "0.0.0.0";
const PORT = Number(process.env.PORT ?? 1999);
const HEARTBEAT_INTERVAL_MS = 30_000;
const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_HTTP_BODY_BYTES = 4 * 1024;

interface AliveWebSocket extends WebSocket {
  isAlive?: boolean;
}

const rooms = new Map<string, RaceRoom>();
const highScores = new HighScoreStore();
const playStats = new PlayStatsStore();

function parseRoomId(pathname: string): string | null {
  const match = pathname.match(/^\/race\/([A-Za-z0-9_-]{1,32})\/?$/i);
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

function sendJson(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks: Buffer[] = [];

    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_HTTP_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf-8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", (err) => reject(err));
  });
}

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  if (req.method === "GET" && url.pathname === "/health") {
    let connections = 0;
    for (const room of rooms.values()) {
      connections += room.connectionCount;
    }
    sendJson(res, 200, {
      status: "ok",
      rooms: rooms.size,
      connections,
      totalPlayTimeMs: playStats.getTotalPlayTimeMs(),
    });
    return;
  }

  if (url.pathname === "/api/stats/playtime" && req.method === "POST") {
    void readJsonBody(req)
      .then((payload) => {
        if (!payload || typeof payload !== "object") {
          sendJson(res, 400, { error: "INVALID_PAYLOAD" });
          return;
        }
        const deltaMs = (payload as { deltaMs?: unknown }).deltaMs;
        if (typeof deltaMs !== "number" || !Number.isFinite(deltaMs) || deltaMs <= 0) {
          sendJson(res, 400, { error: "INVALID_DELTA_MS" });
          return;
        }
        playStats.addPlayTimeMs(deltaMs, true);
        sendJson(res, 200, { totalPlayTimeMs: playStats.getTotalPlayTimeMs() });
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : "INVALID_BODY";
        const code = message === "BODY_TOO_LARGE" ? 413 : 400;
        sendJson(res, code, { error: message });
      });
    return;
  }

  const roomApiMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9_-]{1,32})\/?$/i);
  if (req.method === "GET" && roomApiMatch) {
    const roomId = roomApiMatch[1].toUpperCase();
    const room = rooms.get(roomId);
    if (!room) {
      sendJson(res, 404, { exists: false, roomId });
      return;
    }
    sendJson(res, 200, room.getSummary());
    return;
  }

  if (url.pathname === "/api/highscores") {
    if (req.method === "GET") {
      const epParam = url.searchParams.get("episode");
      if (epParam !== null) {
        const epNum = Number(epParam);
        if (epNum === 1 || epNum === 2 || epNum === 3) {
          sendJson(res, 200, {
            episode: epNum,
            entries: highScores.getEpisodeScores(epNum as VorticonEpisode),
          });
          return;
        }
        sendJson(res, 400, { error: "INVALID_EPISODE" });
        return;
      }
      sendJson(res, 200, { scores: highScores.getAllScores() });
      return;
    }

    if (req.method === "POST") {
      void readJsonBody(req)
        .then((payload) => {
          if (!payload || typeof payload !== "object") {
            sendJson(res, 400, { error: "INVALID_PAYLOAD" });
            return;
          }
          const result = highScores.record(payload as Partial<HighScoreInput>);
          if (!result) {
            sendJson(res, 400, { error: "INVALID_HIGH_SCORE_ENTRY" });
            return;
          }
          if (result.rank !== null) {
            for (const room of rooms.values()) {
              room.broadcastHighScores(result.entry.episode, result.entries);
            }
          }
          sendJson(res, 201, result);
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : "INVALID_BODY";
          const code = message === "BODY_TOO_LARGE" ? 413 : 400;
          sendJson(res, code, { error: message });
        });
      return;
    }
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

// Enforce competitive pace-gap & finisher grace timers and track active play time every second
const graceTimerInterval = setInterval(() => {
  const now = Date.now();
  let activePlayers = 0;
  for (const room of rooms.values()) {
    room.tickGraceTimers(now);
    activePlayers += room.activePlayingCount;
  }
  if (activePlayers > 0) {
    playStats.addPlayTimeMs(activePlayers * 1000);
  }
}, 1000);

function shutdown() {
  clearInterval(heartbeatTimer);
  clearInterval(graceTimerInterval);
  playStats.flushSync();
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
