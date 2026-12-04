import { unzipSync } from 'fflate';
import type { GameDifficulty, VorticonEpisode } from '../net/protocol';
import { INP_CMD, type ActiveKeybindings } from '../input/keybindings';
import {
	detectEpisodeFromFilename,
	type AssetFileEntry,
	type DetectedEpisodes
} from '../assets/assetUtils';

export type { DetectedEpisodes, AssetFileEntry };

export interface SaveSlotInfo {
	slot: number;
	exists: boolean;
	name: string;
}

export interface TelemetrySnapshot {
	episode: number;
	levelId: number;
	x: number;
	y: number;
	spriteFrame: number;
	direction: number;
	completedMask: number;
	itemsMask: number;
	countdownMsRemaining: number;
	inGameplay: boolean;
	levelStartSeq: number;
	levelStartTarget: number;
	score: number;
	lives: number;
	scoreboardSeq: number;
	lastCompletedLevel: number;
	controlsSeq: number;
	isPaused: boolean;
	saveLoadSeq: number;
	lastSaveLoadStatus: number;
	lastLevelEnemiesKilled: number;
	lastLevelTotalEnemies: number;
	lastLevelPointsCollected: number;
	lastLevelItemsCollected: number;
	lastLevelShotsFired: number;
	lastLevelLivesDelta: number;
	levelCompleteSeq: number;
	lastLevelCompletedId: number;
}

interface EmscriptenFS {
	mkdirTree(path: string): void;
	mount(type: unknown, opts: Record<string, unknown>, mountpoint: string): void;
	syncfs(populate: boolean, callback: (err: unknown) => void): void;
	writeFile(path: string, data: Uint8Array): void;
	readFile(path: string): Uint8Array;
	readdir(path: string): string[];
	stat(path: string): { mode: number };
	unlink(path: string): void;
	filesystems?: {
		IDBFS?: unknown;
	};
}

export interface ProjectedGhostMarker {
	playerId: number;
	normX: number;
	normY: number;
	onScreen: boolean;
	dirX: number;
	dirY: number;
	distTiles: number;
	levelId: number;
}

export interface WorldMapStageCoord {
	level: number;
	tileX: number;
	tileY: number;
}

export interface WorldMapData {
	episode: VorticonEpisode;
	width: number;
	height: number;
	seq: number;
	grid: Uint8Array;
	stages: Record<number, WorldMapStageCoord>;
	ship: { tileX: number; tileY: number } | null;
}

interface CGeniusModule {
	canvas?: HTMLCanvasElement;
	FS: EmscriptenFS;
	IDBFS?: unknown;
	HEAP32: Int32Array;
	HEAPU32: Uint32Array;
	HEAPF32?: Float32Array;
	callMain(args?: string[]): void;
	ccall(
		ident: string,
		returnType: string | null,
		argTypes: string[],
		args: unknown[]
	): unknown;
	cwrap(
		ident: string,
		returnType: string | null,
		argTypes: string[]
	): (...args: unknown[]) => unknown;
}

export class KeenWasmBridge {
	private mod: CGeniusModule | null = null;
	private telemetryPtr = 0;
	private projectedGhostsPtr = 0;
	private worldMapSnapshotPtr = 0;
	private worldMapGridPtr = 0;
	private cachedHeapBuffer: ArrayBufferLike | null = null;
	private cachedHeapF32: Float32Array | null = null;
	private started = false;
	private idbfsMounted = false;
	private editableInputGuardInstalled = false;

	private installEditableInputGuard() {
		if (this.editableInputGuardInstalled || typeof window === 'undefined') return;
		this.editableInputGuardInstalled = true;

		const guard = (e: KeyboardEvent) => {
			const target = (e.target ?? document.activeElement) as HTMLElement | null;
			const isEditable =
				target instanceof HTMLInputElement ||
				target instanceof HTMLTextAreaElement ||
				target instanceof HTMLSelectElement ||
				Boolean(target?.isContentEditable);
			const isKeyboardModal =
				Boolean(target?.closest?.('[data-capture-keyboard="true"]')) ||
				Boolean(document.querySelector('[data-capture-keyboard="true"]'));
			if (!isEditable && !isKeyboardModal) return;

			if (
				isEditable &&
				e.type === 'keydown' &&
				e.key === 'Enter' &&
				target instanceof HTMLInputElement &&
				!target.form
			) {
				target.blur();
			}
			// Prevent Emscripten SDL2's window capture listener from calling preventDefault()
			e.stopImmediatePropagation();
		};

		window.addEventListener('keydown', guard, { capture: true });
		window.addEventListener('keyup', guard, { capture: true });
		window.addEventListener('keypress', guard, { capture: true });
	}

