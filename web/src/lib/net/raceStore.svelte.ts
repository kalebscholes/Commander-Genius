import { RaceSocket } from './raceSocket';
import { buildApiBaseUrl } from './apiBase';
import type {
	ClientMessage,
	DnfReason,
	GameDifficulty,
	GraceReason,
	PlayerSnapshot,
	RGBColor,
	RaceMode,
	RaceStatus,
	ServerMessage,
	VorticonEpisode
} from './protocol';
import {
	KeenWasmBridge,
	type SaveSlotInfo,
	type TelemetrySnapshot,
	type WorldMapData
} from '../wasm/keenBridge';
import { assetVault } from '../assets/assetVault.svelte';
import { pwaStore } from '../pwa/pwaStore.svelte';
import {
	highScoresStore,
	saveArcadeTag,
	type RecordScoreInput
} from '../scores/highScores.svelte';
import { achievementsStore } from '../achievements/achievementsStore.svelte';
import { getAchievementTargets, type AchievementId } from '../achievements/catalog';
import {
	createAchievementNotification,
	createPeerDropOutNotification,
	createPeerJoinedNotification,
	detectPeerStageClears,
	type NewPeerStageNotification,
	type PeerStageNotification
} from './stageNotifications';
import {
	generateSaveStateId,
	makeQuickSaveId,
	saveStateVault,
	type PracticeSaveRecord
} from '../practice/saveStateVault.svelte';
import {
	buildSaveFilename,
	captureCanvasThumbnail,
	formatDefaultSaveName,
	parseSaveXmlMetadata
} from '../practice/saveStateIo';
import {
	countCompletedLevels,
	formatRaceClock,
	generateRandomCallsign,
	pickRandomSwatch,
	rgbToHex
} from '../theme/ega';
import { raceSfx } from '../audio/raceSfx';
import {
	PRESET_CODE_MAP,
	detectBrowserOS,
	getDefaultPresetForOS,
	getLobbyHotkeys,
	getOsBadgeLabel,
	getPresetBindings,
	hasMacOsArrowConflict,
	matchControlPreset,
	type ActiveKeybindings,
	type BrowserOS,
	type ControlPresetId,
	type StoredControlMode
} from '../input/keybindings';

const CONTROL_PRESET_STORAGE_KEY = 'cg_control_preset';
const CRT_SCANLINES_STORAGE_KEY = 'cg_crt_scanlines';
const GHOST_LABELS_STORAGE_KEY = 'cg_ghost_labels';
const GHOST_MODE_STORAGE_KEY = 'cg_ghost_mode';
const SFX_STORAGE_KEY = 'cg_race_sfx';
export const CALLSIGN_STORAGE_KEY = 'cg_callsign';

export type GhostDisplayMode = 'full' | 'sprites' | 'hidden';

export function sanitizeCallsign(raw: string): string {
	return raw
		.replace(/[^\x20-\x7E]/g, '')
		.trim()
		.slice(0, 14);
}

const DEFAULT_WS_BASE_URL: string | undefined =
	typeof window !== 'undefined' ? import.meta.env.VITE_WS_URL || undefined : undefined;

export type DosErrorSource = 'NET' | 'WASM' | 'VFS' | 'SYS';

export interface DosErrorEntry {
	id: number;
	source: DosErrorSource;
	code: string;
	message: string;
	fatal: boolean;
	timestamp: string;
	retry?: () => void;
}

export interface GhostOverlayMarker {
	playerId: number;
	name: string;
	colorHex: string;
	alpha: number;
	normX: number;
	normY: number;
	onScreen: boolean;
	dirX: number;
	dirY: number;
	distTiles: number;
	levelId: number;
}

export interface PendingArcadeScore {
	episode: VorticonEpisode;
	score: number;
	timeMs: number | null;
	stagesCleared: number;
	difficulty: GameDifficulty;
	raceMode: RaceMode;
	status: 'finished' | 'gameover';
	roomId?: string;
	loadedSaveThisRun: boolean;
	canSubmitGlobal: boolean;
	projectedGlobalRank: number | null;
	projectedLocalRank: number | null;
	qualifiesGlobal: boolean;
	qualifiesGlobalTop10: boolean;
	qualifiesLocal: boolean;
	rating: number;
}

export interface CompletedArcadeSubmission {
	seq: number;
	entryId: string;
	episode: VorticonEpisode;
	sourceTab: 'server' | 'local';
	playerName: string;
	globalRank: number | null;
	localRank: number | null;
	isGlobalTop10: boolean;
	unlockedHallOfFamer: boolean;
}

