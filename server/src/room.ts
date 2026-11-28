import { randomBytes, randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import type {
  ClientMessage,
  LevelSplit,
  PlayerSnapshot,
  RGBColor,
  RaceMode,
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

function clampStartLevel(n: number, mode: RaceMode): number {
  const min = mode === "level_by_level" ? 1 : 0;
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(16, Math.round(n)));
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
  private raceMode: RaceMode = "full_episode";
  private startLevel = 0;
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
      score: 0,
      lives: 3,
      levelSplits: {},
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
      raceMode: this.raceMode,
      startLevel: this.startLevel,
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

      case "set_race_mode": {
        if (player.playerId !== this.hostId) return;
        if (msg.raceMode === "full_episode" || msg.raceMode === "level_by_level") {
          this.raceMode = msg.raceMode;
          this.startLevel =
            this.raceMode === "level_by_level"
              ? clampStartLevel(this.startLevel || 1, this.raceMode)
              : 0;
          this.broadcast({
            type: "race_mode_changed",
            raceMode: this.raceMode,
            startLevel: this.startLevel,
          });
        }
        break;
      }

      case "set_start_level": {
        if (player.playerId !== this.hostId) return;
        this.startLevel = clampStartLevel(msg.startLevel, this.raceMode);
        this.broadcast({
          type: "start_level_changed",
          startLevel: this.startLevel,
        });
        break;
      }

      case "set_ready": {
        player.ready = Boolean(msg.ready);
        this.broadcast({ type: "player_updated", player });
        break;
      }

      case "start_race": {
        if (player.playerId !== this.hostId) return;

        const unready = Array.from(this.peers.values())
          .filter((entry) => !entry.player.ready)
          .map((entry) => entry.player.name);
        if (unready.length > 0) {
          this.send(peer.socket, {
            type: "error",
            message: `CANNOT START RACE: WAITING FOR READY (${unready.join(", ")})`,
          });
          return;
        }

        const countdownSeconds = Math.max(1, Math.min(10, Math.round(msg.countdownSeconds ?? 3)));
        if (typeof msg.startLevel === "number") {
          this.startLevel = clampStartLevel(msg.startLevel, this.raceMode);
        }

        const rngSeed = randomBytes(4).readUInt32BE(0);
        const now = Date.now();
        this.rngSeed = rngSeed;
        this.raceStartAt = now + countdownSeconds * 1000;
        this.status = "countdown";

        for (const entry of this.peers.values()) {
          entry.player.ready = false;
          entry.player.levelId = this.startLevel;
          entry.player.completedMask = 0;
          entry.player.itemsMask = 0;
          entry.player.score = 0;
          entry.player.lives = 3;
          entry.player.levelSplits = {};
          entry.player.finishedMs = null;
        }

        this.broadcast({
          type: "race_start",
          rngSeed,
          countdownSeconds,
          raceMode: this.raceMode,
          startLevel: this.startLevel,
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
          entry.player.score = 0;
          entry.player.lives = 3;
          entry.player.levelSplits = {};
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

        const elapsedMs =
          this.raceStartAt !== null ? Math.max(0, Date.now() - this.raceStartAt) : 0;

        // Detect newly completed stages and capture per-stage time & score splits
        const newlyCompleted = msg.completedMask & ~player.completedMask;
        let splitsChanged = false;
        if (newlyCompleted !== 0) {
          const nextSplits: Record<number, LevelSplit> = { ...player.levelSplits };
          for (let lvl = 1; lvl <= 16; lvl++) {
            if ((newlyCompleted & (1 << lvl)) !== 0 && !nextSplits[lvl]) {
              nextSplits[lvl] = { timeMs: elapsedMs, score: msg.score };
              splitsChanged = true;
            }
          }
          if (splitsChanged) {
            player.levelSplits = nextSplits;
          }
        }

        // Determine finish condition based on active raceMode
        const episodeFinished = (msg.itemsMask & (1 << 4)) !== 0;
        const stageFinished =
          this.raceMode === "level_by_level" &&
          this.startLevel >= 1 &&
          (msg.completedMask & (1 << this.startLevel)) !== 0;

        let finishedJustNow = false;
        if (
          (episodeFinished || stageFinished) &&
          player.finishedMs === null &&
          this.raceStartAt !== null
        ) {
          player.finishedMs = elapsedMs;
          finishedJustNow = true;
        }

        const safeScore = Number.isFinite(msg.score) ? Math.max(0, Math.round(msg.score)) : player.score;
        const safeLives = Number.isFinite(msg.lives) ? Math.round(msg.lives) : player.lives;

        if (
          player.levelId !== msg.levelId ||
          player.completedMask !== msg.completedMask ||
          player.itemsMask !== msg.itemsMask ||
          player.score !== safeScore ||
          player.lives !== safeLives ||
          splitsChanged ||
          finishedJustNow
        ) {
          player.levelId = msg.levelId;
          player.completedMask = msg.completedMask;
          player.itemsMask = msg.itemsMask;
          player.score = safeScore;
          player.lives = safeLives;

          this.broadcast({
            type: "splits_update",
            playerId: player.playerId,
            levelId: player.levelId,
            completedMask: player.completedMask,
            itemsMask: player.itemsMask,
            score: player.score,
            lives: player.lives,
            levelSplits: player.levelSplits,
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