	private fnGetProjectedGhostCount: (() => number) | null = null;
	private fnUpdateGhost: ((...args: number[]) => void) | null = null;
	private fnSetAppearance: ((...args: number[]) => void) | null = null;
	private fnRemoveGhost: ((playerId: number) => void) | null = null;
	private fnClearGhosts: (() => void) | null = null;
	private fnStartCountdown: ((seconds: number, seed: number) => void) | null = null;
	private fnStartRaceAtLevel: ((seconds: number, seed: number, startLevel: number) => void) | null =
		null;
	private fnFreezeCountdown: ((seconds: number, seed: number) => void) | null = null;
	private fnSetCountdownRemainingMs: ((ms: number) => void) | null = null;
	private fnSetExternalPause: ((paused: number) => void) | null = null;
	private fnResetRaceToLobby: (() => void) | null = null;
	private fnLaunchEpisode: ((episode: number) => void) | null = null;
	private fnSetGameDifficulty: ((difficulty: number) => void) | null = null;
	private fnSetCompetitiveRaceLock: ((locked: number) => void) | null = null;
	private fnSetAudioMuted: ((muted: number) => void) | null = null;
	private fnSetControlPreset: ((preset: number, applyNow: number) => void) | null = null;
	private fnGetControlKeysym: ((command: number) => number) | null = null;
	private fnSaveGameSlot: ((slot: number, name: string) => number) | null = null;
	private fnLoadGameSlot: ((slot: number) => number) | null = null;
	private fnHasSaveSlot: ((slot: number) => number) | null = null;
	private fnDeleteSaveSlot: ((slot: number) => number) | null = null;
	private fnGetSaveSlotName: ((slot: number) => string) | null = null;

	private onRuntimeError: ((source: 'WASM' | 'VFS', message: string) => void) | null = null;

	get isReady(): boolean {
		return this.mod !== null;
	}

	get isStarted(): boolean {
		return this.started;
	}

	async init(
		canvas: HTMLCanvasElement,
		onRuntimeError?: (source: 'WASM' | 'VFS', message: string) => void
	): Promise<DetectedEpisodes> {
		this.installEditableInputGuard();
		if (onRuntimeError) {
			this.onRuntimeError = onRuntimeError;
		}
		if (this.mod) {
			if (canvas.width !== 640) canvas.width = 640;
			if (canvas.height !== 480) canvas.height = 480;
			this.mod.canvas = canvas;
			return this.scanCachedEpisodes();
		}

		const wasmHash = typeof __WASM_BUILD_HASH__ === 'string' ? __WASM_BUILD_HASH__ : '';
		const qs = wasmHash ? `?v=${encodeURIComponent(wasmHash)}` : '';
		const wasmUrl = `/wasm/cgenius.js${qs}`;
		const factoryMod = (await import(/* @vite-ignore */ wasmUrl)) as {
			default: (opts: Record<string, unknown>) => Promise<CGeniusModule>;
		};

		const mod = await factoryMod.default({
			canvas,
			noInitialRun: true,
			locateFile: (path: string) => (path.endsWith('.wasm') ? `/wasm/${path}${qs}` : path),
			print: (text: string) => console.debug('[CG-WASM]', text),
			printErr: (text: string) => {
				console.warn('[CG-WASM]', text);
				if (/error|fatal|abort|failed|cannot|unable/i.test(text)) {
					this.onRuntimeError?.('WASM', text);
				}
			},
			onAbort: (what: unknown) => {
				const msg = typeof what === 'string' ? what : 'WebAssembly runtime aborted';
				this.onRuntimeError?.('WASM', `ABORT: ${msg}`);
			}
		});

		this.mod = mod;
		this.bindExports(mod);
		await this.mountStorage(mod);
		return this.scanCachedEpisodes();
	}

