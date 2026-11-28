import type { GameDifficulty, RGBColor, VorticonEpisode } from '../net/protocol';

export interface EgaSwatch {
	name: string;
	rgb: RGBColor;
	hex: string;
}

export const EGA_SWATCHES: EgaSwatch[] = [
	{ name: 'L-CYAN', rgb: [85, 255, 255], hex: '#55FFFF' },
	{ name: 'L-MAGENTA', rgb: [255, 85, 255], hex: '#FF55FF' },
	{ name: 'L-GREEN', rgb: [85, 255, 85], hex: '#55FF55' },
	{ name: 'YELLOW', rgb: [255, 255, 85], hex: '#FFFF55' },
	{ name: 'L-RED', rgb: [255, 85, 85], hex: '#FF5555' },
	{ name: 'L-BLUE', rgb: [85, 85, 255], hex: '#5555FF' },
	{ name: 'AMBER', rgb: [255, 170, 85], hex: '#FFAA55' },
	{ name: 'WHITE', rgb: [255, 255, 255], hex: '#FFFFFF' }
];

const RANDOM_CALLSIGN_PREFIXES = [
	'MARS', 'YORP', 'GARG', 'POGO', 'VORT', 'KEEN', 'RAY', 'TANK',
	'ION', 'STAR', 'NEON', 'FOOB', 'MEEP', 'ZAP', 'MEGA', 'ASTRO'
];

const RANDOM_CALLSIGN_SUFFIXES = [
	'ACE', 'DASH', 'JET', 'KID', 'PRO', 'RUN', 'BOT', 'FOX',
	'REX', 'MAX', 'ZERO', 'NOVA', 'BOLT', 'FLUX', 'VEX', 'KIX'
];

export function generateRandomCallsign(): string {
	const pre = RANDOM_CALLSIGN_PREFIXES[Math.floor(Math.random() * RANDOM_CALLSIGN_PREFIXES.length)];
	const suf = RANDOM_CALLSIGN_SUFFIXES[Math.floor(Math.random() * RANDOM_CALLSIGN_SUFFIXES.length)];
	return `${pre}_${suf}`.slice(0, 14);
}

export function pickRandomSwatch(): EgaSwatch {
	return EGA_SWATCHES[Math.floor(Math.random() * EGA_SWATCHES.length)];
}

export const DIFFICULTY_LEVELS: GameDifficulty[] = [1, 2, 3, 4, 5, 6];

export const DIFFICULTY_META: Record<
	GameDifficulty,
	{ label: string; short: string; color: string }
> = {
	1: { label: 'EASY', short: 'EASY', color: '#55FF55' },
	2: { label: 'NORMAL', short: 'NORM', color: '#55FFFF' },
	3: { label: 'HARD', short: 'HARD', color: '#FFFF55' },
	4: { label: 'EXPERT', short: 'EXPT', color: '#FFAA55' },
	5: { label: 'NINJA', short: 'NINJ', color: '#FF55FF' },
	6: { label: 'ELITE', short: 'ELIT', color: '#FF5555' }
};

export const EPISODE_META: Record<
	VorticonEpisode,
	{ code: string; title: string; subtitle: string; goalLabel: string }
> = {
	1: {
		code: 'EP1',
		title: 'Marooned on Mars',
		subtitle: 'Collect 4 Bean-with-Bacon Megarocket parts',
		goalLabel: '4 SHIP PARTS'
	},
	2: {
		code: 'EP2',
		title: 'The Earth Explodes',
		subtitle: 'Disable all 8 Tantalus Ray emitters',
		goalLabel: '8 CITIES SAVED'
	},
	3: {
		code: 'EP3',
		title: 'Keen Must Die!',
		subtitle: 'Defeat Mortimer McMire in Level 16',
		goalLabel: 'DEFEAT MORTIMER'
	}
};

export const EP2_CITY_LEVELS = [4, 6, 7, 9, 11, 13, 15, 16];

export function rgbToHex([r, g, b]: RGBColor): string {
	return (
		'#' +
		[r, g, b]
			.map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
			.join('')
			.toUpperCase()
	);
}

export function hexToRgb(hex: string): RGBColor {
	const cleaned = hex.replace('#', '');
	if (cleaned.length !== 6) return [85, 255, 255];
	const r = parseInt(cleaned.slice(0, 2), 16);
	const g = parseInt(cleaned.slice(2, 4), 16);
	const b = parseInt(cleaned.slice(4, 6), 16);
	if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [85, 255, 255];
	return [r, g, b];
}

export function formatLevelName(episode: VorticonEpisode, levelId: number): string {
	if (levelId < 0) return 'TITLE / MENU';
	if (levelId === 0) {
		if (episode === 1) return 'MARS OVERWORLD';
		if (episode === 2) return 'MOTHERSHIP MAP';
		return 'VORTICON VI MAP';
	}
	return `STAGE ${String(levelId).padStart(2, '0')}`;
}

export function countCompletedLevels(mask: number): number {
	let count = 0;
	for (let i = 1; i <= 16; i++) {
		if ((mask & (1 << i)) !== 0) count++;
	}
	return count;
}

export function formatRaceClock(ms: number): string {
	const safe = Math.max(0, Math.floor(ms));
	const minutes = Math.floor(safe / 60000);
	const seconds = Math.floor((safe % 60000) / 1000);
	const centis = Math.floor((safe % 1000) / 10);
	return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}
