<script lang="ts">
	import {
		ACHIEVEMENTS,
		getAchievementDef,
		getAchievementRequirementText,
		type AchievementCategory
	} from '../achievements/catalog';
	import { achievementsStore } from '../achievements/achievementsStore.svelte';
	import type { RaceStore } from '../net/raceStore.svelte';
	import { rgbToHex } from '../theme/ega';
	import MedalIcon from './MedalIcon.svelte';

	interface Props {
		open: boolean;
		onClose: () => void;
		store?: RaceStore;
	}

	let { open, onClose, store }: Props = $props();

	type TabId = 'all' | AchievementCategory | 'this_race';
	let activeTab = $state<TabId>('all');

	const hasLiveRaceTab = $derived(Boolean(store && !store.practiceMode && store.players.length > 0));

	$effect(() => {
		if (!hasLiveRaceTab && activeTab === 'this_race') {
			activeTab = 'all';
		}
	});

	const filteredAchievements = $derived.by(() => {
		if (activeTab === 'all' || activeTab === 'this_race') return ACHIEVEMENTS;
		return ACHIEVEMENTS.filter((a) => a.category === activeTab);
	});

	const progressPct = $derived(
		achievementsStore.totalCount > 0
			? Math.round((achievementsStore.unlockedCount / achievementsStore.totalCount) * 100)
			: 0
	);

	function handleKeydown(e: KeyboardEvent) {
		if (!open) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			onClose();
		}
	}

	function formatTierLabel(tier: string): string {
		if (tier === 'meme') return 'FUN';
		return tier.toUpperCase();
	}

	function formatShortDate(ts: number): string {
		try {
			return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
		} catch {
			return '';
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="modal-backdrop"
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) onClose();
		}}
	>
		<div
			class="dos-window dos-window--dark ach-modal"
			role="dialog"
			aria-modal="true"
			aria-label="Achievements and Medals Trophy Case"
		>
			<div class="dos-titlebar">
				<span>
					TROPHY CASE — MEDALS ({achievementsStore.unlockedCount}/{achievementsStore.totalCount})
				</span>
				<button type="button" class="dos-btn dos-btn--sm" onclick={onClose}>[ CLOSE ]</button>
			</div>

			<div class="dos-body ach-body">
				<!-- Overall Progress Bar -->
				<div class="progress-card">
					<div class="progress-head">
						<span class="ega-text-yellow">
							UNLOCKED: {achievementsStore.unlockedCount} / {achievementsStore.totalCount} ({progressPct}%)
						</span>
						<span class="ega-text-cyan">
							TOTAL EARNED: {achievementsStore.totalMedalsEarned}
						</span>
					</div>
					<div class="progress-track" aria-hidden="true">
						<div class="progress-fill" style="width: {progressPct}%;"></div>
					</div>
				</div>

				<!-- Category Tabs -->
				<div class="tab-bar">
					{#if hasLiveRaceTab}
						<button
							type="button"
							class="dos-btn dos-btn--sm"
							class:dos-btn--active={activeTab === 'this_race'}
							onclick={() => (activeTab = 'this_race')}
						>
							[ THIS RACE ]
						</button>
					{/if}
					<button
						type="button"
						class="dos-btn dos-btn--sm"
						class:dos-btn--active={activeTab === 'all'}
						onclick={() => (activeTab = 'all')}
					>
						[ ALL ({ACHIEVEMENTS.length}) ]
					</button>
					<button
						type="button"
						class="dos-btn dos-btn--sm"
						class:dos-btn--active={activeTab === 'competition'}
						onclick={() => (activeTab = 'competition')}
					>
						[ RACE AWARDS ]
					</button>
					<button
						type="button"
						class="dos-btn dos-btn--sm"
						class:dos-btn--active={activeTab === 'stage'}
						onclick={() => (activeTab = 'stage')}
					>
						[ STAGE FEATS ]
					</button>
					<button
						type="button"
						class="dos-btn dos-btn--sm"
						class:dos-btn--active={activeTab === 'gameplay'}
						onclick={() => (activeTab = 'gameplay')}
					>
						[ MILESTONES ]
					</button>
				</div>

				{#if activeTab === 'this_race' && store}
					<div class="race-roster-medals">
						{#each store.rankedScoreboard as p (p.playerId)}
							{@const awards = p.achievements ?? []}
							{@const hex = rgbToHex(p.color)}
							<div class="race-player-card">
								<div class="race-player-head">
									<span>
										<span style="color: {hex}">[■]</span>
										<strong class="ega-text-white">{p.name}</strong>
										{#if p.playerId === store.selfId}
											<span class="ega-text-cyan">(YOU)</span>
										{/if}
									</span>
									<span class="ega-text-yellow">
										{awards.reduce((sum, a) => sum + a.count, 0)} MEDAL{awards.reduce((sum, a) => sum + a.count, 0) === 1 ? '' : 'S'}
									</span>
								</div>
								{#if awards.length === 0}
									<div class="race-player-empty">NO MEDALS EARNED IN THIS RACE YET.</div>
								{:else}
									<div class="race-player-badges">
										{#each awards as award (award.id)}
											{@const def = getAchievementDef(award.id)}
											<div class="race-award-pill">
												<MedalIcon id={award.id} count={award.count} size={22} />
												<div class="race-award-text">
													<span class="race-award-name">
														{def?.name ?? award.id}
														{#if award.count > 1}
															<span class="ega-text-yellow">×{award.count}</span>
														{/if}
													</span>
													{#if def}
														<span class="race-award-desc">{def.description}</span>
													{/if}
												</div>
											</div>
										{/each}
									</div>
								{/if}
							</div>
						{/each}
					</div>
				{:else}
					<div class="ach-grid">
						{#each filteredAchievements as ach (ach.id)}
							{@const rec = achievementsStore.getRecord(ach.id)}
							{@const unlocked = rec !== null}
							{@const nextReq = getAchievementRequirementText(ach.id, rec?.count ?? 0)}
							<div class="ach-card" class:ach-card--unlocked={unlocked}>
								<div class="ach-icon-col">
									<MedalIcon
										id={ach.id}
										count={rec?.count ?? 1}
										size={32}
										locked={!unlocked}
										showTooltip={false}
									/>
								</div>
								<div class="ach-info">
									<div class="ach-title-row">
										<span class="ach-name" class:ega-text-yellow={unlocked}>
											{ach.name}
										</span>
										<span class="tier-pill tier-pill--{ach.tier}">
											{formatTierLabel(ach.tier)}
										</span>
									</div>
									<div class="ach-desc">{ach.description}</div>
									{#if unlocked && nextReq.maxed}
										<div class="ach-next ega-text-cyan">COMPLETE · ONE-TIME MEDAL</div>
									{:else if unlocked && nextReq.isEscalated}
										<div class="ach-next">
											<span class="ega-text-yellow">NEXT (×{nextReq.nextRank}):</span>
											<span>{nextReq.description}</span>
										</div>
									{/if}
									<div class="ach-meta">
										{#if unlocked && rec}
											<span class="ega-text-green">
												EARNED {rec.count}× · {formatShortDate(rec.lastUnlockedAt)}
											</span>
										{:else}
											<span class="locked-tag">
												{ach.competitionOnly ? 'LOCKED · COMPETITION ONLY' : 'LOCKED · PRACTICE OR RACE'}
											</span>
										{/if}
									</div>
								</div>
							</div>
						{/each}
					</div>
				{/if}

				<div class="ach-footer">
					<span>EARN REPEATABLE MEDALS FOR ×2, ×3 STACKS! MEDALS EARNED IN RACES SHOW UNDER YOUR NAME.</span>
					{#if achievementsStore.unlockedCount > 0}
						<button
							type="button"
							class="dos-btn dos-btn--sm dos-btn--danger"
							onclick={() => achievementsStore.clearAllLocal()}
						>
							[ RESET LOCAL ]
						</button>
					{/if}
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		background-color: rgba(0, 0, 10, 0.78);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
	}

	.ach-modal {
		width: min(820px, 100%);
		max-height: min(88vh, 760px);
		display: flex;
		flex-direction: column;
		box-shadow: 10px 10px 0 var(--ega-black);
	}

	.ach-body {
		display: flex;
		flex-direction: column;
		gap: 10px;
		overflow-y: auto;
	}

	.progress-card {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
		padding: 8px 10px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.progress-head {
		display: flex;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 6px;
		font-size: 12px;
		font-weight: 700;
	}

	.progress-track {
		height: 10px;
		background-color: #101426;
		border: 1px solid var(--ega-dgrey);
	}

	.progress-fill {
		height: 100%;
		background-color: var(--ega-yellow);
		transition: width 220ms steps(8, end);
	}

	.tab-bar {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.ach-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}

	.ach-card {
		display: flex;
		gap: 10px;
		align-items: flex-start;
		padding: 8px 10px;
		background-color: #050814;
		border: 2px solid var(--ega-dgrey);
		opacity: 0.78;
	}

	.ach-card--unlocked {
		opacity: 1;
		border-color: var(--ega-cyan);
		background-color: #071226;
	}

	.ach-icon-col {
		padding-top: 2px;
	}

	.ach-info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.ach-title-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 6px;
	}

	.ach-name {
		font-weight: 700;
		font-size: 12px;
		color: var(--ega-white);
	}

	.tier-pill {
		font-size: 9px;
		font-weight: 700;
		padding: 1px 4px;
		border: 1px solid currentColor;
		flex-shrink: 0;
	}

	.tier-pill--gold {
		color: var(--ega-yellow);
	}

	.tier-pill--silver {
		color: var(--ega-lcyan);
	}

	.tier-pill--bronze {
		color: #ffaa55;
	}

	.tier-pill--meme {
		color: var(--ega-lmagenta);
	}

	.ach-desc {
		font-size: 11px;
		color: var(--ega-lgrey);
		line-height: 1.3;
	}

	.ach-next {
		font-size: 10px;
		line-height: 1.3;
		color: var(--ega-white);
		padding: 3px 5px;
		background-color: #0b1126;
		border-left: 2px solid var(--ega-yellow);
	}

	.ach-meta {
		font-size: 10px;
		margin-top: 2px;
	}

	.locked-tag {
		color: var(--ega-dgrey);
	}

	.race-roster-medals {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.race-player-card {
		background-color: #050814;
		border: 2px solid var(--ega-dgrey);
		padding: 8px 10px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.race-player-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		border-bottom: 1px solid var(--ega-dgrey);
		padding-bottom: 5px;
	}

	.race-player-empty {
		font-size: 11px;
		color: var(--ega-dgrey);
	}

	.race-player-badges {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px;
	}

	.race-award-pill {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 7px;
		background-color: var(--ega-black);
		border: 1px solid var(--ega-cyan);
	}

	.race-award-text {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.race-award-name {
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-white);
	}

	.race-award-desc {
		font-size: 10px;
		color: var(--ega-lgrey);
	}

	.ach-footer {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		font-size: 11px;
		color: var(--ega-lgrey);
		padding-top: 4px;
		border-top: 1px solid var(--ega-dgrey);
	}

	@media (max-width: 640px) {
		.ach-grid,
		.race-player-badges {
			grid-template-columns: 1fr;
		}
		.ach-modal {
			max-height: 92vh;
		}
	}
</style>
