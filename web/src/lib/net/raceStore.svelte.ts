import PartySocket from 'partysocket';
import type {
	ClientMessage,
	PlayerSnapshot,
	RGBColor,
	RaceStatus,
	ServerMessage,
	VorticonEpisode
} from './protocol';
import { KeenWasmBridge, type DetectedEpisodes, type TelemetrySnapshot } from '../wasm/keenBridge';

const DEFAULT_PARTYKIT_HOST =
	typeof window !== 'undefined'
		? import.meta.env.VITE_PARTYKIT_HOST || `${window.location.hostname}:1999`
		: 'localhost:1999';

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

export class RaceStore {
	roomId = $state('');
	connected = $state(false);
	connectionError = $state<string | null>(null);
	errors = $state<DosErrorEntry[]>([]);

	selfId = $state(0);
	hostId = $state(0);
	episode = $state<VorticonEpisode>(1);
	status = $state<RaceStatus>('lobby');
	rngSeed = $state<number | null>(null);
	raceStartAt = $state<number | null>(null);
	serverClockOffsetMs = $state(0);
	nowMs = $state(Date.now());

	players = $state<PlayerSnapshot[]>([]);
	localName = $state('KEEN_RACER');
	localColor = $state<RGBColor>([85, 255, 255]);
	localAlpha = $state(165);

	wasmReady = $state(false);
	engineStarted = $state(false);
	assetsLoaded = $state<DetectedEpisodes>({ 1: false, 2: false, 3: false });
	localTelemetry = $state<TelemetrySnapshot | null>(null);

	readonly activeFatalError = $derived(this.errors.find((e) => e.fatal) ?? null);
	readonly nonFatalErrors = $derived(this.errors.filter((e) => !e.fatal));
	readonly isHost = $derived(this.selfId !== 0 && this.selfId === this.hostId);
	readonly selfPlayer = $derived(this.players.find((p) => p.playerId === this.selfId) ?? null);
	readonly hasEpisodeAssets = $derived(this.assetsLoaded[this.episode]);
	readonly countdownRemainingMs = $derived.by(() => {
		if (this.status !== 'countdown' || this.raceStartAt === null) return 0;
		const serverNow = this.nowMs + this.serverClockOffsetMs;
		return Math.max(0, this.raceStartAt - serverNow);
	});
	readonly elapsedRaceMs = $derived.by(() => {
		if (this.raceStartAt === null) return 0;
		if (this.status === 'lobby') return 0;
		const serverNow = this.nowMs + this.serverClockOffsetMs;
		return Math.max(0, serverNow - this.raceStartAt);
	});

	readonly bridge = new KeenWasmBridge();

	private nextErrorId = 1;
	private lastCanvas: HTMLCanvasElement | null = null;
	private socket: PartySocket | null = null;
	private telemetryTimer: ReturnType<typeof setInterval> | null = null;
	private clockRaf: number | null = null;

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

		this.socket = new PartySocket({
			host: DEFAULT_PARTYKIT_HOST,
			room: roomId
		});

		this.socket.addEventListener('open', () => {
			this.connected = true;
			this.connectionError = null;
			this.send({
				type: 'join',
				name: this.localName,
				color: this.localColor,
				alpha: this.localAlpha
			});
		});

		this.socket.addEventListener('close', (ev) => {
			this.connected = false;
			if (!ev.wasClean && ev.code !== 1000) {
				this.pushError(
					'NET',
					`ERR_WS_${ev.code || 'DROP'}`,
					`LINK LOST TO PARTYKIT HOST (${DEFAULT_PARTYKIT_HOST}) — RECONNECTING...`
				);
			}
		});

		this.socket.addEventListener('error', () => {
			const msg = `UNABLE TO REACH PARTYKIT SERVER (${DEFAULT_PARTYKIT_HOST})`;
			this.connectionError = msg;
			this.pushError('NET', 'ERR_NET_UNREACH', msg, {
				retry: () => this.connect(this.roomId, this.episode)
			});
		});