	private bindExports(mod: CGeniusModule) {
		this.telemetryPtr = Number(mod.ccall('get_keen_telemetry_ptr', 'number', [], []));
		this.projectedGhostsPtr = Number(mod.ccall('get_projected_ghosts_ptr', 'number', [], []));
		this.worldMapSnapshotPtr = Number(mod.ccall('get_world_map_snapshot_ptr', 'number', [], []));
		this.worldMapGridPtr = Number(mod.ccall('get_world_map_grid_ptr', 'number', [], []));
		this.fnGetProjectedGhostCount = mod.cwrap(
			'get_projected_ghost_count',
			'number',
			[]
		) as () => number;
		this.fnUpdateGhost = mod.cwrap('update_remote_ghost', null, [
			'number',
			'number',
			'number',
			'number',
			'number',
			'number'
		]) as (...args: number[]) => void;
		this.fnSetAppearance = mod.cwrap('set_ghost_appearance', null, [
			'number',
			'number',
			'number',
			'number',
			'number'
		]) as (...args: number[]) => void;
		this.fnRemoveGhost = mod.cwrap('remove_remote_ghost', null, ['number']) as (
			playerId: number
		) => void;
		this.fnClearGhosts = mod.cwrap('clear_all_remote_ghosts', null, []) as () => void;
		this.fnStartCountdown = mod.cwrap('start_race_countdown', null, [
			'number',
			'number'
		]) as (seconds: number, seed: number) => void;
		this.fnStartRaceAtLevel = mod.cwrap('start_race_at_level', null, [
			'number',
			'number',
			'number'
		]) as (seconds: number, seed: number, startLevel: number) => void;
		this.fnFreezeCountdown = mod.cwrap('freeze_for_countdown', null, [
			'number',
			'number'
		]) as (seconds: number, seed: number) => void;
		this.fnSetCountdownRemainingMs = mod.cwrap('set_countdown_remaining_ms', null, ['number']) as (
			ms: number
		) => void;
		try {
			this.fnSetExternalPause = mod.cwrap('set_external_pause', null, ['number']) as (
				paused: number
			) => void;
		} catch {
			this.fnSetExternalPause = null;
		}
		this.fnResetRaceToLobby = mod.cwrap('reset_race_to_lobby', null, []) as () => void;
		this.fnLaunchEpisode = mod.cwrap('launch_vorticon_episode', null, ['number']) as (
			episode: number
		) => void;
		this.fnSetGameDifficulty = mod.cwrap('set_game_difficulty', null, ['number']) as (
			difficulty: number
		) => void;
		this.fnSetCompetitiveRaceLock = mod.cwrap('set_competitive_race_lock', null, ['number']) as (
			locked: number
		) => void;
		this.fnSetAudioMuted = mod.cwrap('set_audio_muted', null, ['number']) as (
			muted: number
		) => void;
		this.fnSetControlPreset = mod.cwrap('set_control_preset', null, ['number', 'number']) as (
			preset: number,
			applyNow: number
		) => void;
		this.fnGetControlKeysym = mod.cwrap('get_control_keysym', 'number', ['number']) as (
			command: number
		) => number;
		this.fnSaveGameSlot = mod.cwrap('save_game_slot', 'number', ['number', 'string']) as (
			slot: number,
			name: string
		) => number;
		this.fnLoadGameSlot = mod.cwrap('load_game_slot', 'number', ['number']) as (
			slot: number
		) => number;
		this.fnHasSaveSlot = mod.cwrap('has_save_slot', 'number', ['number']) as (
			slot: number
		) => number;
		this.fnDeleteSaveSlot = mod.cwrap('delete_save_slot', 'number', ['number']) as (
			slot: number
		) => number;
		this.fnGetSaveSlotName = mod.cwrap('get_save_slot_name', 'string', ['number']) as (
			slot: number
		) => string;
	}

