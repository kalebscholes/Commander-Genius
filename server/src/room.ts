import { randomBytes, randomUUID } from "node:crypto";
import { WebSocket } from "ws";
import type { HighScoreStore } from "./highScores.js";
import type {
  AchievementAward,
  ClientMessage,
  GameDifficulty,
  GraceReason,
  LevelSplit,
  PlayerSnapshot,
  RGBColor,
  RaceMode,
  RaceStatus,
  ServerMessage,
  VorticonEpisode,
} from "./protocol.js";

// 5-minute grace window for pace-gap and finisher warnings
const GRACE_DURATION_MS = 5 * 60 * 1000;
const PHOTO_FINISH_WINDOW_MS = 5_000;
const SODA_BREAK_PAUSE_MS = 45_000;
const BEAT_THE_CLOCK_TIERS_MS = [60_000, 45_000, 30_000, 20_000, 15_000, 10_000] as const;
const MAX_ACHIEVEMENT_STACK = 99;

// Client-reportable stage & gameplay achievements (server-authoritative match awards cannot be spoofed by clients)
const CLIENT_REPORTABLE_ACHIEVEMENT_IDS = new Set<string>([
  "trigger_shy",
  "yorp_whisperer",
  "mars_sweep",
  "not_a_scratch",
  "blaster_happy",
  "sugar_rush",
  "high_roller",
  "pogo_express",
  "last_helmet",
  "boing_boing",
  "one_up_wonder",
  "ship_mechanic",
  "galaxy_hopper",
  "by_the_book",
  "iron_keen",
  "hardcore_hero",
]);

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

// Collectible Episode 1 inventory bits: bit0=JOY, bit1=BAT, bit2=VAC, bit3=WHS, bit6=POGO
const PERSISTENT_ITEMS_MASK = (1 << 0) | (1 << 1) | (1 << 2) | (1 << 3) | (1 << 6);

function clampByte(n: number, fallback: number): number {
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(255, Math.round(n)));
}

function clampStartLevel(n: number, mode: RaceMode): number {
  const min = mode === "level_by_level" ? 1 : 0;
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(16, Math.round(n)));
}

function clampDifficulty(n: number): GameDifficulty {
  if (!Number.isFinite(n)) return 2;
  const clamped = Math.max(1, Math.min(6, Math.round(n)));
  return clamped as GameDifficulty;
}

function clampGraceMinutes(n: number): number {
  if (!Number.isFinite(n)) return 5;
  return Math.max(0, Math.min(30, Math.round(n)));
}

function clampPaceGapStages(n: number): number {
  if (!Number.isFinite(n)) return 2;
  return Math.max(1, Math.min(16, Math.round(n)));
}

function countCompletedLevels(mask: number): number {
  let count = 0;
  for (let lvl = 1; lvl <= 16; lvl++) {
    if ((mask & (1 << lvl)) !== 0) count++;
  }
  return count;
}

function sanitizeColor(color: RGBColor | undefined, fallback: RGBColor): RGBColor {
  if (!Array.isArray(color) || color.length !== 3) return fallback;
  return [
    clampByte(color[0], fallback[0]),
    clampByte(color[1], fallback[1]),
    clampByte(color[2], fallback[2]),
  ];
}

const RANDOM_PREFIXES = [
  "MARS", "YORP", "GARG", "POGO", "VORT", "KEEN", "RAY", "TANK",
  "ION", "STAR", "NEON", "FOOB", "MEEP", "ZAP", "MEGA", "ASTRO",
];

const RANDOM_SUFFIXES = [
  "ACE", "DASH", "JET", "KID", "PRO", "RUN", "BOT", "FOX",
  "REX", "MAX", "ZERO", "NOVA", "BOLT", "FLUX", "VEX", "KIX",
];

function generateRandomCallsign(): string {
  const pre = RANDOM_PREFIXES[Math.floor(Math.random() * RANDOM_PREFIXES.length)];
  const suf = RANDOM_SUFFIXES[Math.floor(Math.random() * RANDOM_SUFFIXES.length)];
  return `${pre}_${suf}`.slice(0, 14);
}

