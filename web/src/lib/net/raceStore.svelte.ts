import { RaceSocket } from './raceSocket';
import type {
	ClientMessage,
	GameDifficulty,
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
import { highScoresStore } from '../scores/highScores.svelte';
import {
	countCompletedLevels,
	generateRandomCallsign,
	pickRandomSwatch,
	rgbToHex
} from '../theme/ega';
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

export class RaceStore {
	roomId = $state('');
	connected = $state(false);
	connectionError = $state<string | null>(null);
	errors = $state<DosErrorEntry[]>([]);

	selfId = $state(0);
	hostId = $state(0);
	episode = $state<VorticonEpisode>(1);
	difficulty = $state<GameDifficulty>(2);
	raceMode = $state<RaceMode>('full_episode');
	startLevel = $state(0);
	status = $state<RaceStatus>('lobby');
	rngSeed = $state<number | null>(null);
	raceStartAt = $state<number | null>(null);
	serverClockOffsetMs = $state(0);
	nowMs = $state(Date.now());
	pausedAccumMs = $state(0);
	pauseStartedAtMs = $state<number | null>(null);

	players = $state<PlayerSnapshot[]>([]);
	localName = $state(generateRandomCallsign());
	localColor = $state<RGBColor>(pickRandomSwatch().rgb);
	localAlpha = $state(165);

	wasmReady = $state(false);
	engineStarted = $state(false);
	localTelemetry = $state<TelemetrySnapshot | null>(null);
	ghostMarkers = $state<GhostOverlayMarker[]>([]);
	showGhostLabels = $state(true);
	worldMap = $state<WorldMapData | null>(null);
	peerWorldPos = $state<Record<number, { levelId: number; x: number; y: number }>>({});

	browserOS = $state<BrowserOS>('windows');
	controlMode = $state<StoredControlMode>('classic');
	activeBindings = $state<ActiveKeybindings>(getPresetBindings('classic'));

	readonly assetsLoaded = $derived(assetVault.assetsLoaded);
	readonly assetsInitialized = $derived(assetVault.initialized);
	readonly activeFatalError = $derived(this.errors.find((e) => e.fatal) ?? null);
	readonly nonFatalErrors = $derived(this.errors.filter((e) => !e.fatal));
	readonly isHost = $derived(this.selfId !== 0 && this.selfId === this.hostId);
	readonly selfPlayer = $derived(this.players.find((p) => p.playerId === this.selfId) ?? null);
	readonly readyCount = $derived(this.players.filter((p) => p.ready).length);
	readonly allPlayersReady = $derived(
		this.players.length > 0 && this.players.every((p) => p.ready)
	);
	readonly hasEpisodeAssets = $derived(this.assetsLoaded[this.episode]);
	readonly inGameplay = $derived(Boolean(this.localTelemetry?.inGameplay));
	readonly isPaused = $derived(
		this.engineStarted &&
			this.inGameplay &&
			Boolean(this.localTelemetry?.isPaused) &&
			(!this.connected || this.status !== 'lobby')
	);
	readonly isActivelyPlaying = $derived(
		this.engineStarted &&
			!this.isPaused &&
			(!this.connected || this.status !== 'lobby') &&
			(this.inGameplay || this.status === 'countdown' || this.status === 'racing')
	);
	readonly showLobbyUi = $derived(!this.isActivelyPlaying);
	readonly showLiveScoreboard = $derived(this.isActivelyPlaying);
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
		if (this.raceStartAt === null) return 0;
		if (this.status === 'lobby' || this.status === 'countdown') return 0;
		const effectiveNow =
			(this.pauseStartedAtMs !== null ? this.pauseStartedAtMs : this.nowMs) +
			this.serverClockOffsetMs;
		return Math.max(0, effectiveNow - this.raceStartAt - this.pausedAccumMs);
	});
	readonly rankedScoreboard = $derived.by(() => {
		return [...this.players].sort((a, b) => {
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

	getCompletedStageCount(player: PlayerSnapshot): number {
		const splitCount = Object.keys(player.levelSplits).length;
		const maskCount = countCompletedLevels(player.completedMask);
		return Math.max(splitCount, maskCount);
	}

	getAccumulatedTimeMs(player: PlayerSnapshot): number | null {
		if (this.raceMode === 'level_by_level') {
			const completedSumMs = Object.values(player.levelSplits).reduce(
				(acc, sp) => acc + (sp.durationMs ?? sp.timeMs),
				0
			);
			const activeStageMs =
				this.status === 'racing' && player.finishedMs === null ? this.elapsedRaceMs : 0;
			const total = completedSumMs + activeStageMs;
			if (total === 0 && Object.keys(player.levelSplits).length === 0 && this.status !== 'racing') {
				return null;
			}
			return total;
		}

		if (player.finishedMs !== null) return player.finishedMs;
		if (this.status === 'racing') return this.elapsedRaceMs;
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
	private lastControlsSeq = 0;
	private lastSaveLoadSeq = 0;
	private lastWorldMapSeq = 0;
	private hasCustomProfile = false;
	private socket: RaceSocket | null = null;
	private telemetryTimer: ReturnType<typeof setInterval> | null = null;
	private clockRaf: number | null = null;

	constructor() {
		this.initBrowserControls();
		highScoresStore.init();
	}

	private initBrowserControls() {
		if (typeof window === 'undefined') return;
		this.browserOS = detectBrowserOS();
		const fallbackPreset = getDefaultPresetForOS(this.browserOS);
		let stored: string | null = null;
		try {
			stored = window.localStorage.getItem(CONTROL_PRESET_STORAGE_KEY);
		} catch {
			stored = null;
		}
		if (stored === 'macos' || stored === 'classic' || stored === 'zx' || stored === 'custom') {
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
		this.disconnect();
		this.roomId = roomId;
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
					alpha: this.localAlpha
				});
			},
			onClose: (ev) => {
				this.connected = false;
				if (!ev.wasClean && ev.code !== 1000) {
					this.pushError(
						'NET',
						`ERR_WS_${ev.code || 'DROP'}`,
						`LINK LOST TO GHOST RACE WS SERVER — RECONNECTING...`
					);
				}
			},
			onError: (url) => {
				const msg = `UNABLE TO REACH GHOST RACE WS SERVER (${url})`;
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

	disconnect() {
		if (this.telemetryTimer) {
			clearInterval(this.telemetryTimer);
			this.telemetryTimer = null;
		}
		if (this.clockRaf !== null) {
			cancelAnimationFrame(this.clockRaf);
			this.clockRaf = null;
		}
		if (this.socket) {
			this.socket.close();
			this.socket = null;
		}
		this.connected = false;
		this.ghostMarkers = [];
		this.peerWorldPos = {};
	}

	toggleGhostLabels() {
		this.showGhostLabels = !this.showGhostLabels;
		if (!this.showGhostLabels) {
			this.ghostMarkers = [];
		}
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
			this.bridge.setGameDifficulty(this.difficulty);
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
		if (!this.wasmReady || !this.hasEpisodeAssets) return;
		try {
			const alreadyStarted = this.engineStarted;
			this.bridge.setGameDifficulty(this.difficulty);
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
			this.pushError('WASM', 'ERR_EXEC_FAIL', `FAILED TO EXECUTE KEEN${this.episode}.EXE: ${msg}`, {
				fatal: true,
				retry: () => this.launchEngine()
			});
		}
	}

	private send(msg: ClientMessage) {
		this.socket?.send(msg);
	}

	updateProfile(name: string, color: RGBColor, alpha: number) {
		this.hasCustomProfile = true;
		this.localName = name;
		this.localColor = color;
		this.localAlpha = alpha;
		this.send({ type: 'update_profile', name, color, alpha });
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

	resetRace() {
		if (!this.isHost) return;
		this.send({ type: 'reset_race' });
	}

	private resetPauseClock() {
		this.pausedAccumMs = 0;
		this.pauseStartedAtMs = null;
	}

	private triggerLocalCountdown(seconds: number) {
		const seed = (Math.floor(Math.random() * 0xffffffff) >>> 0) || 1;
		this.rngSeed = seed;
		this.serverClockOffsetMs = 0;
		this.raceStartAt = Date.now() + seconds * 1000;
		this.resetPauseClock();
		this.status = 'countdown';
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
				this.selfId = msg.selfId;
				this.hostId = msg.hostId;
				this.episode = msg.episode;
				this.difficulty = msg.difficulty ?? 2;
				this.raceMode = msg.raceMode;
				this.startLevel = msg.startLevel;
				this.status = msg.status;
				this.raceStartAt = msg.raceStartAt;
				this.rngSeed = msg.rngSeed;
				this.players = msg.players;
				this.bridge.setGameDifficulty(this.difficulty);

				const me = msg.players.find((p) => p.playerId === msg.selfId);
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
				}
				break;
			}

			case 'player_left': {
				this.hostId = msg.hostId;
				this.players = this.players.filter((p) => p.playerId !== msg.playerId);
				this.bridge.removeRemoteGhost(msg.playerId);
				if (this.peerWorldPos[msg.playerId]) {
					const next = { ...this.peerWorldPos };
					delete next[msg.playerId];
					this.peerWorldPos = next;
				}
				break;
			}

			case 'episode_changed': {
				this.episode = msg.episode;
				this.peerWorldPos = {};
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
					finishedMs: null
				}));
				if (this.engineStarted && this.assetsLoaded[msg.episode]) {
					this.bridge.launchEpisode(msg.episode);
				}
				break;
			}

			case 'difficulty_changed': {
				this.difficulty = msg.difficulty;
				this.bridge.setGameDifficulty(msg.difficulty);
				this.peerWorldPos = {};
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
					finishedMs: null
				}));
				break;
			}

			case 'race_mode_changed': {
				this.raceMode = msg.raceMode;
				this.startLevel = msg.startLevel;
				this.peerWorldPos = {};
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
					finishedMs: null
				}));
				break;
			}

			case 'start_level_changed': {
				this.startLevel = msg.startLevel;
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
				this.peerWorldPos = {};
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
						itemsMask: 0,
						score: 0,
						lives: 3,
						levelSplits: nextSplits,
						finishedMs: null
					};
				});

				this.bridge.setGameDifficulty(this.difficulty);
				if (!this.engineStarted && this.hasEpisodeAssets) {
					this.launchEngine();
				}
				this.bridge.clearAllGhosts();
				this.bridge.startRaceAtLevel(msg.countdownSeconds, msg.rngSeed, msg.startLevel);
				break;
			}

			case 'race_reset': {
				this.status = 'lobby';
				this.raceStartAt = null;
				this.rngSeed = null;
				this.resetPauseClock();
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
					finishedMs: null
				}));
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
				this.bridge.updateRemoteGhost(
					msg.playerId,
					msg.levelId,
					msg.x,
					msg.y,
					msg.spriteFrame,
					msg.direction
				);
				break;
			}

			case 'splits_update': {
				this.players = this.players.map((p) =>
					p.playerId === msg.playerId
						? {
								...p,
								levelId: msg.levelId,
								completedMask: msg.completedMask,
								itemsMask: msg.itemsMask,
								score: msg.score,
								lives: msg.lives,
								levelSplits: msg.levelSplits,
								finishedMs: msg.finishedMs
							}
						: p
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
		// In level_by_level mode, entering any stage (1..16) initiates a countdown.
		// In full_episode mode, starting a game/level while in lobby initiates a countdown,
		// while mid-race transitions remain uninterrupted.
		const shouldCountdown =
			(this.raceMode === 'level_by_level' && targetLevel >= 1) ||
			(this.raceMode === 'full_episode' && this.status === 'lobby');

		if (!shouldCountdown) return;

		if (this.connected) {
			if (this.isHost) {
				this.startRace(3, targetLevel);
			} else if (this.status === 'lobby') {
				const unreadyNames = this.players
					.filter((p) => !p.ready)
					.map((p) => p.name)
					.join(', ');
				this.pushError(
					'NET',
					'WARN_NOT_READY',
					this.allPlayersReady
						? 'ALL RACERS READY — WAITING FOR HOST TO START RACE'
						: `ALL RACERS MUST BE READY BEFORE STARTING (WAITING: ${unreadyNames || 'NONE'})`
				);
			} else {
				this.triggerLocalCountdown(3);
			}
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

			if (this.status === 'racing') {
				const menuPaused = snap.inGameplay && snap.isPaused;
				if (menuPaused && this.pauseStartedAtMs === null) {
					this.pauseStartedAtMs = Date.now();
				} else if (!menuPaused && this.pauseStartedAtMs !== null) {
					this.pausedAccumMs += Math.max(0, Date.now() - this.pauseStartedAtMs);
					this.pauseStartedAtMs = null;
				}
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
				}
			}

			if (snap.scoreboardSeq !== this.lastScoreboardSeq) {
				this.lastScoreboardSeq = snap.scoreboardSeq;
				if (snap.lastCompletedLevel === 0 && snap.score > 0) {
					const isGameOver = (snap.itemsMask & (1 << 5)) !== 0;
					const ep =
						snap.episode === 1 || snap.episode === 2 || snap.episode === 3
							? (snap.episode as VorticonEpisode)
							: this.episode;
					const recordInput = {
						episode: ep,
						playerName: this.localName,
						score: snap.score,
						timeMs: this.raceStartAt !== null ? this.elapsedRaceMs : null,
						stagesCleared: countCompletedLevels(snap.completedMask),
						difficulty: this.difficulty,
						raceMode: this.raceMode,
						status: (isGameOver ? 'gameover' : 'finished') as 'finished' | 'gameover',
						roomId: this.roomId || undefined
					};
					highScoresStore.recordLocalScore(recordInput);
					if (!this.connected) {
						void highScoresStore.submitToServer(recordInput);
					}
				}
			}

			if (snap.inGameplay && this.connected && this.status !== 'lobby') {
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
					paused: snap.isPaused
				});
			}
		}, 40);

		const tickClock = () => {
			this.nowMs = Date.now();
			if (this.status === 'countdown' && this.raceStartAt !== null) {
				const serverNow = this.nowMs + this.serverClockOffsetMs;
				if (serverNow >= this.raceStartAt) {
					this.status = 'racing';
					if (this.isPaused && this.pauseStartedAtMs === null) {
						this.pauseStartedAtMs = this.nowMs;
					}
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
