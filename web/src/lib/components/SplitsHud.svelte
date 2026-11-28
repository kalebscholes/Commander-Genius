<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import {
		DIFFICULTY_META,
		EP2_CITY_LEVELS,
		EPISODE_META,
		countCompletedLevels,
		formatLevelName,
		formatRaceClock,
		rgbToHex
	} from '../theme/ega';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();

	function ep2CitiesSaved(mask: number): number {
		let count = 0;
		for (const lvl of EP2_CITY_LEVELS) {
			if ((mask & (1 << lvl)) !== 0) count++;
		}
		return count;
	}
</script>

<aside class="dos-window splits-panel">
	<div class="dos-titlebar">
		<span>LIVE SPLITS HUD</span>
		<span>{EPISODE_META[store.episode].code} // {DIFFICULTY_META[store.difficulty].label}</span>
	</div>

	<div class="dos-body splits-stack">
		<!-- Synchronized Race Clock -->
		<div class="clock-box" class:clock-box--paused={store.isPaused}>
			<div class="clock-label">
				{store.raceMode === 'level_by_level' ? 'LEVEL-BY-LEVEL' : 'FULL EPISODE'} //
				<span style="color: {DIFFICULTY_META[store.difficulty].color}">
					{DIFFICULTY_META[store.difficulty].label}
				</span>
				// {formatLevelName(store.episode, store.startLevel)}
			</div>
			<div class="clock-value">{formatRaceClock(store.elapsedRaceMs)}</div>
			{#if store.isPaused}
				<div class="paused-tag">[ TIMER PAUSED — MENU OPEN ]</div>
			{:else if store.rngSeed !== null}
				<div class="seed-badge">
					STATUS: {store.status.toUpperCase()} | SEED: 0x{(store.rngSeed >>> 0)
						.toString(16)
						.toUpperCase()
						.padStart(8, '0')}
				</div>
			{/if}
		</div>

		<!-- Per-Racer Live Splits -->
		<div class="racers-list">
			{#each store.players as p (p.playerId)}
				{@const hex = rgbToHex(p.color)}
				{@const joy = (p.itemsMask & 1) !== 0}
				{@const bat = (p.itemsMask & 2) !== 0}
				{@const vac = (p.itemsMask & 4) !== 0}
				{@const whs = (p.itemsMask & 8) !== 0}
				{@const done = (p.itemsMask & 16) !== 0 || p.finishedMs !== null}
				<div class="racer-card" class:racer-card--self={p.playerId === store.selfId}>
					<div class="racer-top">
						<span class="racer-name">
							<span style="color: {hex}">[■]</span>
							<span class="ega-text-white">{p.name}</span>
						</span>
						{#if p.droppedOut}
							<span class="ega-text-red">DROPPED OUT (DNF)</span>
						{:else if p.finishedMs !== null}
							<span class="ega-text-yellow">FIN {formatRaceClock(p.finishedMs)}</span>
						{:else if done}
							<span class="ega-text-green">FINISHED</span>
						{:else}
							<span class="ega-text-cyan">{formatLevelName(store.episode, p.levelId)}</span>
						{/if}
					</div>

					<div class="racer-meta">
						<span>
							PTS: <strong class="ega-text-yellow">{p.score.toLocaleString('en-US')}</strong> |
							STG: {countCompletedLevels(p.completedMask)}/16
						</span>
						{#if store.episode === 1}
							<span class="parts-row">
								<span class:part-on={joy}>[JOY]</span>
								<span class:part-on={bat}>[BAT]</span>
								<span class:part-on={vac}>[VAC]</span>
								<span class:part-on={whs}>[WHS]</span>
							</span>
						{:else if store.episode === 2}
							<span class="ega-text-yellow">CITIES: {ep2CitiesSaved(p.completedMask)}/8</span>
						{:else}
							<span class={((p.completedMask & (1 << 16)) !== 0) ? 'ega-text-green' : 'ega-text-lgrey'}>
								MORTIMER: {(p.completedMask & (1 << 16)) !== 0 ? 'DEFEATED' : 'ALIVE'}
							</span>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</div>
</aside>

<style>
	.splits-panel {
		height: 100%;
	}

	.splits-stack {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.clock-box {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		padding: 10px;
		text-align: center;
	}

	.clock-box--paused {
		border-color: var(--ega-yellow);
	}

	.paused-tag {
		margin-top: 4px;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-yellow);
	}

	.clock-label {
		font-size: 11px;
		color: var(--ega-lcyan);
		font-weight: 700;
	}

	.clock-value {
		font-family: var(--font-vga);
		font-size: 42px;
		line-height: 1.05;
		color: var(--ega-yellow);
		letter-spacing: 0.04em;
	}

	.seed-badge {
		margin-top: 4px;
		font-size: 11px;
		color: var(--ega-lgrey);
	}

	.racers-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.racer-card {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
		padding: 8px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.racer-card--self {
		border-color: var(--ega-lcyan);
	}

	.racer-top {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 6px;
		font-size: 13px;
	}

	.racer-name {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-weight: 700;
	}

	.racer-meta {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 11px;
		color: var(--ega-lgrey);
	}

	.parts-row {
		display: inline-flex;
		gap: 3px;
		color: var(--ega-dgrey);
	}

	.part-on {
		color: var(--ega-lgreen);
		font-weight: 700;
	}
</style>
