import type { VorticonEpisode } from '../net/protocol';
import {
	computeDetectedEpisodes,
	computeIncompleteWarnings,
	extractAssetEntries,
	makeAssetKey,
	type AssetFileEntry,
	type DetectedEpisodes,
	type RawUploadFile
} from './assetUtils';

const VAULT_DB_NAME = 'cg_user_assets';
const VAULT_DB_VERSION = 1;
const VAULT_STORE = 'files';

const LEGACY_IDBFS_DB = '/keen';
const LEGACY_IDBFS_STORE = 'FILE_DATA';

export const BUNDLED_KEEN1_URL = '/games/keen1.zip';

function isZipBuffer(bytes: Uint8Array): boolean {
	return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

interface StoredAssetRecord {
	key: string;
	episode: VorticonEpisode;
	filename: string;
	data: Uint8Array;
}

function openVaultDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		if (typeof indexedDB === 'undefined') {
			reject(new Error('IndexedDB unavailable'));
			return;
		}
		const req = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(VAULT_STORE)) {
				db.createObjectStore(VAULT_STORE, { keyPath: 'key' });
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error('Failed to open asset vault DB'));
	});
}

async function readAllVaultRecords(): Promise<StoredAssetRecord[]> {
	const db = await openVaultDb();
	try {
		return await new Promise<StoredAssetRecord[]>((resolve, reject) => {
			const tx = db.transaction(VAULT_STORE, 'readonly');
			const store = tx.objectStore(VAULT_STORE);
			const req = store.getAll();
			req.onsuccess = () => resolve((req.result as StoredAssetRecord[]) ?? []);
			req.onerror = () => reject(req.error ?? new Error('Failed to read asset vault'));
		});
	} finally {
		db.close();
	}
}

async function putVaultRecords(records: StoredAssetRecord[]): Promise<void> {
	if (records.length === 0) return;
	const db = await openVaultDb();
	try {
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(VAULT_STORE, 'readwrite');
			const store = tx.objectStore(VAULT_STORE);
			for (const rec of records) {
				store.put(rec);
			}
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error ?? new Error('Failed to write asset vault'));
		});
	} finally {
		db.close();
	}
}

async function clearVaultDb(): Promise<void> {
	const db = await openVaultDb();
	try {
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(VAULT_STORE, 'readwrite');
			tx.objectStore(VAULT_STORE).clear();
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error ?? new Error('Failed to clear asset vault'));
		});
	} finally {
		db.close();
	}
}

async function legacyIdbfsExists(): Promise<boolean> {
	if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') {
		return false;
	}
	try {
		const dbs = await indexedDB.databases();
		return dbs.some((d) => d.name === LEGACY_IDBFS_DB);
	} catch {
		return false;
	}
}

async function readLegacyIdbfsAssets(): Promise<AssetFileEntry[]> {
	if (!(await legacyIdbfsExists())) return [];

	return new Promise<AssetFileEntry[]>((resolve) => {
		const req = indexedDB.open(LEGACY_IDBFS_DB);
		req.onerror = () => resolve([]);
		req.onsuccess = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(LEGACY_IDBFS_STORE)) {
				db.close();
				resolve([]);
				return;
			}
			const out: AssetFileEntry[] = [];
			const tx = db.transaction(LEGACY_IDBFS_STORE, 'readonly');
			const store = tx.objectStore(LEGACY_IDBFS_STORE);
			const cursorReq = store.openCursor();
			cursorReq.onerror = () => {
				db.close();
				resolve(out);
			};
			cursorReq.onsuccess = () => {
				const cursor = cursorReq.result;
				if (!cursor) {
					db.close();
					resolve(out);
					return;
				}
				const key = String(cursor.key);
				const m = key.match(/^\/keen\/games\/keen([123])\/([^/]+)$/i);
				const val = cursor.value as { contents?: Uint8Array } | undefined;
				if (m && val?.contents instanceof Uint8Array && val.contents.byteLength > 0) {
					out.push({
						episode: Number(m[1]) as VorticonEpisode,
						filename: m[2].toLowerCase(),
						data: new Uint8Array(val.contents)
					});
				}
				cursor.continue();
			};
		};
	});
}

