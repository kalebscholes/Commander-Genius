<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { RaceStore, type CompletedArcadeSubmission } from '#lib/net/raceStore.svelte';
	import type { VorticonEpisode } from '#lib/net/protocol';
	import AssetDropzone from '#lib/components/AssetDropzone.svelte';
	import ConfigModal from '#lib/components/ConfigModal.svelte';
	import HighScoresModal from '#lib/components/HighScoresModal.svelte';
	import ArcadeInitialsModal from '#lib/components/ArcadeInitialsModal.svelte';
	import AchievementsModal from '#lib/components/AchievementsModal.svelte';
	import LeavePracticeModal from '#lib/components/LeavePracticeModal.svelte';
	import GameCanvas from '#lib/components/GameCanvas.svelte';
	import OverworldMap from '#lib/components/OverworldMap.svelte';
	import PracticeControls from '#lib/components/PracticeControls.svelte';
	import SaveStatesPanel from '#lib/components/SaveStatesPanel.svelte';
	import DosErrorModal from '#lib/components/DosErrorModal.svelte';
	import PeerStageNotifications from '#lib/components/PeerStageNotifications.svelte';
	import MedalIcon from '#lib/components/MedalIcon.svelte';
	import { achievementsStore } from '#lib/achievements/achievementsStore.svelte';
	import { getAchievementDef } from '#lib/achievements/catalog';
	import { pwaStore } from '#lib/pwa/pwaStore.svelte';

	type PendingNavTarget =
		| { kind: 'internal'; path: string }
		| { kind: 'external'; href: string }
		| { kind: 'back' }
		| null;

	const store = new RaceStore();
	let configOpen = $state(false);
	let highScoresOpen = $state(false);
	let arcadeHighlight = $state<CompletedArcadeSubmission | null>(null);
	let achievementsOpen = $state(false);
	let leaveModalOpen = $state(false);
	let allowLeaveNavigation = $state(false);
	let pendingNavTarget = $state<PendingNavTarget>(null);

	function handleArcadeScoreSubmitted(result: CompletedArcadeSubmission) {
		arcadeHighlight = result;
		highScoresOpen = true;
	}

	function openManualLeaderboard() {
		arcadeHighlight = null;
		highScoresOpen = true;
	}

	function closeLeaderboard() {
		highScoresOpen = false;
		arcadeHighlight = null;
	}

	function openLeaveModal(target: PendingNavTarget = null) {
		if (!store.isActiveGame) return;
		pendingNavTarget = target;
		store.setExternalPause(true);
		leaveModalOpen = true;
	}

	function cancelLeave() {
		leaveModalOpen = false;
		pendingNavTarget = null;
		store.setExternalPause(false);
		store.focusGameCanvas();
	}

	function finishLeaving() {
		const target = pendingNavTarget;
		leaveModalOpen = false;
		pendingNavTarget = null;
		allowLeaveNavigation = true;
		store.setExternalPause(false);
		store.disconnect();
		if (target?.kind === 'external') {
			window.location.assign(target.href);
			return;
		}
		if (target?.kind === 'back') {
			window.history.back();
			return;
		}
		void goto(target?.kind === 'internal' ? target.path : '/');
	}

	async function confirmQuickSaveAndLeave() {
		const ok = await store.quickSave();
		if (!ok) return;
		finishLeaving();
	}

	function confirmLeaveWithoutSaving() {
		finishLeaving();
	}

	function handleExitClick(e: MouseEvent) {
		if (store.isActiveGame) {
			e.preventDefault();
			openLeaveModal({ kind: 'internal', path: '/' });
		}
	}

	$effect(() => {
		if (leaveModalOpen && !store.isActiveGame && !store.saveBusy) {
			leaveModalOpen = false;
			pendingNavTarget = null;
			store.setExternalPause(false);
		}
	});

	beforeNavigate((nav) => {
		if (store.isActiveGame && !allowLeaveNavigation) {
			nav.cancel();
			let target: PendingNavTarget = null;
			if (nav.type === 'popstate') {
				target = { kind: 'back' };
			} else if (nav.to?.url) {
				if (nav.to.url.origin === window.location.origin) {
					target = {
						kind: 'internal',
						path: `${nav.to.url.pathname}${nav.to.url.search}${nav.to.url.hash}`
					};
				} else {
					target = { kind: 'external', href: nav.to.url.href };
				}
			}
			openLeaveModal(target);
		}
	});

	onMount(() => {
		const epParam = Number(page.url.searchParams.get('ep'));
		const initialEp: VorticonEpisode | undefined =
			epParam === 1 || epParam === 2 || epParam === 3 ? epParam : undefined;
		store.enterPractice(initialEp);

		const onWinError = (ev: ErrorEvent) => {
			store.pushError('SYS', 'ERR_UNCAUGHT', ev.message || 'UNHANDLED RUNTIME EXCEPTION');
		};
		const onRejection = (ev: PromiseRejectionEvent) => {
			const reason = ev.reason instanceof Error ? ev.reason.message : String(ev.reason);
			store.pushError('SYS', 'ERR_PROMISE', reason);
		};
		const onBeforeUnload = (ev: BeforeUnloadEvent) => {
			if (store.isActiveGame && !allowLeaveNavigation) {
				openLeaveModal(null);
				ev.preventDefault();
				ev.returnValue = '';
			}
		};

		window.addEventListener('error', onWinError);
		window.addEventListener('unhandledrejection', onRejection);
		window.addEventListener('beforeunload', onBeforeUnload);
		return () => {
			window.removeEventListener('error', onWinError);
			window.removeEventListener('unhandledrejection', onRejection);
			window.removeEventListener('beforeunload', onBeforeUnload);
		};
	});

	onDestroy(() => {
		store.disconnect();
	});
