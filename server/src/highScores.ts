import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { compareHighScores, computeHighScoreRating } from "./highScoreRanking.js";
import type {
  GameDifficulty,
  HighScoreEntry,
  RaceMode,
  VorticonEpisode,
} from "./protocol.js";

const MAX_ENTRIES_PER_EPISODE = 25;

export type HighScoreBoard = Record<VorticonEpisode, HighScoreEntry[]>;

export interface HighScoreInput {
  episode: VorticonEpisode;
  playerName: string;
  score: number;
  timeMs?: number | null;
  stagesCleared?: number;
  difficulty?: GameDifficulty;
  raceMode?: RaceMode;
  status?: "finished" | "gameover";
  roomId?: string;
}

function isValidEpisode(ep: unknown): ep is VorticonEpisode {
  return ep === 1 || ep === 2 || ep === 3;
}

function clampDifficulty(diff: unknown): GameDifficulty {
  const n = typeof diff === "number" ? Math.round(diff) : Number(diff);
  if (n >= 1 && n <= 6) {
    return n as GameDifficulty;
  }
  return 2;
}

function sanitizeLegacyPlayerName(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .replace(/[^\x20-\x7E]/g, "")
    .trim()
    .toUpperCase()
    .slice(0, 14);
  return cleaned || "KEEN";
}

export function sanitizeArcadeTag(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
  if (cleaned.length >= 3) return cleaned;
  if (cleaned.length === 0) return "KEEN";
  return cleaned.padEnd(3, "A");
}

function sanitizeRoomId(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
  return cleaned || undefined;
}

export interface RecordHighScoreResult {
  entry: HighScoreEntry;
  entries: HighScoreEntry[];
  rank: number | null;
  isGlobalTop10: boolean;
}

export class HighScoreStore {
  private readonly filePath: string;
  private board: HighScoreBoard = { 1: [], 2: [], 3: [] };

  constructor(filePath = process.env.HIGH_SCORES_PATH ?? "./data/highscores.json") {
    this.filePath = filePath;
    this.load();
  }

  private load() {
    try {
      if (!existsSync(this.filePath)) return;
      const raw = readFileSync(this.filePath, "utf-8");
      const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
      for (const ep of [1, 2, 3] as VorticonEpisode[]) {
        const list = parsed[String(ep)];
        if (Array.isArray(list)) {
          const valid = list
            .filter((item): item is HighScoreEntry => Boolean(item && typeof item === "object"))
            .map((item): HighScoreEntry => {
              const normalized: HighScoreEntry = {
                id: typeof item.id === "string" && item.id ? item.id : randomUUID(),
                episode: ep,
                playerName: sanitizeLegacyPlayerName(item.playerName),
                score: Number.isFinite(item.score)
                  ? Math.max(0, Math.min(99_999_999, Math.round(item.score)))
                  : 0,
                timeMs:
                  typeof item.timeMs === "number" && Number.isFinite(item.timeMs) && item.timeMs >= 0
                    ? Math.round(item.timeMs)
                    : null,
                stagesCleared: Number.isFinite(item.stagesCleared)
                  ? Math.max(0, Math.min(16, Math.round(item.stagesCleared)))
                  : 0,
                difficulty: clampDifficulty(item.difficulty),
                raceMode:
                  item.raceMode === "level_by_level" ? "level_by_level" : "full_episode",
                status: item.status === "gameover" ? "gameover" : "finished",
                achievedAt:
                  typeof item.achievedAt === "number" && Number.isFinite(item.achievedAt)
                    ? item.achievedAt
                    : Date.now(),
                roomId: sanitizeRoomId(item.roomId),
              };
              return {
                ...normalized,
                rating: computeHighScoreRating(normalized).total,
              };
            })
            .sort((a, b) => compareHighScores(a, b, "overall"))
            .slice(0, MAX_ENTRIES_PER_EPISODE);
          this.board[ep] = valid;
        }
      }
    } catch (err) {
      console.warn(`[high-scores] Failed to load ${this.filePath}:`, err);
    }
  }

  private save() {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true });
      writeFileSync(this.filePath, JSON.stringify(this.board, null, 2), "utf-8");
    } catch (err) {
      console.warn(`[high-scores] Failed to persist ${this.filePath}:`, err);
    }
  }

  getEpisodeScores(episode: VorticonEpisode): HighScoreEntry[] {
    return [...this.board[episode]];
  }

  getAllScores(): HighScoreBoard {
    return {
      1: [...this.board[1]],
      2: [...this.board[2]],
      3: [...this.board[3]],
    };
  }

  record(input: Partial<HighScoreInput>): RecordHighScoreResult | null {
    if (!isValidEpisode(input.episode)) return null;
    const rawScore = typeof input.score === "number" ? input.score : Number(input.score);
    if (!Number.isFinite(rawScore) || rawScore <= 0) return null;

    const baseEntry: HighScoreEntry = {
      id: randomUUID(),
      episode: input.episode,
      playerName: sanitizeArcadeTag(input.playerName),
      score: Math.max(0, Math.min(99_999_999, Math.round(rawScore))),
      timeMs:
        typeof input.timeMs === "number" && Number.isFinite(input.timeMs) && input.timeMs >= 0
          ? Math.round(input.timeMs)
          : null,
      stagesCleared:
        typeof input.stagesCleared === "number" && Number.isFinite(input.stagesCleared)
          ? Math.max(0, Math.min(16, Math.round(input.stagesCleared)))
          : 0,
      difficulty: clampDifficulty(input.difficulty),
      raceMode: input.raceMode === "level_by_level" ? "level_by_level" : "full_episode",
      status: input.status === "gameover" ? "gameover" : "finished",
      achievedAt: Date.now(),
      roomId: sanitizeRoomId(input.roomId),
    };
    const entry: HighScoreEntry = {
      ...baseEntry,
      rating: computeHighScoreRating(baseEntry).total,
    };

    const next = [...this.board[input.episode], entry]
      .sort((a, b) => compareHighScores(a, b, "overall"))
      .slice(0, MAX_ENTRIES_PER_EPISODE);

    const idx = next.findIndex((item) => item.id === entry.id);
    const rank = idx >= 0 ? idx + 1 : null;

    if (rank !== null) {
      this.board[input.episode] = next;
      this.save();
    }

    return {
      entry,
      entries: [...this.board[input.episode]],
      rank,
      isGlobalTop10: rank !== null && rank <= 10,
    };
  }
}
