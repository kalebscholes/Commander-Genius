export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'meme';
export type AchievementCategory = 'competition' | 'stage' | 'gameplay';

export type AchievementId =
	// Competition Match Awards (server-authoritative)
	| 'yorp_chow'
	| 'mars_sprinter'
	| 'galactic_champ'
	| 'helmet_hair'
	| 'last_keen'
	| 'soda_break'
	| 'beat_the_clock'
	// Stage & Gameplay Feats (practice + competition)
	| 'trigger_shy'
	| 'yorp_whisperer'
	| 'mars_sweep'
	| 'not_a_scratch'
	| 'blaster_happy'
	| 'sugar_rush'
	| 'high_roller'
	| 'pogo_express'
	| 'last_helmet'
	| 'boing_boing'
	| 'one_up_wonder'
	| 'ship_mechanic'
	| 'galaxy_hopper'
	| 'by_the_book'
	| 'iron_keen'
	| 'hardcore_hero'
	| 'deja_keen'
	| 'hall_of_famer';

export interface AchievementDef {
	id: AchievementId;
	name: string;
	description: string;
	tier: AchievementTier;
	category: AchievementCategory;
	accentHex: string;
	competitionOnly?: boolean;
	repeatable?: boolean;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
	// --- Competition Match Awards ---
	{
		id: 'yorp_chow',
		name: 'Yorp Chow',
		description: 'First racer in a 2+ player match to lose a life',
		tier: 'meme',
		category: 'competition',
		accentHex: '#FF5555',
		competitionOnly: true
	},
	{
		id: 'mars_sprinter',
		name: 'Mars Sprinter',
		description: 'First racer in a 2+ player match to clear a stage',
		tier: 'bronze',
		category: 'competition',
		accentHex: '#FFAA55',
		competitionOnly: true
	},
	{
		id: 'galactic_champ',
		name: 'Galactic Champion',
		description: 'Finish 1st place in a 2+ player competitive race',
		tier: 'gold',
		category: 'competition',
		accentHex: '#FFFF55',
		competitionOnly: true
	},
	{
		id: 'helmet_hair',
		name: 'By a Helmet Hair',
		description: 'Finish within 5 seconds of the winner in a 2+ player race',
		tier: 'silver',
		category: 'competition',
		accentHex: '#55FFFF',
		competitionOnly: true
	},
	{
		id: 'last_keen',
		name: 'Last Keen Standing',
		description: 'Be the sole finisher in a 2+ player race where every rival DNF’d',
		tier: 'gold',
		category: 'competition',
		accentHex: '#55FF55',
		competitionOnly: true
	},
	{
		id: 'soda_break',
		name: 'Soda Break',
		description: 'Pause for 45+ cumulative seconds during a live race',
		tier: 'meme',
		category: 'competition',
		accentHex: '#55FFFF',
		competitionOnly: true
	},
	{
		id: 'beat_the_clock',
		name: 'Beat the Clock',
		description: 'Clear a stage or finish with under 60s left on a Grace Warning',
		tier: 'gold',
		category: 'competition',
		accentHex: '#FFAA55',
		competitionOnly: true
	},