</script>

<ConfigModal
	open={configOpen}
	onClose={() => (configOpen = false)}
	{store}
	selectedEpisode={store.episode}
/>

<ArcadeInitialsModal {store} onSubmitted={handleArcadeScoreSubmitted} />

<HighScoresModal
	open={highScoresOpen}
	onClose={closeLeaderboard}
	initialEpisode={arcadeHighlight?.episode ?? store.episode}
	initialSourceTab={arcadeHighlight?.sourceTab}
	highlightEntryId={arcadeHighlight?.entryId ?? null}
	highlightBanner={arcadeHighlight
		? {
				playerName: arcadeHighlight.playerName,
				globalRank: arcadeHighlight.globalRank,
				localRank: arcadeHighlight.localRank,
				isGlobalTop10: arcadeHighlight.isGlobalTop10,
				unlockedHallOfFamer: arcadeHighlight.unlockedHallOfFamer
			}
		: null}
/>

<AchievementsModal open={achievementsOpen} onClose={() => (achievementsOpen = false)} {store} />

<LeavePracticeModal
	open={leaveModalOpen}
	{store}
	onCancel={cancelLeave}
	onQuickSaveAndLeave={() => void confirmQuickSaveAndLeave()}
	onLeaveWithoutSaving={confirmLeaveWithoutSaving}
/>

<PeerStageNotifications {store} />

<div class="practice-shell">
	<header class="dos-window topbar">
		<div class="dos-titlebar">
			<span>
				SOLO PRACTICE — EPISODE {store.episode}
				<span class="dos-cursor"></span>
			</span>
			<div class="topbar-actions">
				<span class="practice-pill">
					{!pwaStore.isOnline
						? 'OFFLINE MODE'
						: pwaStore.offlineReady
							? 'SOLO · OFFLINE READY'
							: 'SOLO OFFLINE'}
				</span>
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					onclick={() => (achievementsOpen = true)}
				>
					[ MEDALS ({achievementsStore.unlockedCount}/{achievementsStore.totalCount}) ]
				</button>
				<button type="button" class="dos-btn dos-btn--sm" onclick={openManualLeaderboard}>
					[ LEADERBOARD ]
				</button>
				<button type="button" class="dos-btn dos-btn--sm" onclick={() => (configOpen = true)}>
					[ SETTINGS ]
				</button>
				<a href="/" class="exit-link" onclick={handleExitClick}>[ HOME ]</a>
			</div>
		</div>
	</header>

	<DosErrorModal {store} />

	<div class="practice-grid">
		<div class="main-col" class:main-col--fullscreen={store.isFullscreen}>
			{#if store.assetsInitialized && !store.hasEpisodeAssets}
				<AssetDropzone {store} selectedEpisode={store.episode} />
			{/if}
			<GameCanvas {store} onOpenConfig={() => (configOpen = true)} />
		</div>

		<div class="side-col">
			<PracticeControls {store} />
			<section class="dos-window session-medals-panel">
				<div class="dos-titlebar">
					<span>SESSION MEDALS ({achievementsStore.sessionAwards.length})</span>
					<button
						type="button"
						class="dos-btn dos-btn--sm"
						onclick={() => (achievementsOpen = true)}
					>
						[ TROPHY CASE {achievementsStore.unlockedCount}/{achievementsStore.totalCount} ]
					</button>
				</div>
				<div class="dos-body session-medals-body">
					{#if achievementsStore.sessionAwards.length === 0}
						<div class="session-medals-empty">
							CLEAR STAGES OR PULL OFF TRICKS TO EARN ANIMATED MEDALS THIS SESSION!
						</div>
					{:else}
						<div class="session-medals-grid">
							{#each achievementsStore.sessionAwards as award (award.id)}
								{@const def = getAchievementDef(award.id)}
								<div
									class="session-medal-chip"
									title={def ? `${def.name} — ${def.description}` : award.id}
								>
									<MedalIcon id={award.id} count={award.count} size={22} />
									<span class="session-medal-label">
										{def?.name ?? award.id}
										{#if award.count > 1}
											<span class="ega-text-yellow">×{award.count}</span>
										{/if}
									</span>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</section>
			<SaveStatesPanel {store} />
			<OverworldMap {store} />
		</div>
	</div>
</div>

<style>
	.practice-shell {
		max-width: 1380px;
		margin: 0 auto;
		padding: 14px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.topbar-actions {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 10px;
	}

	.practice-pill {
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-black);
		background-color: var(--ega-yellow);
		padding: 2px 6px;
	}

	.exit-link {
		color: var(--ega-black);
		font-weight: 700;
	}

	.exit-link:hover {
		color: var(--ega-yellow);
		text-decoration: none;
	}

	.practice-grid {
		display: grid;
		grid-template-columns: minmax(0, 1.55fr) minmax(320px, 1fr);
		gap: 14px;
		align-items: start;
	}

	.main-col,
	.side-col {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	.main-col {
		position: sticky;
		top: 14px;
		z-index: 30;
	}

	.main-col--fullscreen {
		position: static;
		z-index: auto;
	}

	.session-medals-body {
		padding: 8px 10px;
	}

	.session-medals-empty {
		font-size: 11px;
		color: var(--ega-lgrey);
		text-align: center;
		padding: 4px 2px;
	}

	.session-medals-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.session-medal-chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 3px 7px 3px 4px;
		background-color: var(--ega-black);
		border: 1px solid var(--ega-dgrey);
		font-size: 11px;
		color: var(--ega-white);
	}

	.session-medal-label {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-weight: 700;
	}

	@media (max-width: 980px) {
		.practice-grid {
			grid-template-columns: 1fr;
		}

		.main-col {
			position: static;
			z-index: auto;
		}
	}
</style>
