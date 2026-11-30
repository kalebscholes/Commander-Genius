import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const FLUSH_INTERVAL_MS = 5_000;
const MAX_DELTA_MS_PER_ADD = 120_000;

interface PersistedPlayStats {
  totalPlayTimeMs: number;
  totalHours: number;
}

function defaultStatsPath(): string {
  if (process.env.PLAY_STATS_PATH) {
    return process.env.PLAY_STATS_PATH;
  }
  const highScoresPath = process.env.HIGH_SCORES_PATH ?? "./data/highscores.json";
  return join(dirname(highScoresPath), "playstats.json");
}

export class PlayStatsStore {
  private readonly filePath: string;
  private totalPlayTimeMs = 0;
  private dirty = false;
  private lastFlushAt = 0;

  constructor(filePath = defaultStatsPath()) {
    this.filePath = filePath;
    this.load();
  }

  private load() {
    try {
      if (!existsSync(this.filePath)) return;
      const raw = readFileSync(this.filePath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<PersistedPlayStats>;
      if (
        typeof parsed.totalPlayTimeMs === "number" &&
        Number.isFinite(parsed.totalPlayTimeMs) &&
        parsed.totalPlayTimeMs >= 0
      ) {
        this.totalPlayTimeMs = Math.round(parsed.totalPlayTimeMs);
      } else if (
        typeof parsed.totalHours === "number" &&
        Number.isFinite(parsed.totalHours) &&
        parsed.totalHours >= 0
      ) {
        this.totalPlayTimeMs = Math.round(parsed.totalHours * 3_600_000);
      }
    } catch (err) {
      console.warn(`[play-stats] Failed to load ${this.filePath}:`, err);
    }
  }

  private save() {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      const payload: PersistedPlayStats = {
        totalPlayTimeMs: this.totalPlayTimeMs,
        totalHours: Number((this.totalPlayTimeMs / 3_600_000).toFixed(4)),
      };
      writeFileSync(this.filePath, JSON.stringify(payload, null, 2), "utf-8");
      this.dirty = false;
      this.lastFlushAt = Date.now();
    } catch (err) {
      console.warn(`[play-stats] Failed to save ${this.filePath}:`, err);
    }
  }

  getTotalPlayTimeMs(): number {
    return this.totalPlayTimeMs;
  }

  addPlayTimeMs(deltaMs: number, immediate = false) {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) return;
    const clamped = Math.min(MAX_DELTA_MS_PER_ADD, Math.round(deltaMs));
    if (clamped <= 0) return;
    this.totalPlayTimeMs += clamped;
    this.dirty = true;
    const now = Date.now();
    if (immediate || now - this.lastFlushAt >= FLUSH_INTERVAL_MS) {
      this.save();
    }
  }

  flushSync() {
    if (this.dirty) {
      this.save();
    }
  }
}
