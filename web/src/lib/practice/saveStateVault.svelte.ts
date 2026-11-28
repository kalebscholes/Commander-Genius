import type { GameDifficulty, VorticonEpisode } from '../net/protocol';

const SAVE_DB_NAME = 'cg_practice_saves';
const SAVE_DB_VERSION = 1;
const SAVE_STORE = 'states';

export interface PracticeSaveRecord {
	id: string;
	isQuickSave: boolean;
	name: string;
	episode: VorticonEpisode;
	levelId: number; // 0 = Overworld, 1..16 = Stage
	difficulty: GameDifficulty;
	score: number;
	lives: number;
	completedMask: number;
	itemsMask: number;
	createdAt: number;
	updatedAt: number;
	thumbnailDataUrl: string | null;
	xmlBytes: Uint8Array;
}

export function makeQuickSaveId(episode: VorticonEpisode): string {
	return `quick-ep${episode}`;
}

export function generateSaveStateId(): string {
	if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
		return crypto.randomUUID();
	}
	return `save-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function openSaveDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		if (typeof indexedDB === 'undefined') {
			reject(new Error('IndexedDB unavailable'));
			return;
		}
		const req = indexedDB.open(SAVE_DB_NAME, SAVE_DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(SAVE_STORE)) {
				db.createObjectStore(SAVE_STORE, { keyPath: 'id' });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error('Failed to open practice saves DB'));
	});
}

async function readAllSaveRecords(): Promise<PracticeSaveRecord[]> {
	const db = await openSaveDb();
	try {
		return await new Promise<PracticeSaveRecord[]>((resolve, reject) => {
			const tx = db.transaction(SAVE_STORE, 'readonly');
			const req = tx.objectStore(SAVE_STORE).getAll();
			req.onsuccess = () => resolve((req.result as PracticeSaveRecord[]) ?? []);
			req.onerror = () => reject(req.error ?? new Error('Failed to read practice saves'));
		});
	} finally {
		db.close();
	}
}

async function putSaveRecord(record: PracticeSaveRecord): Promise<void> {
	const db = await openSaveDb();
	try {
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(SAVE_STORE, 'readwrite');
			tx.objectStore(SAVE_STORE).put(record);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error ?? new Error('Failed to persist practice save'));
		});
	} finally {
		db.close();
	}
}

async function deleteSaveRecord(id: string): Promise<void> {
	const db = await openSaveDb();
	try {
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(SAVE_STORE, 'readwrite');
			tx.objectStore(SAVE_STORE).delete(id);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error ?? new Error('Failed to delete practice save'));
		});
	} finally {
		db.close();
	}
}

function sortRecords(list: PracticeSaveRecord[]): PracticeSaveRecord[] {
	return [...list].sort((a, b) => {
		if (a.isQuickSave !== b.isQuickSave) return a.isQuickSave ? -1 : 1;
		return b.updatedAt - a.updatedAt;
	});
}

class PracticeSaveVault {
	initialized = $state(false);
	states = $state<PracticeSaveRecord[]>([]);
	storageWarning = $state<string | null>(null);

	readonly totalCount = $derived(this.states.length);
	readonly countByEpisode = $derived.by((): Record<VorticonEpisode, number> => {
		const counts: Record<VorticonEpisode, number> = { 1: 0, 2: 0, 3: 0 };
		for (const s of this.states) {
			counts[s.episode]++;
		}
		return counts;
	});

	private initPromise: Promise<PracticeSaveRecord[]> | null = null;

	async init(): Promise<PracticeSaveRecord[]> {
		if (typeof window === 'undefined') {
			return this.states;
		}
		if (this.initialized) {
			return this.states;
		}
		if (this.initPromise) {
			return this.initPromise;
		}

		this.initPromise = (async () => {
			try {
				const loaded = await readAllSaveRecords();
				const normalized: PracticeSaveRecord[] = [];
				for (const rec of loaded) {
					if (!rec?.id || !(rec.xmlBytes instanceof Uint8Array) || rec.xmlBytes.byteLength === 0) {
						continue;
					}
					if (rec.episode !== 1 && rec.episode !== 2 && rec.episode !== 3) continue;
					normalized.push({
						...rec,
						xmlBytes: new Uint8Array(rec.xmlBytes)
					});
				}
				this.states = sortRecords(normalized);
				this.storageWarning = null;
			} catch {
				this.storageWarning = 'INDEXEDDB UNAVAILABLE — SAVES KEPT IN MEMORY FOR THIS SESSION';
			}

			this.initialized = true;
			return this.states;
		})();

		return this.initPromise;
	}

	getState(id: string): PracticeSaveRecord | null {
		return this.states.find((s) => s.id === id) ?? null;
	}

	getQuickSave(episode: VorticonEpisode): PracticeSaveRecord | null {
		const id = makeQuickSaveId(episode);
		return this.states.find((s) => s.id === id) ?? null;
	}

	listForEpisode(episode: VorticonEpisode): PracticeSaveRecord[] {
		return this.states.filter((s) => s.episode === episode);
	}

	async putState(record: PracticeSaveRecord): Promise<PracticeSaveRecord> {
		const clean: PracticeSaveRecord = {
			...record,
			name: record.name.trim().slice(0, 48) || 'UNNAMED SAVE',
			xmlBytes: new Uint8Array(record.xmlBytes)
		};

		try {
			await putSaveRecord(clean);
			this.storageWarning = null;
		} catch {
			this.storageWarning = 'BROWSER STORAGE WRITE FAILED — KEPT IN MEMORY ONLY';
		}

		const next = this.states.filter((s) => s.id !== clean.id);
		next.push(clean);
		this.states = sortRecords(next);
		return clean;
	}

	async renameState(id: string, newName: string): Promise<PracticeSaveRecord | null> {
		const existing = this.getState(id);
		if (!existing) return null;
		const trimmed = newName.trim().slice(0, 48);
		if (!trimmed) return existing;
		return this.putState({
			...existing,
			name: trimmed,
			updatedAt: Date.now()
		});
	}

	async deleteState(id: string): Promise<boolean> {
		const existed = this.states.some((s) => s.id === id);
		if (!existed) return false;

		try {
			await deleteSaveRecord(id);
		} catch {
			// Ignore IDB delete error in memory-only mode
		}

		this.states = this.states.filter((s) => s.id !== id);
		return true;
	}
}

export const saveStateVault = new PracticeSaveVault();
