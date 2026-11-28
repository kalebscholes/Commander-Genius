<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import type { GameDifficulty, VorticonEpisode } from '../net/protocol';
	import {
		DIFFICULTY_LEVELS,
		DIFFICULTY_META,
		EP2_CITY_LEVELS,
		EPISODE_META,
		countCompletedLevels,
		formatLevelName,
		formatRaceClock
	} from '../theme/ega';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();

	let selectedStage = $state(0);

	$effect(() => {
		selectedStage = store.startLevel;
	});

	const snap = $derived(store.localTelemetry);
	const currentLevelId = $derived(snap?.inGameplay ? snap.levelId : -1);
	const currentScore = $derived(snap?.inGameplay ? snap.score : 0);
	const currentLives = $derived(snap?.inGameplay ? snap.lives : 3);
	const completedMask = $derived(snap?.inGameplay ? snap.completedMask : 0);
	const itemsMask = $derived(snap?.inGameplay ? snap.itemsMask : 0);

	const pogo = $derived((itemsMask & (1 << 6)) !== 0);
	const joy = $derived((itemsMask & (1 << 0)) !== 0);
	const bat = $derived((itemsMask & (1 << 1)) !== 0);
	const vac = $derived((itemsMask & (1 << 2)) !== 0);
	const whs = $derived((itemsMask & (1 << 3)) !== 0);

	const ep2Cities = $derived.by(() => {
		let count = 0;
		for (const lvl of EP2_CITY_LEVELS) {
			if ((completedMask & (1 << lvl)) !== 0) count++;
		}
		return count;
	});

	const canWarp = $derived(store.wasmReady && store.hasEpisodeAssets && !store.saveBusy);

	function handleWarp() {
		store.startPracticeStage(selectedStage);
	}

	function handleRestartCurrent() {
		const target = currentLevelId >= 0 ? currentLevelId : selectedStage;
		store.startPracticeStage(target);
	}
</script>