async function clearLegacyIdbfsGameFiles(): Promise<void> {
	if (!(await legacyIdbfsExists())) return;

	await new Promise<void>((resolve) => {
		const req = indexedDB.open(LEGACY_IDBFS_DB);
		req.onerror = () => resolve();
		req.onsuccess = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(LEGACY_IDBFS_STORE)) {
				db.close();
				resolve();
				return;
			}
			const tx = db.transaction(LEGACY_IDBFS_STORE, 'readwrite');
			const store = tx.objectStore(LEGACY_IDBFS_STORE);
			const cursorReq = store.openCursor();
			cursorReq.onsuccess = () => {
				const cursor = cursorReq.result;
				if (!cursor) return;
				const key = String(cursor.key);
				if (/^\/keen\/games\/keen[123]\/[^/]+$/i.test(key)) {
					cursor.delete();
				}
				cursor.continue();
			};
			tx.oncomplete = () => {
				db.close();
				resolve();
			};
			tx.onerror = () => {
				db.close();
				resolve();
			};
		};
	});
}

class AssetVault {
	initialized = $state(false);
	assetsLoaded = $state<DetectedEpisodes>({ 1: false, 2: false, 3: false });
	bundledEp1Available = $state<boolean | null>(null);
	bundledEp1Loading = $state(false);

	readonly loadedEpisodes = $derived(
		([1, 2, 3] as VorticonEpisode[]).filter((ep) => this.assetsLoaded[ep])
	);
	readonly anyLoaded = $derived(this.loadedEpisodes.length > 0);
	readonly loadedCount = $derived(this.loadedEpisodes.length);

	private files = new Map<string, AssetFileEntry>();
	private initPromise: Promise<DetectedEpisodes> | null = null;
	private bundledEp1Promise: Promise<{
		loaded: boolean;
		written: number;
		entries: AssetFileEntry[];
	}> | null = null;

	private refreshDetected(): DetectedEpisodes {
		const detected = computeDetectedEpisodes(this.files.keys());
		this.assetsLoaded = detected;
		return detected;
	}

	async loadBundledEpisode1(
		persist = true
	): Promise<{ loaded: boolean; written: number; entries: AssetFileEntry[] }> {
		if (typeof window === 'undefined' || typeof fetch !== 'function') {
			return { loaded: false, written: 0, entries: [] };
		}
		if (this.bundledEp1Promise) {
			return this.bundledEp1Promise;
		}

		this.bundledEp1Loading = true;
		this.bundledEp1Promise = (async () => {
			try {
				const res = await fetch(BUNDLED_KEEN1_URL, { cache: 'default' });
				if (!res.ok) {
					this.bundledEp1Available = false;
					return { loaded: false, written: 0, entries: [] };
				}

				const bytes = new Uint8Array(await res.arrayBuffer());
				if (!isZipBuffer(bytes)) {
					this.bundledEp1Available = false;
					return { loaded: false, written: 0, entries: [] };
				}

				const entries = extractAssetEntries([{ name: 'keen1.zip', bytes }]).filter(
					(e) => e.episode === 1
				);
				if (entries.length === 0) {
					this.bundledEp1Available = false;
					return { loaded: false, written: 0, entries: [] };
				}

				const ep1Detected = computeDetectedEpisodes(
					entries.map((e) => makeAssetKey(e.episode, e.filename))
				);
				if (!ep1Detected[1]) {
					this.bundledEp1Available = false;
					return { loaded: false, written: 0, entries: [] };
				}

				const records: StoredAssetRecord[] = [];
				for (const entry of entries) {
					const key = makeAssetKey(entry.episode, entry.filename);
					this.files.set(key, entry);
					records.push({ key, ...entry });
				}

				if (persist && records.length > 0) {
					await putVaultRecords(records).catch(() => {});
				}

				this.bundledEp1Available = true;
				this.refreshDetected();
				return { loaded: true, written: entries.length, entries };
			} catch {
				// Network / unzip failure: fall back silently to manual dropzone
				return { loaded: false, written: 0, entries: [] };
			} finally {
				this.bundledEp1Loading = false;
				this.bundledEp1Promise = null;
			}
		})();

		return this.bundledEp1Promise;
	}

