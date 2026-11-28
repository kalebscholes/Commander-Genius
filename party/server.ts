import type * as Party from "partykit/server";
import type {
  ClientMessage,
  PlayerSnapshot,
  RGBColor,
  RaceStatus,
  ServerMessage,
  VorticonEpisode,
} from "./protocol";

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

export default class GhostRaceServer implements Party.Server {
  private nextPlayerId = 1;
  private players = new Map<string, PlayerSnapshot>();
  private hostId = 0;
  private episode: VorticonEpisode = 1;
  private status: RaceStatus = "lobby";
  private raceStartAt: number | null = null;
  private rngSeed: number | null = null;

  constructor(readonly room: Party.Room) {}

  private send(conn: Party.Connection, msg: ServerMessage) {
    conn.send(JSON.stringify(msg));
  }

  private broadcast(msg: ServerMessage, excludeIds: string[] = []) {
    this.room.broadcast(JSON.stringify(msg), excludeIds);
  }

  onConnect(conn: Party.Connection) {
    const playerId = this.nextPlayerId++;
    const defaultColor = EGA_GHOST_SWATCHES[(playerId - 1) % EGA_GHOST_SWATCHES.length];

    const player: PlayerSnapshot = {
      playerId,
      connId: conn.id,
      name: `KEEN_${playerId}`,
      color: defaultColor,
      alpha: 165,
      ready: false,
      levelId: -1,
      completedMask: 0,
      itemsMask: 0,
      finishedMs: null,
    };

    this.players.set(conn.id, player);
    if (this.hostId === 0) {
      this.hostId = playerId;
    }

    this.send(conn, {
      type: "welcome",
      selfId: playerId,
      hostId: this.hostId,
      episode: this.episode,
      status: this.status,
      raceStartAt: this.raceStartAt,
      rngSeed: this.rngSeed,
      players: Array.from(this.players.values()),
    });

    this.broadcast(
      {
        type: "player_joined",
        player,
        hostId: this.hostId,
      },
      [conn.id]
    );
  }

  onMessage(raw: string, sender: Party.Connection) {
    const player = this.players.get(sender.id);
    if (!player) return;

    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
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
        const seedBytes = new Uint32Array(1);
        crypto.getRandomValues(seedBytes);
        const rngSeed = seedBytes[0] >>> 0;

        const now = Date.now();
        this.rngSeed = rngSeed;
        this.raceStartAt = now + countdownSeconds * 1000;
        this.status = "countdown";

        for (const p of this.players.values()) {
          p.levelId = 0;
          p.completedMask = 0;
          p.itemsMask = 0;
          p.finishedMs = null;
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
        for (const p of this.players.values()) {
          p.ready = false;
          p.levelId = -1;
          p.completedMask = 0;
          p.itemsMask = 0;
          p.finishedMs = null;
        }
        this.broadcast({ type: "race_reset" });
        break;
      }

      case "telemetry": {
        // Relay lightweight movement telemetry at 25 Hz to all other peers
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
          [sender.id]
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

  onClose(conn: Party.Connection) {
    const leaving = this.players.get(conn.id);
    if (!leaving) return;

    this.players.delete(conn.id);
    if (this.hostId === leaving.playerId) {
      const nextHost = this.players.values().next().value as PlayerSnapshot | undefined;
      this.hostId = nextHost ? nextHost.playerId : 0;
    }

    this.broadcast({
      type: "player_left",
      playerId: leaving.playerId,
      hostId: this.hostId,
    });
  }
}
