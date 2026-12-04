import type { GameDifficulty, HighScoreEntry, RaceMode, VorticonEpisode } from '../net/protocol';
import { buildApiBaseUrl } from '../net/apiBase';
import { compareHighScores, computeHighScoreRating, getEntryRating } from './ranking';

const LOCAL_STORAGE_KEY = 'cg_high_scores_v1';
const ARCADE_TAG_STORAGE_KEY = 'cg_arcade_tag_v1';
const MAX_LOCAL_ENTRIES = 25;
const MAX_GLOBAL_ENTRIES = 25;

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

export interface ScoreQualification {
	rating: number;
	projectedGlobalRank: number | null;
	projectedLocalRank: number | null;
	qualifiesGlobal: boolean;
	qualifiesGlobalTop10: boolean;
	qualifiesLocal: boolean;
	qualifiesAny: boolean;
}

export interface ServerSubmitResult {
	entry: HighScoreEntry;
	entries: HighScoreEntry[];
	rank: number | null;
	isGlobalTop10: boolean;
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

export function sanitizeArcadeTag(raw: string): string {
	const cleaned = raw
		.toUpperCase()
		.replace(/[^A-Z0-9]/g, '')
		.slice(0, 6);
	if (cleaned.length >= 3) return cleaned;
	if (cleaned.length === 0) return 'KEEN';
	return cleaned.padEnd(3, 'A');
}

export function getSavedArcadeTag(fallbackName?: string): string {
	if (typeof window !== 'undefined') {
		try {
			const stored = window.localStorage.getItem(ARCADE_TAG_STORAGE_KEY);
			if (stored) {
				const cleaned = stored.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
				if (cleaned.length >= 3) return cleaned;
			}
		} catch {
			// Ignore storage errors
		}
	}
	if (fallbackName) {
		const cleaned = fallbackName.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
		if (cleaned.length >= 3) return cleaned;
	}
	return 'KEEN';
}

export function saveArcadeTag(tag: string): string {
	const cleaned = sanitizeArcadeTag(tag);
	if (typeof window !== 'undefined') {
		try {
			window.localStorage.setItem(ARCADE_TAG_STORAGE_KEY, cleaned);
		} catch {
			// Ignore storage errors
		}
	}
	return cleaned;
}

function projectRank(board: HighScoreEntry[], candidate: HighScoreEntry, limit: number): number | null {
	const merged = [...board, candidate]
		.sort((a, b) => compareHighScores(a, b, 'overall'))
		.slice(0, limit);
	const idx = merged.findIndex((item) => item.id === candidate.id);
	return idx >= 0 ? idx + 1 : null;
}

class HighScoresStore {
	localScores = $state<HighScoreBoard>(createEmptyBoard());
	serverScores = $state<HighScoreBoard>(createEmptyBoard());
	loadingServer = $state(false);
	serverError = $state<string | null>(null);
	lastLocalRecord = $state<{
		entry: HighScoreEntry;
		isNewPersonalBest: boolean;
		localRank: number | null;
	} | null>(null);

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

	evaluateQualification(
		input: Omit<RecordScoreInput, 'playerName'>,
		canSubmitGlobal: boolean
	): ScoreQualification {
		this.init();
		const safeScore = Number.isFinite(input.score)
			? Math.max(0, Math.min(99_999_999, Math.round(input.score)))
			: 0;
		const candidate = withComputedRating({
			id: '__candidate__',
			episode: input.episode,
			playerName: 'KEEN',
			score: safeScore,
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
		});

		const rating = candidate.rating ?? computeHighScoreRating(candidate).total;
		if (safeScore <= 0) {
			return {
				rating,
				projectedGlobalRank: null,
				projectedLocalRank: null,
				qualifiesGlobal: false,
				qualifiesGlobalTop10: false,
				qualifiesLocal: false,
				qualifiesAny: false
			};
		}

		const projectedLocalRank = projectRank(
			this.localScores[input.episode],
			candidate,
			MAX_LOCAL_ENTRIES
		);
		const projectedGlobalRank = canSubmitGlobal
			? projectRank(this.serverScores[input.episode], candidate, MAX_GLOBAL_ENTRIES)
			: null;

		const qualifiesGlobal = canSubmitGlobal && projectedGlobalRank !== null;
		const qualifiesGlobalTop10 =
			canSubmitGlobal && projectedGlobalRank !== null && projectedGlobalRank <= 10;
		const qualifiesLocal = projectedLocalRank !== null;

		return {
			rating,
			projectedGlobalRank,
			projectedLocalRank,
			qualifiesGlobal,
			qualifiesGlobalTop10,
			qualifiesLocal,
			qualifiesAny: qualifiesGlobal || qualifiesLocal
		};
	}

	recordLocalScore(
		input: RecordScoreInput
	): { entry: HighScoreEntry; isNewPersonalBest: boolean; localRank: number | null } | null {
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
			playerName: sanitizeArcadeTag(input.playerName),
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
		const idx = sorted.findIndex((item) => item.id === entry.id);
		const localRank = idx >= 0 ? idx + 1 : null;

		if (localRank !== null) {
			this.localScores = {
				...this.localScores,
				[input.episode]: sorted
			};
			this.persistLocal();
		}

		const isNewPersonalBest = localRank === 1 && (entry.rating ?? 0) > prevBestRating;
		const outcome = { entry, isNewPersonalBest, localRank };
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

	async refreshServerScores(
		episode?: VorticonEpisode,
		opts: { timeoutMs?: number } = {}
	): Promise<boolean> {
		if (typeof fetch === 'undefined') return false;
		this.loadingServer = true;
		this.serverError = null;
		const base = buildApiBaseUrl();
		const url = episode ? `${base}/api/highscores?episode=${episode}` : `${base}/api/highscores`;

		const controller =
			typeof AbortController !== 'undefined' && opts.timeoutMs ? new AbortController() : null;
		const timer =
			controller && opts.timeoutMs
				? setTimeout(() => controller.abort(), opts.timeoutMs)
				: null;

		try {
			const res = await fetch(url, {
				method: 'GET',
				signal: controller?.signal
			});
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
			return true;
		} catch (err) {
			this.serverError =
				err instanceof Error ? err.message : 'UNABLE TO REACH HIGH SCORE SERVER';
			return false;
		} finally {
			if (timer) clearTimeout(timer);
			this.loadingServer = false;
		}
	}

	async submitToServer(input: RecordScoreInput): Promise<ServerSubmitResult | null> {
		if (typeof fetch === 'undefined') return null;
		if (!Number.isFinite(input.score) || input.score <= 0) return null;

		const payload: RecordScoreInput = {
			...input,
			playerName: sanitizeArcadeTag(input.playerName)
		};

		const base = buildApiBaseUrl();
		try {
			const res = await fetch(`${base}/api/highscores`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (!res.ok) return null;
			const data = (await res.json()) as {
				entry?: HighScoreEntry;
				entries?: HighScoreEntry[];
				rank?: number | null;
				isGlobalTop10?: boolean;
			};
			if (Array.isArray(data.entries)) {
				this.applyServerUpdate(payload.episode, data.entries);
			}
			if (!data.entry || !Array.isArray(data.entries)) return null;
			const rank = typeof data.rank === 'number' && Number.isFinite(data.rank) ? data.rank : null;
			return {
				entry: data.entry,
				entries: data.entries,
				rank,
				isGlobalTop10: Boolean(data.isGlobalTop10 ?? (rank !== null && rank <= 10))
			};
		} catch {
			// Offline or unreachable server — local PB is still safely stored
			return null;
		}
	}
}

export const highScoresStore = new HighScoresStore();