	async init(): Promise<DetectedEpisodes> {
		if (typeof window === 'undefined') {
			return this.assetsLoaded;
		}
		if (this.initialized) {
			return this.assetsLoaded;
		}
		if (this.initPromise) {
			return this.initPromise;
		}

		this.initPromise = (async () => {
			try {
				const records = await readAllVaultRecords();
				for (const rec of records) {
					if (rec.data instanceof Uint8Array && rec.data.byteLength > 0) {
						this.files.set(rec.key, {
							episode: rec.episode,
							filename: rec.filename,
							data: rec.data
						});
					}
				}

				// One-time migration from legacy Emscripten IDBFS /keen cache if vault is empty
				if (this.files.size === 0) {
					const legacy = await readLegacyIdbfsAssets();
					if (legacy.length > 0) {
						const toStore: StoredAssetRecord[] = [];
						for (const entry of legacy) {
							const key = makeAssetKey(entry.episode, entry.filename);
							this.files.set(key, entry);
							toStore.push({ key, ...entry });
						}
						await putVaultRecords(toStore).catch(() => {});
					}
				}
			} catch {
				// IndexedDB unavailable (private browsing / restricted storage); keep in-memory store
			}

			// Auto-load bundled Episode 1 shareware (/games/keen1.zip) if not already cached locally
			const preDetected = computeDetectedEpisodes(this.files.keys());
			if (!preDetected[1]) {
				await this.loadBundledEpisode1(true);
			}

			this.initialized = true;
			return this.refreshDetected();
		})();

		return this.initPromise;
	}

	getAllFiles(): AssetFileEntry[] {
		return Array.from(this.files.values());
	}

	async ingestFiles(
		files: File[],
		persist = true
	): Promise<{
		written: number;
		detected: DetectedEpisodes;
		warnings: string[];
		entries: AssetFileEntry[];
	}> {
		await this.init();

		const rawInputs: RawUploadFile[] = await Promise.all(
			files.map(async (f) => ({
				name: f.name,
				bytes: new Uint8Array(await f.arrayBuffer())
			}))
		);

		const entries = extractAssetEntries(rawInputs);
		const records: StoredAssetRecord[] = [];
		for (const entry of entries) {
			const key = makeAssetKey(entry.episode, entry.filename);
			this.files.set(key, entry);
			records.push({ key, ...entry });
		}

		if (persist && records.length > 0) {
			await putVaultRecords(records).catch(() => {});
		}

		const detected = this.refreshDetected();
		const warnings = computeIncompleteWarnings(this.files.keys(), detected);

		return {
			written: entries.length,
			detected,
			warnings,
			entries
		};
	}

	async importFromExternal(entries: AssetFileEntry[], persist = true): Promise<DetectedEpisodes> {
		if (entries.length === 0) return this.assetsLoaded;
		const records: StoredAssetRecord[] = [];
		for (const entry of entries) {
			const key = makeAssetKey(entry.episode, entry.filename);
			if (!this.files.has(key)) {
				this.files.set(key, entry);
				records.push({ key, ...entry });
			}
		}
		if (persist && records.length > 0) {
			await putVaultRecords(records).catch(() => {});
		}
		return this.refreshDetected();
	}

	async clearAssets(): Promise<DetectedEpisodes> {
		this.files.clear();
		await clearVaultDb().catch(() => {});
		await clearLegacyIdbfsGameFiles().catch(() => {});
		return this.refreshDetected();
	}
}

export const assetVault = new AssetVault();