	// --- Stage Feats ---
	{
		id: 'trigger_shy',
		name: 'Trigger Shy',
		description: 'Clear 3 distinct stages in a row with 0 raygun shots fired',
		tier: 'gold',
		category: 'stage',
		accentHex: '#55FFFF'
	},
	{
		id: 'yorp_whisperer',
		name: 'Yorp Whisperer',
		description: 'Clear a stage with 6+ enemies while defeating 0 enemies and 0 deaths',
		tier: 'silver',
		category: 'stage',
		accentHex: '#55FF55'
	},
	{
		id: 'mars_sweep',
		name: 'Full Mars Sweep',
		description: 'Defeat 100% of enemies in a stage with 8+ enemies',
		tier: 'gold',
		category: 'stage',
		accentHex: '#FF5555'
	},
	{
		id: 'not_a_scratch',
		name: 'Not a Scratch',
		description: 'Clear 3 distinct stages in a row without losing a life',
		tier: 'silver',
		category: 'stage',
		accentHex: '#55FFFF'
	},
	{
		id: 'blaster_happy',
		name: 'Blaster Enthusiast',
		description: 'Fire 40+ raygun shots and defeat 5+ enemies in a cleared stage',
		tier: 'bronze',
		category: 'stage',
		accentHex: '#FF55FF'
	},
	{
		id: 'sugar_rush',
		name: 'Sugar Rush',
		description: 'Collect 25+ bonus items in a single cleared stage',
		tier: 'silver',
		category: 'stage',
		accentHex: '#FF55FF'
	},
	{
		id: 'high_roller',
		name: 'High Roller',
		description: 'Collect 15,000+ points in a single cleared stage',
		tier: 'silver',
		category: 'stage',
		accentHex: '#FFFF55'
	},
	{
		id: 'pogo_express',
		name: 'Pogo Express',
		description: 'Clear a stage (1+ enemy) in under 15 seconds without dying',
		tier: 'gold',
		category: 'stage',
		accentHex: '#FFAA55'
	},
	{
		id: 'last_helmet',
		name: 'Down to One Helmet',
		description: 'Clear a stage (3+ enemies) while on your very last life (0 spares)',
		tier: 'silver',
		category: 'stage',
		accentHex: '#FF5555'
	},

	// --- Gameplay Milestones ---
	{
		id: 'boing_boing',
		name: 'Boing! Boing!',
		description: 'Pick up the Pogo Stick in Episode 1',
		tier: 'bronze',
		category: 'gameplay',
		accentHex: '#55FF55',
		repeatable: false
	},
	{
		id: 'one_up_wonder',
		name: 'One-Up Wonder',
		description: 'Earn an extra life during gameplay',
		tier: 'bronze',
		category: 'gameplay',
		accentHex: '#FFFF55'
	},
	{
		id: 'ship_mechanic',
		name: 'Bean-with-Bacon Mechanic',
		description: 'Collect all 4 Megarocket ship parts in Episode 1',
		tier: 'gold',
		category: 'gameplay',
		accentHex: '#55FFFF'
	},
	{
		id: 'galaxy_hopper',
		name: 'Galaxy Hopper',
		description: 'Clear 8 unique stages in a single run or session',
		tier: 'silver',
		category: 'gameplay',
		accentHex: '#5555FF'
	},
	{
		id: 'by_the_book',
		name: 'By the Book',
		description: 'Complete all 16 stages in strict sequential order (Stage 01 → 16)',
		tier: 'gold',
		category: 'gameplay',
		accentHex: '#FFFF55'
	},
	{
		id: 'iron_keen',
		name: 'Iron Keen',
		description: 'Complete a full episode without losing a single life (no save loads)',
		tier: 'gold',
		category: 'gameplay',
		accentHex: '#55FFFF'
	},
	{
		id: 'hardcore_hero',
		name: 'Hardcore Hero',
		description: 'Complete a full episode on Hard difficulty or higher (no save loads)',
		tier: 'gold',
		category: 'gameplay',
		accentHex: '#FF5555'
	},
	{
		id: 'deja_keen',
		name: 'Déjà Keen',
		description: 'Clear a stage after loading a saved game state',
		tier: 'meme',
		category: 'gameplay',
		accentHex: '#FF55FF',
		repeatable: false
	},
	{
		id: 'hall_of_famer',
		name: 'Hall of Famer',
		description: 'Claim a Top 10 spot on the Global Leaderboard for any episode',
		tier: 'gold',
		category: 'gameplay',
		accentHex: '#FFFF55'
	}
] as const;

export const ACHIEVEMENT_MAP: Record<string, AchievementDef> = Object.fromEntries(
	ACHIEVEMENTS.map((a) => [a.id, a])
);

export const VALID_ACHIEVEMENT_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));