	private async mountStorage(mod: CGeniusModule): Promise<void> {
		const FS = mod.FS;
		FS.mkdirTree('/keen/games/keen1');
		FS.mkdirTree('/keen/games/keen2');
		FS.mkdirTree('/keen/games/keen3');

		try {
			const idbfs = mod.IDBFS ?? FS.filesystems?.IDBFS;
			if (!idbfs) {
				throw new Error('IDBFS filesystem not exported on module');
			}
			FS.mount(idbfs, {}, '/keen');
			this.idbfsMounted = true;
			await new Promise<void>((resolve) => {
				FS.syncfs(true, (err) => {
					if (err) {
						this.onRuntimeError?.('VFS', `IDBFS READ FAULT: ${String(err)}`);
					}
					resolve();
				});
			});
			// Re-ensure subdirectories exist after IDBFS sync
			FS.mkdirTree('/keen/games/keen1');
			FS.mkdirTree('/keen/games/keen2');
			FS.mkdirTree('/keen/games/keen3');
		} catch (err) {
			this.onRuntimeError?.(
				'VFS',
				`IDBFS UNAVAILABLE (USING VOLATILE MEMFS): ${err instanceof Error ? err.message : String(err)}`
			);
			this.idbfsMounted = false;
		}
	}

	private async persistStorage(): Promise<void> {
		if (!this.mod || !this.idbfsMounted) return;
		await new Promise<void>((resolve) => {
			this.mod!.FS.syncfs(false, (err) => {
				if (err) console.warn('IDBFS sync-out warning:', err);
				resolve();
			});
		});
	}

	scanCachedEpisodes(): DetectedEpisodes {
		const detected: DetectedEpisodes = { 1: false, 2: false, 3: false };
		if (!this.mod) return detected;

		const FS = this.mod.FS;
		for (const ep of [1, 2, 3] as VorticonEpisode[]) {
			const dir = `/keen/games/keen${ep}`;
			try {
				const entries = FS.readdir(dir).map((e) => e.toLowerCase());
				const hasExe = entries.includes(`keen${ep}.exe`);
				const hasData = entries.some((e) => e.endsWith(`.ck${ep}`));
				detected[ep] = hasExe && hasData;
			} catch {
				detected[ep] = false;
			}
		}
		return detected;
	}

	async ingestFiles(
		files: File[],
		persist = true
	): Promise<{ written: number; detected: DetectedEpisodes; warnings: string[] }> {
		if (!this.mod) {
			throw new Error('WASM MODULE NOT INITIALIZED');
		}

		const FS = this.mod.FS;
		let written = 0;
		const warnings: string[] = [];

		const writeSingleFile = (rawName: string, data: Uint8Array) => {
			const base = rawName.split(/[\\/]/).pop()?.toLowerCase();
			if (!base || base.startsWith('.')) return;

			const ep = detectEpisodeFromFilename(base);
			if (ep) {
				const targetDir = `/keen/games/keen${ep}`;
				FS.mkdirTree(targetDir);
				FS.writeFile(`${targetDir}/${base}`, data);
				written++;
			}
		};

		for (const file of files) {
			const bytes = new Uint8Array(await file.arrayBuffer());
			if (file.name.toLowerCase().endsWith('.zip')) {
				try {
					const entries = unzipSync(bytes);
					for (const [entryName, entryData] of Object.entries(entries)) {
						if (entryName.endsWith('/') || entryData.byteLength === 0) continue;
						writeSingleFile(entryName, entryData);
					}
				} catch (err) {
					throw new Error(
						`CORRUPT ZIP ARCHIVE (${file.name}): ${err instanceof Error ? err.message : String(err)}`
					);
				}
			} else {
				writeSingleFile(file.name, bytes);
			}
		}

		if (persist && written > 0) {
			await this.persistStorage();
		}

		const detected = this.scanCachedEpisodes();
		for (const ep of [1, 2, 3] as VorticonEpisode[]) {
			if (detected[ep]) continue;
			try {
				const entries = FS.readdir(`/keen/games/keen${ep}`).map((e) => e.toLowerCase());
				const hasExe = entries.includes(`keen${ep}.exe`);
				const hasData = entries.some((e) => e.endsWith(`.ck${ep}`));
				if (hasData && !hasExe) {
					warnings.push(`EP${ep} INCOMPLETE: FOUND *.CK${ep} DATA BUT MISSING KEEN${ep}.EXE`);
				} else if (hasExe && !hasData) {
					warnings.push(`EP${ep} INCOMPLETE: FOUND KEEN${ep}.EXE BUT MISSING *.CK${ep} FILES`);
				}
			} catch {
				// Ignore
			}
		}

		return {
			written,
			detected,
			warnings
		};
	}

