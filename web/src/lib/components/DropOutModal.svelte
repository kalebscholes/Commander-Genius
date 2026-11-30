<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import { countCompletedLevels, formatLevelName, formatRaceClock } from '../theme/ega';

	interface Props {
		open: boolean;
		store: RaceStore;
		onCancel: () => void;
		onForfeit: () => void;
		onLeaveRoom: () => void;
	}

	let { open, store, onCancel, onForfeit, onLeaveRoom }: Props = $props();

	const currentLevelId = $derived(
		store.localTelemetry?.inGameplay
			? store.localTelemetry.levelId
			: (store.selfPlayer?.levelId ?? -1)
	);
	const currentScore = $derived(
		store.selfPlayer
			? store.getAccumulatedScore(store.selfPlayer)
			: (store.localTelemetry?.score ?? 0)
	);
	const stagesCleared = $derived(
		store.selfPlayer
			? store.getCompletedStageCount(store.selfPlayer)
			: countCompletedLevels(store.localTelemetry?.completedMask ?? 0)
	);

	function handleKeydown(e: KeyboardEvent) {
		if (!open) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			onCancel();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="dropout-backdrop"
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="dropout-modal-title"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) onCancel();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') onCancel();
		}}
	>
		<div class="dos-window dropout-modal">
			<div class="dos-titlebar dos-titlebar--danger">
				<span id="dropout-modal-title">DROP OUT OF RACE?</span>
				<button type="button" class="dos-btn dos-btn--sm" onclick={onCancel}> [ CLOSE ] </button>
			</div>

			<div class="dos-body dropout-body">
				<div class="warn-banner">
					[!] WARNING: DROPPING OUT WILL PERMANENTLY ERASE YOUR CURRENT RACE PROGRESS.
				</div>

				<p class="warn-copy">
					YOUR COMPLETED STAGES, SPLIT TIMES, SCORE, AND ACTIVE RUN WILL BE LOST AND CANNOT BE
					RESTORED. OTHER RACERS IN THIS ROOM WILL CONTINUE RACING AND BE NOTIFIED.
				</p>

				<div class="progress-summary">
					<div class="summary-title">PROGRESS AT RISK:</div>
					<div class="summary-grid">
						<span>
							LOCATION:
							<strong class="ega-text-cyan">{formatLevelName(store.episode, currentLevelId)}</strong>
						</span>
						<span>
							TIME:
							<strong class="ega-text-yellow">{formatRaceClock(store.elapsedRaceMs)}</strong>
							{#if store.status === 'countdown'}
								<span class="ega-text-cyan"> [COUNTDOWN]</span>
							{:else if store.isPaused}
								<span class="ega-text-cyan"> [CLOCK PAUSED]</span>
							{/if}
						</span>
						<span>
							STAGES:
							<strong class="ega-text-green">{stagesCleared}/16</strong>
						</span>
						<span>
							SCORE:
							<strong class="ega-text-white">{currentScore.toLocaleString('en-US')} PTS</strong>
						</span>
					</div>
				</div>

				<div class="action-stack">
					<button type="button" class="dos-btn dos-btn--primary" onclick={onCancel}>
						[ CANCEL — KEEP RACING ]
					</button>

					<div class="destructive-row">
						<button type="button" class="dos-btn btn-forfeit" onclick={onForfeit}>
							[ FORFEIT &amp; SPECTATE (DNF) ]
						</button>
						<button type="button" class="dos-btn dos-btn--danger" onclick={onLeaveRoom}>
							[ LEAVE ROOM ]
						</button>
					</div>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.dropout-backdrop {
		position: fixed;
		inset: 0;
		z-index: 130;
		background-color: rgba(0, 0, 0, 0.84);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
	}

	.dropout-modal {
		width: 100%;
		max-width: 560px;
		border-color: var(--ega-lred);
		box-shadow: 10px 10px 0 var(--ega-black);
	}

	.dos-titlebar--danger {
		background-color: var(--ega-red);
		color: var(--ega-white);
	}

	.dropout-body {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.warn-banner {
		padding: 8px 10px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lred);
		color: var(--ega-yellow);
		font-weight: 700;
		font-size: 13px;
		line-height: 1.35;
	}

	.warn-copy {
		margin: 0;
		font-size: 12px;
		color: var(--ega-lgrey);
		line-height: 1.45;
	}

	.progress-summary {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
		padding: 8px 10px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.summary-title {
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-lred);
	}

	.summary-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px 12px;
		font-size: 12px;
		color: var(--ega-lgrey);
	}

	.action-stack {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 2px;
	}

	.destructive-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	.btn-forfeit {
		border-color: var(--ega-yellow);
		color: var(--ega-yellow);
	}

	.btn-forfeit:hover:not(:disabled) {
		background-color: var(--ega-yellow);
		color: var(--ega-black);
	}

	@media (max-width: 540px) {
		.summary-grid,
		.destructive-row {
			grid-template-columns: 1fr;
		}
	}
</style>