export function getAchievementDef(id: string): AchievementDef | undefined {
	return ACHIEVEMENT_MAP[id];
}

export interface AchievementTargets {
	items?: number;
	points?: number;
	shots?: number;
	kills?: number;
	streakStages?: number;
	uniqueStages?: number;
	maxSplitMs?: number;
	extraLives?: number;
	minDifficulty?: number;
	pauseSec?: number;
	graceRemainingSec?: number;
	maxGlobalRank?: number;
}

const DIFFICULTY_LABELS: Record<number, string> = {
	1: 'Easy',
	2: 'Normal',
	3: 'Hard',
	4: 'Expert',
	5: 'Ninja',
	6: 'Elite'
};

const POGO_EXPRESS_TIERS_SEC = [15, 12, 10, 8, 6, 5] as const;
const BEAT_THE_CLOCK_TIERS_SEC = [60, 45, 30, 20, 15, 10] as const;
const HALL_OF_FAMER_RANK_TIERS = [10, 5, 3, 1] as const;

export function getAchievementTargets(id: AchievementId, rank: number): AchievementTargets {
	const r = Math.max(1, Math.floor(rank));
	switch (id) {
		case 'sugar_rush':
			return { items: 25 * r };
		case 'high_roller':
			return { points: 15_000 * r };
		case 'blaster_happy':
			return { shots: 40 * r, kills: 5 * r };
		case 'trigger_shy':
		case 'not_a_scratch':
			return { streakStages: Math.min(16, 3 * r) };
		case 'yorp_whisperer':
		case 'mars_sweep':
		case 'last_helmet':
			return { streakStages: Math.min(16, r) };
		case 'pogo_express':
			return { maxSplitMs: POGO_EXPRESS_TIERS_SEC[Math.min(r - 1, POGO_EXPRESS_TIERS_SEC.length - 1)] * 1000 };
		case 'one_up_wonder':
			return { extraLives: r };
		case 'galaxy_hopper': {
			const uniqueStages = Math.min(16, 8 + 4 * (r - 1));
			const minDifficulty = r >= 4 ? Math.min(6, r - 1) : 1;
			return { uniqueStages, minDifficulty };
		}
		case 'ship_mechanic':
		case 'by_the_book':
		case 'iron_keen':
			return { minDifficulty: r >= 2 ? Math.min(6, r + 1) : 1 };
		case 'hardcore_hero':
			return { minDifficulty: Math.min(6, r + 2) };
		case 'soda_break':
			return { pauseSec: 45 * r };
		case 'beat_the_clock':
			return {
				graceRemainingSec:
					BEAT_THE_CLOCK_TIERS_SEC[Math.min(r - 1, BEAT_THE_CLOCK_TIERS_SEC.length - 1)]
			};
		case 'hall_of_famer':
			return {
				maxGlobalRank:
					HALL_OF_FAMER_RANK_TIERS[Math.min(r - 1, HALL_OF_FAMER_RANK_TIERS.length - 1)]
			};
		default:
			return {};
	}
}

