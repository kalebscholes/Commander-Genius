import { randomBytes, randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import type {
  ClientMessage,
  PlayerSnapshot,
  RGBColor,
  RaceStatus,
  ServerMessage,
  VorticonEpisode,
} from "./protocol.js";

// High-contrast 16-color EGA palette swatches for auto-assigned ghost colors
const EGA_GHOST_SWATCHES: RGBColor[] = [
  [85, 255, 255],  // Light Cyan
  [255, 85, 255],  // Light Magenta
  [85, 255, 85],   // Light Green
  [255, 255, 85],  // Yellow
  [255, 85, 85],   // Light Red
  [85, 85, 255],   // Light Blue
  [255, 170, 85],  // Bright Amber
  [255, 255, 255], // Bright White
];

function clampByte(n: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function sanitizeColor(color: RGBColor | undefined, fallback: RGBColor): RGBColor {
  if (!Array.isArray(color) || color.length !== 3) return fallback;
  return [
    clampByte(color[0], fallback[0]),
    clampByte(color[1], fallback[1]),
    clampByte(color[2], fallback[2]),
  ];
}

function sanitizeName(raw: string | undefined, playerId: number): string {
  const cleaned = (raw ?? "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, 14);
  return cleaned || `KEEN_${playerId}`;
}

interface PeerEntry {
  connId: string;
  socket: WebSocket;
  player: PlayerSnapshot;
}

export class RaceRoom {
  private nextPlayerId = 1;
  private peers = new Map<string, PeerEntry>();
  private hostId = 0;
  private episode: VorticonEpisode = 1;
  private status: RaceStatus = "lobby";
  private raceStartAt: number | null = null;
  private rngSeed: number | null = null;

  constructor(readonly roomId: string) {}

  get connectionCount(): number {
    return this.peers.size;
  }

  isEmpty(): boolean {
    return this.peers.size === 0;
  }

  private send(socket: WebSocket, msg: ServerMessage) {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(msg));
    }
  }

  private broadcast(msg: ServerMessage, excludeConnId?: string) {
    const payload = JSON.stringify(msg);
    for (const peer of this.peers.values()) {
      if (excludeConnId && peer.connId === excludeConnId) continue;
      if (peer.socket.readyState === WebSocket.OPEN) {
        peer.socket.send(payload);
      }
    }
  }

  private getPlayersList(): PlayerSnapshot[] {
    return Array.from(this.peers.values(), (p) => p.player);
  }

  addPeer(socket: WebSocket): string {
    const connId = randomUUID();
    const playerId = this.nextPlayerId++;
    const defaultColor = EGA_GHOST_SWATCHES[(playerId - 1) % EGA_GHOST_SWATCHES.length];

    const player: PlayerSnapshot = {
      playerId,
      connId,
      name: `KEEN_${playerId}`,
      color: defaultColor,
      alpha: 165,
      ready: false,
      levelId: -1,
      completedMask: 0,
      itemsMask: 0,
      finishedMs: null,
    };

    this.peers.set(connId, { connId, socket, player });
    if (this.hostId === 0) {
      this.hostId = playerId;
    }

    this.send(socket, {
      type: "welcome",
      selfId: playerId,
      hostId: this.hostId,
      episode: this.episode,
      status: this.status,
      raceStartAt: this.raceStartAt,
      rngSeed: this.rngSeed,
      players: this.getPlayersList(),
    });

    this.broadcast(
      {
        type: "player_joined",
        player,
        hostId: this.hostId,
      },
      connId
    );

    return connId;
  }

  handleMessage(connId: string, raw: string) {
    const peer = this.peers.get(connId);
    if (!peer) return;
    const { player } = peer;

    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(peer.socket, { type: "error", message: "MALFORMED PACKET PAYLOAD" });
      return;
    }

    switch (msg.type) {
      case "join": {
        player.name = sanitizeName(msg.name, player.playerId);
        if (msg.color) {
          player.color = sanitizeColor(msg.color, player.color);
        }
        if (typeof msg.alpha === "number") {
          player.alpha = clampByte(msg.alpha, player.alpha);
        }
        this.broadcast({ type: "player_updated", player });
        break;
      }

      case "update_profile": {
        if (typeof msg.name === "string") {
          player.name = sanitizeName(msg.name, player.playerId);
        }
        if (msg.color) {
          player.color = sanitizeColor(msg.color, player.color);
        }
        if (typeof msg.alpha === "number") {
          player.alpha = clampByte(msg.alpha, player.alpha);
        }
        this.broadcast({ type: "player_updated", player });
        break;
      }

      case "set_episode": {
        if (player.playerId !== this.hostId) return;
        if (msg.episode === 1 || msg.episode === 2 || msg.episode === 3) {
          this.episode = msg.episode;
          this.broadcast({ type: "episode_changed", episode: this.episode });
        }
        break;
      }

      case "set_ready": {
        player.ready = Boolean(msg.ready);
        this.broadcast({ type: "player_updated", player });
        break;
      }

      case "start_race": {
        if (player.playerId !== this.hostId) return;
        const countdownSeconds = Math.max(1, Math.min(10, Math.round(msg.countdownSeconds ?? 3)));
        const rngSeed = randomBytes(4).readUInt32BE(0);

        const now = Date.now();
        this.rngSeed = rngSeed;
        this.raceStartAt = now + countdownSeconds * 1000;
        this.status = "countdown";

        for (const entry of this.peers.values()) {
          entry.player.levelId = 0;
          entry.player.completedMask = 0;
          entry.player.itemsMask = 0;
          entry.player.finishedMs = null;
        }

        this.broadcast({
          type: "race_start",
          rngSeed,
          countdownSeconds,
          serverNow: now,
          raceStartAt: this.raceStartAt,
        });
        break;
      }

      case "reset_race": {
        if (player.playerId !== this.hostId) return;
        this.status = "lobby";
        this.raceStartAt = null;
        this.rngSeed = null;
        for (const entry of this.peers.values()) {
          entry.player.ready = false;
          entry.player.levelId = -1;
          entry.player.completedMask = 0;
          entry.player.itemsMask = 0;
          entry.player.finishedMs = null;
        }
        this.broadcast({ type: "race_reset" });
        break;
      }

      case "telemetry": {
        this.broadcast(
          {
            type: "peer_telemetry",
            playerId: player.playerId,
            levelId: msg.levelId,
            x: msg.x,
            y: msg.y,
            spriteFrame: msg.spriteFrame,
            direction: msg.direction,
          },
          connId
        );

        const finishedBit = (msg.itemsMask & (1 << 4)) !== 0;
        let finishedJustNow = false;
        if (finishedBit && player.finishedMs === null && this.raceStartAt !== null) {
          player.finishedMs = Math.max(0, Date.now() - this.raceStartAt);
          finishedJustNow = true;
        }

        if (
          player.levelId !== msg.levelId ||
          player.completedMask !== msg.completedMask ||
          player.itemsMask !== msg.itemsMask ||
          finishedJustNow
        ) {
          player.levelId = msg.levelId;
          player.completedMask = msg.completedMask;
          player.itemsMask = msg.itemsMask;

          this.broadcast({
            type: "splits_update",
            playerId: player.playerId,
            levelId: player.levelId,
            completedMask: player.completedMask,
            itemsMask: player.itemsMask,
            finishedMs: player.finishedMs,
          });
        }
        break;
      }
    }
  }

  removePeer(connId: string) {
    const leaving = this.peers.get(connId);
    if (!leaving) return;

    this.peers.delete(connId);
    if (this.hostId === leaving.player.playerId) {
      const nextPeer = this.peers.values().next().value as PeerEntry | undefined;
      this.hostId = nextPeer ? nextPeer.player.playerId : 0;
    }

    this.broadcast({
      type: "player_left",
      playerId: leaving.player.playerId,
      hostId: this.hostId,
    });
  }
}
