<script lang="ts">
	import type { VorticonEpisode } from '../net/protocol';
	import { highScoresStore } from '../scores/highScores.svelte';
	import { DIFFICULTY_META, EPISODE_META, formatRaceClock } from '../theme/ega';

	interface Props {
		open: boolean;
		onClose: () => void;
		initialEpisode?: VorticonEpisode;
	}

	let { open, onClose, initialEpisode = 1 }: Props = $props();

	let sourceTab = $state<'server' | 'local'>('server');
	let activeEpisode = $state<VorticonEpisode>(1);
	let confirmClear = $state(false);

	$effect(() => {
		if (!open) {
			confirmClear = false;
			return;
		}
		activeEpisode = initialEpisode;
		highScoresStore.init();
		void highScoresStore.refreshServerScores();
	});

	const activeEntries = $derived(
		sourceTab === 'server'
			? highScoresStore.serverScores[activeEpisode]
			: highScoresStore.localScores[activeEpisode]
	);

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
				<span>C:\KEEN\HISCORES.DAT — HALL OF FAME</span>
				<button type="button" class="dos-btn close-btn" onclick={onClose}>
					[ ESC / CLOSE ]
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
							[ SERVER LEADERBOARD ]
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
							[ LOCAL PERSONAL BESTS ]
						</button>
					</div>

					<div class="action-group">
						{#if sourceTab === 'server'}
							<button
								type="button"
								class="dos-btn action-btn"
								disabled={highScoresStore.loadingServer}
								onclick={() => void highScoresStore.refreshServerScores()}
							>
								{highScoresStore.loadingServer ? '[ SYNCING... ]' : '[ REFRESH ]'}
							</button>
						{:else}
							<button
								type="button"
								class="dos-btn action-btn"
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

				{#if sourceTab === 'server' && highScoresStore.serverError}
					<div class="hs-error">
						&gt; SERVER LEADERBOARD OFFLINE ({highScoresStore.serverError}) — SWITCH TO LOCAL
						PERSONAL BESTS OR RETRY
					</div>
				{/if}

				<!-- Ranked Table -->
				<div class="hs-table-wrap">
					{#if activeEntries.length === 0}
						<div class="hs-empty">
							{#if sourceTab === 'server' && highScoresStore.loadingServer}
								LOADING SERVER HALL OF FAME...
							{:else}
								NO HIGH SCORES RECORDED FOR {EPISODE_META[activeEpisode].code} YET. COMPLETE A RUN
								OR REACH GAME OVER TO CLAIM #1!
							{/if}
						</div>
					{:else}
						<table class="hs-table">
							<thead>
								<tr>
									<th>#</th>
									<th>COMMANDER</th>
									<th class="num">SCORE</th>
									<th class="num">TIME</th>
									<th>DIFF</th>
									<th class="num">STG</th>
									<th>MODE</th>
									<th>STATUS</th>
									<th class="num">DATE</th>
								</tr>
							</thead>
							<tbody>
								{#each activeEntries as entry, idx (entry.id)}
									{@const diffMeta = DIFFICULTY_META[entry.difficulty] ?? DIFFICULTY_META[2]}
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
										<td class="muted-col">
											{entry.raceMode === 'level_by_level' ? 'LVL' : 'FULL'}
										</td>
										<td>
											<span class={entry.status === 'finished' ? 'ega-text-green' : 'ega-text-red'}>
												{entry.status === 'finished' ? 'CLEAR' : 'G.OVER'}
											</span>
										</td>
										<td class="num muted-col">{formatDate(entry.achievedAt)}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					{/if}
				</div>

				<div class="hs-footer">
					<span>
						{sourceTab === 'server'
							? 'SHARED SERVER HALL OF FAME (TOP 25 / EPISODE)'
							: 'SAVED LOCALLY IN THIS BROWSER (TOP 25 / EPISODE)'}
					</span>
					<span>AUTO-RECORDED ON EPISODE CLEAR &amp; GAME OVER</span>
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
		padding: 16px;
	}

	.hs-modal {
		width: 100%;
		max-width: 860px;
		max-height: 90vh;
		display: flex;
		flex-direction: column;
	}

	.close-btn {
		padding: 1px 8px;
		font-size: 11px;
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

	.action-btn {
		font-size: 11px;
		padding: 3px 8px;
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
</style>
