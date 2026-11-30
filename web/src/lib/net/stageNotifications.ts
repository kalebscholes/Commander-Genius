import type { PlayerSnapshot, RaceMode } from './protocol';
import { rgbToHex } from '../theme/ega';

export interface PeerStageNotification {
	id: number;
	playerId: number;
	playerName: string;
	colorHex: string;
	kind:
		| 'stage'
		| 'episode'
		| 'dropout'
		| 'gameover'
		| 'grace_timeout'
		| 'left'
		| 'joined'
		| 'achievement';
	levelId: number; // 1..16 for stage clears, 0 for episode finish or drop-out/gameover/timeout/leave/joined/achievement
	splitTimeMs: number | null;
	scoreDelta: number | null;
	achievementId?: string;
	achievementCount?: number;
	createdAt: number;
	exiting: boolean;
}

export type NewPeerStageNotification = Omit<
	PeerStageNotification,
	'id' | 'createdAt' | 'exiting'
>;

export function createAchievementNotification(
	playerId: number,
	playerName: string,
	colorHex: string,
	achievementId: string,
	achievementCount = 1
): NewPeerStageNotification {
	return {
		playerId,
		playerName,
		colorHex,
		kind: 'achievement',
		levelId: 0,
		splitTimeMs: null,
		scoreDelta: null,
		achievementId,
		achievementCount
	};
}

export function createPeerDropOutNotification(
	player: PlayerSnapshot,
	reason: 'dropout' | 'gameover' | 'grace_timeout' | 'left',
	isSelf = false
): NewPeerStageNotification {
	return {
		playerId: player.playerId,
		playerName: isSelf ? 'YOU' : player.name,
		colorHex: rgbToHex(player.color),
		kind: reason,
		levelId: 0,
		splitTimeMs: null,
		scoreDelta: null
	};
}

export function createPeerJoinedNotification(
	player: PlayerSnapshot
): NewPeerStageNotification {
	return {
		playerId: player.playerId,
		playerName: player.name,
		colorHex: rgbToHex(player.color),
		kind: 'joined',
		levelId: 0,
		splitTimeMs: null,
		scoreDelta: null
	};
}

function getCompletedStageSet(player: PlayerSnapshot): Set<number> {
	const stages = new Set<number>();
	for (const lvlKey of Object.keys(player.levelSplits)) {
		const lvl = Number(lvlKey);
		if (Number.isInteger(lvl) && lvl >= 1 && lvl <= 16) {
			stages.add(lvl);
		}
	}
	for (let lvl = 1; lvl <= 16; lvl++) {
		if ((player.completedMask & (1 << lvl)) !== 0) {
			stages.add(lvl);
		}
	}
	return stages;
}

export function detectPeerStageClears(
	prev: PlayerSnapshot | undefined,
	next: PlayerSnapshot,
	selfId: number,
	raceMode: RaceMode
): NewPeerStageNotification[] {
	if (!prev || next.playerId === selfId) {
		return [];
	}

	const prevStages = getCompletedStageSet(prev);
	const nextStages = getCompletedStageSet(next);
	const colorHex = rgbToHex(next.color);
	const events: NewPeerStageNotification[] = [];

	// Detect newly completed stages (ignore resets where count shrinks)
	if (nextStages.size >= prevStages.size) {
		const newlyCleared: number[] = [];
		for (const lvl of nextStages) {
			if (!prevStages.has(lvl)) {
				newlyCleared.push(lvl);
			}
		}
		newlyCleared.sort((a, b) => a - b);

		for (const lvl of newlyCleared) {
			const split = next.levelSplits[lvl];
			const splitTimeMs =
				split !== undefined ? (split.durationMs ?? split.timeMs) : null;
			const scoreDelta =
				split !== undefined && split.scoreDelta !== undefined ? split.scoreDelta : null;
			events.push({
				playerId: next.playerId,
				playerName: next.name,
				colorHex,
				kind: 'stage',
				levelId: lvl,
				splitTimeMs,
				scoreDelta
			});
		}
	}

	// Detect full-episode finish
	const prevEpisodeDone = prev.finishedMs !== null || (prev.itemsMask & (1 << 4)) !== 0;
	const nextEpisodeDone = next.finishedMs !== null || (next.itemsMask & (1 << 4)) !== 0;
	if (raceMode === 'full_episode' && !prevEpisodeDone && nextEpisodeDone) {
		events.push({
			playerId: next.playerId,
			playerName: next.name,
			colorHex,
			kind: 'episode',
			levelId: 0,
			splitTimeMs: next.finishedMs,
			scoreDelta: null
		});
	}

	return events;
}