<section class="dos-window practice-controls">
	<div class="dos-titlebar">
		<span>PRACTICE CONTROL DECK</span>
		<span>{EPISODE_META[store.episode].code} // {DIFFICULTY_META[store.difficulty].label}</span>
	</div>

	<div class="dos-body deck-body">
		<!-- Live Practice Timer & Telemetry -->
		<div class="telemetry-box" class:telemetry-box--paused={store.isPaused}>
			<div class="telemetry-top">
				<div>
					<div class="stage-label">
						{formatLevelName(store.episode, currentLevelId)}
						{#if store.isPaused}
							<span class="ega-text-yellow"> [PAUSED]</span>
						{/if}
					</div>
					<div class="clock-val">{formatRaceClock(store.elapsedRaceMs)}</div>
				</div>
				<button
					type="button"
					class="dos-btn mini-btn"
					title="Reset practice timer"
					onclick={() => store.resetPracticeTimer()}
				>
					[ RST ]
				</button>
			</div>

			<div class="stats-row">
				<span>PTS: <strong class="ega-text-yellow">{currentScore.toLocaleString('en-US')}</strong></span>
				<span>LIVES: <strong class="ega-text-white">{currentLives}</strong></span>
				<span>STG: <strong class="ega-text-green">{countCompletedLevels(completedMask)}/16</strong></span>
			</div>

			<div class="obj-row">
				{#if store.episode === 1}
					<span class="parts-row">
						<span class="part-chip" class:part-on--pogo={pogo}>[POGO]</span>
						<span class="part-chip" class:part-on={joy}>[JOY]</span>
						<span class="part-chip" class:part-on={bat}>[BAT]</span>
						<span class="part-chip" class:part-on={vac}>[VAC]</span>
						<span class="part-chip" class:part-on={whs}>[WHS]</span>
					</span>
				{:else if store.episode === 2}
					<span class="ega-text-yellow">CITIES SAVED: {ep2Cities}/8</span>
				{:else}
					<span class={(completedMask & (1 << 16)) !== 0 ? 'ega-text-green' : 'ega-text-lgrey'}>
						MORTIMER: {(completedMask & (1 << 16)) !== 0 ? 'DEFEATED' : 'ALIVE'}
					</span>
				{/if}
				<span class="no-hs-tag">[NO HIGH SCORES]</span>
			</div>
		</div>

		<!-- Episode Selector -->
		<div class="ctrl-group">
			<div class="ctrl-label">EPISODE:</div>
			<div class="btn-row">
				{#each [1, 2, 3] as ep (ep)}
					{@const epNum = ep as VorticonEpisode}
					{@const ready = store.assetsLoaded[epNum]}
					<button
						type="button"
						class="dos-btn seg-btn"
						class:dos-btn--active={store.episode === epNum}
						disabled={!ready || store.saveBusy}
						onclick={() => store.setPracticeEpisode(epNum)}
					>
						EP{epNum} {ready ? '' : '(EMPTY)'}
					</button>
				{/each}
			</div>
		</div>

		<!-- Difficulty Selector -->
		<div class="ctrl-group">
			<div class="ctrl-label">DIFFICULTY:</div>
			<div class="diff-grid">
				{#each DIFFICULTY_LEVELS as diff (diff)}
					{@const meta = DIFFICULTY_META[diff]}
					<button
						type="button"
						class="dos-btn diff-btn"
						class:dos-btn--active={store.difficulty === diff}
						disabled={store.saveBusy}
						onclick={() => store.setPracticeDifficulty(diff as GameDifficulty)}
					>
						{meta.short}
					</button>
				{/each}
			</div>
		</div>

		<!-- Instant Stage Warp -->
		<div class="ctrl-group">
			<label class="ctrl-label" for="practice-stage-select">INSTANT STAGE WARP (0s DELAY):</label>
			<div class="warp-row">
				<select
					id="practice-stage-select"
					class="dos-input stage-select"
					bind:value={selectedStage}
				>
					<option value={0}>00: {formatLevelName(store.episode, 0)}</option>
					{#each Array.from({ length: 16 }, (_, i) => i + 1) as lvl (lvl)}
						<option value={lvl}>
							{String(lvl).padStart(2, '0')}: STAGE {String(lvl).padStart(2, '0')}
						</option>
					{/each}
				</select>
				<button
					type="button"
					class="dos-btn dos-btn--primary"
					disabled={!canWarp}
					onclick={handleWarp}
				>
					[ WARP ]
				</button>
			</div>

			<div class="quick-actions">
				<button
					type="button"
					class="dos-btn"
					disabled={!canWarp}
					onclick={handleRestartCurrent}
				>
					[ RESTART STAGE ]
				</button>
				<button
					type="button"
					class="dos-btn"
					disabled={!store.engineStarted || !store.inGameplay || store.saveBusy}
					onclick={() => store.returnPracticeToTitle()}
				>
					[ TITLE SCREEN ]
				</button>
			</div>
		</div>
	</div>
</section>

<style>
	.deck-body {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.telemetry-box {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		padding: 8px 10px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.telemetry-box--paused {
		border-color: var(--ega-yellow);
	}

	.telemetry-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}

	.stage-label {
		font-size: 11px;
		color: var(--ega-lcyan);
		font-weight: 700;
	}

	.clock-val {
		font-family: var(--font-vga);
		font-size: 26px;
		line-height: 1.05;
		color: var(--ega-yellow);
		letter-spacing: 0.04em;
	}

	.stats-row {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		font-size: 12px;
		color: var(--ega-lgrey);
		border-top: 1px dashed var(--ega-dgrey);
		padding-top: 5px;
	}

	.obj-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		font-size: 11px;
	}

	.parts-row {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 4px;
		font-weight: 700;
	}

	.part-chip {
		padding: 1px 4px;
		color: var(--ega-dgrey);
		background-color: #0b0b0b;
		border: 1px solid #2e2e2e;
		font-size: 10px;
		letter-spacing: 0.03em;
	}

	.part-chip.part-on {
		color: var(--ega-black);
		background-color: var(--ega-lgreen);
		border-color: var(--ega-white);
	}

	.part-chip.part-on--pogo {
		color: var(--ega-black);
		background-color: var(--ega-yellow);
		border-color: var(--ega-white);
	}

	.no-hs-tag {
		color: var(--ega-lmagenta);
		font-weight: 700;
		font-size: 10px;
	}

	.ctrl-group {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.ctrl-label {
		font-size: 11px;
		color: var(--ega-yellow);
		font-weight: 700;
	}

	.btn-row {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 6px;
	}

	.seg-btn {
		padding: 4px 6px;
		font-size: 11px;
	}

	.diff-grid {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 4px;
	}

	.diff-btn {
		padding: 4px 2px;
		font-size: 10px;
	}

	.warp-row {
		display: flex;
		gap: 6px;
	}

	.stage-select {
		flex: 1;
		min-width: 0;
		font-size: 12px;
		padding: 4px 6px;
	}

	.quick-actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}

	.quick-actions .dos-btn {
		font-size: 11px;
		padding: 4px 6px;
	}

	.mini-btn {
		padding: 2px 6px;
		font-size: 10px;
	}
</style>