	async writeAssetEntries(
		entries: AssetFileEntry[],
		persist = true
	): Promise<DetectedEpisodes> {
		if (!this.mod) return { 1: false, 2: false, 3: false };
		const FS = this.mod.FS;

		for (const entry of entries) {
			const targetDir = `/keen/games/keen${entry.episode}`;
			FS.mkdirTree(targetDir);
			FS.writeFile(`${targetDir}/${entry.filename.toLowerCase()}`, entry.data);
		}

		if (persist && entries.length > 0) {
			await this.persistStorage();
		}
		return this.scanCachedEpisodes();
	}

	exportCachedAssetEntries(): AssetFileEntry[] {
		if (!this.mod) return [];
		const FS = this.mod.FS;
		const out: AssetFileEntry[] = [];

		for (const ep of [1, 2, 3] as VorticonEpisode[]) {
			const dir = `/keen/games/keen${ep}`;
			try {
				for (const name of FS.readdir(dir)) {
					if (name === '.' || name === '..') continue;
					const lower = name.toLowerCase();
					try {
						const data = FS.readFile(`${dir}/${name}`);
						if (data && data.byteLength > 0) {
							out.push({ episode: ep, filename: lower, data: new Uint8Array(data) });
						}
					} catch {
						// Ignore subdirectories / unreadable entries
					}
				}
			} catch {
				// Ignore missing episode dir
			}
		}
		return out;
	}

	async clearCachedAssets(): Promise<DetectedEpisodes> {
		if (!this.mod) return { 1: false, 2: false, 3: false };
		const FS = this.mod.FS;

		for (const ep of [1, 2, 3] as VorticonEpisode[]) {
			const dir = `/keen/games/keen${ep}`;
			try {
				for (const entry of FS.readdir(dir)) {
					if (entry === '.' || entry === '..') continue;
					FS.unlink(`${dir}/${entry}`);
				}
			} catch {
				// Ignore missing dirs
			}
		}

		await this.persistStorage();
		return this.scanCachedEpisodes();
	}

	startEngine(episode?: VorticonEpisode) {
		if (!this.mod) return;
		if (!this.started) {
			this.started = true;
			this.mod.callMain([]);
		}
		if (episode) {
			this.launchEpisode(episode);
		}
	}

	launchEpisode(episode: VorticonEpisode) {
		this.fnLaunchEpisode?.(episode);
	}

	readTelemetry(): TelemetrySnapshot | null {
		if (!this.mod || !this.telemetryPtr) return null;
		const base = this.telemetryPtr >> 2;
		const i32 = this.mod.HEAP32;
		const u32 = this.mod.HEAPU32;
		return {
			episode: i32[base + 0],
			levelId: i32[base + 1],
			x: i32[base + 2],
			y: i32[base + 3],
			spriteFrame: i32[base + 4],
			direction: i32[base + 5],
			completedMask: u32[base + 6],
			itemsMask: u32[base + 7],
			countdownMsRemaining: i32[base + 8],
			inGameplay: u32[base + 9] !== 0,
			levelStartSeq: u32[base + 10],
			levelStartTarget: i32[base + 11],
			score: i32[base + 12],
			lives: i32[base + 13],
			scoreboardSeq: u32[base + 14],
			lastCompletedLevel: i32[base + 15],
			controlsSeq: u32[base + 16],
			isPaused: u32[base + 17] !== 0,
			saveLoadSeq: u32[base + 18],
			lastSaveLoadStatus: i32[base + 19],
			lastLevelEnemiesKilled: i32[base + 20],
			lastLevelTotalEnemies: i32[base + 21],
			lastLevelPointsCollected: i32[base + 22],
			lastLevelItemsCollected: i32[base + 23],
			lastLevelShotsFired: i32[base + 24],
			lastLevelLivesDelta: i32[base + 25],
			levelCompleteSeq: u32[base + 26],
			lastLevelCompletedId: i32[base + 27]
		};
	}

	private getHeapF32(): Float32Array | null {
		if (!this.mod) return null;
		if (this.mod.HEAPF32) return this.mod.HEAPF32;
		const buf = this.mod.HEAP32.buffer;
		if (this.cachedHeapBuffer !== buf || !this.cachedHeapF32) {
			this.cachedHeapBuffer = buf;
			this.cachedHeapF32 = new Float32Array(buf);
		}
		return this.cachedHeapF32;
	}

