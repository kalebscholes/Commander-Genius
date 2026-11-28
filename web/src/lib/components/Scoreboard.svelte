<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import type { LevelSplit } from '../net/protocol';
	import { formatLevelName, formatRaceClock, rgbToHex } from '../theme/ega';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();

	let expandedIds = $state<Record<number, boolean>>({});

	function formatScore(score: number): string {
		return Math.max(0, Math.floor(score)).toLocaleString('en-US');
	}

	function splitEntries(splits: Record<number, LevelSplit>) {
		return Object.entries(splits)
			.map(([lvl, data]) => ({
				level: Number(lvl),
				timeMs: data.timeMs,
				durationMs: data.durationMs ?? data.timeMs,
				score: data.score,
				scoreDelta: data.scoreDelta ?? data.score
			}))
			.sort((a, b) => a.level - b.level);
	}

	function toggleRow(playerId: number) {
		expandedIds = {
			...expandedIds,
			[playerId]: !expandedIds[playerId]
		};
	}

	function handleRowKeydown(e: KeyboardEvent, playerId: number) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			toggleRow(playerId);
		}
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
						<th class="rank-col">#</th>
						<th>RACER</th>
						<th class="num">ACCUM. TIME</th>
						<th class="num">SCORE</th>
						<th class="num">STG</th>
					</tr>
				</thead>
				<tbody>
					{#each store.rankedScoreboard as p, idx (p.playerId)}
						{@const hex = rgbToHex(p.color)}
						{@const splits = splitEntries(p.levelSplits)}
						{@const isSelf = p.playerId === store.selfId}
						{@const isExpanded = Boolean(expandedIds[p.playerId])}
						{@const accumMs = store.getAccumulatedTimeMs(p)}
						{@const totalScore = store.getAccumulatedScore(p)}
						{@const stageCount = store.getCompletedStageCount(p)}
						{@const inActiveUnfinishedStage =
							p.levelId >= 1 && !p.levelSplits[p.levelId] && store.status === 'racing'}
						<tr
							class="sb-row"
							class:sb-self={isSelf}
							class:sb-expanded={isExpanded}
							role="button"
							tabindex="0"
							aria-expanded={isExpanded}
							title="Click to show or hide per-level details"
							onclick={() => toggleRow(p.playerId)}
							onkeydown={(e) => handleRowKeydown(e, p.playerId)}
						>
							<td class="rank-cell">
								<span class="twist">{isExpanded ? '▼' : '▶'}</span>
								{#if idx === 0}
									<span class="ega-text-yellow">1</span>
								{:else if idx === 1}
									<span class="ega-text-white">2</span>
								{:else if idx === 2}
									<span class="ega-text-cyan">3</span>
								{:else}
									<span>{idx + 1}</span>
								{/if}
							</td>
							<td class="racer-cell">
								<span style="color: {hex}">[■]</span>
								<span class="ega-text-white">{p.name}</span>
								<span class="lives-tag">x{Math.max(0, p.lives)}</span>
							</td>
							<td class="num">
								{#if accumMs !== null}
									<span class={p.finishedMs !== null ? 'ega-text-green' : 'ega-text-yellow'}>
										{formatRaceClock(accumMs)}
									</span>
								{:else}
									<span class="muted">--:--.--</span>
								{/if}
							</td>
							<td class="num ega-text-cyan">{formatScore(totalScore)}</td>
							<td class="num">{stageCount}</td>
						</tr>

						{#if isExpanded}
							<tr class="details-row">
								<td colspan="5">
									<div class="details-box">
										<div class="details-head">
											<span>{p.name} — LEVEL BREAKDOWN</span>
											<span class="ega-text-cyan">
												NOW: {formatLevelName(store.episode, p.levelId)}
											</span>
										</div>

										{#if splits.length === 0 && !inActiveUnfinishedStage}
											<div class="details-empty">
												NO STAGES COMPLETED YET.
											</div>
										{:else}
											<table class="level-table">
												<thead>
													<tr>
														<th>STAGE</th>
														<th class="num">LVL TIME</th>
														<th class="num">ACCUM</th>
														<th class="num">LVL PTS</th>
														<th class="num">TOTAL</th>
													</tr>
												</thead>
												<tbody>
													{#each splits as sp (sp.level)}
														<tr>
															<td class="ega-text-white">
																{formatLevelName(store.episode, sp.level)}
															</td>
															<td class="num ega-text-yellow">
																{formatRaceClock(sp.durationMs)}
															</td>
															<td class="num ega-text-green">
																{formatRaceClock(sp.timeMs)}
															</td>
															<td class="num ega-text-cyan">
																+{formatScore(sp.scoreDelta)}
															</td>
															<td class="num">{formatScore(sp.score)}</td>
														</tr>
													{/each}

													{#if inActiveUnfinishedStage}
														<tr class="active-stage-row">
															<td class="ega-text-yellow">
																{formatLevelName(store.episode, p.levelId)} [ACTIVE]
															</td>
															<td class="num ega-text-yellow">
																{store.raceMode === 'level_by_level'
																	? formatRaceClock(store.elapsedRaceMs)
																	: 'IN PROG'}
															</td>
															<td class="num ega-text-yellow">
																{accumMs !== null ? formatRaceClock(accumMs) : '--:--.--'}
															</td>
															<td class="num muted">--</td>
															<td class="num ega-text-cyan">{formatScore(totalScore)}</td>
														</tr>
													{/if}
												</tbody>
											</table>
										{/if}
									</div>
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
			</table>

			<div class="sb-footer">
				CLICK ANY RACER ROW FOR LEVEL DETAILS | PRESS ESC TO PAUSE &amp; OPEN LOBBY
			</div>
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
		padding: 4px 5px;
		white-space: nowrap;
	}

	.sb-table td {
		padding: 6px 5px;
		border-bottom: 1px dashed var(--ega-dgrey);
	}

	.sb-table th.num,
	.sb-table td.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.sb-row {
		cursor: pointer;
	}

	.sb-row:hover td {
		background-color: #003366;
	}

	.sb-row:focus-visible {
		outline: 2px solid var(--ega-yellow);
		outline-offset: -2px;
	}

	.sb-self td {
		background-color: #000055;
	}

	.sb-expanded td {
		border-bottom-style: solid;
		border-bottom-color: var(--ega-lcyan);
	}

	.rank-col {
		width: 40px;
	}

	.rank-cell {
		font-weight: 700;
		white-space: nowrap;
	}

	.twist {
		display: inline-block;
		width: 14px;
		color: var(--ega-lcyan);
		font-size: 10px;
	}

	.racer-cell {
		white-space: nowrap;
	}

	.lives-tag {
		margin-left: 4px;
		font-size: 10px;
		color: var(--ega-lred);
	}

	.muted {
		color: var(--ega-dgrey);
	}

	.details-row td {
		padding: 4px 2px 8px;
		background-color: #000818;
		border-bottom: 2px solid var(--ega-dgrey);
	}

	.details-box {
		border: 2px solid var(--ega-cyan);
		background-color: var(--ega-black);
		padding: 6px;
	}

	.details-head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 6px;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-yellow);
		border-bottom: 1px solid var(--ega-dgrey);
		padding-bottom: 4px;
		margin-bottom: 4px;
	}

	.details-empty {
		font-size: 11px;
		color: var(--ega-lgrey);
		padding: 4px 0;
	}

	.level-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 11px;
	}

	.level-table th {
		color: var(--ega-lgrey);
		border-bottom: 1px solid var(--ega-dgrey);
		padding: 3px 4px;
		font-size: 10px;
	}

	.level-table td {
		padding: 3px 4px;
		border-bottom: 1px dotted var(--ega-dgrey);
	}

	.active-stage-row td {
		background-color: #1a1400;
	}

	.sb-footer {
		margin-top: 8px;
		font-size: 10px;
		color: var(--ega-lgrey);
		text-align: center;
	}
</style>
