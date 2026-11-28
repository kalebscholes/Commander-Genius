import { unzipSync } from 'fflate';
import type { VorticonEpisode } from '../net/protocol';

export interface DetectedEpisodes {
	1: boolean;
	2: boolean;
	3: boolean;
}

export interface AssetFileEntry {
	episode: VorticonEpisode;
	filename: string;
	data: Uint8Array;
}

export interface RawUploadFile {
	name: string;
	bytes: Uint8Array;
}

export function detectEpisodeFromFilename(filename: string): VorticonEpisode | null {
	const base = filename.split(/[\\/]/).pop()?.toLowerCase() ?? '';
	if (!base || base.startsWith('.')) return null;
	if (base === 'keen1.exe' || base.endsWith('.ck1') || base.includes('keen1')) return 1;
	if (base === 'keen2.exe' || base.endsWith('.ck2') || base.includes('keen2')) return 2;
	if (base === 'keen3.exe' || base.endsWith('.ck3') || base.includes('keen3')) return 3;
	return null;
}

export function makeAssetKey(episode: VorticonEpisode, filename: string): string {
	return `keen${episode}/${filename.toLowerCase()}`;
}

export function computeDetectedEpisodes(keys: Iterable<string>): DetectedEpisodes {
	const byEp: Record<VorticonEpisode, Set<string>> = {
		1: new Set(),
		2: new Set(),
		3: new Set()
	};

	for (const rawKey of keys) {
		const m = rawKey.toLowerCase().match(/^keen([123])\/(.+)$/);
		if (!m) continue;
		const ep = Number(m[1]) as VorticonEpisode;
		byEp[ep].add(m[2]);
	}

	const detected: DetectedEpisodes = { 1: false, 2: false, 3: false };
	for (const ep of [1, 2, 3] as VorticonEpisode[]) {
		const entries = Array.from(byEp[ep]);
		const hasExe = entries.includes(`keen${ep}.exe`);
		const hasData = entries.some((e) => e.endsWith(`.ck${ep}`));
		detected[ep] = hasExe && hasData;
	}
	return detected;
}

export function computeIncompleteWarnings(
	keys: Iterable<string>,
	detected: DetectedEpisodes
): string[] {
	const byEp: Record<VorticonEpisode, Set<string>> = {
		1: new Set(),
		2: new Set(),
		3: new Set()
	};

	for (const rawKey of keys) {
		const m = rawKey.toLowerCase().match(/^keen([123])\/(.+)$/);
		if (!m) continue;
		const ep = Number(m[1]) as VorticonEpisode;
		byEp[ep].add(m[2]);
	}

	const warnings: string[] = [];
	for (const ep of [1, 2, 3] as VorticonEpisode[]) {
		if (detected[ep]) continue;
		const entries = Array.from(byEp[ep]);
		if (entries.length === 0) continue;
		const hasExe = entries.includes(`keen${ep}.exe`);
		const hasData = entries.some((e) => e.endsWith(`.ck${ep}`));
		if (hasData && !hasExe) {
			warnings.push(`EP${ep} INCOMPLETE: FOUND *.CK${ep} DATA BUT MISSING KEEN${ep}.EXE`);
		} else if (hasExe && !hasData) {
			warnings.push(`EP${ep} INCOMPLETE: FOUND KEEN${ep}.EXE BUT MISSING *.CK${ep} FILES`);
		}
	}
	return warnings;
}

export function extractAssetEntries(inputs: RawUploadFile[]): AssetFileEntry[] {
	const dedup = new Map<string, AssetFileEntry>();

	const pushSingle = (rawName: string, data: Uint8Array) => {
		const base = rawName.split(/[\\/]/).pop()?.toLowerCase();
		if (!base || base.startsWith('.')) return;

		const episode = detectEpisodeFromFilename(base);
		if (!episode) return;
		dedup.set(makeAssetKey(episode, base), { episode, filename: base, data });
	};

	for (const input of inputs) {
		if (input.name.toLowerCase().endsWith('.zip')) {
			try {
				const entries = unzipSync(input.bytes);
				for (const [entryName, entryData] of Object.entries(entries)) {
					if (entryName.endsWith('/') || entryData.byteLength === 0) continue;
					pushSingle(entryName, entryData);
				}
			} catch (err) {
				throw new Error(
					`CORRUPT ZIP ARCHIVE (${input.name}): ${err instanceof Error ? err.message : String(err)}`
				);
			}
		} else {
			pushSingle(input.name, input.bytes);
		}
	}

	return Array.from(dedup.values());
}