function colorsEqual(a: RGBColor, b: RGBColor): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function sanitizeName(raw: string | undefined, fallbackName: string): string {
  const cleaned = (raw ?? "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .slice(0, 14);
  return cleaned || fallbackName;
}

interface PeerEntry {
  connId: string;
  socket: WebSocket;
  player: PlayerSnapshot;
  activeStageId: number;
  stageEnteredAt: number | null;
  stageEnteredScore: number;
  isPaused: boolean;
  pauseStartedAt: number | null;
  pausedTotalMs: number;
  stagePausedTotalMs: number;
  achievementCounts: Record<string, number>;
}

export class RaceRoom {
  private nextPlayerId = 1;
  private peers = new Map<string, PeerEntry>();
  private hostId = 0;
  private episode: VorticonEpisode = 1;
  private difficulty: GameDifficulty = 2;
  private raceMode: RaceMode = "full_episode";
  private startLevel = 0;
  private graceMinutes = 5;
  private paceGapStages = 2;
  private status: RaceStatus = "lobby";
  private raceStartAt: number | null = null;
  private rngSeed: number | null = null;
  private firstDeathAwarded = false;
  private firstClearAwarded = false;
  private winnerFinishedMs: number | null = null;
  private sodaBreakAwardedPeers = new Set<number>();

  constructor(
    readonly roomId: string,
    private readonly highScores?: HighScoreStore
  ) {}

  private resetRoundAwardFlags() {
    this.firstDeathAwarded = false;
    this.firstClearAwarded = false;
    this.winnerFinishedMs = null;
    this.sodaBreakAwardedPeers.clear();
  }

  private awardAchievement(player: PlayerSnapshot, achievementId: string) {
    const peer = this.peers.get(player.connId);
    if (peer) {
      peer.achievementCounts[achievementId] = Math.min(
        999,
        (peer.achievementCounts[achievementId] ?? 0) + 1
      );
    }
    const existing = player.achievements.find((a) => a.id === achievementId);
    let count = 1;
    if (existing) {
      count = Math.min(MAX_ACHIEVEMENT_STACK, existing.count + 1);
      existing.count = count;
    } else {
      player.achievements.push({ id: achievementId, count: 1 });
    }
    this.broadcast({
      type: "achievement_unlocked",
      playerId: player.playerId,
      achievementId,
      count,
      achievements: player.achievements.map((a): AchievementAward => ({ ...a })),
    });
  }

  get connectionCount(): number {
    return this.peers.size;
  }

  get activePlayingCount(): number {
    if (this.status !== "racing") return 0;
    let count = 0;
    for (const peer of this.peers.values()) {
      if (
        !peer.isPaused &&
        !peer.player.droppedOut &&
        peer.player.finishedMs === null &&
        peer.player.runStartAt !== null
      ) {
        count++;
      }
    }
    return count;
  }

  isEmpty(): boolean {
    return this.peers.size === 0;
  }

  getSummary() {
    return {
      exists: true,
      roomId: this.roomId,
      episode: this.episode,
      difficulty: this.difficulty,
      raceMode: this.raceMode,
      startLevel: this.startLevel,
      graceMinutes: this.graceMinutes,
      paceGapStages: this.paceGapStages,
      status: this.status,
      playerCount: this.peers.size,
    };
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

  private pickDistinctRandomColor(): RGBColor {
    const used = Array.from(this.peers.values(), (p) => p.player.color);
    const available = EGA_GHOST_SWATCHES.filter(
      (swatch) => !used.some((c) => colorsEqual(c, swatch))
    );
    const pool = available.length > 0 ? available : EGA_GHOST_SWATCHES;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    return [picked[0], picked[1], picked[2]];
  }

  private clearAllPeerRunState() {
    this.resetRoundAwardFlags();
    for (const entry of this.peers.values()) {
      entry.player.ready = false;
      entry.player.levelId = -1;
      entry.player.lastWorldX = null;
      entry.player.lastWorldY = null;
      entry.player.completedMask = 0;
      entry.player.itemsMask = 0;
      entry.player.score = 0;
      entry.player.lives = 3;
      entry.player.levelSplits = {};
      entry.player.finishedMs = null;
      entry.player.runStartAt = null;
      entry.player.isPaused = false;
      entry.player.pausedTotalMs = 0;
      entry.player.pauseStartedAt = null;
      entry.player.graceDeadlineAt = null;
      entry.player.graceReason = null;
      entry.player.droppedOut = false;
      entry.player.dnfReason = null;
      entry.player.achievements = [];
      entry.activeStageId = 0;
      entry.stageEnteredAt = null;
      entry.stageEnteredScore = 0;
      entry.isPaused = false;
      entry.pauseStartedAt = null;
      entry.pausedTotalMs = 0;
      entry.stagePausedTotalMs = 0;
    }
  }

  addPeer(socket: WebSocket): string {
    const connId = randomUUID();
    const playerId = this.nextPlayerId++;
    const defaultColor = this.pickDistinctRandomColor();
    const defaultName = generateRandomCallsign();

    const player: PlayerSnapshot = {
      playerId,
      connId,
      name: defaultName,
      color: defaultColor,
      alpha: 165,
      ready: false,
      levelId: -1,
      lastWorldX: null,
      lastWorldY: null,
      completedMask: 0,
      itemsMask: 0,
      score: 0,
      lives: 3,
      levelSplits: {},
      finishedMs: null,
      runStartAt: null,
      isPaused: false,
      pausedTotalMs: 0,
      pauseStartedAt: null,
      graceDeadlineAt: null,
      graceReason: null,
      droppedOut: false,
      dnfReason: null,
      achievements: [],
    };

    this.peers.set(connId, {
      connId,
      socket,
      player,
      activeStageId: 0,
      stageEnteredAt: null,
      stageEnteredScore: 0,
      isPaused: false,
      pauseStartedAt: null,
      pausedTotalMs: 0,
      stagePausedTotalMs: 0,
      achievementCounts: {},
    });
    if (this.hostId === 0) {
      this.hostId = playerId;
    }

    const now = Date.now();
    const resolvedStatus: RaceStatus =
      this.status === "countdown" && this.raceStartAt !== null && now >= this.raceStartAt
        ? "racing"
        : this.status;

    this.send(socket, {
      type: "welcome",
      selfId: playerId,
      hostId: this.hostId,
      episode: this.episode,
      difficulty: this.difficulty,
      raceMode: this.raceMode,
      startLevel: this.startLevel,
      graceMinutes: this.graceMinutes,
      paceGapStages: this.paceGapStages,
      status: resolvedStatus,
      serverNow: now,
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
        player.name = sanitizeName(msg.name, player.name);
        if (msg.color) {
          player.color = sanitizeColor(msg.color, player.color);
        }
        if (typeof msg.alpha === "number") {
          player.alpha = clampByte(msg.alpha, player.alpha);
        }
        if (msg.achievementCounts && typeof msg.achievementCounts === "object") {
          for (const key of ["soda_break", "beat_the_clock"] as const) {
            const val = msg.achievementCounts[key];
            if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
              peer.achievementCounts[key] = Math.min(999, Math.floor(val));
            }
          }
        }
        this.broadcast({ type: "player_updated", player });
        break;
      }

      case "update_profile": {
        if (typeof msg.name === "string") {
          player.name = sanitizeName(msg.name, player.name);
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
        if (player.playerId !== this.hostId || this.status !== "lobby") return;
        if (msg.episode === 1 || msg.episode === 2 || msg.episode === 3) {
          this.episode = msg.episode;
          this.clearAllPeerRunState();
          this.broadcast({ type: "episode_changed", episode: this.episode });
        }
        break;
      }

      case "set_difficulty": {
        if (player.playerId !== this.hostId || this.status !== "lobby") return;
        const nextDifficulty = clampDifficulty(msg.difficulty);
        this.difficulty = nextDifficulty;
        this.clearAllPeerRunState();
        this.broadcast({ type: "difficulty_changed", difficulty: this.difficulty });
        break;
      }

      case "set_race_mode": {
        if (player.playerId !== this.hostId || this.status !== "lobby") return;
        if (msg.raceMode === "full_episode" || msg.raceMode === "level_by_level") {
          this.raceMode = msg.raceMode;
          this.startLevel =
            this.raceMode === "level_by_level"
              ? clampStartLevel(this.startLevel || 1, this.raceMode)
              : 0;
          this.clearAllPeerRunState();
          this.broadcast({
            type: "race_mode_changed",
            raceMode: this.raceMode,
            startLevel: this.startLevel,
          });
        }
        break;
      }

      case "set_start_level": {
        if (player.playerId !== this.hostId || this.status !== "lobby") return;
        this.startLevel = clampStartLevel(msg.startLevel, this.raceMode);
        this.broadcast({
          type: "start_level_changed",
          startLevel: this.startLevel,
        });
        break;
      }

      case "set_grace_config": {
        if (player.playerId !== this.hostId || this.status !== "lobby") return;
        this.graceMinutes = clampGraceMinutes(msg.graceMinutes);
        this.paceGapStages = clampPaceGapStages(msg.paceGapStages);
        this.broadcast({
          type: "grace_config_changed",
          graceMinutes: this.graceMinutes,
          paceGapStages: this.paceGapStages,
        });
        break;
      }

      case "set_ready": {
        if (this.status !== "lobby") return;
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
        this.resetRoundAwardFlags();

        for (const entry of this.peers.values()) {
          entry.player.ready = false;
          entry.player.levelId = this.startLevel;
          entry.player.lastWorldX = null;
          entry.player.lastWorldY = null;
          entry.player.completedMask = 0;
          entry.player.itemsMask =
            this.raceMode === "level_by_level"
              ? entry.player.itemsMask & PERSISTENT_ITEMS_MASK
              : 0;
          entry.player.score = 0;
          entry.player.lives = 3;
          entry.player.finishedMs = null;
          entry.player.runStartAt = this.raceStartAt;
          entry.player.isPaused = false;
          entry.player.pausedTotalMs = 0;
          entry.player.pauseStartedAt = null;
          entry.player.graceDeadlineAt = null;
          entry.player.graceReason = null;
          entry.player.droppedOut = false;
          entry.player.dnfReason = null;

          if (this.raceMode === "level_by_level") {
            // Keep previously completed stages & earned medals in this session, only clearing target stage if replayed
            const preserved: Record<number, LevelSplit> = { ...entry.player.levelSplits };
            delete preserved[this.startLevel];
            entry.player.levelSplits = preserved;
          } else {
            entry.player.levelSplits = {};
            entry.player.achievements = [];
          }

          entry.activeStageId = this.startLevel >= 1 ? this.startLevel : 0;
          entry.stageEnteredAt = this.startLevel >= 1 ? this.raceStartAt : null;
          entry.stageEnteredScore = 0;
          entry.isPaused = false;
          entry.pauseStartedAt = null;
          entry.pausedTotalMs = 0;
          entry.stagePausedTotalMs = 0;
        }

        this.broadcast({
          type: "race_start",
          rngSeed,
          countdownSeconds,
          difficulty: this.difficulty,
          raceMode: this.raceMode,
          startLevel: this.startLevel,
          serverNow: now,
          raceStartAt: this.raceStartAt,
        });
        break;
      }

      case "join_active_race": {
        if (
          this.status === "lobby" ||
          this.raceStartAt === null ||
          this.rngSeed === null ||
          player.droppedOut ||
          player.runStartAt !== null
        ) {
          break;
        }

        const now = Date.now();
        let countdownSeconds: number;
        let personalStartAt: number;
        if (now < this.raceStartAt) {
          // Align to the room's active initial countdown so everyone launches together
          countdownSeconds = Math.max(1, Math.ceil((this.raceStartAt - now) / 1000));
          personalStartAt = this.raceStartAt;
        } else {
          countdownSeconds = Math.max(1, Math.min(10, Math.round(msg.countdownSeconds ?? 3)));
          personalStartAt = now + countdownSeconds * 1000;
        }

        player.ready = false;
        player.levelId = this.startLevel;
        player.lastWorldX = null;
        player.lastWorldY = null;
        player.completedMask = 0;
        player.itemsMask = 0;
        player.score = 0;
        player.lives = 3;
        player.levelSplits = {};
        player.finishedMs = null;
        player.runStartAt = personalStartAt;
        player.isPaused = false;
        player.pausedTotalMs = 0;
        player.pauseStartedAt = null;
        player.graceDeadlineAt = null;
        player.graceReason = null;
        player.droppedOut = false;
        player.dnfReason = null;
        player.achievements = [];

        peer.activeStageId = this.startLevel >= 1 ? this.startLevel : 0;
        peer.stageEnteredAt = this.startLevel >= 1 ? personalStartAt : null;
        peer.stageEnteredScore = 0;
        peer.isPaused = false;
        peer.pauseStartedAt = null;
        peer.pausedTotalMs = 0;
        peer.stagePausedTotalMs = 0;

        this.broadcast({ type: "player_updated", player });

        this.send(peer.socket, {
          type: "race_start",
          rngSeed: this.rngSeed,
          countdownSeconds,
          difficulty: this.difficulty,
          raceMode: this.raceMode,
          startLevel: this.startLevel,
          serverNow: now,
          raceStartAt: personalStartAt,
          isLateJoin: true,
        });

        this.evaluateGraceTimers(now);
        break;
      }

      case "reset_race": {
        if (player.playerId !== this.hostId) return;
        this.status = "lobby";
        this.raceStartAt = null;
        this.rngSeed = null;
        this.clearAllPeerRunState();
        this.broadcast({ type: "race_reset" });
        break;
      }

      case "drop_out": {
        if (
          (this.status !== "countdown" && this.status !== "racing") ||
          player.droppedOut ||
          player.finishedMs !== null ||
          player.runStartAt === null
        ) {
          break;
        }

        player.droppedOut = true;
        player.dnfReason = "forfeit";
        player.ready = false;
        player.levelId = -1;
        player.lastWorldX = null;
        player.lastWorldY = null;
        player.completedMask = 0;
        player.itemsMask = 0;
        player.score = 0;
        player.lives = 0;
        player.levelSplits = {};
        player.finishedMs = null;
        player.isPaused = false;
        player.pausedTotalMs = 0;
        player.pauseStartedAt = null;
        player.graceDeadlineAt = null;
        player.graceReason = null;

        peer.activeStageId = 0;
        peer.stageEnteredAt = null;
        peer.stageEnteredScore = 0;
        peer.isPaused = false;
        peer.pauseStartedAt = null;
        peer.pausedTotalMs = 0;
        peer.stagePausedTotalMs = 0;

        this.broadcast({
          type: "player_dropped_out",
          playerId: player.playerId,
          reason: "forfeit",
          player,
        });
        this.evaluateGraceTimers(Date.now());
        break;
      }

      case "unlock_achievement": {
        if (
          this.status === "lobby" ||
          this.raceStartAt === null ||
          player.droppedOut ||
          player.runStartAt === null
        ) {
          break;
        }
        const achievementId =
          typeof msg.achievementId === "string" ? msg.achievementId.trim() : "";
        if (!CLIENT_REPORTABLE_ACHIEVEMENT_IDS.has(achievementId)) {
          break;
        }
        this.awardAchievement(player, achievementId);
        break;
      }

      case "telemetry": {
        // Ignore stale in-flight telemetry once the room has been reset to lobby, player dropped out, or late arrival hasn't entered yet
        if (
          this.status === "lobby" ||
          this.raceStartAt === null ||
          player.droppedOut ||
          player.runStartAt === null
        ) {
          break;
        }

        const effectiveStartAt = player.runStartAt;
        const now = Date.now();
        const isPausedNow = Boolean(msg.paused);
        const prevPaused = peer.isPaused;
        if (now >= effectiveStartAt) {
          if (isPausedNow && !peer.isPaused) {
            peer.isPaused = true;
            peer.pauseStartedAt = now;
          } else if (!isPausedNow && peer.isPaused) {
            if (peer.pauseStartedAt !== null) {
              const delta = Math.max(0, now - peer.pauseStartedAt);
              peer.pausedTotalMs += delta;
              peer.stagePausedTotalMs += delta;
            }
            peer.isPaused = false;
            peer.pauseStartedAt = null;
          }
        }
        const pauseChanged = peer.isPaused !== prevPaused;
        player.isPaused = peer.isPaused;
        player.pausedTotalMs = peer.pausedTotalMs;
        player.pauseStartedAt = peer.pauseStartedAt;
        if (pauseChanged) {
          this.broadcast({ type: "player_updated", player });
        }

        if (msg.levelId === 0 && Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
          player.lastWorldX = Math.round(msg.x);
          player.lastWorldY = Math.round(msg.y);
        }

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

        const activePauseMs =
          peer.isPaused && peer.pauseStartedAt !== null
            ? Math.max(0, now - peer.pauseStartedAt)
            : 0;
        const totalPausedMs = peer.pausedTotalMs + activePauseMs;
        const elapsedMs = Math.max(0, now - effectiveStartAt - totalPausedMs);
        const safeScore = Number.isFinite(msg.score)
          ? Math.max(0, Math.round(msg.score))
          : player.score;
        const safeLives = Number.isFinite(msg.lives) ? Math.round(msg.lives) : player.lives;
        const prevLives = player.lives;
        const prevGraceDeadlineAt = player.graceDeadlineAt;

        // Track when a player enters a new stage so we can compute individual level time & score delta
        if (msg.levelId >= 1 && msg.levelId <= 16 && msg.levelId !== peer.activeStageId) {
          peer.activeStageId = msg.levelId;
          peer.stageEnteredAt = Math.max(now, effectiveStartAt);
          peer.stageEnteredScore = safeScore;
          peer.stagePausedTotalMs = 0;
        } else if (msg.levelId === 0) {
          peer.activeStageId = 0;
        }

        // Detect newly completed stages and capture per-stage duration, cumulative split, and score delta
        const newlyCompleted = msg.completedMask & ~player.completedMask;
        let splitsChanged = false;
        if (newlyCompleted !== 0) {
          const nextSplits: Record<number, LevelSplit> = { ...player.levelSplits };
          for (let lvl = 1; lvl <= 16; lvl++) {
            if ((newlyCompleted & (1 << lvl)) !== 0 && !nextSplits[lvl]) {
              let durationMs: number;
              let splitTimeMs: number;
              let scoreDelta: number;

              if (this.raceMode === "level_by_level") {
                const priorAccumMs = Object.values(nextSplits).reduce(
                  (acc, sp) => acc + sp.durationMs,
                  0
                );
                durationMs = elapsedMs;
                splitTimeMs = priorAccumMs + durationMs;
                scoreDelta = safeScore;
              } else {
                const enteredAt = peer.stageEnteredAt ?? effectiveStartAt;
                durationMs = Math.max(
                  0,
                  now - enteredAt - peer.stagePausedTotalMs - activePauseMs
                );
                splitTimeMs = elapsedMs;
                scoreDelta = Math.max(0, safeScore - peer.stageEnteredScore);
              }

              nextSplits[lvl] = {
                timeMs: splitTimeMs,
                durationMs,
                score: safeScore,
                scoreDelta,
              };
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
        const wasGameOver = (player.itemsMask & (1 << 5)) !== 0;
        const isGameOver = (msg.itemsMask & (1 << 5)) !== 0 || safeLives < 0;

        let finishedJustNow = false;
        if ((episodeFinished || stageFinished) && player.finishedMs === null) {
          player.finishedMs = elapsedMs;
          player.graceDeadlineAt = null;
          player.graceReason = null;
          finishedJustNow = true;
        }

        const gameOverJustNow = !wasGameOver && isGameOver && player.finishedMs === null;
        const effectiveItemsMask =
          this.raceMode === "level_by_level"
            ? (player.itemsMask & PERSISTENT_ITEMS_MASK) | msg.itemsMask
            : msg.itemsMask;

        if (gameOverJustNow) {
          player.completedMask = msg.completedMask;
          player.itemsMask = effectiveItemsMask | (1 << 5);
          player.score = safeScore;
          player.lives = 0;
          player.levelId = -1;
          player.lastWorldX = null;
          player.lastWorldY = null;
          player.ready = false;
          player.isPaused = false;
          player.pausedTotalMs = 0;
          player.pauseStartedAt = null;
          player.graceDeadlineAt = null;
          player.graceReason = null;
          player.droppedOut = true;
          player.dnfReason = "gameover";

          peer.activeStageId = 0;
          peer.stageEnteredAt = null;
          peer.stageEnteredScore = 0;
          peer.isPaused = false;
          peer.pauseStartedAt = null;
          peer.pausedTotalMs = 0;
          peer.stagePausedTotalMs = 0;

          this.broadcast({
            type: "player_dropped_out",
            playerId: player.playerId,
            reason: "gameover",
            player,
          });
        } else if (
          player.levelId !== msg.levelId ||
          player.completedMask !== msg.completedMask ||
          player.itemsMask !== effectiveItemsMask ||
          player.score !== safeScore ||
          player.lives !== safeLives ||
          splitsChanged ||
          finishedJustNow
        ) {
          player.levelId = msg.levelId;
          player.completedMask = msg.completedMask;
          player.itemsMask = effectiveItemsMask;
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

        // --- Server-Authoritative Competitive Match Awards ---
        if (now >= effectiveStartAt) {
          const startedRacers = Array.from(this.peers.values()).filter(
            (entry) => entry.player.runStartAt !== null
          );
          const hasMultipleRacers = startedRacers.length >= 2;

          // 1. Yorp Chow — first player in a 2+ player match to lose a life (or game over) in this round
          if (hasMultipleRacers && !this.firstDeathAwarded && (safeLives < prevLives || gameOverJustNow)) {
            this.firstDeathAwarded = true;
            this.awardAchievement(player, "yorp_chow");
          }

          // 2. Mars Sprinter — first player in a 2+ player match to complete any stage in this round
          if (hasMultipleRacers && !this.firstClearAwarded && newlyCompleted !== 0) {
            this.firstClearAwarded = true;
            this.awardAchievement(player, "mars_sprinter");
          }

          // 3. Soda Break — paused for 45s * rank cumulative seconds during a live race
          const sodaBreakRank = (peer.achievementCounts["soda_break"] ?? 0) + 1;
          const sodaBreakThresholdMs = SODA_BREAK_PAUSE_MS * sodaBreakRank;
          if (
            !player.droppedOut &&
            totalPausedMs >= sodaBreakThresholdMs &&
            !this.sodaBreakAwardedPeers.has(player.playerId)
          ) {
            this.sodaBreakAwardedPeers.add(player.playerId);
            this.awardAchievement(player, "soda_break");
          }

          // 4. Beat the Clock — cleared a stage or finished with < tiered window left on a Grace Warning
          const beatClockRank = (peer.achievementCounts["beat_the_clock"] ?? 0) + 1;
          const beatClockWindowMs =
            BEAT_THE_CLOCK_TIERS_MS[Math.min(beatClockRank - 1, BEAT_THE_CLOCK_TIERS_MS.length - 1)];
          if (
            prevGraceDeadlineAt !== null &&
            prevGraceDeadlineAt - now > 0 &&
            prevGraceDeadlineAt - now <= beatClockWindowMs &&
            (splitsChanged || finishedJustNow)
          ) {
            this.awardAchievement(player, "beat_the_clock");
          }

          // 5-7. Finish Awards (Galactic Champion, By a Helmet Hair, Last Keen Standing) — 2+ racers required
          if (hasMultipleRacers && finishedJustNow && player.finishedMs !== null) {
            if (this.winnerFinishedMs === null) {
              this.winnerFinishedMs = player.finishedMs;
              this.awardAchievement(player, "galactic_champ");
            } else if (player.finishedMs - this.winnerFinishedMs <= PHOTO_FINISH_WINDOW_MS) {
              this.awardAchievement(player, "helmet_hair");
            }

            const rivals = startedRacers.filter(
              (entry) => entry.player.playerId !== player.playerId
            );
            const allRivalsDnf =
              rivals.length > 0 &&
              rivals.every(
                (entry) => entry.player.droppedOut && entry.player.finishedMs === null
              );
            if (allRivalsDnf) {
              this.awardAchievement(player, "last_keen");
            }
          }
        }

        if (splitsChanged || finishedJustNow || gameOverJustNow) {
          this.evaluateGraceTimers(now);
        }

        if ((finishedJustNow || gameOverJustNow) && this.highScores && safeScore > 0) {
          const stagesCleared = Math.max(
            Object.keys(player.levelSplits).length,
            countCompletedLevels(player.completedMask)
          );
          const recorded = this.highScores.record({
            episode: this.episode,
            playerName: player.name,
            score: safeScore,
            timeMs: finishedJustNow ? player.finishedMs : elapsedMs,
            stagesCleared,
            difficulty: this.difficulty,
            raceMode: this.raceMode,
            status: finishedJustNow ? "finished" : "gameover",
            roomId: this.roomId,
          });
          if (recorded) {
            this.broadcast({
              type: "highscores_updated",
              episode: this.episode,
              entries: recorded.entries,
            });
          }
        }
        break;
      }
    }
  }

  evaluateGraceTimers(now = Date.now()) {
    if (this.status === "lobby" || this.raceStartAt === null) return;

    const graceDurationMs = this.graceMinutes > 0 ? this.graceMinutes * 60 * 1000 : 0;
    const participants = Array.from(this.peers.values()).filter(
      (entry) => entry.player.runStartAt !== null && !entry.player.droppedOut
    );
    if (participants.length === 0) return;

    const hasFinisher = participants.some((entry) => entry.player.finishedMs !== null);
    const updatedPeers: PlayerSnapshot[] = [];

    for (const entry of participants) {
      const { player } = entry;
      if (player.finishedMs !== null || graceDurationMs === 0) {
        if (player.graceDeadlineAt !== null || player.graceReason !== null) {
          player.graceDeadlineAt = null;
          player.graceReason = null;
          updatedPeers.push(player);
        }
        continue;
      }

      let nextReason: GraceReason | null = null;
      let nextDeadline: number | null = player.graceDeadlineAt;

      if (hasFinisher) {
        nextReason = "finisher";
        if (nextDeadline === null) {
          nextDeadline = now + graceDurationMs;
        }
      } else if (participants.length >= 2) {
        const targetStages = countCompletedLevels(player.completedMask);
        const aheadCount = participants.filter(
          (other) =>
            other !== entry &&
            countCompletedLevels(other.player.completedMask) >= targetStages + this.paceGapStages
        ).length;
        const threshold = Math.ceil(participants.length / 2);

        if (aheadCount >= threshold) {
          nextReason = "pace_gap";
          if (nextDeadline === null) {
            nextDeadline = now + graceDurationMs;
          }
        } else {
          // Player caught up within (paceGapStages - 1) stages of the pack (or pack shrank)
          nextReason = null;
          nextDeadline = null;
        }
      } else {
        nextReason = null;
        nextDeadline = null;
      }

      if (player.graceReason !== nextReason || player.graceDeadlineAt !== nextDeadline) {
        player.graceReason = nextReason;
        player.graceDeadlineAt = nextDeadline;
        updatedPeers.push(player);
      }
    }

    for (const updated of updatedPeers) {
      this.broadcast({ type: "player_updated", player: updated });
    }
  }

  tickGraceTimers(now = Date.now()) {
    if (this.status === "lobby" || this.raceStartAt === null) return;

    this.evaluateGraceTimers(now);

    let anyTimedOut = false;
    for (const peer of this.peers.values()) {
      const { player } = peer;
      if (
        player.runStartAt === null ||
        player.droppedOut ||
        player.finishedMs !== null ||
        player.graceDeadlineAt === null ||
        now < player.graceDeadlineAt
      ) {
        continue;
      }

      player.droppedOut = true;
      player.dnfReason = "grace_timeout";
      player.ready = false;
      player.levelId = -1;
      player.lastWorldX = null;
      player.lastWorldY = null;
      player.isPaused = false;
      player.pausedTotalMs = 0;
      player.pauseStartedAt = null;
      player.graceDeadlineAt = null;
      player.graceReason = null;

      peer.activeStageId = 0;
      peer.stageEnteredAt = null;
      peer.stageEnteredScore = 0;
      peer.isPaused = false;
      peer.pauseStartedAt = null;
      peer.pausedTotalMs = 0;
      peer.stagePausedTotalMs = 0;

      anyTimedOut = true;
      this.broadcast({
        type: "player_dropped_out",
        playerId: player.playerId,
        reason: "grace_timeout",
        player,
      });
    }

    if (anyTimedOut) {
      this.evaluateGraceTimers(now);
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

    if (this.status !== "lobby") {
      this.evaluateGraceTimers(Date.now());
    }
  }
}
