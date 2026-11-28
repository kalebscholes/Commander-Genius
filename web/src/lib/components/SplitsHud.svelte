<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import {
		DIFFICULTY_META,
		EPISODE_META,
		formatLevelName,
		formatRaceClock
	} from '../theme/ega';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();
</script>

<aside class="dos-window splits-panel">
	<div class="dos-titlebar">
		<span>RACE CLOCK</span>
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
</style>
