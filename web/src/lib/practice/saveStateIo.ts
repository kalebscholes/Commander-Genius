import type { GameDifficulty, VorticonEpisode } from '../net/protocol';
import { formatLevelName } from '../theme/ega';

export interface ParsedSaveXmlMetadata {
	name: string;
	episode: VorticonEpisode;
	levelId: number; // 0 = Overworld (XML 80), 1..16 = Stage
	difficulty: GameDifficulty;
	score: number;
	lives: number;
	completedMask: number;
	itemsMask: number;
}

function decodeXmlEntities(raw: string): string {
	return raw
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&');
}

function readTagText(xml: string, tagName: string): string | null {
	const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, 'i');
	const m = xml.match(re);
	return m ? decodeXmlEntities(m[1].trim()) : null;
}

function parseBoolTag(xml: string, tagName: string): boolean {
	const val = readTagText(xml, tagName);
	if (!val) return false;
	const lower = val.toLowerCase();
	return lower === '1' || lower === 'true';
}

function decodeBase64Bytes(b64: string): Uint8Array | null {
	const cleaned = b64.replace(/\s+/g, '');
	if (!cleaned || typeof atob !== 'function') return null;
	try {
		const bin = atob(cleaned);
		const out = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) {
			out[i] = bin.charCodeAt(i);
		}
		return out;
	} catch {
		return null;
	}
}

export function parseSaveXmlMetadata(
	xmlBytes: Uint8Array,
	fallbackName = 'IMPORTED SAVE'
): ParsedSaveXmlMetadata {
	if (!xmlBytes || xmlBytes.byteLength === 0) {
		throw new Error('EMPTY SAVE STATE FILE');
	}

	const xml = new TextDecoder('utf-8', { fatal: false }).decode(xmlBytes);
	const rootMatch = xml.match(/<GameState\b([^>]*)>/i);
	if (!rootMatch || !/<\/GameState>/i.test(xml)) {
		throw new Error('INVALID COMMANDER GENIUS XML SAVE (MISSING <GameState>)');
	}

	const rootAttrs = rootMatch[1] ?? '';
	const nameMatch = rootAttrs.match(/\bname\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
	const rawName = decodeXmlEntities((nameMatch?.[1] ?? nameMatch?.[2] ?? '').trim());

	const epRaw = Number(readTagText(xml, 'episode'));
	if (epRaw !== 1 && epRaw !== 2 && epRaw !== 3) {
		throw new Error(
			`UNSUPPORTED EPISODE (${Number.isFinite(epRaw) ? epRaw : 'UNKNOWN'}) — ONLY VORTICONS EP1-3 ARE SUPPORTED`
		);
	}
	const episode = epRaw as VorticonEpisode;

	const lvlRaw = Number(readTagText(xml, 'level'));
	let levelId = 0;
	if (lvlRaw === 80 || lvlRaw === 0) {
		levelId = 0;
	} else if (Number.isInteger(lvlRaw) && lvlRaw >= 1 && lvlRaw <= 16) {
		levelId = lvlRaw;
	} else {
		throw new Error(`INVALID STAGE NUMBER (${Number.isFinite(lvlRaw) ? lvlRaw : 'UNKNOWN'})`);
	}

	const diffRaw = Number(readTagText(xml, 'difficulty'));
	const difficulty: GameDifficulty =
		Number.isInteger(diffRaw) && diffRaw >= 1 && diffRaw <= 6
			? (diffRaw as GameDifficulty)
			: 2;

	// Extract first player's Inventory block when present
	const invMatch = xml.match(/<Inventory\b[^>]*>([\s\S]*?)<\/Inventory>/i);
	const invXml = invMatch ? invMatch[1] : xml;

	const scoreRaw = Number(readTagText(invXml, 'score'));
	const score = Number.isFinite(scoreRaw) && scoreRaw >= 0 ? Math.floor(scoreRaw) : 0;

	const livesRaw = Number(readTagText(invXml, 'lives'));
	const lives = Number.isFinite(livesRaw) ? Math.max(0, Math.min(99, Math.floor(livesRaw))) : 3;

	let itemsMask = 0;
	if (parseBoolTag(invXml, 'HasJoystick')) itemsMask |= 1 << 0;
	if (parseBoolTag(invXml, 'HasBattery')) itemsMask |= 1 << 1;
	if (parseBoolTag(invXml, 'HasVacuum')) itemsMask |= 1 << 2;
	if (parseBoolTag(invXml, 'HasWiskey')) itemsMask |= 1 << 3;
	if (parseBoolTag(invXml, 'HasPogo')) itemsMask |= 1 << 6;

	let completedMask = 0;
	const completeB64 = readTagText(xml, 'complete');
	if (completeB64) {
		const bytes = decodeBase64Bytes(completeB64);
		if (bytes) {
			for (let lvl = 1; lvl <= 16 && lvl < bytes.length; lvl++) {
				if (bytes[lvl] !== 0) {
					completedMask |= 1 << lvl;
				}
			}
		}
	}

	const name = (rawName || fallbackName).slice(0, 48);

	return {
		name,
		episode,
		levelId,
		difficulty,
		score,
		lives,
		completedMask,
		itemsMask
	};
}

export function formatDefaultSaveName(
	episode: VorticonEpisode,
	levelId: number,
	score: number
): string {
	const stage = formatLevelName(episode, levelId);
	const pts = Math.max(0, Math.floor(score)).toLocaleString('en-US');
	return `${stage} — ${pts} PTS`;
}

export function buildSaveFilename(name: string, episode: VorticonEpisode): string {
	const slug = name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '_')
		.replace(/^_+|_+$/g, '')
		.slice(0, 36);
	return `${slug || `keen${episode}_state`}.cx${episode}`;
}

export function formatSaveTimestamp(tsMs: number): string {
	const d = new Date(tsMs);
	const mm = String(d.getMonth() + 1).padStart(2, '0');
	const dd = String(d.getDate()).padStart(2, '0');
	const hh = String(d.getHours()).padStart(2, '0');
	const min = String(d.getMinutes()).padStart(2, '0');
	return `${mm}/${dd} ${hh}:${min}`;
}

export function captureCanvasThumbnail(
	canvas: HTMLCanvasElement | null,
	width = 160,
	height = 100
): string | null {
	if (!canvas || typeof document === 'undefined') return null;
	if (canvas.width === 0 || canvas.height === 0) return null;
	try {
		const off = document.createElement('canvas');
		off.width = width;
		off.height = height;
		const ctx = off.getContext('2d');
		if (!ctx) return null;
		ctx.imageSmoothingEnabled = false;
		ctx.fillStyle = '#000000';
		ctx.fillRect(0, 0, width, height);
		ctx.drawImage(canvas, 0, 0, width, height);
		const webp = off.toDataURL('image/webp', 0.72);
		if (webp.startsWith('data:image/webp')) {
			return webp;
		}
		return off.toDataURL('image/png');
	} catch {
		return null;
	}
}