export class RaceStore {
	roomId = $state('');
	practiceMode = $state(false);
	isFullscreen = $state(false);
	peerNotifications = $state<PeerStageNotification[]>([]);
	saveBusy = $state(false);
	saveStatusMsg = $state<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);
	connected = $state(false);
	connectionError = $state<string | null>(null);
	errors = $state<DosErrorEntry[]>([]);

	selfId = $state(0);
	hostId = $state(0);
	episode = $state<VorticonEpisode>(1);
	difficulty = $state<GameDifficulty>(2);
	raceMode = $state<RaceMode>('full_episode');
	startLevel = $state(0);
	graceMinutes = $state(5);
	paceGapStages = $state(2);
	status = $state<RaceStatus>('lobby');
	rngSeed = $state<number | null>(null);
	raceStartAt = $state<number | null>(null);
	serverClockOffsetMs = $state(0);
	nowMs = $state(Date.now());
	pausedAccumMs = $state(0);
	pauseStartedAtMs = $state<number | null>(null);
	externalPause = $state(false);

	players = $state<PlayerSnapshot[]>([]);
	localName = $state(generateRandomCallsign());
	localColor = $state<RGBColor>(pickRandomSwatch().rgb);
	localAlpha = $state(165);

	wasmReady = $state(false);
	engineStarted = $state(false);
	localTelemetry = $state<TelemetrySnapshot | null>(null);
	ghostMarkers = $state<GhostOverlayMarker[]>([]);
	ghostDisplayMode = $state<GhostDisplayMode>('full');
	showGhostLabels = $state(true);
	sfxEnabled = $state(true);
	podiumDismissed = $state(false);
	activeStageSummary = $state<{
		episode: VorticonEpisode;
		levelId: number;
		enemiesKilled: number;
		totalEnemies: number;
		pointsCollected: number;
		itemsCollected: number;
		shotsFired: number;
		lives: number;
		livesDelta: number;
		splitMs: number | null;
	} | null>(null);
	crtScanlines = $state(true);
	worldMap = $state<WorldMapData | null>(null);
	peerWorldPos = $state<Record<number, { levelId: number; x: number; y: number }>>({});

	browserOS = $state<BrowserOS>('windows');
	controlMode = $state<StoredControlMode>('classic');
	activeBindings = $state<ActiveKeybindings>(getPresetBindings('classic'));
	pendingArcadeScore = $state<PendingArcadeScore | null>(null);
	submittingArcadeScore = $state(false);
	lastArcadeSubmission = $state<CompletedArcadeSubmission | null>(null);

	readonly assetsLoaded = $derived(assetVault.assetsLoaded);
	readonly assetsInitialized = $derived(assetVault.initialized);
	readonly activeFatalError = $derived(this.errors.find((e) => e.fatal) ?? null);
	readonly nonFatalErrors = $derived(this.errors.filter((e) => !e.fatal));
	readonly isHost = $derived(this.selfId !== 0 && this.selfId === this.hostId);
	readonly selfPlayer = $derived(this.players.find((p) => p.playerId === this.selfId) ?? null);
	readonly selfDroppedOut = $derived(Boolean(this.selfPlayer?.droppedOut));
	readonly selfFinished = $derived(
		!this.practiceMode &&
			this.connected &&
			this.status !== 'lobby' &&
			!this.selfDroppedOut &&
			this.selfPlayer !== null &&
			this.selfPlayer.finishedMs !== null
	);
	readonly allRacersConcluded = $derived.by(() => {
		if (this.practiceMode || !this.connected || this.status === 'lobby') return false;
		const started = this.players.filter((p) => (p.runStartAt ?? null) !== null);
		if (started.length === 0) return false;
		return started.every((p) => Boolean(p.droppedOut) || p.finishedMs !== null);
	});
	readonly showResultsPodium = $derived(
		!this.practiceMode &&
			this.connected &&
			this.status !== 'lobby' &&
			!this.podiumDismissed &&
			(this.selfFinished || this.allRacersConcluded)
	);
	readonly selfDnfReason = $derived<DnfReason | null>(
		this.selfPlayer?.dnfReason ?? (this.selfDroppedOut ? 'forfeit' : null)
	);
	readonly selfGraceReason = $derived<GraceReason | null>(this.selfPlayer?.graceReason ?? null);
	readonly selfGraceRemainingMs = $derived.by(() => {
		if (!this.selfPlayer || this.selfDroppedOut || this.selfPlayer.finishedMs !== null) {
			return 0;
		}
		const deadline = this.selfPlayer.graceDeadlineAt ?? null;
		if (deadline === null) return 0;
		const serverNow = this.nowMs + this.serverClockOffsetMs;
		return Math.max(0, deadline - serverNow);
	});
	readonly isRaceLockedOut = $derived(
		!this.practiceMode && this.connected && this.status !== 'lobby' && this.selfDroppedOut
	);
	readonly isLateArrivalPending = $derived(
		!this.practiceMode &&
			this.connected &&
			this.status !== 'lobby' &&
			!this.selfDroppedOut &&
			this.selfPlayer !== null &&
			(this.selfPlayer.runStartAt ?? null) === null
	);
	readonly canDropOut = $derived(
		!this.practiceMode &&
			this.connected &&
			(this.status === 'countdown' || this.status === 'racing') &&
			!this.selfDroppedOut &&
			!this.isLateArrivalPending &&
			this.selfPlayer?.finishedMs === null
	);
	readonly readyCount = $derived(this.players.filter((p) => p.ready).length);
	readonly allPlayersReady = $derived(
		this.players.length > 0 && this.players.every((p) => p.ready)
	);
	readonly hasEpisodeAssets = $derived(this.assetsLoaded[this.episode]);
	readonly inGameplay = $derived(Boolean(this.localTelemetry?.inGameplay));
	readonly isActiveGame = $derived(
		this.practiceMode ? this.engineStarted && this.inGameplay : this.canDropOut
	);
	readonly isMenuPaused = $derived(
		!this.selfDroppedOut &&
			!this.isLateArrivalPending &&
			this.engineStarted &&
			this.inGameplay &&
			Boolean(this.localTelemetry?.isPaused) &&
			(!this.connected || this.status !== 'lobby')
	);
	readonly isPaused = $derived(
		!this.selfDroppedOut &&
			!this.isLateArrivalPending &&
			this.engineStarted &&
			(this.inGameplay || this.status === 'countdown' || this.status === 'racing') &&
			(Boolean(this.localTelemetry?.isPaused) || this.externalPause) &&
			(!this.connected || this.status !== 'lobby')
	);
	readonly isActivelyPlaying = $derived(
		!this.isLateArrivalPending &&
			this.engineStarted &&
			!this.isMenuPaused &&
			(!this.connected || this.status !== 'lobby') &&
			(this.inGameplay || this.status === 'countdown' || this.status === 'racing')
	);
	readonly showLobbyUi = $derived(
		!this.isActivelyPlaying && !(this.selfDroppedOut && this.status !== 'lobby')
	);
	readonly showLiveScoreboard = $derived(
		this.isActivelyPlaying || (this.selfDroppedOut && this.status !== 'lobby')
	);
	readonly osBadge = $derived(getOsBadgeLabel(this.browserOS));
	readonly lobbyHotkeys = $derived(getLobbyHotkeys(this.browserOS));
	readonly hasMacCtrlConflict = $derived(
		hasMacOsArrowConflict(this.activeBindings, this.browserOS)
	);
	readonly countdownRemainingMs = $derived.by(() => {
		if (this.status !== 'countdown' || this.raceStartAt === null) return 0;
		const serverNow = this.nowMs + this.serverClockOffsetMs;
		return Math.max(0, this.raceStartAt - serverNow);
	});
	readonly elapsedRaceMs = $derived.by(() => {
		if (!this.practiceMode && this.selfPlayer?.finishedMs !== null && this.selfPlayer?.finishedMs !== undefined) {
			return this.selfPlayer.finishedMs;
		}
		if (this.raceStartAt === null) return 0;
		if (this.status === 'lobby' || this.status === 'countdown') return 0;
		const effectiveNow =
			(this.pauseStartedAtMs !== null ? this.pauseStartedAtMs : this.nowMs) +
			this.serverClockOffsetMs;
		return Math.max(0, effectiveNow - this.raceStartAt - this.pausedAccumMs);
	});
	readonly rankedScoreboard = $derived.by(() => {
		return [...this.players].sort((a, b) => {
			// Dropped-out / Out-of-lives (DNF) racers always rank below active and finished racers
			const aDnf = Boolean(a.droppedOut);
			const bDnf = Boolean(b.droppedOut);
			if (aDnf !== bDnf) return aDnf ? 1 : -1;
			if (aDnf && bDnf) {
				const aGameOver = a.dnfReason === 'gameover';
				const bGameOver = b.dnfReason === 'gameover';
				if (aGameOver !== bGameOver) return aGameOver ? -1 : 1;
			}

			if (this.raceMode === 'level_by_level') {
				const aStages = this.getCompletedStageCount(a);
				const bStages = this.getCompletedStageCount(b);
				if (bStages !== aStages) return bStages - aStages;

				const aAccum = this.getAccumulatedTimeMs(a);
				const bAccum = this.getAccumulatedTimeMs(b);
				if (aAccum !== null && bAccum !== null && aAccum !== bAccum) {
					return aAccum - bAccum;
				}
			} else {
				// Finished racers rank above unfinished (fastest time first)
				if (a.finishedMs !== null && b.finishedMs !== null) {
					if (a.finishedMs !== b.finishedMs) return a.finishedMs - b.finishedMs;
				} else if (a.finishedMs !== null) {
					return -1;
				} else if (b.finishedMs !== null) {
					return 1;
				}
				const stagesDiff = this.getCompletedStageCount(b) - this.getCompletedStageCount(a);
				if (stagesDiff !== 0) return stagesDiff;
			}
			const aTotalScore = this.getAccumulatedScore(a);
			const bTotalScore = this.getAccumulatedScore(b);
			if (bTotalScore !== aTotalScore) return bTotalScore - aTotalScore;
			return a.playerId - b.playerId;
		});
	});
	readonly activeRacerCount = $derived(
		this.rankedScoreboard.filter((p) => !p.droppedOut && (this.status === 'lobby' || (p.runStartAt ?? null) !== null)).length
	);
	readonly selfRank = $derived.by((): number | null => {
		if (!this.selfPlayer || this.selfDroppedOut || this.status === 'lobby') return null;
		const idx = this.rankedScoreboard.findIndex((p) => p.playerId === this.selfId);
		return idx >= 0 ? idx + 1 : null;
	});
	readonly leaderGapLabel = $derived.by((): string | null => {
		if (this.practiceMode || this.status === 'lobby' || this.selfRank === null || !this.selfPlayer) {
			return null;
		}
		const active = this.rankedScoreboard.filter(
			(p) => !p.droppedOut && (p.runStartAt ?? null) !== null
		);
		if (active.length <= 1) return 'SOLO RUN';

		const leader = active[0];
		if (!leader) return null;
		if (leader.playerId === this.selfId) {
			const second = active[1];
			if (!second) return 'LEADING';
			const myStages = this.getCompletedStageCount(this.selfPlayer);
			const secStages = this.getCompletedStageCount(second);
			if (myStages > secStages) {
				const diff = myStages - secStages;
				return `LEADING (+${diff} STG)`;
			}
			const myTime = this.getAccumulatedTimeMs(this.selfPlayer);
			const secTime = this.getAccumulatedTimeMs(second);
			if (myTime !== null && secTime !== null) {
				const diffMs = Math.max(0, secTime - myTime);
				if (diffMs > 0) return `LEADING (-${formatRaceClock(diffMs)})`;
			}
			return 'LEADING';
		}

		const leaderStages = this.getCompletedStageCount(leader);
		const myStages = this.getCompletedStageCount(this.selfPlayer);
		if (leaderStages > myStages) {
			const diff = leaderStages - myStages;
			return `-${diff} STG (${leader.name})`;
		}
		const leaderTime = this.getAccumulatedTimeMs(leader);
		const myTime = this.getAccumulatedTimeMs(this.selfPlayer);
		if (leaderTime !== null && myTime !== null) {
			const diffMs = Math.max(0, myTime - leaderTime);
			return `+${formatRaceClock(diffMs)} (${leader.name})`;
		}
		return `BEHIND ${leader.name}`;
	});
	readonly fastestStageSplitMs = $derived.by((): Record<number, { durationMs: number; count: number }> => {
		const map: Record<number, { durationMs: number; count: number }> = {};
		for (const p of this.players) {
			if (p.droppedOut && p.dnfReason === 'forfeit') continue;
			for (const [lvlStr, sp] of Object.entries(p.levelSplits)) {
				const lvl = Number(lvlStr);
				const dur = sp.durationMs ?? sp.timeMs;
				if (!Number.isFinite(dur) || dur < 0) continue;
				const prev = map[lvl];
				if (!prev) {
					map[lvl] = { durationMs: dur, count: 1 };
				} else {
					prev.count += 1;
					if (dur < prev.durationMs) {
						prev.durationMs = dur;
					}
				}
			}
		}
		return map;
	});

	getCompletedStageCount(player: PlayerSnapshot): number {
		const splitCount = Object.keys(player.levelSplits).length;
		const maskCount = countCompletedLevels(player.completedMask);
		return Math.max(splitCount, maskCount);
	}

	getGraceRemainingMs(player: PlayerSnapshot): number | null {
		if (player.droppedOut || player.finishedMs !== null) return null;
		const deadline = player.graceDeadlineAt ?? null;
		if (deadline === null) return null;
		const serverNow = this.nowMs + this.serverClockOffsetMs;
		return Math.max(0, deadline - serverNow);
	}

	getAccumulatedTimeMs(player: PlayerSnapshot): number | null {
		if (player.droppedOut) return null;
		const playerRunStartAt = player.runStartAt ?? null;
		if (this.status !== 'lobby' && playerRunStartAt === null) {
			return null;
		}

		const isSelf = player.playerId === this.selfId;
		const serverNow = this.nowMs + this.serverClockOffsetMs;
		const getLiveElapsedMs = (): number => {
			if (isSelf) return this.elapsedRaceMs;
			if (playerRunStartAt !== null) {
				const pausedTotal = player.pausedTotalMs ?? 0;
				const effectiveNow =
					player.isPaused && player.pauseStartedAt != null ? player.pauseStartedAt : serverNow;
				return Math.max(0, effectiveNow - playerRunStartAt - pausedTotal);
			}
			return this.elapsedRaceMs;
		};

		if (this.raceMode === 'level_by_level') {
			const completedSumMs = Object.values(player.levelSplits).reduce(
				(acc, sp) => acc + (sp.durationMs ?? sp.timeMs),
				0
			);
			const isRunning =
				player.finishedMs === null &&
				(isSelf
					? this.status === 'racing'
					: this.status !== 'lobby' && playerRunStartAt !== null && serverNow >= playerRunStartAt);
			const activeStageMs = isRunning ? getLiveElapsedMs() : 0;
			const total = completedSumMs + activeStageMs;
			if (total === 0 && Object.keys(player.levelSplits).length === 0 && !isRunning) {
				return null;
			}
			return total;
		}

		if (player.finishedMs !== null) return player.finishedMs;
		if (isSelf) {
			if (this.status === 'racing') return this.elapsedRaceMs;
		} else if (this.status !== 'lobby' && playerRunStartAt !== null) {
			return getLiveElapsedMs();
		}
		const splits = Object.values(player.levelSplits);
		if (splits.length > 0) {
			return Math.max(...splits.map((sp) => sp.timeMs));
		}
		return null;
	}

	getAccumulatedScore(player: PlayerSnapshot): number {
		if (this.raceMode === 'level_by_level') {
			const completedScore = Object.values(player.levelSplits).reduce(
				(acc, sp) => acc + (sp.scoreDelta ?? sp.score),
				0
			);
			const liveUnfinishedScore = player.finishedMs === null ? player.score : 0;
			return completedScore + liveUnfinishedScore;
		}
		return player.score;
	}

	readonly bridge = new KeenWasmBridge();

	private nextErrorId = 1;
	private lastCanvas: HTMLCanvasElement | null = null;
	private lastLevelStartSeq = 0;
	private lastScoreboardSeq = 0;
	private lastLevelCompleteSeq = 0;
	private lastControlsSeq = 0;
	private lastSaveLoadSeq = 0;
	private lastWorldMapSeq = 0;
	private hasCustomProfile = false;
	private socket: RaceSocket | null = null;
	private telemetryTimer: ReturnType<typeof setInterval> | null = null;
	private clockRaf: number | null = null;
	private pendingSaveLoad: {
		resolve: (status: number) => void;
		timeout: ReturnType<typeof setTimeout>;
	} | null = null;
	private saveStatusTimer: ReturnType<typeof setTimeout> | null = null;
	private lastCountdownSec = 0;
	private nextNotificationId = 1;
	private notificationTimers = new Map<
		number,
		{ exitTimer: ReturnType<typeof setTimeout>; removeTimer: ReturnType<typeof setTimeout> }
	>();
	private clearedStageSequence: number[] = [];
	private uniqueClearedStages = new Set<number>();
	private noShotStageIds = new Set<number>();
	private noDeathStageIds = new Set<number>();
	private pacifistStageIds = new Set<number>();
	private sweepStageIds = new Set<number>();
	private lastHelmetStageIds = new Set<number>();
	private extraLivesEarnedThisRun = 0;
	private diedSinceLastClear = false;
	private diedThisRun = false;
	private loadedSaveThisRun = false;
	private prevTeleInGameplay = false;
	private prevTeleLives = 3;
	private prevTeleItemsMask = 0;
	private runScorePrompted = false;
	private arcadeSubmissionSeq = 0;

	constructor() {
		this.initBrowserControls();
		highScoresStore.init();
		achievementsStore.load();
	}

	private resetAchievementTrackers(opts: { resetSession?: boolean; resetSequence?: boolean } = {}) {
		this.prevTeleInGameplay = false;
		this.prevTeleLives = 3;
		this.prevTeleItemsMask = 0;
		this.runScorePrompted = false;
		this.pendingArcadeScore = null;
		this.submittingArcadeScore = false;
		if (opts.resetSequence) {
			this.clearedStageSequence = [];
			this.uniqueClearedStages.clear();
			this.noShotStageIds.clear();
			this.noDeathStageIds.clear();
			this.pacifistStageIds.clear();
			this.sweepStageIds.clear();
			this.lastHelmetStageIds.clear();
			this.extraLivesEarnedThisRun = 0;
			this.diedSinceLastClear = false;
			this.diedThisRun = false;
			this.loadedSaveThisRun = false;
		}
		if (opts.resetSession) {
			achievementsStore.resetSession();
		}
	}

	private triggerLocalAchievement(achievementId: AchievementId) {
		const allowAfterGameOver =
			achievementId === 'hall_of_famer' && this.selfPlayer?.dnfReason === 'gameover';
		if (
			!this.practiceMode &&
			this.connected &&
			this.status !== 'lobby' &&
			(!this.selfDroppedOut || allowAfterGameOver) &&
			!this.isLateArrivalPending
		) {
			// Server validates, increments repeatable match count, and broadcasts `achievement_unlocked` to all peers (including self).
			this.send({ type: 'unlock_achievement', achievementId });
			return;
		}

		// Solo practice / offline mode: record locally, play retro fanfare, and show medal toast.
		const res = achievementsStore.unlock(achievementId, this.practiceMode ? 'practice' : 'race');
		if (res.sessionCount > 0) {
			raceSfx.playAchievementUnlock();
			this.pushPeerNotification(
				createAchievementNotification(
					this.selfId,
					'YOU',
					rgbToHex(this.localColor),
					achievementId,
					res.sessionCount
				)
			);
		}
	}

	private async maybePromptArcadeScore(candidate: Omit<RecordScoreInput, 'playerName'>) {
		if (this.runScorePrompted) return;
		if (!Number.isFinite(candidate.score) || candidate.score <= 0) return;

		this.runScorePrompted = true;
		const loadedSaveThisRun = this.loadedSaveThisRun;
		const wantsGlobal = pwaStore.isOnline && !loadedSaveThisRun;

		let canSubmitGlobal = wantsGlobal;
		if (wantsGlobal) {
			const ok = await highScoresStore.refreshServerScores(candidate.episode, { timeoutMs: 2500 });
			canSubmitGlobal = ok && !highScoresStore.serverError;
		}

		// Bail if a new run already started while fetching server scores
		if (!this.runScorePrompted) return;

		const qual = highScoresStore.evaluateQualification(candidate, canSubmitGlobal);
		if (!qual.qualifiesAny) return;

		this.pendingArcadeScore = {
			...candidate,
			loadedSaveThisRun,
			canSubmitGlobal,
			projectedGlobalRank: qual.projectedGlobalRank,
			projectedLocalRank: qual.projectedLocalRank,
			qualifiesGlobal: qual.qualifiesGlobal,
			qualifiesGlobalTop10: qual.qualifiesGlobalTop10,
			qualifiesLocal: qual.qualifiesLocal,
			rating: qual.rating
		};
		this.lastCanvas?.blur();
	}

	async submitPendingArcadeScore(rawTag: string): Promise<CompletedArcadeSubmission | null> {
		const pending = this.pendingArcadeScore;
		if (!pending || this.submittingArcadeScore) return null;

		this.submittingArcadeScore = true;
		try {
			const tag = saveArcadeTag(rawTag);
			const input: RecordScoreInput = {
				episode: pending.episode,
				playerName: tag,
				score: pending.score,
				timeMs: pending.timeMs,
				stagesCleared: pending.stagesCleared,
				difficulty: pending.difficulty,
				raceMode: pending.raceMode,
				status: pending.status,
				roomId: pending.roomId
			};

			const localRes = highScoresStore.recordLocalScore(input);

			let serverRes: Awaited<ReturnType<typeof highScoresStore.submitToServer>> = null;
			if (pending.canSubmitGlobal && pwaStore.isOnline) {
				serverRes = await highScoresStore.submitToServer(input);
			}

			let unlockedHallOfFamer = false;
			const globalRank = serverRes?.rank ?? null;
			if (globalRank !== null) {
				const nextRank = achievementsStore.getNextRank('hall_of_famer');
				const targetGlobalRank =
					getAchievementTargets('hall_of_famer', nextRank).maxGlobalRank ?? 10;
				if (globalRank <= targetGlobalRank) {
					unlockedHallOfFamer = true;
					this.triggerLocalAchievement('hall_of_famer');
				}
			}

			if (serverRes?.isGlobalTop10) {
				raceSfx.playGlobalTop10Fanfare();
			} else {
				raceSfx.playArcadeConfirm();
			}

			const placedGlobal = serverRes !== null && serverRes.rank !== null;
			const submission: CompletedArcadeSubmission = {
				seq: ++this.arcadeSubmissionSeq,
				entryId: placedGlobal && serverRes ? serverRes.entry.id : (localRes?.entry.id ?? ''),
				episode: pending.episode,
				sourceTab: placedGlobal ? 'server' : 'local',
				playerName: tag,
				globalRank,
				localRank: localRes?.localRank ?? null,
				isGlobalTop10: Boolean(serverRes?.isGlobalTop10),
				unlockedHallOfFamer
			};
			this.pendingArcadeScore = null;
			this.lastArcadeSubmission = submission;
			return submission;
		} finally {
			this.submittingArcadeScore = false;
		}
	}

	skipPendingArcadeScore() {
		this.pendingArcadeScore = null;
		this.submittingArcadeScore = false;
		if (this.inGameplay) {
			this.focusGameCanvas();
		}
	}

	private initBrowserControls() {
		if (typeof window === 'undefined') return;
		this.browserOS = detectBrowserOS();
		const fallbackPreset = getDefaultPresetForOS(this.browserOS);
		let stored: string | null = null;
		try {
			stored = window.localStorage.getItem(CONTROL_PRESET_STORAGE_KEY);
			const storedCrt = window.localStorage.getItem(CRT_SCANLINES_STORAGE_KEY);
			if (storedCrt !== null) {
				this.crtScanlines = storedCrt !== '0';
			}
			const storedGhostMode = window.localStorage.getItem(GHOST_MODE_STORAGE_KEY);
			if (storedGhostMode === 'full' || storedGhostMode === 'sprites' || storedGhostMode === 'hidden') {
				this.ghostDisplayMode = storedGhostMode;
				this.showGhostLabels = storedGhostMode === 'full';
			} else {
				const storedLabels = window.localStorage.getItem(GHOST_LABELS_STORAGE_KEY);
				if (storedLabels !== null) {
					this.showGhostLabels = storedLabels !== '0';
					this.ghostDisplayMode = this.showGhostLabels ? 'full' : 'sprites';
				}
			}
			const storedSfx = window.localStorage.getItem(SFX_STORAGE_KEY);
			if (storedSfx !== null) {
				this.sfxEnabled = storedSfx !== '0';
			}
			raceSfx.enabled = this.sfxEnabled;
			const storedCallsign = window.localStorage.getItem(CALLSIGN_STORAGE_KEY);
			if (storedCallsign) {
				const cleaned = sanitizeCallsign(storedCallsign);
				if (cleaned) {
					this.localName = cleaned;
					this.hasCustomProfile = true;
				}
			}
		} catch {
			stored = null;
		}
		if (
			stored === 'macos' ||
			stored === 'classic' ||
			stored === 'zx' ||
			stored === 'wasd' ||
			stored === 'custom'
		) {
			this.controlMode = stored;
		} else {
			this.controlMode = fallbackPreset;
		}
		const initialPreset: ControlPresetId =
			this.controlMode === 'custom' ? fallbackPreset : this.controlMode;
		this.activeBindings = getPresetBindings(initialPreset);
	}

	private saveControlMode(mode: StoredControlMode) {
		this.controlMode = mode;
		if (typeof window === 'undefined') return;
		try {
			window.localStorage.setItem(CONTROL_PRESET_STORAGE_KEY, mode);
		} catch {
			// Ignore storage quota / privacy mode errors
		}
	}

	private syncBindingsFromBridge(updateMode = false) {
		const live = this.bridge.readActiveKeybindings();
		if (!live) return;
		this.activeBindings = live;
		if (updateMode) {
			this.saveControlMode(matchControlPreset(live));
		}
	}

	async selectControlPreset(preset: ControlPresetId) {
		this.saveControlMode(preset);
		this.activeBindings = getPresetBindings(preset);
		if (this.wasmReady) {
			await this.bridge.setControlPreset(PRESET_CODE_MAP[preset], this.engineStarted);
			const snap = this.bridge.readTelemetry();
			if (snap) {
				this.lastControlsSeq = snap.controlsSeq;
			}
			this.syncBindingsFromBridge(false);
		}
	}

	pushError(
		source: DosErrorSource,
		code: string,
		message: string,
		opts: { fatal?: boolean; retry?: () => void } = {}
	) {
		const now = new Date();
		const timestamp = now.toTimeString().slice(0, 8);
		const existing = this.errors.find((e) => e.source === source && e.message === message);
		if (existing) return;

		this.errors = [
			{
				id: this.nextErrorId++,
				source,
				code,
				message,
				fatal: Boolean(opts.fatal),
				timestamp,
				retry: opts.retry
			},
			...this.errors
		].slice(0, 12);
	}

	dismissError(id: number) {
		this.errors = this.errors.filter((e) => e.id !== id);
	}

	clearErrors() {
		this.errors = [];
	}

	connect(roomId: string, initialEpisode?: VorticonEpisode) {
		const normalizedRoomId = roomId.trim().toUpperCase() || 'KEEN01';
		this.disconnect();
		this.practiceMode = false;
		this.roomId = normalizedRoomId;
		this.connectionError = null;
		if (initialEpisode) {
			this.episode = initialEpisode;
		}
		void assetVault.init();

		this.socket = new RaceSocket({
			roomId,
			baseUrl: DEFAULT_WS_BASE_URL,
			onOpen: () => {
				this.connected = true;
				this.connectionError = null;
				this.send({
					type: 'join',
					name: this.localName,
					color: this.hasCustomProfile ? this.localColor : undefined,
					alpha: this.localAlpha,
					achievementCounts: {
						soda_break: achievementsStore.getCount('soda_break'),
						beat_the_clock: achievementsStore.getCount('beat_the_clock')
					}
				});
			},
			onClose: (ev) => {
				this.connected = false;
				const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
				if (!offline && !ev.wasClean && ev.code !== 1000) {
					this.pushError(
						'NET',
						`ERR_WS_${ev.code || 'DROP'}`,
						`CONNECTION LOST — RECONNECTING...`
					);
				}
			},
			onError: (url) => {
				const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
				if (offline) {
					this.connectionError = 'INTERNET CONNECTION REQUIRED FOR ONLINE PLAY';
					return;
				}
				const msg = `UNABLE TO CONNECT TO RACE SERVER (${url})`;
				this.connectionError = msg;
				this.pushError('NET', 'ERR_NET_UNREACH', msg, {
					retry: () => this.connect(this.roomId, this.episode)
				});
			},
			onMessage: (raw) => {
				this.handleMessage(raw);
			}
		});

		this.startLoops();
	}

	enterPractice(initialEpisode?: VorticonEpisode) {
		this.disconnect();
		this.practiceMode = true;
		this.roomId = 'PRACTICE';
		this.connectionError = null;
		this.status = 'lobby';
		this.raceStartAt = null;
		this.rngSeed = null;
		this.resetPauseClock();
		this.resetAchievementTrackers({ resetSession: true, resetSequence: true });
		this.syncCompetitiveMenuLock();
		if (initialEpisode) {
			this.episode = initialEpisode;
		}
		void assetVault.init().then((detected) => {
			if (!detected[this.episode]) {
				const firstLoaded = ([1, 2, 3] as VorticonEpisode[]).find((ep) => detected[ep]);
				if (firstLoaded) {
					this.episode = firstLoaded;
				}
			}
		});
		void saveStateVault.init();
		this.startLoops();
	}

	disconnect() {
		this.flushPracticePlayTime();
		this.dismissStageSummary();
		this.externalPause = false;
		if (this.wasmReady) {
			this.bridge.setExternalPause(false);
		}
		this.trackedStageLevelId = -1;
		this.trackedStageEnteredAtMs = null;
		this.trackedStagePausedAccumMs = 0;
		this.trackedStagePauseStartedAtMs = null;
		this.resetAchievementTrackers({ resetSession: true, resetSequence: true });
		if (this.telemetryTimer) {
			clearInterval(this.telemetryTimer);
			this.telemetryTimer = null;
		}
		if (this.clockRaf !== null) {
			cancelAnimationFrame(this.clockRaf);
			this.clockRaf = null;
		}
		if (this.pendingSaveLoad) {
			clearTimeout(this.pendingSaveLoad.timeout);
			this.pendingSaveLoad.resolve(0);
			this.pendingSaveLoad = null;
		}
		if (this.saveStatusTimer) {
			clearTimeout(this.saveStatusTimer);
			this.saveStatusTimer = null;
		}
		if (this.socket) {
			this.socket.close();
			this.socket = null;
		}
		this.connected = false;
		this.isFullscreen = false;
		this.ghostMarkers = [];
		this.peerWorldPos = {};
		this.clearPeerNotifications();
		this.bridge.setCompetitiveRaceLock(false);
	}

	setFullscreen(active: boolean) {
		this.isFullscreen = active;
		if (typeof window !== 'undefined') {
			requestAnimationFrame(() => this.focusGameCanvas());
		}
	}

	toggleFullscreen() {
		this.setFullscreen(!this.isFullscreen);
	}

	pushPeerNotification(entry: NewPeerStageNotification) {
		const id = this.nextNotificationId++;
		const created: PeerStageNotification = {
			...entry,
			id,
			createdAt: Date.now(),
			exiting: false
		};

		// Keep at most 4 active notifications visible (newest on top)
		const nextList = [created, ...this.peerNotifications];
		const evicted = nextList.slice(4);
		for (const old of evicted) {
			const timers = this.notificationTimers.get(old.id);
			if (timers) {
				clearTimeout(timers.exitTimer);
				clearTimeout(timers.removeTimer);
				this.notificationTimers.delete(old.id);
			}
		}
		this.peerNotifications = nextList.slice(0, 4);

		const exitTimer = setTimeout(() => {
			this.peerNotifications = this.peerNotifications.map((n) =>
				n.id === id ? { ...n, exiting: true } : n
			);
		}, 3800);

		const removeTimer = setTimeout(() => {
			this.notificationTimers.delete(id);
			this.peerNotifications = this.peerNotifications.filter((n) => n.id !== id);
		}, 4150);

		this.notificationTimers.set(id, { exitTimer, removeTimer });
	}

	clearPeerNotifications() {
		for (const timers of this.notificationTimers.values()) {
			clearTimeout(timers.exitTimer);
			clearTimeout(timers.removeTimer);
		}
		this.notificationTimers.clear();
		this.peerNotifications = [];
	}

	private setSaveStatus(kind: 'ok' | 'err' | 'info', text: string, ttlMs = 4500) {
		if (this.saveStatusTimer) {
			clearTimeout(this.saveStatusTimer);
			this.saveStatusTimer = null;
		}
		this.saveStatusMsg = { kind, text };
		if (ttlMs > 0) {
			this.saveStatusTimer = setTimeout(() => {
				this.saveStatusMsg = null;
				this.saveStatusTimer = null;
			}, ttlMs);
		}
	}

	focusGameCanvas() {
		this.lastCanvas?.focus();
	}

	setPracticeEpisode(ep: VorticonEpisode) {
		if (!this.practiceMode || !this.assetsLoaded[ep]) return;
		if (this.episode === ep) return;
		this.episode = ep;
		this.startLevel = 0;
		this.status = 'lobby';
		this.raceStartAt = null;
		this.resetPauseClock();
		this.resetAchievementTrackers({ resetSequence: true });
		if (this.engineStarted) {
			this.bridge.launchEpisode(ep);
		}
		this.setSaveStatus('info', `SWITCHED TO EPISODE ${ep}`);
	}

	setPracticeDifficulty(difficulty: GameDifficulty) {
		if (!this.practiceMode) return;
		this.difficulty = difficulty;
		if (this.wasmReady) {
			this.bridge.setGameDifficulty(difficulty);
		}
	}

	startPracticeStage(level: number) {
		if (!this.practiceMode || !this.wasmReady || !this.hasEpisodeAssets) return;
		const clamped = Math.max(0, Math.min(16, Math.round(level)));
		this.startLevel = clamped;
		this.bridge.setGameDifficulty(this.difficulty);
		if (!this.engineStarted) {
			this.launchEngine();
		}
		const seed = (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
		this.rngSeed = seed;
		this.serverClockOffsetMs = 0;
		this.raceStartAt = Date.now();
		this.resetPauseClock();
		this.resetAchievementTrackers({ resetSequence: clamped === 0 || this.loadedSaveThisRun });
		this.status = 'racing';
		this.bridge.clearAllGhosts();
		this.bridge.startRaceAtLevel(0, seed, clamped);
		this.focusGameCanvas();
	}

	resetPracticeTimer() {
		if (!this.practiceMode) return;
		this.serverClockOffsetMs = 0;
		this.resetPauseClock();
		if (this.inGameplay || this.status === 'racing') {
			this.raceStartAt = Date.now();
			this.status = 'racing';
		} else {
			this.raceStartAt = null;
		}
	}

	returnPracticeToTitle() {
		if (!this.practiceMode || !this.engineStarted) return;
		this.status = 'lobby';
		this.raceStartAt = null;
		this.resetPauseClock();
		this.resetAchievementTrackers({ resetSequence: true });
		this.bridge.resetRaceToLobby();
		if (this.localTelemetry) {
			this.localTelemetry = {
				...this.localTelemetry,
				levelId: -1,
				inGameplay: false,
				isPaused: false
			};
		}
	}

	private waitForSaveLoadCompletion(timeoutMs = 4500): Promise<number> {
		if (this.pendingSaveLoad) {
			clearTimeout(this.pendingSaveLoad.timeout);
			this.pendingSaveLoad.resolve(0);
			this.pendingSaveLoad = null;
		}
		return new Promise<number>((resolve) => {
			const timeout = setTimeout(() => {
				if (this.pendingSaveLoad) {
					this.pendingSaveLoad = null;
					resolve(0);
				}
			}, timeoutMs);
			this.pendingSaveLoad = { resolve, timeout };
		});
	}

	private waitForEpisodeReady(targetEpisode: VorticonEpisode, timeoutMs = 8000): Promise<boolean> {
		const isReadyNow = () =>
			this.engineStarted &&
			(this.worldMap?.episode === targetEpisode ||
				this.localTelemetry?.episode === targetEpisode);

		if (isReadyNow()) return Promise.resolve(true);

		return new Promise<boolean>((resolve) => {
			const deadline = Date.now() + timeoutMs;
			const timer = setInterval(() => {
				if (isReadyNow()) {
					clearInterval(timer);
					resolve(true);
				} else if (Date.now() >= deadline) {
					clearInterval(timer);
					resolve(false);
				}
			}, 60);
		});
	}

	async savePracticeState(
		customName?: string,
		opts: { overwriteId?: string; isQuickSave?: boolean } = {}
	): Promise<PracticeSaveRecord | null> {
		if (!this.practiceMode) return null;
		if (!this.wasmReady || !this.engineStarted || !this.inGameplay || !this.localTelemetry) {
			this.setSaveStatus('err', 'ENTER GAMEPLAY FIRST BEFORE SAVING STATE');
			return null;
		}
		if (this.saveBusy) return null;

		const snap = this.localTelemetry;
		const ep: VorticonEpisode =
			snap.episode === 1 || snap.episode === 2 || snap.episode === 3
				? (snap.episode as VorticonEpisode)
				: this.episode;
		const existing = opts.overwriteId
			? saveStateVault.getState(opts.overwriteId)
			: opts.isQuickSave
				? saveStateVault.getQuickSave(ep)
				: null;

		const fallbackName = opts.isQuickSave
			? `QUICK SAVE (EP${ep})`
			: formatDefaultSaveName(ep, snap.levelId, snap.score);
		const label = (customName?.trim() || existing?.name || fallbackName).slice(0, 48);
		const thumbnailDataUrl = captureCanvasThumbnail(this.lastCanvas);

		this.saveBusy = true;
		try {
			const completionPromise = this.waitForSaveLoadCompletion(4500);
			const queued = this.bridge.saveGameSlot(1, label);
			if (!queued) {
				this.setSaveStatus('err', 'ENGINE REJECTED SAVE REQUEST');
				return null;
			}

			const status = await completionPromise;
			if (status !== 1) {
				this.setSaveStatus('err', status === -1 ? 'ENGINE FAILED TO WRITE SAVE XML' : 'SAVE TIMED OUT');
				return null;
			}

			const xmlBytes = this.bridge.readSaveSlotXml(ep, 1);
			if (!xmlBytes || xmlBytes.byteLength === 0) {
				this.setSaveStatus('err', 'SAVE XML NOT FOUND IN VFS AFTER WRITE');
				return null;
			}

			const now = Date.now();
			const record: PracticeSaveRecord = {
				id: opts.isQuickSave
					? makeQuickSaveId(ep)
					: (opts.overwriteId ?? generateSaveStateId()),
				isQuickSave: Boolean(opts.isQuickSave),
				name: label,
				episode: ep,
				levelId: snap.levelId >= 0 ? snap.levelId : 0,
				difficulty: this.difficulty,
				score: snap.score,
				lives: snap.lives,
				completedMask: snap.completedMask,
				itemsMask: snap.itemsMask,
				createdAt: existing?.createdAt ?? now,
				updatedAt: now,
				thumbnailDataUrl,
				xmlBytes
			};

			const stored = await saveStateVault.putState(record);
			const kb = (xmlBytes.byteLength / 1024).toFixed(1);
			this.setSaveStatus('ok', `SAVED "${stored.name}" (${kb} KB)`);
			this.focusGameCanvas();
			return stored;
		} finally {
			this.saveBusy = false;
		}
	}

	async quickSave(): Promise<PracticeSaveRecord | null> {
		return this.savePracticeState(undefined, { isQuickSave: true });
	}

	async loadPracticeState(id: string): Promise<boolean> {
		if (!this.practiceMode) return false;
		if (!this.wasmReady) {
			this.setSaveStatus('err', 'GAME ENGINE IS STILL STARTING...');
			return false;
		}
		if (this.saveBusy) return false;

		const record = saveStateVault.getState(id);
		if (!record) {
			this.setSaveStatus('err', 'SAVE STATE NOT FOUND');
			return false;
		}
		if (!this.assetsLoaded[record.episode]) {
			this.setSaveStatus('err', `NEED EP${record.episode} ASSETS TO LOAD "${record.name}"`);
			return false;
		}

		this.saveBusy = true;
		try {
			const needsBoot = !this.engineStarted;
			const needsEpisodeSwitch =
				this.episode !== record.episode ||
				(this.worldMap !== null && this.worldMap.episode !== record.episode);

			if (needsBoot || needsEpisodeSwitch) {
				this.setSaveStatus('info', `LOADING EP${record.episode} ENGINE FOR "${record.name}"...`, 8000);
				this.episode = record.episode;
				if (needsBoot) {
					this.launchEngine();
				} else {
					this.bridge.launchEpisode(record.episode);
				}
				const ready = await this.waitForEpisodeReady(record.episode, 8000);
				if (!ready) {
					this.setSaveStatus('err', `TIMED OUT WAITING FOR EP${record.episode} ENGINE`);
					return false;
				}
			}

			const staged = this.bridge.writeSaveSlotXml(record.episode, 1, record.xmlBytes);
			if (!staged) {
				this.setSaveStatus('err', 'FAILED TO STAGE SAVE XML INTO VFS');
				return false;
			}

			this.resetAchievementTrackers({ resetSequence: true });
			const completionPromise = this.waitForSaveLoadCompletion(5000);
			const queued = this.bridge.loadGameSlot(1);
			if (!queued) {
				this.setSaveStatus('err', 'ENGINE REJECTED LOAD REQUEST');
				return false;
			}

			const status = await completionPromise;
			if (status !== 2) {
				this.setSaveStatus(
					'err',
					status === -2 ? `CORRUPT OR INCOMPATIBLE SAVE "${record.name}"` : 'LOAD TIMED OUT'
				);
				return false;
			}

			this.resetAchievementTrackers({ resetSequence: true });
			this.loadedSaveThisRun = true;
			this.difficulty = record.difficulty;
			this.startLevel = record.levelId;
			this.serverClockOffsetMs = 0;
			this.raceStartAt = Date.now();
			this.resetPauseClock();
			this.status = 'racing';
			this.setSaveStatus('ok', `LOADED "${record.name}" — MEDALS PAUSED`);
			this.focusGameCanvas();
			return true;
		} finally {
			this.saveBusy = false;
		}
	}

	async quickLoad(): Promise<boolean> {
		const qs = saveStateVault.getQuickSave(this.episode);
		if (!qs) {
			this.setSaveStatus('err', `NO QUICK SAVE FOR EP${this.episode} YET (PRESS [ TO SAVE)`);
			return false;
		}
		return this.loadPracticeState(qs.id);
	}

	async renamePracticeState(id: string, newName: string): Promise<void> {
		const updated = await saveStateVault.renameState(id, newName);
		if (updated) {
			this.setSaveStatus('ok', `RENAMED TO "${updated.name}"`);
		}
	}

	async deletePracticeState(id: string): Promise<void> {
		const existing = saveStateVault.getState(id);
		const ok = await saveStateVault.deleteState(id);
		if (ok && existing) {
			this.setSaveStatus('info', `DELETED "${existing.name}"`);
		}
	}

	exportPracticeState(id: string): boolean {
		const record = saveStateVault.getState(id);
		if (!record || typeof document === 'undefined') return false;
		const filename = buildSaveFilename(record.name, record.episode);
		const copy = new Uint8Array(record.xmlBytes.byteLength);
		copy.set(record.xmlBytes);
		const blob = new Blob([copy.buffer], { type: 'application/xml' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		this.setSaveStatus('ok', `EXPORTED ${filename.toUpperCase()}`);
		return true;
	}

	async importPracticeStateFiles(files: File[]): Promise<number> {
		let imported = 0;
		const errors: string[] = [];

		for (const file of files) {
			try {
				const bytes = new Uint8Array(await file.arrayBuffer());
				const baseName = file.name.replace(/\.(cx[1-3]|xml)$/i, '').trim() || 'IMPORTED SAVE';
				const meta = parseSaveXmlMetadata(bytes, baseName);
				const now = Date.now();
				await saveStateVault.putState({
					id: generateSaveStateId(),
					isQuickSave: false,
					name: meta.name,
					episode: meta.episode,
					levelId: meta.levelId,
					difficulty: meta.difficulty,
					score: meta.score,
					lives: meta.lives,
					completedMask: meta.completedMask,
					itemsMask: meta.itemsMask,
					createdAt: now,
					updatedAt: now,
					thumbnailDataUrl: null,
					xmlBytes: bytes
				});
				imported++;
			} catch (err) {
				const reason = err instanceof Error ? err.message : String(err);
				errors.push(`${file.name}: ${reason}`);
			}
		}

		if (errors.length > 0) {
			this.setSaveStatus(
				imported > 0 ? 'info' : 'err',
				imported > 0
					? `IMPORTED ${imported} SAVE(S); ${errors.length} REJECTED (${errors[0]})`
					: `IMPORT FAILED: ${errors[0]}`
			);
		} else if (imported > 0) {
			this.setSaveStatus('ok', `IMPORTED ${imported} SAVE STATE(S)`);
		}
		return imported;
	}

	toggleCrtScanlines() {
		this.crtScanlines = !this.crtScanlines;
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(CRT_SCANLINES_STORAGE_KEY, this.crtScanlines ? '1' : '0');
			} catch {
				// Ignore storage errors
			}
		}
	}

	toggleGhostLabels() {
		this.showGhostLabels = !this.showGhostLabels;
		this.ghostDisplayMode = this.showGhostLabels ? 'full' : 'sprites';
		if (!this.showGhostLabels) {
			this.ghostMarkers = [];
		}
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(GHOST_LABELS_STORAGE_KEY, this.showGhostLabels ? '1' : '0');
				window.localStorage.setItem(GHOST_MODE_STORAGE_KEY, this.ghostDisplayMode);
			} catch {
				// Ignore storage errors
			}
		}
	}

	cycleGhostDisplayMode() {
		const order: GhostDisplayMode[] = ['full', 'sprites', 'hidden'];
		const next = order[(order.indexOf(this.ghostDisplayMode) + 1) % order.length];
		this.ghostDisplayMode = next;
		this.showGhostLabels = next === 'full';
		if (next !== 'full') {
			this.ghostMarkers = [];
		}
		if (next === 'hidden') {
			this.bridge.clearAllGhosts();
		} else {
			for (const p of this.players) {
				if (p.playerId !== this.selfId) {
					this.bridge.setGhostAppearance(p.playerId, p.color[0], p.color[1], p.color[2], p.alpha);
				}
			}
		}
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(GHOST_MODE_STORAGE_KEY, next);
				window.localStorage.setItem(GHOST_LABELS_STORAGE_KEY, this.showGhostLabels ? '1' : '0');
			} catch {
				// Ignore storage errors
			}
		}
	}

	toggleSfx() {
		this.sfxEnabled = !this.sfxEnabled;
		raceSfx.enabled = this.sfxEnabled;
		if (this.wasmReady) {
			this.bridge.setAudioMuted(!this.sfxEnabled);
		}
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(SFX_STORAGE_KEY, this.sfxEnabled ? '1' : '0');
			} catch {
				// Ignore storage errors
			}
		}
	}

	private trackedStageLevelId = -1;
	private trackedStageEnteredAtMs: number | null = null;
	private trackedStagePausedAccumMs = 0;
	private trackedStagePauseStartedAtMs: number | null = null;
	private practicePlayTimeLastTickMs: number | null = null;
	private practicePlayTimeAccumMs = 0;

	private flushPracticePlayTime(force = true) {
		const deltaMs = Math.round(this.practicePlayTimeAccumMs);
		if (deltaMs < 1000) {
			if (force) this.practicePlayTimeAccumMs = 0;
			return;
		}
		if (!force && deltaMs < 30_000) return;
		this.practicePlayTimeAccumMs = 0;
		if (typeof window === 'undefined' || !navigator.onLine) return;
		const url = `${buildApiBaseUrl()}/api/stats/playtime`;
		const body = JSON.stringify({ deltaMs: Math.min(120_000, deltaMs) });
		if (force && typeof navigator.sendBeacon === 'function') {
			const blob = new Blob([body], { type: 'application/json' });
			if (navigator.sendBeacon(url, blob)) return;
		}
		void fetch(url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body,
			keepalive: force
		}).catch(() => {
			// Ignore network errors (offline practice is valid)
		});
	}

	dismissPodium() {
		this.podiumDismissed = true;
	}

	openPodium() {
		this.podiumDismissed = false;
	}

	dismissStageSummary() {
		this.activeStageSummary = null;
	}

	async initWasm(canvas: HTMLCanvasElement) {
		this.lastCanvas = canvas;
		try {
			await assetVault.init();
			await this.bridge.init(canvas, (source, message) => {
				this.pushError(source, source === 'WASM' ? 'ERR_WASM_RT' : 'ERR_VFS_IO', message, {
					fatal: message.startsWith('ABORT:')
				});
			});

			// Hydrate WASM VFS from assetVault (files uploaded on Home or cached in cg_user_assets)
			const vaultFiles = assetVault.getAllFiles();
			if (vaultFiles.length > 0) {
				await this.bridge.writeAssetEntries(vaultFiles, false);
			}

			// Import any legacy files already present in Emscripten IDBFS back into assetVault
			const legacyVfsEntries = this.bridge.exportCachedAssetEntries();
			if (legacyVfsEntries.length > 0) {
				await assetVault.importFromExternal(legacyVfsEntries, true);
			}

			this.wasmReady = true;
			const initSnap = this.bridge.readTelemetry();
			if (initSnap) {
				this.lastLevelCompleteSeq = initSnap.levelCompleteSeq;
				this.lastScoreboardSeq = initSnap.scoreboardSeq;
			}
			this.bridge.setGameDifficulty(this.difficulty);
			this.bridge.setAudioMuted(!this.sfxEnabled);
			this.syncCompetitiveMenuLock();
			const presetToStage: ControlPresetId =
				this.controlMode === 'custom'
					? getDefaultPresetForOS(this.browserOS)
					: this.controlMode;
			await this.bridge.setControlPreset(PRESET_CODE_MAP[presetToStage], false);
			this.syncBindingsFromBridge(false);
			for (const p of this.players) {
				if (p.playerId !== this.selfId) {
					this.bridge.setGhostAppearance(p.playerId, p.color[0], p.color[1], p.color[2], p.alpha);
				}
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.pushError('WASM', 'ERR_WASM_BOOT', `FAILED TO LOAD CGENIUS.WASM: ${msg}`, {
				fatal: true,
				retry: () => {
					if (this.lastCanvas) void this.initWasm(this.lastCanvas);
				}
			});
			throw err;
		}
	}

	async ingestAssetFiles(files: File[], persist = true) {
		try {
			const result = await assetVault.ingestFiles(files, persist);
			if (this.wasmReady && result.entries.length > 0) {
				await this.bridge.writeAssetEntries(result.entries, persist);
			}
			for (const warn of result.warnings) {
				this.pushError('VFS', 'WARN_MISSING_FILE', warn);
			}
			return result;
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.pushError('VFS', 'ERR_DISK_READ', msg);
			throw err;
		}
	}

	async loadBundledEpisode1(persist = true) {
		const result = await assetVault.loadBundledEpisode1(persist);
		if (this.wasmReady && result.entries.length > 0) {
			await this.bridge.writeAssetEntries(result.entries, persist);
		}
		return result;
	}

	async clearAssets() {
		await assetVault.clearAssets();
		if (this.wasmReady) {
			await this.bridge.clearCachedAssets();
		}
	}

	listSaveSlots(): SaveSlotInfo[] {
		if (!this.wasmReady) return [];
		return this.bridge.listSaveSlots();
	}

	hasSaveSlot(slot: number): boolean {
		if (!this.wasmReady) return false;
		return this.bridge.hasSaveSlot(slot);
	}

	saveGameSlot(slot: number, name?: string): boolean {
		if (!this.wasmReady || !this.engineStarted) return false;
		return this.bridge.saveGameSlot(slot, name);
	}

	loadGameSlot(slot: number): boolean {
		if (!this.wasmReady || !this.engineStarted) return false;
		return this.bridge.loadGameSlot(slot);
	}

	async deleteSaveSlot(slot: number): Promise<boolean> {
		if (!this.wasmReady) return false;
		return this.bridge.deleteSaveSlot(slot);
	}

	launchEngine() {
		if (!this.wasmReady || !this.hasEpisodeAssets || this.isRaceLockedOut) return;
		try {
			const alreadyStarted = this.engineStarted;
			this.bridge.setGameDifficulty(this.difficulty);
			this.syncCompetitiveMenuLock();
			this.bridge.startEngine(this.episode);
			this.engineStarted = true;
			if (!alreadyStarted && this.controlMode !== 'custom') {
				void this.bridge
					.setControlPreset(PRESET_CODE_MAP[this.controlMode], true)
					.then(() => {
						const snap = this.bridge.readTelemetry();
						if (snap) {
							this.lastControlsSeq = snap.controlsSeq;
						}
						this.syncBindingsFromBridge(false);
					});
			} else {
				const snap = this.bridge.readTelemetry();
				if (snap) {
					this.lastControlsSeq = snap.controlsSeq;
				}
				this.syncBindingsFromBridge(this.controlMode === 'custom');
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			const isStaleWasm =
				/memory access out of bounds|linkerror|wasm/i.test(msg) && pwaStore.updateAvailable;
			this.pushError(
				'WASM',
				'ERR_EXEC_FAIL',
				isStaleWasm
					? `APP UPDATE PENDING — RELOAD TO LOAD THE NEW KEEN${this.episode}.EXE ENGINE (${msg})`
					: `FAILED TO EXECUTE KEEN${this.episode}.EXE: ${msg}`,
				{
					fatal: true,
					retry: () => {
						if (isStaleWasm) {
							pwaStore.applyUpdate();
							return;
						}
						this.launchEngine();
					}
				}
			);
		}
	}

	private send(msg: ClientMessage) {
		this.socket?.send(msg);
	}

	updateProfile(name: string, color: RGBColor, alpha: number) {
		const cleaned = sanitizeCallsign(name) || this.localName || generateRandomCallsign();
		this.hasCustomProfile = true;
		this.localName = cleaned;
		this.localColor = color;
		this.localAlpha = alpha;
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(CALLSIGN_STORAGE_KEY, cleaned);
			} catch {
				// Ignore storage quota / privacy mode errors
			}
		}
		this.send({ type: 'update_profile', name: cleaned, color, alpha });
	}

	randomizeProfile() {
		const nextName = generateRandomCallsign();
		const nextColor = pickRandomSwatch().rgb;
		this.updateProfile(nextName, nextColor, this.localAlpha);
	}

	setEpisode(ep: VorticonEpisode) {
		if (!this.isHost) return;
		this.send({ type: 'set_episode', episode: ep });
	}

	setDifficulty(difficulty: GameDifficulty) {
		if (!this.isHost) return;
		this.difficulty = difficulty;
		this.bridge.setGameDifficulty(difficulty);
		this.send({ type: 'set_difficulty', difficulty });
	}

	setRaceMode(mode: RaceMode) {
		if (!this.isHost) return;
		this.raceMode = mode;
		if (mode === 'level_by_level' && this.startLevel < 1) {
			this.startLevel = 1;
		} else if (mode === 'full_episode') {
			this.startLevel = 0;
		}
		this.send({ type: 'set_race_mode', raceMode: mode });
	}

	setStartLevel(level: number) {
		if (!this.isHost) return;
		const min = this.raceMode === 'level_by_level' ? 1 : 0;
		const clamped = Math.max(min, Math.min(16, Math.round(level)));
		this.startLevel = clamped;
		this.send({ type: 'set_start_level', startLevel: clamped });
	}

	setGraceConfig(graceMinutes: number, paceGapStages: number) {
		if (!this.isHost || this.status !== 'lobby') return;
		const clampedMinutes = Math.max(0, Math.min(30, Math.round(graceMinutes)));
		const clampedStages = Math.max(1, Math.min(16, Math.round(paceGapStages)));
		this.graceMinutes = clampedMinutes;
		this.paceGapStages = clampedStages;
		this.send({
			type: 'set_grace_config',
			graceMinutes: clampedMinutes,
			paceGapStages: clampedStages
		});
	}

	toggleReady() {
		const next = !(this.selfPlayer?.ready ?? false);
		this.send({ type: 'set_ready', ready: next });
	}

	startRace(countdownSeconds = 3, overrideStartLevel?: number) {
		if (!this.isHost) return;
		if (!this.allPlayersReady) {
			const unreadyNames = this.players
				.filter((p) => !p.ready)
				.map((p) => p.name)
				.join(', ');
			this.pushError(
				'SYS',
				'WARN_NOT_READY',
				`ALL RACERS MUST BE READY BEFORE STARTING (WAITING: ${unreadyNames || 'NONE'})`
			);
			return;
		}
		this.send({
			type: 'start_race',
			countdownSeconds,
			startLevel: overrideStartLevel ?? this.startLevel
		});
	}

	joinActiveRace(countdownSeconds = 3) {
		if (!this.isLateArrivalPending || !this.hasEpisodeAssets) return;
		this.send({ type: 'join_active_race', countdownSeconds });
	}

	resetRace() {
		if (!this.isHost) return;
		this.send({ type: 'reset_race' });
	}

	forfeitRace() {
		if (!this.canDropOut) return;
		this.externalPause = false;
		this.bridge.setExternalPause(false);
		this.send({ type: 'drop_out' });
		this.isFullscreen = false;
		this.lastCanvas?.blur();
		this.bridge.resetRaceToLobby();
		this.ghostMarkers = [];
		if (this.localTelemetry) {
			this.localTelemetry = {
				...this.localTelemetry,
				levelId: -1,
				completedMask: 0,
				itemsMask: 0,
				score: 0,
				lives: 0,
				inGameplay: false,
				isPaused: false
			};
		}
		this.players = this.players.map((p) =>
			p.playerId === this.selfId
				? {
						...p,
						droppedOut: true,
						dnfReason: 'forfeit',
						ready: false,
						levelId: -1,
						lastWorldX: null,
						lastWorldY: null,
						completedMask: 0,
						itemsMask: 0,
						score: 0,
						lives: 0,
						levelSplits: {},
						finishedMs: null
					}
				: p
		);
		this.syncCompetitiveMenuLock();
	}

	setExternalPause(paused: boolean) {
		if (this.externalPause === paused) return;
		this.externalPause = paused;
		if (this.wasmReady) {
			this.bridge.setExternalPause(paused);
		}
		this.syncPauseClockNow();
		this.sendTelemetryNow();
	}

	private isEffectivePaused(snap = this.localTelemetry): boolean {
		return Boolean((snap?.inGameplay && snap.isPaused) || this.externalPause);
	}

	private syncPauseClockNow(now = Date.now(), snap = this.localTelemetry) {
		const effectivePaused = this.isEffectivePaused(snap);
		if (this.status === 'racing') {
			if (effectivePaused && this.pauseStartedAtMs === null) {
				this.pauseStartedAtMs = now;
			} else if (!effectivePaused && this.pauseStartedAtMs !== null) {
				this.pausedAccumMs += Math.max(0, now - this.pauseStartedAtMs);
				this.pauseStartedAtMs = null;
			}
		}
		if (this.trackedStageEnteredAtMs !== null) {
			if (effectivePaused && this.trackedStagePauseStartedAtMs === null) {
				this.trackedStagePauseStartedAtMs = now;
			} else if (!effectivePaused && this.trackedStagePauseStartedAtMs !== null) {
				this.trackedStagePausedAccumMs += Math.max(0, now - this.trackedStagePauseStartedAtMs);
				this.trackedStagePauseStartedAtMs = null;
			}
		}
	}

	private sendTelemetryNow(snap = this.localTelemetry) {
		if (
			snap &&
			snap.inGameplay &&
			this.connected &&
			this.status !== 'lobby' &&
			!this.selfDroppedOut &&
			!this.isLateArrivalPending
		) {
			this.send({
				type: 'telemetry',
				levelId: snap.levelId,
				x: snap.x,
				y: snap.y,
				spriteFrame: snap.spriteFrame,
				direction: snap.direction,
				completedMask: snap.completedMask,
				itemsMask: snap.itemsMask,
				score: snap.score,
				lives: snap.lives,
				paused: Boolean(snap.isPaused || this.externalPause)
			});
		}
	}

	private resetPauseClock() {
		this.externalPause = false;
		if (this.wasmReady) {
			this.bridge.setExternalPause(false);
		}
		this.pausedAccumMs = 0;
		this.pauseStartedAtMs = null;
		this.trackedStagePausedAccumMs = 0;
		this.trackedStagePauseStartedAtMs = null;
	}

	private syncCompetitiveMenuLock() {
		this.bridge.setCompetitiveRaceLock(!this.practiceMode);
	}

	private triggerLocalCountdown(seconds: number) {
		const seed = (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
		this.rngSeed = seed;
		this.serverClockOffsetMs = 0;
		this.raceStartAt = Date.now() + seconds * 1000;
		this.resetPauseClock();
		this.status = 'countdown';
		this.syncCompetitiveMenuLock();
		this.bridge.freezeForCountdown(seconds, seed);
	}

	private handleMessage(raw: string) {
		let msg: ServerMessage;
		try {
			msg = JSON.parse(raw) as ServerMessage;
		} catch {
			return;
		}

		switch (msg.type) {
			case 'welcome': {
				const prevEpisode = this.episode;
				if (typeof msg.serverNow === 'number') {
					this.serverClockOffsetMs = msg.serverNow - Date.now();
				}
				this.selfId = msg.selfId;
				this.hostId = msg.hostId;
				this.episode = msg.episode;
				this.difficulty = msg.difficulty ?? 2;
				this.raceMode = msg.raceMode;
				this.startLevel = msg.startLevel;
				this.graceMinutes = msg.graceMinutes ?? 5;
				this.paceGapStages = msg.paceGapStages ?? 2;
				this.status = msg.status;
				this.rngSeed = msg.rngSeed;
				this.players = msg.players;

				const me = msg.players.find((p) => p.playerId === msg.selfId);
				const isLatePending =
					msg.status !== 'lobby' && me !== undefined && (me.runStartAt ?? null) === null;
				this.raceStartAt = isLatePending ? null : msg.raceStartAt;

				this.bridge.setGameDifficulty(this.difficulty);
				this.syncCompetitiveMenuLock();
				if (this.engineStarted && this.assetsLoaded[msg.episode] && prevEpisode !== msg.episode) {
					this.bridge.launchEpisode(msg.episode);
				}

				if (me) {
					this.localColor = me.color;
					this.localAlpha = me.alpha;
				}
				const initialPeerPos: Record<number, { levelId: number; x: number; y: number }> = {};
				for (const p of msg.players) {
					if (p.playerId !== msg.selfId) {
						this.bridge.setGhostAppearance(p.playerId, p.color[0], p.color[1], p.color[2], p.alpha);
						if (p.lastWorldX !== null && p.lastWorldY !== null) {
							initialPeerPos[p.playerId] = {
								levelId: p.levelId,
								x: p.lastWorldX,
								y: p.lastWorldY
							};
						}
					}
				}
				this.peerWorldPos = initialPeerPos;
				break;
			}

			case 'player_joined': {
				this.hostId = msg.hostId;
				const idx = this.players.findIndex((p) => p.playerId === msg.player.playerId);
				if (idx >= 0) {
					this.players[idx] = msg.player;
				} else {
					this.players = [...this.players, msg.player];
				}
				if (msg.player.playerId !== this.selfId) {
					this.bridge.setGhostAppearance(
						msg.player.playerId,
						msg.player.color[0],
						msg.player.color[1],
						msg.player.color[2],
						msg.player.alpha
					);
					if (msg.player.lastWorldX !== null && msg.player.lastWorldY !== null) {
						this.peerWorldPos = {
							...this.peerWorldPos,
							[msg.player.playerId]: {
								levelId: msg.player.levelId,
								x: msg.player.lastWorldX,
								y: msg.player.lastWorldY
							}
						};
					}
				}
				break;
			}

			case 'player_updated': {
				const prev = this.players.find((p) => p.playerId === msg.player.playerId);
				const idx = this.players.findIndex((p) => p.playerId === msg.player.playerId);
				if (idx >= 0) {
					this.players = this.players.map((p) =>
						p.playerId === msg.player.playerId ? msg.player : p
					);
				}
				if (msg.player.playerId !== this.selfId) {
					this.bridge.setGhostAppearance(
						msg.player.playerId,
						msg.player.color[0],
						msg.player.color[1],
						msg.player.color[2],
						msg.player.alpha
					);
					if (
						!this.practiceMode &&
						this.status !== 'lobby' &&
						(prev?.runStartAt ?? null) === null &&
						(msg.player.runStartAt ?? null) !== null
					) {
						this.pushPeerNotification(createPeerJoinedNotification(msg.player));
						raceSfx.playPeerJoin();
					}
				} else if (
					!this.practiceMode &&
					(prev?.graceDeadlineAt ?? null) === null &&
					(msg.player.graceDeadlineAt ?? null) !== null
				) {
					raceSfx.playGraceWarn();
				}
				break;
			}

			case 'player_left': {
				const departing = this.players.find((p) => p.playerId === msg.playerId);
				this.hostId = msg.hostId;
				this.players = this.players.filter((p) => p.playerId !== msg.playerId);
				this.bridge.removeRemoteGhost(msg.playerId);
				if (this.peerWorldPos[msg.playerId]) {
					const next = { ...this.peerWorldPos };
					delete next[msg.playerId];
					this.peerWorldPos = next;
				}
				if (
					departing &&
					!this.practiceMode &&
					(this.status === 'countdown' || this.status === 'racing') &&
					departing.playerId !== this.selfId &&
					(departing.runStartAt ?? null) !== null &&
					!departing.droppedOut &&
					departing.finishedMs === null
				) {
					this.pushPeerNotification(createPeerDropOutNotification(departing, 'left'));
				}
				break;
			}

			case 'player_dropped_out': {
				const reason: DnfReason =
					msg.reason ?? msg.player.dnfReason ?? 'forfeit';
				this.players = this.players.map((p) =>
					p.playerId === msg.playerId ? { ...msg.player, dnfReason: reason } : p
				);
				this.bridge.removeRemoteGhost(msg.playerId);
				if (this.peerWorldPos[msg.playerId]) {
					const next = { ...this.peerWorldPos };
					delete next[msg.playerId];
					this.peerWorldPos = next;
				}

				const isSelf = msg.playerId === this.selfId;
				if (isSelf) {
					this.isFullscreen = false;
					this.lastCanvas?.blur();
					this.bridge.resetRaceToLobby();
					this.syncCompetitiveMenuLock();
					this.ghostMarkers = [];
					if (this.localTelemetry) {
						this.localTelemetry = {
							...this.localTelemetry,
							levelId: -1,
							lives: 0,
							inGameplay: false,
							isPaused: false
						};
					}
				}

				if (!this.practiceMode) {
					if (reason === 'gameover') {
						this.pushPeerNotification(
							createPeerDropOutNotification(msg.player, 'gameover', isSelf)
						);
					} else if (reason === 'grace_timeout') {
						this.pushPeerNotification(
							createPeerDropOutNotification(msg.player, 'grace_timeout', isSelf)
						);
					} else if (!isSelf) {
						this.pushPeerNotification(
							createPeerDropOutNotification(msg.player, 'dropout', false)
						);
					}
				}
				break;
			}

			case 'episode_changed': {
				this.episode = msg.episode;
				this.status = 'lobby';
				this.peerWorldPos = {};
				this.clearPeerNotifications();
				this.resetAchievementTrackers({ resetSession: true, resetSequence: true });
				this.players = this.players.map((p) => ({
					...p,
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
					droppedOut: false,
					dnfReason: null,
					achievements: []
				}));
				this.syncCompetitiveMenuLock();
				if (this.engineStarted && this.assetsLoaded[msg.episode]) {
					this.bridge.launchEpisode(msg.episode);
				}
				break;
			}

			case 'difficulty_changed': {
				this.difficulty = msg.difficulty;
				this.status = 'lobby';
				this.bridge.setGameDifficulty(msg.difficulty);
				this.peerWorldPos = {};
				this.clearPeerNotifications();
				this.resetAchievementTrackers({ resetSession: true, resetSequence: true });
				this.players = this.players.map((p) => ({
					...p,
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
					droppedOut: false,
					dnfReason: null,
					achievements: []
				}));
				this.syncCompetitiveMenuLock();
				break;
			}

			case 'race_mode_changed': {
				this.raceMode = msg.raceMode;
				this.startLevel = msg.startLevel;
				this.status = 'lobby';
				this.peerWorldPos = {};
				this.clearPeerNotifications();
				this.resetAchievementTrackers({ resetSession: true, resetSequence: true });
				this.players = this.players.map((p) => ({
					...p,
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
					droppedOut: false,
					dnfReason: null,
					achievements: []
				}));
				this.syncCompetitiveMenuLock();
				break;
			}

			case 'start_level_changed': {
				this.startLevel = msg.startLevel;
				break;
			}

			case 'grace_config_changed': {
				this.graceMinutes = msg.graceMinutes;
				this.paceGapStages = msg.paceGapStages;
				break;
			}

			case 'race_start': {
				this.serverClockOffsetMs = msg.serverNow - Date.now();
				this.rngSeed = msg.rngSeed;
				this.difficulty = msg.difficulty ?? this.difficulty;
				this.raceMode = msg.raceMode;
				this.startLevel = msg.startLevel;
				this.raceStartAt = msg.raceStartAt;
				this.resetPauseClock();
				this.status = 'countdown';

				if (msg.isLateJoin) {
					this.resetAchievementTrackers({ resetSession: true, resetSequence: true });
					// Preserve all active peers' splits, scores, positions, and ghosts
					this.players = this.players.map((p) =>
						p.playerId === this.selfId
							? {
									...p,
									ready: false,
									levelId: msg.startLevel,
									lastWorldX: null,
									lastWorldY: null,
									completedMask: 0,
									itemsMask: 0,
									score: 0,
									lives: 3,
									levelSplits: {},
									finishedMs: null,
									runStartAt: msg.raceStartAt,
									droppedOut: false,
									dnfReason: null,
									achievements: []
								}
							: p
					);
				} else {
					const isFullEpisode = msg.raceMode === 'full_episode';
					this.resetAchievementTrackers({
						resetSession: isFullEpisode,
						resetSequence: isFullEpisode
					});
					this.peerWorldPos = {};
					this.clearPeerNotifications();
					this.players = this.players.map((p) => {
						let nextSplits = {};
						if (msg.raceMode === 'level_by_level') {
							const preserved = { ...p.levelSplits };
							delete preserved[msg.startLevel];
							nextSplits = preserved;
						}
						return {
							...p,
							ready: false,
							levelId: msg.startLevel,
							lastWorldX: null,
							lastWorldY: null,
							completedMask: 0,
							itemsMask: msg.raceMode === 'level_by_level' ? p.itemsMask & 0x4f : 0,
							score: 0,
							lives: 3,
							levelSplits: nextSplits,
							finishedMs: null,
							runStartAt: msg.raceStartAt,
							droppedOut: false,
							dnfReason: null,
							achievements: isFullEpisode ? [] : (p.achievements ?? [])
						};
					});
				}

				this.bridge.setGameDifficulty(this.difficulty);
				this.syncCompetitiveMenuLock();
				this.podiumDismissed = false;
				this.dismissStageSummary();
				this.lastCountdownSec = 0;
				if (!this.engineStarted && this.hasEpisodeAssets) {
					this.launchEngine();
				}
				if (!msg.isLateJoin) {
					this.bridge.clearAllGhosts();
				}
				this.bridge.startRaceAtLevel(msg.countdownSeconds, msg.rngSeed, msg.startLevel);
				break;
			}

			case 'race_reset': {
				this.status = 'lobby';
				this.raceStartAt = null;
				this.rngSeed = null;
				this.podiumDismissed = false;
				this.dismissStageSummary();
				this.lastCountdownSec = 0;
				this.resetPauseClock();
				this.clearPeerNotifications();
				this.resetAchievementTrackers({ resetSession: true, resetSequence: true });
				this.players = this.players.map((p) => ({
					...p,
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
					achievements: []
				}));
				this.syncCompetitiveMenuLock();
				this.bridge.resetRaceToLobby();
				this.bridge.clearAllGhosts();
				this.ghostMarkers = [];
				this.peerWorldPos = {};
				if (this.localTelemetry) {
					this.localTelemetry = {
						...this.localTelemetry,
						levelId: -1,
						completedMask: 0,
						itemsMask: 0,
						score: 0,
						lives: 3,
						inGameplay: false,
						isPaused: false
					};
				}
				break;
			}

			case 'peer_telemetry': {
				if (msg.playerId === this.selfId) return;
				this.peerWorldPos = {
					...this.peerWorldPos,
					[msg.playerId]: {
						levelId: msg.levelId,
						x: msg.x,
						y: msg.y
					}
				};
				if (this.ghostDisplayMode !== 'hidden') {
					this.bridge.updateRemoteGhost(
						msg.playerId,
						msg.levelId,
						msg.x,
						msg.y,
						msg.spriteFrame,
						msg.direction
					);
				}
				break;
			}

			case 'splits_update': {
				const prev = this.players.find((p) => p.playerId === msg.playerId);
				let updatedPlayer: PlayerSnapshot | undefined;
				this.players = this.players.map((p) => {
					if (p.playerId !== msg.playerId) return p;
					updatedPlayer = {
						...p,
						levelId: msg.levelId,
						completedMask: msg.completedMask,
						itemsMask: msg.itemsMask,
						score: msg.score,
						lives: msg.lives,
						levelSplits: msg.levelSplits,
						finishedMs: msg.finishedMs
					};
					return updatedPlayer;
				});

				if (
					!this.practiceMode &&
					msg.playerId === this.selfId &&
					this.activeStageSummary !== null
				) {
					const serverSplit = msg.levelSplits[this.activeStageSummary.levelId];
					if (serverSplit && Number.isFinite(serverSplit.durationMs)) {
						this.activeStageSummary = {
							...this.activeStageSummary,
							splitMs: serverSplit.durationMs
						};
					}
				}

				if (
					!this.practiceMode &&
					msg.playerId === this.selfId &&
					(prev?.finishedMs ?? null) === null &&
					msg.finishedMs !== null
				) {
					raceSfx.playRaceFinish();
					if (msg.score > 0 && !this.isLateArrivalPending) {
						const stagesCleared = Math.max(
							Object.keys(msg.levelSplits).length,
							countCompletedLevels(msg.completedMask)
						);
						void this.maybePromptArcadeScore({
							episode: this.episode,
							score: msg.score,
							timeMs: msg.finishedMs,
							stagesCleared,
							difficulty: this.difficulty,
							raceMode: this.raceMode,
							status: 'finished',
							roomId: this.roomId || undefined
						});
					}
				}

				if (!this.practiceMode && this.status !== 'lobby' && updatedPlayer) {
					const clears = detectPeerStageClears(prev, updatedPlayer, this.selfId, this.raceMode);
					for (const ev of clears) {
						this.pushPeerNotification(ev);
					}
					if (clears.length > 0) {
						raceSfx.playPeerClear();
					}
				}
				break;
			}

			case 'achievement_unlocked': {
				const target = this.players.find((p) => p.playerId === msg.playerId);
				this.players = this.players.map((p) =>
					p.playerId === msg.playerId ? { ...p, achievements: msg.achievements } : p
				);

				const isSelf = msg.playerId === this.selfId;
				if (isSelf) {
					achievementsStore.unlock(msg.achievementId, 'race');
					raceSfx.playAchievementUnlock();
				}

				const colorHex = target
					? rgbToHex(target.color)
					: isSelf
						? rgbToHex(this.localColor)
						: '#FFFF55';
				const playerName = isSelf ? 'YOU' : (target?.name ?? 'RACER');
				this.pushPeerNotification(
					createAchievementNotification(
						msg.playerId,
						playerName,
						colorHex,
						msg.achievementId,
						msg.count
					)
				);
				break;
			}

			case 'highscores_updated': {
				highScoresStore.applyServerUpdate(msg.episode, msg.entries);
				break;
			}

			case 'error': {
				this.pushError('NET', 'ERR_SERVER', msg.message);
				break;
			}
		}
	}

	private handleInGameLevelStart(targetLevel: number) {
		if (this.isRaceLockedOut || this.isLateArrivalPending) {
			this.bridge.resetRaceToLobby();
			this.lastCanvas?.blur();
			return;
		}
		if (this.practiceMode) {
			if (this.raceStartAt === null || this.status === 'lobby' || this.runScorePrompted) {
				this.serverClockOffsetMs = 0;
				this.raceStartAt = Date.now();
				this.resetPauseClock();
				this.runScorePrompted = false;
				this.pendingArcadeScore = null;
				this.status = 'racing';
			}
			return;
		}

		if (this.status === 'lobby') {
			this.bridge.resetRaceToLobby();
			return;
		}

		// In level_by_level mode, entering any stage (1..16) during a race initiates a countdown.
		const shouldCountdown = this.raceMode === 'level_by_level' && targetLevel >= 1;
		if (!shouldCountdown) return;

		if (this.connected && this.isHost) {
			this.startRace(3, targetLevel);
		} else {
			this.triggerLocalCountdown(3);
		}
	}

	private startLoops() {
		// 25 Hz (40ms) telemetry poll & broadcast
		this.telemetryTimer = setInterval(() => {
			if (!this.engineStarted) return;

			const wmSeq = this.bridge.readWorldMapSeq();
			if (wmSeq !== this.lastWorldMapSeq) {
				this.lastWorldMapSeq = wmSeq;
				const wm = this.bridge.readWorldMapSnapshot();
				if (wm) {
					this.worldMap = wm;
				}
			}

			const snap = this.bridge.readTelemetry();
			if (!snap) return;
			this.localTelemetry = snap;

			const nowTick = Date.now();
			this.syncPauseClockNow(nowTick, snap);
			if (this.practiceMode && snap.inGameplay && !this.isEffectivePaused(snap)) {
				if (this.practicePlayTimeLastTickMs !== null) {
					const dt = Math.max(0, Math.min(5000, nowTick - this.practicePlayTimeLastTickMs));
					this.practicePlayTimeAccumMs += dt;
					this.flushPracticePlayTime(false);
				}
				this.practicePlayTimeLastTickMs = nowTick;
			} else {
				this.practicePlayTimeLastTickMs = null;
			}

			if (snap.levelStartSeq !== this.lastLevelStartSeq) {
				this.lastLevelStartSeq = snap.levelStartSeq;
				this.handleInGameLevelStart(snap.levelStartTarget);
			}

			if (snap.controlsSeq !== this.lastControlsSeq) {
				this.lastControlsSeq = snap.controlsSeq;
				this.syncBindingsFromBridge(true);
			}

			if (snap.saveLoadSeq !== this.lastSaveLoadSeq) {
				this.lastSaveLoadSeq = snap.saveLoadSeq;
				if (snap.lastSaveLoadStatus === 1) {
					void this.bridge.flushStorage();
				} else if (snap.lastSaveLoadStatus === 2) {
					this.resetAchievementTrackers({ resetSequence: true });
					this.loadedSaveThisRun = true;
				}
				if (this.pendingSaveLoad) {
					const waiter = this.pendingSaveLoad;
					this.pendingSaveLoad = null;
					clearTimeout(waiter.timeout);
					waiter.resolve(snap.lastSaveLoadStatus);
				}
			}

			if (snap.inGameplay && snap.levelId > 0) {
				if (this.trackedStageLevelId !== snap.levelId) {
					const now = Date.now();
					this.trackedStageLevelId = snap.levelId;
					this.trackedStageEnteredAtMs = now;
					this.trackedStagePausedAccumMs = 0;
					this.trackedStagePauseStartedAtMs = this.isEffectivePaused(snap) ? now : null;
					if (snap.levelCompleteSeq === this.lastLevelCompleteSeq && this.activeStageSummary !== null) {
						this.activeStageSummary = null;
					}
				}
			} else if (!snap.inGameplay || snap.levelId <= 0) {
				if (snap.levelCompleteSeq === this.lastLevelCompleteSeq) {
					this.trackedStageLevelId = -1;
					this.trackedStageEnteredAtMs = null;
					this.trackedStagePausedAccumMs = 0;
					this.trackedStagePauseStartedAtMs = null;
				}
			}

			// Track live deaths immediately so die-and-reenter cannot cheese deathless streaks or Iron Keen
			const canEarnMedals =
				this.practiceMode ||
				(this.status !== 'lobby' && !this.selfDroppedOut && !this.isLateArrivalPending);
			const canEarnRegularMedals = canEarnMedals && !this.loadedSaveThisRun;
			if (canEarnRegularMedals && this.prevTeleInGameplay && snap.inGameplay && snap.lives < this.prevTeleLives) {
				this.diedThisRun = true;
				this.diedSinceLastClear = true;
				this.noDeathStageIds.clear();
				this.pacifistStageIds.clear();
			}

			if (snap.levelCompleteSeq !== this.lastLevelCompleteSeq) {
				this.lastLevelCompleteSeq = snap.levelCompleteSeq;
				const ep =
					snap.episode === 1 || snap.episode === 2 || snap.episode === 3
						? (snap.episode as VorticonEpisode)
						: this.episode;

				if (snap.lastLevelCompletedId > 0) {
					const completedLvl = snap.lastLevelCompletedId;
					const existingSplit = this.selfPlayer?.levelSplits[completedLvl]?.durationMs ?? null;
					const now = Date.now();
					const activeStagePauseMs =
						this.trackedStagePauseStartedAtMs !== null
							? Math.max(0, now - this.trackedStagePauseStartedAtMs)
							: 0;
					const localElapsed =
						this.trackedStageLevelId === completedLvl && this.trackedStageEnteredAtMs !== null
							? Math.max(
									0,
									now -
										this.trackedStageEnteredAtMs -
										this.trackedStagePausedAccumMs -
										activeStagePauseMs
								)
							: null;

					const summary = {
						episode: ep,
						levelId: completedLvl,
						enemiesKilled: Math.max(0, snap.lastLevelEnemiesKilled),
						totalEnemies: Math.max(0, snap.lastLevelTotalEnemies),
						pointsCollected: Math.max(0, snap.lastLevelPointsCollected),
						itemsCollected: Math.max(0, snap.lastLevelItemsCollected),
						shotsFired: Math.max(0, snap.lastLevelShotsFired),
						lives: Math.max(0, snap.lives),
						livesDelta: snap.lastLevelLivesDelta,
						splitMs: existingSplit ?? localElapsed
					};
					this.activeStageSummary = summary;
					console.debug('[CG-STAGE-SUMMARY]', summary);
					this.trackedStageLevelId = -1;
					this.trackedStageEnteredAtMs = null;
					this.trackedStagePausedAccumMs = 0;
					this.trackedStagePauseStartedAtMs = null;

					// Evaluate client-side Stage Feats & Gameplay Milestones using progressive rank targets
					if (canEarnMedals && this.loadedSaveThisRun) {
						if (!achievementsStore.isUnlocked('deja_keen')) {
							this.triggerLocalAchievement('deja_keen');
						}
					} else if (canEarnRegularMedals) {
						const stageDeathFree = summary.livesDelta >= 0 && !this.diedSinceLastClear;
						if (summary.livesDelta < 0) {
							this.diedThisRun = true;
						}
						this.diedSinceLastClear = false;

						const triggerShyReq = getAchievementTargets(
							'trigger_shy',
							achievementsStore.getNextRank('trigger_shy')
						).streakStages ?? 3;
						if (summary.shotsFired === 0) {
							this.noShotStageIds.add(completedLvl);
							if (this.noShotStageIds.size >= triggerShyReq) {
								this.triggerLocalAchievement('trigger_shy');
								this.noShotStageIds.clear();
							}
						} else {
							this.noShotStageIds.clear();
						}

						const whispererReq = getAchievementTargets(
							'yorp_whisperer',
							achievementsStore.getNextRank('yorp_whisperer')
						).streakStages ?? 1;
						if (summary.totalEnemies >= 6 && summary.enemiesKilled === 0 && stageDeathFree) {
							this.pacifistStageIds.add(completedLvl);
							if (this.pacifistStageIds.size >= whispererReq) {
								this.triggerLocalAchievement('yorp_whisperer');
								this.pacifistStageIds.clear();
							}
						} else {
							this.pacifistStageIds.clear();
						}

						const sweepReq = getAchievementTargets(
							'mars_sweep',
							achievementsStore.getNextRank('mars_sweep')
						).streakStages ?? 1;
						if (summary.totalEnemies >= 8 && summary.enemiesKilled === summary.totalEnemies) {
							this.sweepStageIds.add(completedLvl);
							if (this.sweepStageIds.size >= sweepReq) {
								this.triggerLocalAchievement('mars_sweep');
								this.sweepStageIds.clear();
							}
						}

						const noScratchReq = getAchievementTargets(
							'not_a_scratch',
							achievementsStore.getNextRank('not_a_scratch')
						).streakStages ?? 3;
						if (stageDeathFree) {
							this.noDeathStageIds.add(completedLvl);
							if (this.noDeathStageIds.size >= noScratchReq) {
								this.triggerLocalAchievement('not_a_scratch');
								this.noDeathStageIds.clear();
							}
						} else {
							this.noDeathStageIds.clear();
						}

						const blasterReq = getAchievementTargets(
							'blaster_happy',
							achievementsStore.getNextRank('blaster_happy')
						);
						if (
							summary.shotsFired >= (blasterReq.shots ?? 40) &&
							summary.enemiesKilled >= (blasterReq.kills ?? 5)
						) {
							this.triggerLocalAchievement('blaster_happy');
						}

						const sugarReq = getAchievementTargets(
							'sugar_rush',
							achievementsStore.getNextRank('sugar_rush')
						).items ?? 25;
						if (summary.itemsCollected >= sugarReq) {
							this.triggerLocalAchievement('sugar_rush');
						}

						const rollerReq = getAchievementTargets(
							'high_roller',
							achievementsStore.getNextRank('high_roller')
						).points ?? 15_000;
						if (summary.pointsCollected >= rollerReq) {
							this.triggerLocalAchievement('high_roller');
						}

						const pogoExpressMaxMs = getAchievementTargets(
							'pogo_express',
							achievementsStore.getNextRank('pogo_express')
						).maxSplitMs ?? 15_000;
						if (
							summary.splitMs !== null &&
							summary.splitMs > 0 &&
							summary.splitMs < pogoExpressMaxMs &&
							summary.totalEnemies >= 1 &&
							stageDeathFree
						) {
							this.triggerLocalAchievement('pogo_express');
						}

						const lastHelmetReq = getAchievementTargets(
							'last_helmet',
							achievementsStore.getNextRank('last_helmet')
						).streakStages ?? 1;
						if (summary.lives === 0 && summary.totalEnemies >= 3) {
							this.lastHelmetStageIds.add(completedLvl);
							if (this.lastHelmetStageIds.size >= lastHelmetReq) {
								this.triggerLocalAchievement('last_helmet');
								this.lastHelmetStageIds.clear();
							}
						}

						if (completedLvl >= 1 && completedLvl <= 16) {
							const isNewUnique = !this.uniqueClearedStages.has(completedLvl);
							this.uniqueClearedStages.add(completedLvl);
							const hopperReq = getAchievementTargets(
								'galaxy_hopper',
								achievementsStore.getNextRank('galaxy_hopper')
							);
							if (
								isNewUnique &&
								this.uniqueClearedStages.size === (hopperReq.uniqueStages ?? 8) &&
								this.difficulty >= (hopperReq.minDifficulty ?? 1)
							) {
								this.triggerLocalAchievement('galaxy_hopper');
							}

							if (!this.clearedStageSequence.includes(completedLvl)) {
								this.clearedStageSequence.push(completedLvl);
								const byTheBookDiff =
									getAchievementTargets('by_the_book', achievementsStore.getNextRank('by_the_book'))
										.minDifficulty ?? 1;
								if (
									this.clearedStageSequence.length === 16 &&
									this.clearedStageSequence.every((lvl, idx) => lvl === idx + 1) &&
									this.difficulty >= byTheBookDiff
								) {
									this.triggerLocalAchievement('by_the_book');
								}
							}
						}
					}
				}
			}

			// Evaluate live-telemetry transition achievements (only while continuously in gameplay on a fresh run)
			if (canEarnRegularMedals && this.prevTeleInGameplay && snap.inGameplay) {
				const liveEp =
					snap.episode === 1 || snap.episode === 2 || snap.episode === 3
						? (snap.episode as VorticonEpisode)
						: this.episode;
				if (snap.lives > this.prevTeleLives) {
					this.extraLivesEarnedThisRun += snap.lives - this.prevTeleLives;
					const oneUpReq =
						getAchievementTargets('one_up_wonder', achievementsStore.getNextRank('one_up_wonder'))
							.extraLives ?? 1;
					if (this.extraLivesEarnedThisRun >= oneUpReq) {
						this.triggerLocalAchievement('one_up_wonder');
					}
				}
				if (liveEp === 1) {
					if (
						!achievementsStore.isUnlocked('boing_boing') &&
						(this.prevTeleItemsMask & (1 << 6)) === 0 &&
						(snap.itemsMask & (1 << 6)) !== 0
					) {
						this.triggerLocalAchievement('boing_boing');
					}
					const shipDiff =
						getAchievementTargets('ship_mechanic', achievementsStore.getNextRank('ship_mechanic'))
							.minDifficulty ?? 1;
					if (
						(this.prevTeleItemsMask & 0x0f) !== 0x0f &&
						(snap.itemsMask & 0x0f) === 0x0f &&
						this.difficulty >= shipDiff
					) {
						this.triggerLocalAchievement('ship_mechanic');
					}
				}
				// Episode finale victory transition (bit 4 of itemsMask)
				if (
					(this.prevTeleItemsMask & (1 << 4)) === 0 &&
					(snap.itemsMask & (1 << 4)) !== 0 &&
					!this.loadedSaveThisRun &&
					this.uniqueClearedStages.size >= 1
				) {
					const ironDiff =
						getAchievementTargets('iron_keen', achievementsStore.getNextRank('iron_keen'))
							.minDifficulty ?? 1;
					if (!this.diedThisRun && this.difficulty >= ironDiff) {
						this.triggerLocalAchievement('iron_keen');
					}
					const hardcoreDiff =
						getAchievementTargets('hardcore_hero', achievementsStore.getNextRank('hardcore_hero'))
							.minDifficulty ?? 3;
					if (this.difficulty >= hardcoreDiff) {
						this.triggerLocalAchievement('hardcore_hero');
					}
				}
			}
			if (
				this.practiceMode &&
				!this.prevTeleInGameplay &&
				snap.inGameplay &&
				this.runScorePrompted
			) {
				this.runScorePrompted = false;
				this.pendingArcadeScore = null;
			}
			this.prevTeleInGameplay = snap.inGameplay;
			this.prevTeleLives = snap.lives;
			this.prevTeleItemsMask = snap.itemsMask;

			if (snap.scoreboardSeq !== this.lastScoreboardSeq) {
				this.lastScoreboardSeq = snap.scoreboardSeq;
				const ep =
					snap.episode === 1 || snap.episode === 2 || snap.episode === 3
						? (snap.episode as VorticonEpisode)
						: this.episode;

				const dnfDisqualified =
					!this.practiceMode &&
					this.selfDroppedOut &&
					this.selfPlayer?.dnfReason !== 'gameover';
				const raceEligible =
					this.practiceMode || (!dnfDisqualified && !this.isLateArrivalPending);

				if (raceEligible && snap.lastCompletedLevel === 0 && snap.score > 0) {
					const isGameOver = (snap.itemsMask & (1 << 5)) !== 0;
					const timeMs =
						!this.practiceMode &&
						!isGameOver &&
						this.selfPlayer?.finishedMs !== null &&
						this.selfPlayer?.finishedMs !== undefined
							? this.selfPlayer.finishedMs
							: this.raceStartAt !== null
								? this.elapsedRaceMs
								: null;
					const stagesCleared = Math.max(
						countCompletedLevels(snap.completedMask),
						this.uniqueClearedStages.size,
						Object.keys(this.selfPlayer?.levelSplits ?? {}).length
					);
					void this.maybePromptArcadeScore({
						episode: ep,
						score: snap.score,
						timeMs,
						stagesCleared,
						difficulty: this.difficulty,
						raceMode: this.practiceMode ? 'full_episode' : this.raceMode,
						status: isGameOver ? 'gameover' : 'finished',
						roomId: !this.practiceMode && this.roomId ? this.roomId : undefined
					});
				}
			}

			this.sendTelemetryNow(snap);
		}, 40);

		const tickClock = () => {
			this.nowMs = Date.now();
			if (this.status === 'countdown' && this.raceStartAt !== null) {
				const serverNow = this.nowMs + this.serverClockOffsetMs;
				const remaining = this.raceStartAt - serverNow;
				if (remaining <= 0) {
					this.status = 'racing';
					this.lastCountdownSec = 0;
					raceSfx.playRaceGo();
					this.bridge.setCountdownRemainingMs(0);
					if (this.isPaused && this.pauseStartedAtMs === null) {
						this.pauseStartedAtMs = this.nowMs;
					}
				} else {
					const sec = Math.ceil(remaining / 1000);
					if (sec !== this.lastCountdownSec && sec > 0 && sec <= 10) {
						this.lastCountdownSec = sec;
						raceSfx.playCountdownTick();
					}
					this.bridge.setCountdownRemainingMs(remaining);
				}
			}

			if (this.engineStarted && this.inGameplay && !this.isPaused && this.showGhostLabels) {
				const rawMarkers = this.bridge.readProjectedGhosts();
				if (rawMarkers.length > 0) {
					const byId = new Map(this.players.map((p) => [p.playerId, p]));
					const nextMarkers: GhostOverlayMarker[] = [];
					for (const raw of rawMarkers) {
						if (raw.playerId === this.selfId) continue;
						const player = byId.get(raw.playerId);
						nextMarkers.push({
							playerId: raw.playerId,
							name: player?.name ?? `KEEN_${raw.playerId}`,
							colorHex: player ? rgbToHex(player.color) : '#55FFFF',
							alpha: player?.alpha ?? 165,
							normX: raw.normX,
							normY: raw.normY,
							onScreen: raw.onScreen,
							dirX: raw.dirX,
							dirY: raw.dirY,
							distTiles: raw.distTiles,
							levelId: raw.levelId
						});
					}
					this.ghostMarkers = nextMarkers;
				} else if (this.ghostMarkers.length > 0) {
					this.ghostMarkers = [];
				}
			} else if (this.ghostMarkers.length > 0) {
				this.ghostMarkers = [];
			}

			this.clockRaf = requestAnimationFrame(tickClock);
		};
		this.clockRaf = requestAnimationFrame(tickClock);
	}
}