	readProjectedGhosts(): ProjectedGhostMarker[] {
		if (!this.mod || !this.projectedGhostsPtr || !this.fnGetProjectedGhostCount) {
			return [];
		}
		const rawCount = this.fnGetProjectedGhostCount();
		const count = Math.max(0, Math.min(16, rawCount));
		if (count === 0) return [];

		const f32 = this.getHeapF32();
		if (!f32) return [];

		const base = this.projectedGhostsPtr >> 2;
		const i32 = this.mod.HEAP32;
		const markers: ProjectedGhostMarker[] = [];

		for (let i = 0; i < count; i++) {
			const off = base + i * 8;
			markers.push({
				playerId: i32[off + 0],
				normX: f32[off + 1],
				normY: f32[off + 2],
				onScreen: i32[off + 3] !== 0,
				dirX: f32[off + 4],
				dirY: f32[off + 5],
				distTiles: i32[off + 6],
				levelId: i32[off + 7]
			});
		}
		return markers;
	}

	readWorldMapSeq(): number {
		if (!this.mod || !this.worldMapSnapshotPtr) return 0;
		const base = this.worldMapSnapshotPtr >> 2;
		return this.mod.HEAPU32[base + 3];
	}

	readWorldMapSnapshot(): WorldMapData | null {
		if (!this.mod || !this.worldMapSnapshotPtr || !this.worldMapGridPtr) {
			return null;
		}
		const f32 = this.getHeapF32();
		if (!f32) return null;

		const base = this.worldMapSnapshotPtr >> 2;
		const i32 = this.mod.HEAP32;
		const u32 = this.mod.HEAPU32;
		const episode = i32[base + 0];
		const width = i32[base + 1];
		const height = i32[base + 2];
		const seq = u32[base + 3];

		if ((episode !== 1 && episode !== 2 && episode !== 3) || width <= 0 || height <= 0) {
			return null;
		}

		const stages: Record<number, WorldMapStageCoord> = {};
		for (let lvl = 1; lvl <= 16; lvl++) {
			const off = base + 4 + lvl * 3;
			if (i32[off + 0] !== 0) {
				stages[lvl] = {
					level: lvl,
					tileX: f32[off + 1],
					tileY: f32[off + 2]
				};
			}
		}

		const shipOff = base + 4 + 17 * 3;
		const ship =
			i32[shipOff + 0] !== 0
				? { tileX: f32[shipOff + 1], tileY: f32[shipOff + 2] }
				: null;

		const cellCount = width * height;
		const heapU8 = new Uint8Array(this.mod.HEAP32.buffer);
		const grid = heapU8.slice(this.worldMapGridPtr, this.worldMapGridPtr + cellCount);

		return {
			episode: episode as VorticonEpisode,
			width,
			height,
			seq,
			grid,
			stages,
			ship
		};
	}

	async setControlPreset(presetCode: number, applyNow: boolean): Promise<void> {
		this.fnSetControlPreset?.(presetCode, applyNow ? 1 : 0);
		if (applyNow) {
			await this.persistStorage();
		}
	}

	setGameDifficulty(difficulty: GameDifficulty) {
		this.fnSetGameDifficulty?.(difficulty);
	}

	setCompetitiveRaceLock(locked: boolean) {
		this.fnSetCompetitiveRaceLock?.(locked ? 1 : 0);
	}

	setAudioMuted(muted: boolean) {
		this.fnSetAudioMuted?.(muted ? 1 : 0);
	}

	hasSaveSlot(slot: number): boolean {
		if (!this.fnHasSaveSlot) return false;
		return this.fnHasSaveSlot(slot) !== 0;
	}

	listSaveSlots(): SaveSlotInfo[] {
		const slots: SaveSlotInfo[] = [];
		for (let slot = 1; slot <= 8; slot++) {
			const exists = this.hasSaveSlot(slot);
			const name = exists ? (this.fnGetSaveSlotName?.(slot) ?? '') : '';
			slots.push({ slot, exists, name });
		}
		return slots;
	}

	saveGameSlot(slot: number, name?: string): boolean {
		if (!this.fnSaveGameSlot) return false;
		return this.fnSaveGameSlot(slot, name ?? '') !== 0;
	}

