export type VorticonEpisode = 1 | 2 | 3;

export type RaceStatus = "lobby" | "countdown" | "racing" | "finished";

export type RGBColor = [number, number, number];

export interface PlayerSnapshot {
  playerId: number;
  connId: string;
  name: string;
  color: RGBColor;
  alpha: number;
  ready: boolean;
  levelId: number;
  completedMask: number;
  itemsMask: number;
  finishedMs: number | null;
}

export type ClientMessage =
  | {
      type: "join";
      name: string;
      color?: RGBColor;
      alpha?: number;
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
      type: "set_ready";
      ready: boolean;
    }
  | {
      type: "start_race";
      countdownSeconds?: number;
    }
  | {
      type: "reset_race";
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
    };

export type ServerMessage =
  | {
      type: "welcome";
      selfId: number;
      hostId: number;
      episode: VorticonEpisode;
      status: RaceStatus;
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
      type: "episode_changed";
      episode: VorticonEpisode;
    }
  | {
      type: "race_start";
      rngSeed: number;
      countdownSeconds: number;
      serverNow: number;
      raceStartAt: number;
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
      finishedMs: number | null;
    }
  | {
      type: "error";
      message: string;
    };
