<script lang="ts">
	import type { GameDifficulty, RaceMode, VorticonEpisode } from '../net/protocol';
	import { highScoresStore } from '../scores/highScores.svelte';
	import {
		compareHighScores,
		formatRatingBreakdownTooltip,
		getEntryRating,
		type HighScoreSortKey
	} from '../scores/ranking';
	import { DIFFICULTY_LEVELS, DIFFICULTY_META, EPISODE_META, formatRaceClock } from '../theme/ega';
	import { pwaStore } from '../pwa/pwaStore.svelte';
	import MedalIcon from './MedalIcon.svelte';

	export interface HighScoresHighlightBanner {
		playerName: string;
		globalRank: number | null;
		localRank: number | null;
		isGlobalTop10: boolean;
		unlockedHallOfFamer: boolean;
	}

	interface Props {
		open: boolean;
		onClose: () => void;
		initialEpisode?: VorticonEpisode;
		initialSourceTab?: 'server' | 'local';
		highlightEntryId?: string | null;
		highlightBanner?: HighScoresHighlightBanner | null;
	}

	let {
		open,
		onClose,
		initialEpisode = 1,
		initialSourceTab,
		highlightEntryId = null,
		highlightBanner = null
	}: Props = $props();

	let sourceTab = $state<'server' | 'local'>('server');
	let activeEpisode = $state<VorticonEpisode>(1);
	let sortBy = $state<HighScoreSortKey>('overall');
	let modeFilter = $state<'all' | RaceMode>('all');
	let difficultyFilter = $state<'all' | GameDifficulty>('all');
	let confirmClear = $state(false);

	$effect(() => {
		if (!open) {
			confirmClear = false;
			return;
		}
		activeEpisode = initialEpisode;
		if (highlightEntryId) {
			sortBy = 'overall';
			modeFilter = 'all';
			difficultyFilter = 'all';
		}
		highScoresStore.init();
		if (initialSourceTab) {
			sourceTab = initialSourceTab;
		} else if (!pwaStore.isOnline) {
			sourceTab = 'local';
		}
		if (pwaStore.isOnline) {
			void highScoresStore.refreshServerScores();
		}
	});

	const activeEntries = $derived(
		sourceTab === 'server'
			? highScoresStore.serverScores[activeEpisode]
			: highScoresStore.localScores[activeEpisode]
	);

	// Canonical Global Top 10 entry IDs (by Overall Rating on this episode's global board)
	const canonicalGlobalTop10Ids = $derived(
		new Set(highScoresStore.serverScores[activeEpisode].slice(0, 10).map((e) => e.id))
	);

	const showGlobalTop10Zone = $derived(
		sourceTab === 'server' &&
			sortBy === 'overall' &&
			modeFilter === 'all' &&
			difficultyFilter === 'all'
	);

	const displayedEntries = $derived.by(() => {
		let filtered = activeEntries;
		if (modeFilter !== 'all') {
			filtered = filtered.filter((e) => e.raceMode === modeFilter);
		}
		if (difficultyFilter !== 'all') {
			filtered = filtered.filter((e) => e.difficulty === difficultyFilter);
		}
		return [...filtered].sort((a, b) => compareHighScores(a, b, sortBy));
	});

	function formatDate(ts: number): string {
		try {
			const d = new Date(ts);
			const y = String(d.getFullYear()).slice(-2);
			const m = String(d.getMonth() + 1).padStart(2, '0');
			const day = String(d.getDate()).padStart(2, '0');
			return `${y}-${m}-${day}`;
		} catch {
			return '--';
		}
	}

	function handleClearLocal() {
		if (!confirmClear) {
			confirmClear = true;
			return;
		}
		highScoresStore.clearLocalScores(activeEpisode);
		confirmClear = false;
	}

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			e.preventDefault();
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="hs-backdrop"
		role="dialog"
		aria-modal="true"
		aria-label="Hall of Fame Arcade Leaderboard"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) onClose();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') onClose();
		}}
	>
		<div class="dos-window hs-modal">
			<div class="dos-titlebar">
				<span>★ HALL OF FAME — ARCADE LEADERBOARD ★</span>
				<button type="button" class="dos-btn dos-btn--sm" onclick={onClose}>
					[ CLOSE ]
				</button>
			</div>

			<div class="dos-body hs-body">
				{#if highlightBanner}
					<div
						class="hs-submitted-banner"
						class:hs-submitted-banner--top10={highlightBanner.isGlobalTop10}
					>
						<div class="hs-submitted-text">
							<strong class="ega-text-yellow">
								{#if highlightBanner.isGlobalTop10 && highlightBanner.globalRank !== null}
									★ GLOBAL TOP 10! [{highlightBanner.playerName}] CLAIMED RANK #{highlightBanner.globalRank}! ★
								{:else if highlightBanner.globalRank !== null}
									★ RECORDED! [{highlightBanner.playerName}] PLACED #{highlightBanner.globalRank} ON GLOBAL!
								{:else if highlightBanner.localRank !== null}
									★ SAVED! [{highlightBanner.playerName}] PLACED #{highlightBanner.localRank} IN MY BESTS!
								{:else}
									★ SCORE RECORDED FOR [{highlightBanner.playerName}]!
								{/if}
							</strong>
							{#if highlightBanner.unlockedHallOfFamer}
								<span class="hs-medal-unlocked">
									<MedalIcon id="hall_of_famer" size={18} showTooltip={false} />
									<span>HALL OF FAMER GOLD MEDAL UNLOCKED!</span>
								</span>
							{/if}
						</div>
					</div>
				{/if}

				<!-- Source Tabs + Actions -->
				<div class="hs-toolbar">
					<div class="tab-group">
						<button
							type="button"
							class="dos-btn"
							class:dos-btn--active={sourceTab === 'server'}
							onclick={() => {
								sourceTab = 'server';
								confirmClear = false;
							}}
						>
							[ GLOBAL ]
						</button>
						<button
							type="button"
							class="dos-btn"
							class:dos-btn--active={sourceTab === 'local'}
							onclick={() => {
								sourceTab = 'local';
								confirmClear = false;
							}}
						>
							[ MY BESTS ]
						</button>
					</div>

					<div class="action-group">
						{#if sourceTab === 'server'}
							<button
								type="button"
								class="dos-btn dos-btn--sm"
								disabled={highScoresStore.loadingServer}
								onclick={() => void highScoresStore.refreshServerScores()}
							>
								{highScoresStore.loadingServer ? '[ SYNCING... ]' : '[ REFRESH ]'}
							</button>
						{:else}
							<button
								type="button"
								class="dos-btn dos-btn--sm"
								class:dos-btn--danger={confirmClear}
								disabled={activeEntries.length === 0}
								onclick={handleClearLocal}
							>
								{confirmClear ? `[ CONFIRM CLEAR EP${activeEpisode}? ]` : '[ CLEAR LOCAL ]'}
							</button>
						{/if}
					</div>
				</div>

				<!-- Episode Tabs -->
				<div class="ep-tabs">
					{#each [1, 2, 3] as ep (ep)}
						{@const epNum = ep as VorticonEpisode}
						<button
							type="button"
							class="dos-btn ep-tab"
							class:dos-btn--active={activeEpisode === epNum}
							onclick={() => {
								activeEpisode = epNum;
								confirmClear = false;
							}}
						>
							{EPISODE_META[epNum].code}: {EPISODE_META[epNum].title}
						</button>
					{/each}
				</div>

				<!-- Sort View, Mode & Difficulty Filter Bars -->
				<div class="hs-filters">
					<div class="filter-group">
						<span class="filter-label">SORT:</span>
						<button
							type="button"
							class="dos-btn filter-btn"
							class:dos-btn--active={sortBy === 'overall'}
							onclick={() => (sortBy = 'overall')}
						>
							[ OVERALL ]
						</button>
						<button
							type="button"
							class="dos-btn filter-btn"
							class:dos-btn--active={sortBy === 'time'}
							onclick={() => (sortBy = 'time')}
						>
							[ FASTEST ]
						</button>
						<button
							type="button"
							class="dos-btn filter-btn"
							class:dos-btn--active={sortBy === 'score'}
							onclick={() => (sortBy = 'score')}
						>
							[ POINTS ]
						</button>
						<button
							type="button"
							class="dos-btn filter-btn"
							class:dos-btn--active={sortBy === 'stages'}
							onclick={() => (sortBy = 'stages')}
						>
							[ STAGES ]
						</button>
					</div>

					<div class="filter-group">
						<span class="filter-label">MODE:</span>
						<button
							type="button"
							class="dos-btn filter-btn"
							class:dos-btn--active={modeFilter === 'all'}
							onclick={() => (modeFilter = 'all')}
						>
							[ ALL ]
						</button>
						<button
							type="button"
							class="dos-btn filter-btn"
							class:dos-btn--active={modeFilter === 'full_episode'}
							onclick={() => (modeFilter = 'full_episode')}
						>
							[ FULL ]
						</button>
						<button
							type="button"
							class="dos-btn filter-btn"
							class:dos-btn--active={modeFilter === 'level_by_level'}
							onclick={() => (modeFilter = 'level_by_level')}
						>
							[ LVL ]
						</button>
					</div>

					<div class="filter-group filter-group--diff">
						<span class="filter-label">DIFF:</span>
						<button
							type="button"
							class="dos-btn filter-btn"
							class:dos-btn--active={difficultyFilter === 'all'}
							onclick={() => (difficultyFilter = 'all')}
						>
							[ ALL ]
						</button>
						{#each DIFFICULTY_LEVELS as diff (diff)}
							{@const meta = DIFFICULTY_META[diff]}
							<button
								type="button"
								class="dos-btn filter-btn"
								class:dos-btn--active={difficultyFilter === diff}
								style={difficultyFilter === diff ? undefined : `color: ${meta.color};`}
								onclick={() => (difficultyFilter = diff)}
							>
								[ {meta.short} ]
							</button>
						{/each}
					</div>
				</div>

				{#if sourceTab === 'server' && !pwaStore.isOnline}
					<div class="hs-error">
						&gt; YOU ARE OFFLINE — GLOBAL LEADERBOARD REQUIRES AN INTERNET CONNECTION. VIEW YOUR
						LOCAL BESTS IN [ MY BESTS ].
					</div>
				{:else if sourceTab === 'server' && highScoresStore.serverError}
					<div class="hs-error">
						&gt; GLOBAL LEADERBOARD OFFLINE ({highScoresStore.serverError}) — SWITCH TO MY BESTS OR
						RETRY
					</div>
				{/if}

				<!-- Ranked Arcade Table -->
				<div class="hs-table-wrap">
					{#if displayedEntries.length === 0}
						<div class="hs-empty">
							{#if sourceTab === 'server' && highScoresStore.loadingServer}
								LOADING GLOBAL LEADERBOARD...
							{:else if activeEntries.length > 0 && (modeFilter !== 'all' || difficultyFilter !== 'all')}
								NO RUNS MATCH THE SELECTED FILTERS FOR {EPISODE_META[activeEpisode].code}.
							{:else}
								NO SCORES RECORDED FOR {EPISODE_META[activeEpisode].code} YET. COMPLETE A RUN AND
								ENTER YOUR INITIALS TO CLAIM #1!
							{/if}
						</div>
					{:else}
						<table class="hs-table">
							<thead>
								<tr>
									<th>RANK</th>
									<th>TAG</th>
									<th class="num" class:sort-active={sortBy === 'overall'}>RATING</th>
									<th class="num" class:sort-active={sortBy === 'score'}>SCORE</th>
									<th class="num" class:sort-active={sortBy === 'time'}>TIME</th>
									<th>DIFF</th>
									<th class="num" class:sort-active={sortBy === 'stages'}>STG</th>
									<th class="mobile-hide">MODE</th>
									<th>STATUS</th>
									<th class="num mobile-hide">DATE</th>
								</tr>
							</thead>
							<tbody>
								{#each displayedEntries as entry, idx (entry.id)}
									{@const diffMeta = DIFFICULTY_META[entry.difficulty] ?? DIFFICULTY_META[2]}
									{@const rating = getEntryRating(entry)}
									{@const isTop10Row = showGlobalTop10Zone && idx < 10}
									{@const isCanonicalTop10 =
										sourceTab === 'server' && canonicalGlobalTop10Ids.has(entry.id)}
									{@const isHighlighted = Boolean(highlightEntryId && entry.id === highlightEntryId)}
									{#if showGlobalTop10Zone && idx === 10}
										<tr class="top10-cutoff-row">
											<td colspan="10">
												─── ★ GLOBAL TOP 10 CUTOFF · HALL OF FAMER MEDAL ZONE ABOVE ★ ───
											</td>
										</tr>
									{/if}
									<tr
										class:rank-top={idx === 0}
										class:rank-top10={isTop10Row && idx > 0}
										class:rank-new={isHighlighted}
									>
										<td class="rank-col">
											{#if idx === 0}
												<span class="ega-text-yellow">★ 01</span>
											{:else if idx === 1}
												<span class="ega-text-white">◆ 02</span>
											{:else if idx === 2}
												<span class="ega-text-cyan">◆ 03</span>
											{:else if isTop10Row}
												<span class="top10-rank">
													{String(idx + 1).padStart(2, '0')}
												</span>
											{:else}
												<span class="muted-rank">{String(idx + 1).padStart(2, '0')}</span>
											{/if}
										</td>
										<td class="ega-text-white name-col">
											<span class="arcade-tag">{entry.playerName}</span>
											{#if isCanonicalTop10 && !showGlobalTop10Zone}
												<span class="top10-pip" title="Global Top 10 Overall">★</span>
											{/if}
											{#if isHighlighted}
												<span class="new-badge">NEW!</span>
											{/if}
										</td>
										<td
											class="num ega-text-green rating-col"
											title={formatRatingBreakdownTooltip(entry)}
										>
											{rating.toLocaleString('en-US')}
										</td>
										<td class="num ega-text-yellow">
											{entry.score.toLocaleString('en-US')}
										</td>
										<td class="num ega-text-cyan">
											{entry.timeMs !== null ? formatRaceClock(entry.timeMs) : '--:--.--'}
										</td>
										<td style="color: {diffMeta.color}; font-weight: 700;">
											{diffMeta.short}
										</td>
										<td class="num">{entry.stagesCleared}/16</td>
										<td class="muted-col mobile-hide">
											{entry.raceMode === 'level_by_level' ? 'LVL' : 'FULL'}
										</td>
										<td>
											<span class={entry.status === 'finished' ? 'ega-text-green' : 'ega-text-red'}>
												{entry.status === 'finished' ? 'CLEAR' : 'G.OVER'}
											</span>
										</td>
										<td class="num muted-col mobile-hide">{formatDate(entry.achievedAt)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>

				<div class="hs-footer">
					<span>
						{sourceTab === 'server'
							? 'GLOBAL ARCADE BOARD (TOP 25 / EPISODE · TOP 10 EARNS HALL OF FAMER MEDAL)'
							: 'SAVED ON THIS DEVICE (TOP 25 / EPISODE)'}
					</span>
					<span>RATING COMBINES STAGES, POINTS, SPEED &amp; DIFFICULTY · HOVER FOR DETAILS</span>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.hs-backdrop {
		position: fixed;
		inset: 0;
		z-index: 110;
		background-color: rgba(0, 0, 0, 0.78);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 10px;
	}

	.hs-modal {
		width: 100%;
		max-width: 880px;
		max-height: 92vh;
		display: flex;
		flex-direction: column;
	}

	.hs-body {
		display: flex;
		flex-direction: column;
		gap: 10px;
		overflow-y: auto;
	}

	.hs-submitted-banner {
		padding: 8px 10px;
		background-color: #001c10;
		border: 2px solid var(--ega-lgreen);
		text-align: center;
	}

	.hs-submitted-banner--top10 {
		background: linear-gradient(180deg, #241900 0%, #090600 100%);
		border-color: var(--ega-yellow);
	}

	.hs-submitted-text {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 8px 14px;
		font-size: 12px;
	}

	.hs-medal-unlocked {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 2px 8px;
		border: 1px solid var(--ega-yellow);
		background-color: rgba(0, 0, 0, 0.7);
		color: var(--ega-lcyan);
		font-size: 11px;
		font-weight: 700;
	}

	.hs-toolbar {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
	}

	.tab-group,
	.action-group {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.ep-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.ep-tab {
		flex: 1;
		min-width: 180px;
		font-size: 11px;
	}

	.hs-filters {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 6px 10px;
		padding: 6px 8px;
		background-color: var(--ega-black);
		border: 1px solid var(--ega-dgrey);
	}

	.filter-group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 5px;
	}

	.filter-group--diff {
		flex-basis: 100%;
		padding-top: 4px;
		border-top: 1px dashed var(--ega-dgrey);
	}

	.filter-label {
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-lcyan);
		margin-right: 2px;
	}

	.filter-btn {
		font-size: 10px;
		padding: 2px 6px;
	}

	.hs-error {
		padding: 6px 8px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lred);
		color: var(--ega-lred);
		font-size: 11px;
		font-weight: 700;
	}

	.hs-table-wrap {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		padding: 8px;
		overflow-x: auto;
		min-height: 180px;
		max-height: 50vh;
		overflow-y: auto;
	}

	.hs-empty {
		padding: 32px 12px;
		text-align: center;
		color: var(--ega-lgrey);
		font-size: 12px;
	}

	.hs-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 12px;
	}

	.hs-table th {
		text-align: left;
		color: var(--ega-yellow);
		border-bottom: 2px solid var(--ega-lcyan);
		padding: 4px 6px;
		white-space: nowrap;
	}

	.hs-table th.sort-active {
		color: var(--ega-lcyan);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.rating-col {
		font-weight: 700;
		cursor: help;
	}

	.hs-table td {
		padding: 5px 6px;
		border-bottom: 1px dashed var(--ega-dgrey);
		white-space: nowrap;
	}

	.hs-table th.num,
	.hs-table td.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.rank-col {
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.top10-rank {
		color: var(--ega-yellow);
	}

	.muted-rank {
		color: var(--ega-lgrey);
	}

	.name-col {
		font-weight: 700;
	}

	.arcade-tag {
		letter-spacing: 0.12em;
	}

	.top10-pip {
		color: var(--ega-yellow);
		margin-left: 4px;
		font-size: 11px;
	}

	.new-badge {
		display: inline-block;
		margin-left: 6px;
		padding: 0 4px;
		background-color: var(--ega-yellow);
		color: var(--ega-black);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.04em;
		vertical-align: middle;
	}

	.muted-col {
		color: var(--ega-lgrey);
		font-size: 11px;
	}

	.rank-top td {
		background-color: #1c1600;
	}

	.rank-top10 td {
		background-color: rgba(255, 255, 85, 0.035);
	}

	.rank-new td {
		background-color: #002a30 !important;
		border-top: 1px solid var(--ega-yellow);
		border-bottom: 1px solid var(--ega-yellow);
		animation: newRowFlash 1.2s steps(2, end) 4;
	}

	.top10-cutoff-row td {
		text-align: center;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--ega-yellow);
		background-color: #120d00;
		border-top: 1px solid var(--ega-yellow);
		border-bottom: 1px solid var(--ega-yellow);
		padding: 4px 6px;
	}

	.hs-footer {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 8px;
		font-size: 10px;
		color: var(--ega-lgrey);
	}

	@keyframes newRowFlash {
		0% {
			background-color: #292200;
		}
		50% {
			background-color: #002a30;
		}
		100% {
			background-color: #292200;
		}
	}

	@media (max-width: 640px) {
		.mobile-hide {
			display: none;
		}
	}
</style>