	loadGameSlot(slot: number): boolean {
		if (!this.fnLoadGameSlot) return false;
		return this.fnLoadGameSlot(slot) !== 0;
	}

	async deleteSaveSlot(slot: number): Promise<boolean> {
		if (!this.fnDeleteSaveSlot) return false;
		const deleted = this.fnDeleteSaveSlot(slot) !== 0;
		if (deleted) {
			await this.persistStorage();
		}
		return deleted;
	}

	getSaveSlotVfsPath(episode: VorticonEpisode, slot: number): string {
		const clampedSlot = Math.max(1, Math.min(8, Math.floor(slot)));
		return `/keen/save/games/keen${episode}/cksave${clampedSlot}.cx${episode}`;
	}

	readSaveSlotXml(episode: VorticonEpisode, slot: number): Uint8Array | null {
		if (!this.mod) return null;
		const path = this.getSaveSlotVfsPath(episode, slot);
		try {
			const data = this.mod.FS.readFile(path);
			if (!data || data.byteLength === 0) return null;
			return new Uint8Array(data);
		} catch {
			return null;
		}
	}

	writeSaveSlotXml(episode: VorticonEpisode, slot: number, xmlBytes: Uint8Array): boolean {
		if (!this.mod || xmlBytes.byteLength === 0) return false;
		const path = this.getSaveSlotVfsPath(episode, slot);
		const dir = path.slice(0, path.lastIndexOf('/'));
		try {
			this.mod.FS.mkdirTree(dir);
			this.mod.FS.writeFile(path, xmlBytes);
			return true;
		} catch {
			return false;
		}
	}

	deleteSaveSlotXml(episode: VorticonEpisode, slot: number): void {
		if (!this.mod) return;
		const path = this.getSaveSlotVfsPath(episode, slot);
		try {
			this.mod.FS.unlink(path);
		} catch {
			// Ignore missing file
		}
	}

	async flushStorage(): Promise<void> {
		await this.persistStorage();
	}

	readActiveKeybindings(): ActiveKeybindings | null {
		if (!this.fnGetControlKeysym) return null;
		return {
			left: this.fnGetControlKeysym(INP_CMD.LEFT),
			right: this.fnGetControlKeysym(INP_CMD.RIGHT),
			up: this.fnGetControlKeysym(INP_CMD.UP),
			down: this.fnGetControlKeysym(INP_CMD.DOWN),
			jump: this.fnGetControlKeysym(INP_CMD.JUMP),
			pogo: this.fnGetControlKeysym(INP_CMD.POGO),
			fire: this.fnGetControlKeysym(INP_CMD.FIRE),
			status: this.fnGetControlKeysym(INP_CMD.STATUS),
			back: this.fnGetControlKeysym(INP_CMD.BACK)
		};
	}

	updateRemoteGhost(
		playerId: number,
		levelId: number,
		x: number,
		y: number,
		spriteFrame: number,
		direction: number
	) {
		this.fnUpdateGhost?.(playerId, levelId, x, y, spriteFrame, direction);
	}

	setGhostAppearance(playerId: number, r: number, g: number, b: number, alpha: number) {
		this.fnSetAppearance?.(playerId, r, g, b, alpha);
	}

	removeRemoteGhost(playerId: number) {
		this.fnRemoveGhost?.(playerId);
	}

	clearAllGhosts() {
		this.fnClearGhosts?.();
	}

	startRaceCountdown(seconds: number, rngSeed: number) {
		this.fnStartCountdown?.(seconds, rngSeed >>> 0);
	}

	startRaceAtLevel(seconds: number, rngSeed: number, startLevel: number) {
		this.fnStartRaceAtLevel?.(seconds, rngSeed >>> 0, startLevel);
	}

	freezeForCountdown(seconds: number, rngSeed: number) {
		this.fnFreezeCountdown?.(seconds, rngSeed >>> 0);
	}

	setCountdownRemainingMs(ms: number) {
		this.fnSetCountdownRemainingMs?.(Math.max(0, Math.ceil(ms)));
	}

	setExternalPause(paused: boolean) {
		this.fnSetExternalPause?.(paused ? 1 : 0);
	}

	resetRaceToLobby() {
		this.fnResetRaceToLobby?.();
	}
}
