<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import { countCompletedLevels, formatRaceClock, rgbToHex } from '../theme/ega';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();

	function formatScore(score: number): string {
		return Math.max(0, Math.floor(score)).toLocaleString('en-US');
	}

	function splitEntries(splits: Record<number, { timeMs: number; score: number }>) {
		return Object.entries(splits)
			.map(([lvl, data]) => ({ level: Number(lvl), ...data }))
			.sort((a, b) => a.level - b.level);
	}
</script>

<section class="dos-window">
	<div class="dos-titlebar">
		<span>C:\KEEN\SCORES.DAT — LIVE SCOREBOARD</span>
		<span>{store.raceMode === 'level_by_level' ? 'LEVEL-BY-LEVEL' : 'FULL EPISODE'}</span>
	</div>

	<div class="dos-body sb-wrap">
		{#if store.rankedScoreboard.length === 0}
			<div class="sb-empty">NO RACERS CONNECTED YET.</div>
		{:else}
			<table class="sb-table">
				<thead>
					<tr>
						<th>#</th>
						<th>RACER</th>
						<th class="num">TIME</th>
						<th class="num">SCORE</th>
						<th class="num">STG</th>
					</tr>
				</thead>
				<tbody>
					{#each store.rankedScoreboard as p, idx (p.playerId)}
						{@const hex = rgbToHex(p.color)}
						{@const splits = splitEntries(p.levelSplits)}
						{@const isSelf = p.playerId === store.selfId}
						<tr class:sb-self={isSelf}>
							<td class="rank-cell">
								{#if idx === 0}
									<span class="ega-text-yellow">1ST</span>
								{:else if idx === 1}
									<span class="ega-text-white">2ND</span>
								{:else if idx === 2}
									<span class="ega-text-cyan">3RD</span>
								{:else}
									<span>#{idx + 1}</span>
								{/if}
							</td>
							<td>
								<span style="color: {hex}">[■]</span>
								<span class="ega-text-white">{p.name}</span>
								<span class="lives-tag">x{Math.max(0, p.lives)}</span>
							</td>
							<td class="num">
								{#if p.finishedMs !== null}
									<span class="ega-text-green">{formatRaceClock(p.finishedMs)}</span>
								{:else if store.status === 'racing'}
									<span class="ega-text-yellow">{formatRaceClock(store.elapsedRaceMs)}</span>
								{:else}
									<span class="muted">--:--.--</span>
								{/if}
							</td>
							<td class="num ega-text-cyan">{formatScore(p.score)}</td>
							<td class="num">{countCompletedLevels(p.completedMask)}</td>
						</tr>

						{#if splits.length > 0}
							<tr class="splits-subrow">
								<td colspan="5">
									<div class="split-chips">
										{#each splits as sp (sp.level)}
											<span class="split-chip">
												S{String(sp.level).padStart(2, '0')} {formatRaceClock(sp.timeMs)} ({formatScore(
													sp.score
												)})
											</span>
										{/each}
									</div>
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
			</table>
		{/if}
	</div>
</section>

<style>
	.sb-wrap {
		background-color: var(--ega-black);
		padding: 8px;
		overflow-x: auto;
	}

	.sb-empty {
		font-size: 12px;
		color: var(--ega-lgrey);
		text-align: center;
		padding: 8px;
	}

	.sb-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 12px;
	}

	.sb-table th {
		text-align: left;
		color: var(--ega-yellow);
		border-bottom: 2px solid var(--ega-lcyan);
		padding: 4px 6px;
	}

	.sb-table td {
		padding: 5px 6px;
		border-bottom: 1px dashed var(--ega-dgrey);
	}

	.sb-table th.num,
	.sb-table td.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.sb-self td {
		background-color: #000055;
	}

	.rank-cell {
		font-weight: 700;
		width: 36px;
	}

	.lives-tag {
		margin-left: 4px;
		font-size: 10px;
		color: var(--ega-lred);
	}

	.muted {
		color: var(--ega-dgrey);
	}

	.splits-subrow td {
		padding-top: 2px;
		padding-bottom: 6px;
		border-bottom: 1px solid var(--ega-dgrey);
	}

	.split-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	.split-chip {
		background-color: var(--ega-blue);
		color: var(--ega-white);
		border: 1px solid var(--ega-cyan);
		padding: 1px 5px;
		font-size: 10px;
	}
</style>
