<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import { countCompletedLevels, formatLevelName, formatRaceClock } from '../theme/ega';

	interface Props {
		open: boolean;
		store: RaceStore;
		onCancel: () => void;
		onQuickSaveAndLeave: () => void;
		onLeaveWithoutSaving: () => void;
	}

	let { open, store, onCancel, onQuickSaveAndLeave, onLeaveWithoutSaving }: Props = $props();

	const currentLevelId = $derived(
		store.localTelemetry?.inGameplay ? store.localTelemetry.levelId : -1
	);
	const currentScore = $derived(store.localTelemetry?.score ?? 0);
	const currentLives = $derived(store.localTelemetry?.lives ?? 3);
	const stagesCleared = $derived(countCompletedLevels(store.localTelemetry?.completedMask ?? 0));

	function handleKeydown(e: KeyboardEvent) {
		if (!open || store.saveBusy) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			onCancel();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="leave-backdrop"
		role="alertdialog"
		aria-modal="true"
		aria-labelledby="leave-practice-modal-title"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget && !store.saveBusy) onCancel();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape' && !store.saveBusy) onCancel();
		}}
	>
		<div class="dos-window leave-modal">
			<div class="dos-titlebar dos-titlebar--warn">
				<span id="leave-practice-modal-title">LEAVE PRACTICE SESSION?</span>
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					disabled={store.saveBusy}
					onclick={onCancel}
				>
					[ CLOSE ]
				</button>
			</div>

			<div class="dos-body leave-body">
				<div class="warn-banner">
					[!] GAME PAUSED — UNSAVED PRACTICE PROGRESS WILL BE LOST IF YOU LEAVE.
				</div>

				<p class="warn-copy">
					YOUR TIMER AND GAMEPLAY ARE PAUSED WHILE THIS WARNING IS OPEN. YOU CAN QUICK-SAVE YOUR
					CURRENT POSITION OR RESUME PLAYING RIGHT WHERE YOU LEFT OFF.
				</p>

				<div class="progress-summary">
					<div class="summary-title">CURRENT SESSION:</div>
					<div class="summary-grid">
						<span>
							LOCATION:
							<strong class="ega-text-cyan">{formatLevelName(store.episode, currentLevelId)}</strong>
						</span>
						<span>
							TIME:
							<strong class="ega-text-yellow">{formatRaceClock(store.elapsedRaceMs)}</strong>
							{#if store.isPaused}
								<span class="ega-text-cyan"> [CLOCK PAUSED]</span>
							{/if}
						</span>
						<span>
							STAGES:
							<strong class="ega-text-green">{stagesCleared}/16</strong>
						</span>
						<span>
							SCORE / LIVES:
							<strong class="ega-text-white">{currentScore.toLocaleString('en-US')}</strong>
							<span class="ega-text-lgrey"> · {currentLives}L</span>
						</span>
					</div>
				</div>

				<div class="action-stack">
					<button
						type="button"
						class="dos-btn dos-btn--primary"
						disabled={store.saveBusy}
						onclick={onCancel}
					>
						[ CANCEL — KEEP PLAYING ]
					</button>

					<div class="leave-row">
						<button
							type="button"
							class="dos-btn btn-quicksave"
							disabled={!store.inGameplay || store.saveBusy}
							onclick={onQuickSaveAndLeave}
						>
							{store.saveBusy ? '[ SAVING... ]' : '[ QUICK-SAVE & LEAVE ]'}
						</button>
						<button
							type="button"
							class="dos-btn dos-btn--danger"
							disabled={store.saveBusy}
							onclick={onLeaveWithoutSaving}
						>
							[ LEAVE WITHOUT SAVING ]
						</button>
					</div>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.leave-backdrop {
		position: fixed;
		inset: 0;
		z-index: 130;
		background-color: rgba(0, 0, 0, 0.84);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
	}

	.leave-modal {
		width: 100%;
		max-width: 560px;
		border-color: var(--ega-yellow);
		box-shadow: 10px 10px 0 var(--ega-black);
	}

	.dos-titlebar--warn {
		background-color: var(--ega-brown);
		color: var(--ega-yellow);
	}

	.leave-body {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.warn-banner {
		padding: 8px 10px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-yellow);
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
		color: var(--ega-yellow);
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

	.leave-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	.btn-quicksave {
		border-color: var(--ega-lgreen);
		color: var(--ega-lgreen);
	}

	@media (max-width: 520px) {
		.summary-grid,
		.leave-row {
			grid-template-columns: 1fr;
		}
	}
</style>
