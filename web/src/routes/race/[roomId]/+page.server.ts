import type { PageServerLoad } from './$types';
import type { GameDifficulty, RaceMode, VorticonEpisode } from '#lib/net/protocol';
import { DIFFICULTY_META, EPISODE_META, formatLevelName } from '#lib/theme/ega';

interface RoomApiSummary {
	exists: boolean;
	roomId: string;
	episode?: VorticonEpisode;
	difficulty?: GameDifficulty;
	raceMode?: RaceMode;
	startLevel?: number;
	status?: string;
	playerCount?: number;
}

function parseEpisodeParam(raw: string | null): VorticonEpisode | null {
	if (!raw) return null;
	const n = Number(raw);
	return n === 1 || n === 2 || n === 3 ? n : null;
}

function parseLevelParam(raw: string | null): number | null {
	if (raw === null || raw === '') return null;
	const n = Number(raw);
	if (!Number.isInteger(n) || n < 0 || n > 16) return null;
	return n;
}

function resolveRaceServerHttpUrl(requestHostname: string): string {
	const procEnv = (
		globalThis as { process?: { env?: Record<string, string | undefined> } }
	).process?.env;
	const envHttp = procEnv?.RACE_SERVER_HTTP_URL?.trim();
	if (envHttp) return envHttp.replace(/\/+$/, '');

	const viteWs = import.meta.env.VITE_WS_URL?.trim();
	if (viteWs) {
		const httpUrl = viteWs.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:');
		return httpUrl.replace(/\/+$/, '');
	}

	return `http://${requestHostname}:1999`;
}

export const load: PageServerLoad = async ({ params, url, fetch }) => {
	const roomId = (params.roomId ?? 'KEEN01').toUpperCase();
	const queryEp = parseEpisodeParam(url.searchParams.get('ep'));
	const queryLvl = parseLevelParam(url.searchParams.get('lvl'));

	let episode: VorticonEpisode = queryEp ?? 1;
	let startLevel: number = queryLvl ?? 0;
	let difficulty: GameDifficulty = 2;
	let raceMode: RaceMode = 'full_episode';
	let playerCount = 0;

	try {
		const apiBase = resolveRaceServerHttpUrl(url.hostname);
		const res = await fetch(`${apiBase}/api/rooms/${encodeURIComponent(roomId)}`, {
			signal: AbortSignal.timeout(350)
		});
		if (res.ok) {
			const data = (await res.json()) as RoomApiSummary;
			if (data.exists) {
				if (data.episode === 1 || data.episode === 2 || data.episode === 3) {
					episode = data.episode;
				}
				if (typeof data.startLevel === 'number' && data.startLevel >= 0 && data.startLevel <= 16) {
					startLevel = data.startLevel;
				}
				if (typeof data.difficulty === 'number' && data.difficulty >= 1 && data.difficulty <= 6) {
					difficulty = data.difficulty;
				}
				if (data.raceMode === 'full_episode' || data.raceMode === 'level_by_level') {
					raceMode = data.raceMode;
				}
				if (typeof data.playerCount === 'number') {
					playerCount = data.playerCount;
				}
			}
		}
	} catch {
		// Fall back to query params / defaults when room server is unreachable
	}

	const epMeta = EPISODE_META[episode];
	const levelLabel = formatLevelName(episode, startLevel);
	const diffLabel = DIFFICULTY_META[difficulty].label;
	const modeLabel = raceMode === 'level_by_level' ? 'Level-by-Level' : 'Full Episode';

	const title = `KEEN RACE [${roomId}] — ${epMeta.code}: ${epMeta.title} · ${levelLabel}`;
	const description =
		`Join Commander Genius Ghost Race room ${roomId} · ` +
		`${epMeta.code} (${epMeta.title}) · ${levelLabel} · ${diffLabel} · ${modeLabel}` +
		(playerCount > 0 ? ` · ${playerCount} racer${playerCount === 1 ? '' : 's'} in room` : '');

	return {
		roomId,
		episode,
		startLevel,
		og: {
			title,
			description,
			image: `${url.origin}/og-ep${episode}.png`,
			imageAlt: `Commander Genius Ghost Race — ${epMeta.code}: ${epMeta.title}`,
			url: url.href
		}
	};
};