export function getAchievementRequirementText(
	id: AchievementId | string,
	currentCount: number
): { nextRank: number; description: string; isEscalated: boolean; maxed: boolean } {
	const def = getAchievementDef(id);
	if (!def) {
		return { nextRank: 1, description: '', isEscalated: false, maxed: false };
	}
	if (def.repeatable === false && currentCount >= 1) {
		return { nextRank: 1, description: def.description, isEscalated: false, maxed: true };
	}
	const nextRank = Math.max(1, Math.floor(currentCount) + 1);
	if (nextRank === 1) {
		return { nextRank: 1, description: def.description, isEscalated: false, maxed: false };
	}

	const t = getAchievementTargets(def.id, nextRank);
	const diffName = t.minDifficulty ? DIFFICULTY_LABELS[t.minDifficulty] ?? 'Hard' : '';
	const diffSuffix = t.minDifficulty && t.minDifficulty >= 2 ? ` on ${diffName}+ difficulty` : '';

	switch (def.id) {
		case 'sugar_rush':
			return {
				nextRank,
				description: `Collect ${t.items}+ bonus items in a single cleared stage`,
				isEscalated: true,
				maxed: false
			};
		case 'high_roller':
			return {
				nextRank,
				description: `Collect ${(t.points ?? 15000).toLocaleString('en-US')}+ points in a single cleared stage`,
				isEscalated: true,
				maxed: false
			};
		case 'blaster_happy':
			return {
				nextRank,
				description: `Fire ${t.shots}+ raygun shots and defeat ${t.kills}+ enemies in a cleared stage`,
				isEscalated: true,
				maxed: false
			};
		case 'trigger_shy':
			return {
				nextRank,
				description: `Clear ${t.streakStages} distinct stages in a row with 0 raygun shots fired`,
				isEscalated: true,
				maxed: false
			};
		case 'not_a_scratch':
			return {
				nextRank,
				description: `Clear ${t.streakStages} distinct stages in a row without losing a life`,
				isEscalated: true,
				maxed: false
			};
		case 'yorp_whisperer':
			return {
				nextRank,
				description: `Clear ${t.streakStages} distinct stages in a row (6+ enemies) with 0 kills & 0 deaths`,
				isEscalated: true,
				maxed: false
			};
		case 'mars_sweep':
			return {
				nextRank,
				description: `Defeat 100% of enemies (8+ enemies) in ${t.streakStages} distinct stages in one run`,
				isEscalated: true,
				maxed: false
			};
		case 'pogo_express':
			return {
				nextRank,
				description: `Clear a stage (1+ enemy) in under ${Math.round((t.maxSplitMs ?? 15000) / 1000)} seconds without dying`,
				isEscalated: true,
				maxed: false
			};
		case 'last_helmet':
			return {
				nextRank,
				description: `Clear ${t.streakStages} distinct stages (3+ enemies) while on your last life in one run`,
				isEscalated: true,
				maxed: false
			};
		case 'one_up_wonder':
			return {
				nextRank,
				description: `Earn ${t.extraLives} extra lives in a single run`,
				isEscalated: true,
				maxed: false
			};
		case 'galaxy_hopper':
			return {
				nextRank,
				description: `Clear ${t.uniqueStages} unique stages in a single run${diffSuffix}`,
				isEscalated: true,
				maxed: false
			};
		case 'ship_mechanic':
			return {
				nextRank,
				description: `Collect all 4 Megarocket ship parts in Episode 1${diffSuffix}`,
				isEscalated: true,
				maxed: false
			};
		case 'by_the_book':
			return {
				nextRank,
				description: `Complete all 16 stages in strict sequential order${diffSuffix}`,
				isEscalated: true,
				maxed: false
			};
		case 'iron_keen':
			return {
				nextRank,
				description: `Complete a full episode without losing a life${diffSuffix} (no save loads)`,
				isEscalated: true,
				maxed: false
			};
		case 'hardcore_hero':
			return {
				nextRank,
				description: `Complete a full episode on ${diffName}+ difficulty (no save loads)`,
				isEscalated: true,
				maxed: false
			};
		case 'soda_break':
			return {
				nextRank,
				description: `Pause for ${t.pauseSec}+ cumulative seconds during a live race`,
				isEscalated: true,
				maxed: false
			};
		case 'beat_the_clock':
			return {
				nextRank,
				description: `Clear a stage or finish with under ${t.graceRemainingSec}s left on a Grace Warning`,
				isEscalated: true,
				maxed: false
			};
		case 'hall_of_famer': {
			const targetRank = t.maxGlobalRank ?? 10;
			return {
				nextRank,
				description:
					targetRank === 1
						? 'Claim the #1 spot on the Global Leaderboard for any episode'
						: `Claim a Top ${targetRank} spot on the Global Leaderboard for any episode`,
				isEscalated: true,
				maxed: false
			};
		}
		default:
			return { nextRank, description: def.description, isEscalated: false, maxed: false };
	}
}
