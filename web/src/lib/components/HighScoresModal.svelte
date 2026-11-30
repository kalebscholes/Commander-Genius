<script lang="ts">
	import type { RaceMode, VorticonEpisode } from '../net/protocol';
	import { highScoresStore } from '../scores/highScores.svelte';
	import {
		compareHighScores,
		formatRatingBreakdownTooltip,
		getEntryRating,
		type HighScoreSortKey
	} from '../scores/ranking';
	import { DIFFICULTY_META, EPISODE_META, formatRaceClock } from '../theme/ega';
	import { pwaStore } from '../pwa/pwaStore.svelte';

	interface Props {
		open: boolean;
		onClose: () => void;
		initialEpisode?: VorticonEpisode;
	}

	let { open, onClose, initialEpisode = 1 }: Props = $props();

	let sourceTab = $state<'server' | 'local'>('server');
	let activeEpisode = $state<VorticonEpisode>(1);
	let sortBy = $state<HighScoreSortKey>('overall');
	let modeFilter = $state<'all' | RaceMode>('all');
	let confirmClear = $state(false);

	$effect(() => {
		if (!open) {
			confirmClear = false;
			return;
		}
		activeEpisode = initialEpisode;
		highScoresStore.init();
		if (pwaStore.isOnline) {
			void highScoresStore.refreshServerScores();
		} else {
			sourceTab = 'local';
		}
	});

	const activeEntries = $derived(
		sourceTab === 'server'
			? highScoresStore.serverScores[activeEpisode]
			: highScoresStore.localScores[activeEpisode]
	);

	const displayedEntries = $derived.by(() => {
		const filtered =
			modeFilter === 'all'
				? activeEntries
				: activeEntries.filter((e) => e.raceMode === modeFilter);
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
		aria-label="Hall of Fame High Scores"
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
				<span>HALL OF FAME — LEADERBOARD</span>
				<button type="button" class="dos-btn dos-btn--sm" onclick={onClose}>
					[ CLOSE ]
				</button>
			</div>

			<div class="dos-body hs-body">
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

				<!-- Sort View & Mode Filter Bar -->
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

				<!-- Ranked Table -->
				<div class="hs-table-wrap">
					{#if displayedEntries.length === 0}
						<div class="hs-empty">
							{#if sourceTab === 'server' && highScoresStore.loadingServer}
								LOADING GLOBAL LEADERBOARD...
							{:else if activeEntries.length > 0 && modeFilter !== 'all'}
								NO {modeFilter === 'full_episode' ? 'FULL EPISODE' : 'LEVEL-BY-LEVEL'} RUNS
								RECORDED FOR {EPISODE_META[activeEpisode].code} YET.
							{:else}
								NO SCORES RECORDED FOR {EPISODE_META[activeEpisode].code} YET. COMPLETE A RUN TO
								CLAIM #1!
							{/if}
						</div>
					{:else}
						<table class="hs-table">
							<thead>
								<tr>
									<th>#</th>
									<th>PLAYER</th>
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
									<tr class:rank-top={idx === 0}>
										<td class="rank-col">
											{#if idx === 0}
												<span class="ega-text-yellow">★ 1</span>
											{:else if idx === 1}
												<span class="ega-text-white">2</span>
											{:else if idx === 2}
												<span class="ega-text-cyan">3</span>
											{:else}
												<span>{idx + 1}</span>
											{/if}
										</td>
										<td class="ega-text-white name-col">{entry.playerName}</td>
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
							? 'SHARED GLOBAL LEADERBOARD (TOP 25 / EPISODE)'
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
		max-width: 860px;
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
		gap: 8px;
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
		max-height: 52vh;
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
	}

	.name-col {
		font-weight: 700;
	}

	.muted-col {
		color: var(--ega-lgrey);
		font-size: 11px;
	}

	.rank-top td {
		background-color: #1c1600;
	}

	.hs-footer {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 8px;
		font-size: 10px;
		color: var(--ega-lgrey);
	}

	@media (max-width: 640px) {
		.mobile-hide {
			display: none;
		}
	}
</style>