		this.socket.addEventListener('message', (event) => {
			this.handleMessage(event.data);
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
	}

	async initWasm(canvas: HTMLCanvasElement) {
		this.lastCanvas = canvas;
		try {
			const detected = await this.bridge.init(canvas, (source, message) => {
				this.pushError(source, source === 'WASM' ? 'ERR_WASM_RT' : 'ERR_VFS_IO', message, {
					fatal: message.startsWith('ABORT:')
				});
			});
			this.assetsLoaded = detected;
			this.wasmReady = true;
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
			const result = await this.bridge.ingestFiles(files, persist);
			this.assetsLoaded = result.detected;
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
		this.assetsLoaded = await this.bridge.clearCachedAssets();
	}

	launchEngine() {
		if (!this.wasmReady || !this.hasEpisodeAssets) return;
		try {
			this.bridge.startEngine(this.episode);
			this.engineStarted = true;
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.pushError('WASM', 'ERR_EXEC_FAIL', `FAILED TO EXECUTE KEEN${this.episode}.EXE: ${msg}`, {
				fatal: true,
				retry: () => this.launchEngine()
			});
		}
	}

	private send(msg: ClientMessage) {
		if (this.socket && this.socket.readyState === WebSocket.OPEN) {
			this.socket.send(JSON.stringify(msg));
		}
	}

	updateProfile(name: string, color: RGBColor, alpha: number) {
		this.localName = name;
		this.localColor = color;
		this.localAlpha = alpha;
		this.send({ type: 'update_profile', name, color, alpha });
	}

	setEpisode(ep: VorticonEpisode) {
		if (!this.isHost) return;
		this.send({ type: 'set_episode', episode: ep });
	}

	toggleReady() {
		const next = !(this.selfPlayer?.ready ?? false);
		this.send({ type: 'set_ready', ready: next });
	}

	startRace(countdownSeconds = 3) {
		if (!this.isHost) return;
		this.send({ type: 'start_race', countdownSeconds });
	}

	resetRace() {
		if (!this.isHost) return;
		this.send({ type: 'reset_race' });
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
				this.status = msg.status;
				this.raceStartAt = msg.raceStartAt;
				this.rngSeed = msg.rngSeed;
				this.players = msg.players;

				const me = msg.players.find((p) => p.playerId === msg.selfId);
				if (me) {
					this.localColor = me.color;
					this.localAlpha = me.alpha;
				}
				for (const p of msg.players) {
					if (p.playerId !== msg.selfId) {
						this.bridge.setGhostAppearance(p.playerId, p.color[0], p.color[1], p.color[2], p.alpha);
					}
				}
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
				break;
			}

			case 'episode_changed': {
				this.episode = msg.episode;
				if (this.engineStarted && this.assetsLoaded[msg.episode]) {
					this.bridge.launchEpisode(msg.episode);
				}
				break;
			}

			case 'race_start': {
				this.serverClockOffsetMs = msg.serverNow - Date.now();
				this.rngSeed = msg.rngSeed;
				this.raceStartAt = msg.raceStartAt;
				this.status = 'countdown';
				this.players = this.players.map((p) => ({
					...p,
					levelId: 0,
					completedMask: 0,
					itemsMask: 0,
					finishedMs: null
				}));

				if (!this.engineStarted && this.hasEpisodeAssets) {
					this.launchEngine();
				}
				this.bridge.clearAllGhosts();
				this.bridge.startRaceCountdown(msg.countdownSeconds, msg.rngSeed);
				break;
			}

			case 'race_reset': {
				this.status = 'lobby';
				this.raceStartAt = null;
				this.rngSeed = null;
				this.players = this.players.map((p) => ({
					...p,
					ready: false,
					levelId: -1,
					completedMask: 0,
					itemsMask: 0,
					finishedMs: null
				}));
				this.bridge.clearAllGhosts();
				break;
			}

			case 'peer_telemetry': {
				if (msg.playerId === this.selfId) return;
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
								finishedMs: msg.finishedMs
							}
						: p
				);
				break;
			}

			case 'error': {
				this.pushError('NET', 'ERR_SERVER', msg.message);
				break;
			}
		}
	}

	private startLoops() {
		// 25 Hz (40ms) telemetry poll & broadcast
		this.telemetryTimer = setInterval(() => {
			if (!this.engineStarted) return;
			const snap = this.bridge.readTelemetry();
			if (!snap) return;
			this.localTelemetry = snap;

			if (snap.inGameplay && this.connected) {
				this.send({
					type: 'telemetry',
					levelId: snap.levelId,
					x: snap.x,
					y: snap.y,
					spriteFrame: snap.spriteFrame,
					direction: snap.direction,
					completedMask: snap.completedMask,
					itemsMask: snap.itemsMask
				});
			}
		}, 40);

		const tickClock = () => {
			this.nowMs = Date.now();
			if (this.status === 'countdown' && this.raceStartAt !== null) {
				const serverNow = this.nowMs + this.serverClockOffsetMs;
				if (serverNow >= this.raceStartAt) {
					this.status = 'racing';
				}
			}
			this.clockRaf = requestAnimationFrame(tickClock);
		};
		this.clockRaf = requestAnimationFrame(tickClock);
	}
}
