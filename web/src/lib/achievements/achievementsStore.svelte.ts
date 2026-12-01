import type { AchievementAward } from '../net/protocol';
import {
	ACHIEVEMENTS,
	VALID_ACHIEVEMENT_IDS,
	getAchievementDef,
	type AchievementId
} from './catalog';

const STORAGE_KEY = 'cg_achievements_v1';

export interface StoredAchievementRecord {
	unlockedAt: number;
	lastUnlockedAt: number;
	count: number;
	mode: 'practice' | 'race';
}

export interface UnlockResult {
	isFirstEver: boolean;
	sessionCount: number;
	lifetimeCount: number;
}

class AchievementsStore {
	records = $state<Record<string, StoredAchievementRecord>>({});
	sessionAwards = $state<AchievementAward[]>([]);
	private loaded = false;

	readonly totalCount = ACHIEVEMENTS.length;
	readonly unlockedCount = $derived(
		Object.keys(this.records).filter((id) => VALID_ACHIEVEMENT_IDS.has(id)).length
	);
	readonly totalMedalsEarned = $derived(
		Object.entries(this.records).reduce(
			(sum, [id, rec]) => (VALID_ACHIEVEMENT_IDS.has(id) ? sum + Math.max(1, rec.count) : sum),
			0
		)
	);

	constructor() {
		this.load();
	}

	load() {
		if (this.loaded || typeof window === 'undefined') return;
		this.loaded = true;
		try {
			const raw = window.localStorage.getItem(STORAGE_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw) as Record<string, Partial<StoredAchievementRecord>>;
			if (!parsed || typeof parsed !== 'object') return;
			const clean: Record<string, StoredAchievementRecord> = {};
			for (const [id, entry] of Object.entries(parsed)) {
				if (!VALID_ACHIEVEMENT_IDS.has(id) || !entry || typeof entry !== 'object') continue;
				const unlockedAt =
					typeof entry.unlockedAt === 'number' && Number.isFinite(entry.unlockedAt)
						? entry.unlockedAt
						: Date.now();
				clean[id] = {
					unlockedAt,
					lastUnlockedAt:
						typeof entry.lastUnlockedAt === 'number' && Number.isFinite(entry.lastUnlockedAt)
							? entry.lastUnlockedAt
							: unlockedAt,
					count:
						typeof entry.count === 'number' && Number.isFinite(entry.count) && entry.count >= 1
							? Math.min(999, Math.floor(entry.count))
							: 1,
					mode: entry.mode === 'race' ? 'race' : 'practice'
				};
			}
			this.records = clean;
		} catch {
			// Ignore malformed storage
		}
	}

	private persist() {
		if (typeof window === 'undefined') return;
		try {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.records));
		} catch {
			// Ignore storage quota errors
		}
	}

	isUnlocked(id: string): boolean {
		return Boolean(this.records[id]);
	}

	getCount(id: string): number {
		return this.records[id]?.count ?? 0;
	}

	getNextRank(id: AchievementId | string): number {
		return this.getCount(id) + 1;
	}

	getRecord(id: string): StoredAchievementRecord | null {
		return this.records[id] ?? null;
	}

	resetSession() {
		this.sessionAwards = [];
	}

	unlock(id: AchievementId | string, mode: 'practice' | 'race'): UnlockResult {
		if (!VALID_ACHIEVEMENT_IDS.has(id)) {
			return { isFirstEver: false, sessionCount: 0, lifetimeCount: 0 };
		}
		this.load();

		const def = getAchievementDef(id);
		const now = Date.now();
		const existing = this.records[id];
		if (def?.repeatable === false && existing) {
			return {
				isFirstEver: false,
				sessionCount: 0,
				lifetimeCount: existing.count
			};
		}
		const isFirstEver = !existing;
		const lifetimeCount = Math.min(999, (existing?.count ?? 0) + 1);

		this.records = {
			...this.records,
			[id]: {
				unlockedAt: existing?.unlockedAt ?? now,
				lastUnlockedAt: now,
				count: lifetimeCount,
				mode
			}
		};
		this.persist();

		// Update repeatable session awards
		const idx = this.sessionAwards.findIndex((a) => a.id === id);
		let sessionCount = 1;
		if (idx >= 0) {
			sessionCount = Math.min(99, this.sessionAwards[idx].count + 1);
			this.sessionAwards = this.sessionAwards.map((a, i) =>
				i === idx ? { ...a, count: sessionCount } : a
			);
		} else {
			this.sessionAwards = [...this.sessionAwards, { id, count: 1 }];
		}

		return { isFirstEver, sessionCount, lifetimeCount };
	}

	clearAllLocal() {
		this.records = {};
		this.sessionAwards = [];
		this.persist();
	}
}

export const achievementsStore = new AchievementsStore();
