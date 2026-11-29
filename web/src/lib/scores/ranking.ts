import type { GameDifficulty, HighScoreEntry } from '../net/protocol';

export type HighScoreSortKey = 'overall' | 'time' | 'score' | 'stages';

export interface RatingBreakdown {
	total: number;
	stagePoints: number;
	scorePoints: number;
	speedPoints: number;
	clearBonus: number;
	difficultyMultiplier: number;
}

const DIFFICULTY_MULTIPLIERS: Record<GameDifficulty, number> = {
	1: 0.85, // EASY
	2: 1.0,  // NORMAL
	3: 1.15, // HARD
	4: 1.3,  // EXPERT
	5: 1.45, // NINJA
	6: 1.6   // ELITE
};

const DIFFICULTY_LABELS: Record<GameDifficulty, string> = {
	1: 'EASY',
	2: 'NORM',
	3: 'HARD',
	4: 'EXPT',
	5: 'NINJ',
	6: 'ELIT'
};

export function getDifficultyMultiplier(difficulty: GameDifficulty): number {
	return DIFFICULTY_MULTIPLIERS[difficulty] ?? 1.0;
}

export type RatingInput = Pick<
	HighScoreEntry,
	'score' | 'timeMs' | 'stagesCleared' | 'difficulty' | 'raceMode' | 'status'
>;

export function computeHighScoreRating(entry: RatingInput): RatingBreakdown {
	const safeStages = Math.max(0, Math.min(16, Math.round(entry.stagesCleared || 0)));
	const safeScore = Math.max(0, Math.round(entry.score || 0));
	const stagePoints = safeStages * 2500;
	const scorePoints = Math.round(safeScore * 0.25);

	let speedPoints = 0;
	if (
		safeStages > 0 &&
		typeof entry.timeMs === 'number' &&
		Number.isFinite(entry.timeMs) &&
		entry.timeMs > 0
	) {
		const avgSecPerStage = entry.timeMs / 1000 / safeStages;
		speedPoints = Math.round(safeStages * (150_000 / (avgSecPerStage + 45)));
	}

	const clearBonus =
		entry.status === 'finished'
			? entry.raceMode === 'level_by_level'
				? 5000
				: 20_000
			: 0;

	const difficultyMultiplier = getDifficultyMultiplier(entry.difficulty);
	const total = Math.round(
		(stagePoints + scorePoints + speedPoints + clearBonus) * difficultyMultiplier
	);

	return {
		total,
		stagePoints,
		scorePoints,
		speedPoints,
		clearBonus,
		difficultyMultiplier
	};
}

export function getEntryRating(entry: HighScoreEntry): number {
	return typeof entry.rating === 'number' && Number.isFinite(entry.rating)
		? entry.rating
		: computeHighScoreRating(entry).total;
}

export function formatRatingBreakdownTooltip(entry: HighScoreEntry): string {
	const b = computeHighScoreRating(entry);
	const diffLabel = DIFFICULTY_LABELS[entry.difficulty] ?? 'NORM';
	return (
		`STAGES +${b.stagePoints.toLocaleString('en-US')} | ` +
		`PTS +${b.scorePoints.toLocaleString('en-US')} | ` +
		`SPEED +${b.speedPoints.toLocaleString('en-US')} | ` +
		`CLEAR +${b.clearBonus.toLocaleString('en-US')} | ` +
		`x${b.difficultyMultiplier.toFixed(2)} ${diffLabel}`
	);
}

function compareTimeAsc(a: HighScoreEntry, b: HighScoreEntry): number {
	if (a.timeMs !== null && b.timeMs !== null && a.timeMs !== b.timeMs) {
		return a.timeMs - b.timeMs;
	}
	if (a.timeMs !== null && b.timeMs === null) return -1;
	if (a.timeMs === null && b.timeMs !== null) return 1;
	return 0;
}

function compareStatusClearFirst(a: HighScoreEntry, b: HighScoreEntry): number {
	const aClear = a.status === 'finished' ? 1 : 0;
	const bClear = b.status === 'finished' ? 1 : 0;
	return bClear - aClear;
}

export function compareHighScores(
	a: HighScoreEntry,
	b: HighScoreEntry,
	sortBy: HighScoreSortKey = 'overall'
): number {
	if (sortBy === 'time') {
		const statusDiff = compareStatusClearFirst(a, b);
		if (statusDiff !== 0) return statusDiff;
		const timeDiff = compareTimeAsc(a, b);
		if (timeDiff !== 0) return timeDiff;
		if (b.stagesCleared !== a.stagesCleared) return b.stagesCleared - a.stagesCleared;
		const ratingDiff = getEntryRating(b) - getEntryRating(a);
		if (ratingDiff !== 0) return ratingDiff;
		return a.achievedAt - b.achievedAt;
	}

	if (sortBy === 'score') {
		if (b.score !== a.score) return b.score - a.score;
		const ratingDiff = getEntryRating(b) - getEntryRating(a);
		if (ratingDiff !== 0) return ratingDiff;
		const timeDiff = compareTimeAsc(a, b);
		if (timeDiff !== 0) return timeDiff;
		return a.achievedAt - b.achievedAt;
	}

	if (sortBy === 'stages') {
		if (b.stagesCleared !== a.stagesCleared) return b.stagesCleared - a.stagesCleared;
		const statusDiff = compareStatusClearFirst(a, b);
		if (statusDiff !== 0) return statusDiff;
		const timeDiff = compareTimeAsc(a, b);
		if (timeDiff !== 0) return timeDiff;
		if (b.score !== a.score) return b.score - a.score;
		return a.achievedAt - b.achievedAt;
	}

	// Default: 'overall' composite rating
	const ratingDiff = getEntryRating(b) - getEntryRating(a);
	if (ratingDiff !== 0) return ratingDiff;
	const statusDiff = compareStatusClearFirst(a, b);
	if (statusDiff !== 0) return statusDiff;
	if (b.stagesCleared !== a.stagesCleared) return b.stagesCleared - a.stagesCleared;
	const timeDiff = compareTimeAsc(a, b);
	if (timeDiff !== 0) return timeDiff;
	if (b.score !== a.score) return b.score - a.score;
	return a.achievedAt - b.achievedAt;
}
