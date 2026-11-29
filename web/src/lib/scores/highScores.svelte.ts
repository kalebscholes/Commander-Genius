import type { GameDifficulty, HighScoreEntry, RaceMode, VorticonEpisode } from '../net/protocol';
import { compareHighScores, computeHighScoreRating, getEntryRating } from './ranking';

const LOCAL_STORAGE_KEY = 'cg_high_scores_v1';
const MAX_LOCAL_ENTRIES = 25;

export type HighScoreBoard = Record<VorticonEpisode, HighScoreEntry[]>;

export interface RecordScoreInput {
	episode: VorticonEpisode;
	playerName: string;
	score: number;
	timeMs: number | null;
	stagesCleared: number;
	difficulty: GameDifficulty;
	raceMode: RaceMode;
	status: 'finished' | 'gameover';
	roomId?: string;
}

function createEmptyBoard(): HighScoreBoard {
	return { 1: [], 2: [], 3: [] };
}

function withComputedRating(entry: HighScoreEntry): HighScoreEntry {
	return {
		...entry,
		rating: computeHighScoreRating(entry).total
	};
}

function buildApiBaseUrl(): string {
	const wsBase =
		typeof window !== 'undefined' ? (import.meta.env.VITE_WS_URL as string | undefined) : undefined;
	if (wsBase && wsBase.trim().length > 0) {
		const trimmed = wsBase.trim().replace(/\/+$/, '');
		if (trimmed.startsWith('wss://')) return `https://${trimmed.slice(6)}`;
		if (trimmed.startsWith('ws://')) return `http://${trimmed.slice(5)}`;
		if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
		const proto = typeof window !== 'undefined' ? window.location.protocol : 'http:';
		return `${proto}//${trimmed}`;
	}
	if (typeof window !== 'undefined') {
		if (!import.meta.env.DEV || window.location.protocol === 'https:') {
			return '';
		}
		return `${window.location.protocol}//${window.location.hostname}:1999`;
	}
	return 'http://localhost:1999';
}

function sanitizeName(raw: string): string {
	const cleaned = raw
		.replace(/[^\x20-\x7E]/g, '')
		.trim()
		.toUpperCase()
		.slice(0, 14);
	return cleaned || 'KEEN';
}

class HighScoresStore {
	localScores = $state<HighScoreBoard>(createEmptyBoard());
	serverScores = $state<HighScoreBoard>(createEmptyBoard());
	loadingServer = $state(false);
	serverError = $state<string | null>(null);
	lastLocalRecord = $state<{ entry: HighScoreEntry; isNewPersonalBest: boolean } | null>(null);

	private loadedLocal = false;

	init() {
		if (this.loadedLocal || typeof window === 'undefined') return;
		this.loadedLocal = true;
		try {
			const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw) as Partial<Record<string, HighScoreEntry[]>>;
			const next = createEmptyBoard();
			for (const ep of [1, 2, 3] as VorticonEpisode[]) {
				const list = parsed[String(ep)];
				if (Array.isArray(list)) {
					next[ep] = list
						.map(withComputedRating)
						.sort((a, b) => compareHighScores(a, b, 'overall'))
						.slice(0, MAX_LOCAL_ENTRIES);
				}
			}
			this.localScores = next;
		} catch {
			// Ignore malformed localStorage entries
		}
	}

	private persistLocal() {
		if (typeof window === 'undefined') return;
		try {
			window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.localScores));
		} catch {
			// Ignore quota / privacy mode errors
		}
	}

	recordLocalScore(input: RecordScoreInput): { entry: HighScoreEntry; isNewPersonalBest: boolean } | null {
		this.init();
		if (!Number.isFinite(input.score) || input.score <= 0) return null;

		const prevTop = this.localScores[input.episode][0];
		const prevBestRating = prevTop ? getEntryRating(prevTop) : 0;
		const baseEntry: HighScoreEntry = {
			id:
				typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
					? crypto.randomUUID()
					: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
			episode: input.episode,
			playerName: sanitizeName(input.playerName),
			score: Math.max(0, Math.min(99_999_999, Math.round(input.score))),
			timeMs:
				input.timeMs !== null && Number.isFinite(input.timeMs) && input.timeMs >= 0
					? Math.round(input.timeMs)
					: null,
			stagesCleared: Math.max(0, Math.min(16, Math.round(input.stagesCleared))),
			difficulty: input.difficulty,
			raceMode: input.raceMode,
			status: input.status,
			achievedAt: Date.now(),
			roomId: input.roomId
		};
		const entry = withComputedRating(baseEntry);

		const sorted = [...this.localScores[input.episode], entry]
			.sort((a, b) => compareHighScores(a, b, 'overall'))
			.slice(0, MAX_LOCAL_ENTRIES);
		this.localScores = {
			...this.localScores,
			[input.episode]: sorted
		};
		this.persistLocal();

		const isNewPersonalBest = (entry.rating ?? 0) > prevBestRating;
		const outcome = { entry, isNewPersonalBest };
		this.lastLocalRecord = outcome;
		return outcome;
	}

	clearLocalScores(episode?: VorticonEpisode) {
		this.init();
		if (episode) {
			this.localScores = {
				...this.localScores,
				[episode]: []
			};
		} else {
			this.localScores = createEmptyBoard();
		}
		this.persistLocal();
	}

	applyServerUpdate(episode: VorticonEpisode, entries: HighScoreEntry[]) {
		const normalized = entries
			.map(withComputedRating)
			.sort((a, b) => compareHighScores(a, b, 'overall'));
		this.serverScores = {
			...this.serverScores,
			[episode]: normalized
		};
		this.serverError = null;
	}

	async refreshServerScores(episode?: VorticonEpisode): Promise<void> {
		if (typeof fetch === 'undefined') return;
		this.loadingServer = true;
		this.serverError = null;
		const base = buildApiBaseUrl();
		const url = episode ? `${base}/api/highscores?episode=${episode}` : `${base}/api/highscores`;

		try {
			const res = await fetch(url, { method: 'GET' });
			if (!res.ok) {
				throw new Error(`HTTP ${res.status}`);
			}
			const data = (await res.json()) as
				| { episode: VorticonEpisode; entries: HighScoreEntry[] }
				| { scores: HighScoreBoard };

			if ('scores' in data && data.scores) {
				this.serverScores = {
					1: Array.isArray(data.scores[1]) ? data.scores[1] : [],
					2: Array.isArray(data.scores[2]) ? data.scores[2] : [],
					3: Array.isArray(data.scores[3]) ? data.scores[3] : []
				};
			} else if ('episode' in data && Array.isArray(data.entries)) {
				this.applyServerUpdate(data.episode, data.entries);
			}
		} catch (err) {
			this.serverError =
				err instanceof Error ? err.message : 'UNABLE TO REACH HIGH SCORE SERVER';
		} finally {
			this.loadingServer = false;
		}
	}

	async submitToServer(input: RecordScoreInput): Promise<void> {
		if (typeof fetch === 'undefined') return;
		if (!Number.isFinite(input.score) || input.score <= 0) return;

		const base = buildApiBaseUrl();
		try {
			const res = await fetch(`${base}/api/highscores`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(input)
			});
			if (!res.ok) return;
			const data = (await res.json()) as { entry?: HighScoreEntry; entries?: HighScoreEntry[] };
			if (Array.isArray(data.entries)) {
				this.applyServerUpdate(input.episode, data.entries);
			}
		} catch {
			// Offline or unreachable server — local PB is still safely stored
		}
	}
}

export const highScoresStore = new HighScoresStore();
