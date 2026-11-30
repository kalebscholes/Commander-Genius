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
	| 'boing_boing'
	| 'one_up_wonder'
	| 'last_helmet'
	| 'ship_mechanic'
	| 'galaxy_hopper'
	| 'by_the_book';

export interface AchievementDef {
	id: AchievementId;
	name: string;
	description: string;
	tier: AchievementTier;
	category: AchievementCategory;
	accentHex: string;
	competitionOnly?: boolean;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
	// --- Competition Match Awards ---
	{
		id: 'yorp_chow',
		name: 'Yorp Chow',
		description: 'First racer in a match to lose a life',
		tier: 'meme',
		category: 'competition',
		accentHex: '#FF5555',
		competitionOnly: true
	},
	{
		id: 'mars_sprinter',
		name: 'Mars Sprinter',
		description: 'First racer in a match to clear a stage',
		tier: 'gold',
		category: 'competition',
		accentHex: '#FFFF55',
		competitionOnly: true
	},
	{
		id: 'galactic_champ',
		name: 'Galactic Champion',
		description: 'Finish 1st place in a competitive race',
		tier: 'gold',
		category: 'competition',
		accentHex: '#FFFF55',
		competitionOnly: true
	},
	{
		id: 'helmet_hair',
		name: 'By a Helmet Hair',
		description: 'Finish within 10 seconds of the race winner',
		tier: 'silver',
		category: 'competition',
		accentHex: '#55FFFF',
		competitionOnly: true
	},
	{
		id: 'last_keen',
		name: 'Last Keen Standing',
		description: 'Finish a race where at least one rival DNF’d',
		tier: 'gold',
		category: 'competition',
		accentHex: '#55FF55',
		competitionOnly: true
	},
	{
		id: 'soda_break',
		name: 'Soda Break',
		description: 'Pause for 15+ total seconds during a live race',
		tier: 'meme',
		category: 'competition',
		accentHex: '#55FFFF',
		competitionOnly: true
	},
	{
		id: 'beat_the_clock',
		name: 'Beat the Clock',
		description: 'Clear a stage or finish while a Grace Warning is ticking',
		tier: 'gold',
		category: 'competition',
		accentHex: '#FFAA55',
		competitionOnly: true
	},

	// --- Stage Feats ---
	{
		id: 'trigger_shy',
		name: 'Trigger Shy',
		description: 'Clear 3 stages in a row with 0 raygun shots fired',
		tier: 'gold',
		category: 'stage',
		accentHex: '#55FFFF'
	},
	{
		id: 'yorp_whisperer',
		name: 'Yorp Whisperer',
		description: 'Clear a stage with enemies while defeating 0 enemies',
		tier: 'silver',
		category: 'stage',
		accentHex: '#55FF55'
	},
	{
		id: 'mars_sweep',
		name: 'Full Mars Sweep',
		description: 'Defeat 100% of enemies in a stage (3+ enemies)',
		tier: 'gold',
		category: 'stage',
		accentHex: '#FF5555'
	},
	{
		id: 'not_a_scratch',
		name: 'Not a Scratch',
		description: 'Clear a stage without losing a life (1+ kill or 1,000+ pts)',
		tier: 'silver',
		category: 'stage',
		accentHex: '#55FFFF'
	},
	{
		id: 'blaster_happy',
		name: 'Blaster Enthusiast',
		description: 'Fire 25+ raygun shots in a single cleared stage',
		tier: 'bronze',
		category: 'stage',
		accentHex: '#FF55FF'
	},
	{
		id: 'sugar_rush',
		name: 'Sugar Rush',
		description: 'Collect 15+ bonus items in a single cleared stage',
		tier: 'bronze',
		category: 'stage',
		accentHex: '#FF55FF'
	},
	{
		id: 'high_roller',
		name: 'High Roller',
		description: 'Collect 5,000+ points in a single cleared stage',
		tier: 'silver',
		category: 'stage',
		accentHex: '#FFFF55'
	},
	{
		id: 'pogo_express',
		name: 'Pogo Express',
		description: 'Clear any stage in under 30 seconds',
		tier: 'gold',
		category: 'stage',
		accentHex: '#FFAA55'
	},
	{
		id: 'last_helmet',
		name: 'Down to One Helmet',
		description: 'Clear a stage while on your very last life (0 spares)',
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
		accentHex: '#55FF55'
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
		description: 'Clear 5 stages in a single session or run',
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
	}
] as const;

export const ACHIEVEMENT_MAP: Record<string, AchievementDef> = Object.fromEntries(
	ACHIEVEMENTS.map((a) => [a.id, a])
);

export const VALID_ACHIEVEMENT_IDS = new Set<string>(ACHIEVEMENTS.map((a) => a.id));

export function getAchievementDef(id: string): AchievementDef | undefined {
	return ACHIEVEMENT_MAP[id];
}
