export type VorticonEpisode = 1 | 2 | 3;

export type GameDifficulty = 1 | 2 | 3 | 4 | 5 | 6;

export type RaceMode = "full_episode" | "level_by_level";

export type RaceStatus = "lobby" | "countdown" | "racing" | "finished";

export type DnfReason = "forfeit" | "gameover" | "grace_timeout";

export type GraceReason = "pace_gap" | "finisher";

export type RGBColor = [number, number, number];

export interface HighScoreEntry {
  id: string;
  episode: VorticonEpisode;
  playerName: string;
  score: number;
  timeMs: number | null;
  stagesCleared: number;
  difficulty: GameDifficulty;
  raceMode: RaceMode;
  status: "finished" | "gameover";
  achievedAt: number;
  roomId?: string;
  rating?: number;
}

export interface AchievementAward {
  id: string;
  count: number;
}

export interface LevelSplit {
  timeMs: number;
  durationMs: number;
  score: number;
  scoreDelta: number;
}

export interface PlayerSnapshot {
  playerId: number;
  connId: string;
  name: string;
  color: RGBColor;
  alpha: number;
  ready: boolean;
  levelId: number;
  lastWorldX: number | null;
  lastWorldY: number | null;
  completedMask: number;
  itemsMask: number;
  score: number;
  lives: number;
  levelSplits: Record<number, LevelSplit>;
  finishedMs: number | null;
  runStartAt: number | null;
  isPaused: boolean;
  pausedTotalMs: number;
  pauseStartedAt: number | null;
  graceDeadlineAt: number | null;
  graceReason: GraceReason | null;
  droppedOut: boolean;
  dnfReason: DnfReason | null;
  achievements: AchievementAward[];
}

export type ClientMessage =
  | {
      type: "join";
      name: string;
      color?: RGBColor;
      alpha?: number;
      achievementCounts?: Record<string, number>;
    }
  | {
      type: "update_profile";
      name?: string;
      color?: RGBColor;
      alpha?: number;
    }
  | {
      type: "set_episode";
      episode: VorticonEpisode;
    }
  | {
      type: "set_difficulty";
      difficulty: GameDifficulty;
    }
  | {
      type: "set_race_mode";
      raceMode: RaceMode;
    }
  | {
      type: "set_start_level";
      startLevel: number;
    }
  | {
      type: "set_grace_config";
      graceMinutes: number;
      paceGapStages: number;
    }
  | {
      type: "set_ready";
      ready: boolean;
    }
  | {
      type: "start_race";
      countdownSeconds?: number;
      startLevel?: number;
    }
  | {
      type: "join_active_race";
      countdownSeconds?: number;
    }
  | {
      type: "reset_race";
    }
  | {
      type: "drop_out";
    }
  | {
      type: "unlock_achievement";
      achievementId: string;
    }
  | {
      type: "telemetry";
      levelId: number;
      x: number;
      y: number;
      spriteFrame: number;
      direction: number;
      completedMask: number;
      itemsMask: number;
      score: number;
      lives: number;
      paused?: boolean;
    };

export type ServerMessage =
  | {
      type: "welcome";
      selfId: number;
      hostId: number;
      episode: VorticonEpisode;
      difficulty: GameDifficulty;
      raceMode: RaceMode;
      startLevel: number;
      graceMinutes: number;
      paceGapStages: number;
      status: RaceStatus;
      serverNow: number;
      raceStartAt: number | null;
      rngSeed: number | null;
      players: PlayerSnapshot[];
    }
  | {
      type: "player_joined";
      player: PlayerSnapshot;
      hostId: number;
    }
  | {
      type: "player_updated";
      player: PlayerSnapshot;
    }
  | {
      type: "player_left";
      playerId: number;
      hostId: number;
    }
  | {
      type: "player_dropped_out";
      playerId: number;
      reason: DnfReason;
      player: PlayerSnapshot;
    }
  | {
      type: "episode_changed";
      episode: VorticonEpisode;
    }
  | {
      type: "difficulty_changed";
      difficulty: GameDifficulty;
    }
  | {
      type: "race_mode_changed";
      raceMode: RaceMode;
      startLevel: number;
    }
  | {
      type: "start_level_changed";
      startLevel: number;
    }
  | {
      type: "grace_config_changed";
      graceMinutes: number;
      paceGapStages: number;
    }
  | {
      type: "race_start";
      rngSeed: number;
      countdownSeconds: number;
      difficulty: GameDifficulty;
      raceMode: RaceMode;
      startLevel: number;
      serverNow: number;
      raceStartAt: number;
      isLateJoin?: boolean;
    }
  | {
      type: "race_reset";
    }
  | {
      type: "peer_telemetry";
      playerId: number;
      levelId: number;
      x: number;
      y: number;
      spriteFrame: number;
      direction: number;
    }
  | {
      type: "splits_update";
      playerId: number;
      levelId: number;
      completedMask: number;
      itemsMask: number;
      score: number;
      lives: number;
      levelSplits: Record<number, LevelSplit>;
      finishedMs: number | null;
    }
  | {
      type: "highscores_updated";
      episode: VorticonEpisode;
      entries: HighScoreEntry[];
    }
  | {
      type: "achievement_unlocked";
      playerId: number;
      achievementId: string;
      count: number;
      achievements: AchievementAward[];
    }
  | {
      type: "error";
      message: string;
    };
