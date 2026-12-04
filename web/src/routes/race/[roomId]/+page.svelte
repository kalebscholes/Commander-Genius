<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import { RaceStore, type CompletedArcadeSubmission } from '#lib/net/raceStore.svelte';
	import type { VorticonEpisode } from '#lib/net/protocol';
	import { DIFFICULTY_META, EPISODE_META, formatLevelName } from '#lib/theme/ega';
	import AssetDropzone from '#lib/components/AssetDropzone.svelte';
	import ConfigModal from '#lib/components/ConfigModal.svelte';
	import HighScoresModal from '#lib/components/HighScoresModal.svelte';
	import ArcadeInitialsModal from '#lib/components/ArcadeInitialsModal.svelte';
	import AchievementsModal from '#lib/components/AchievementsModal.svelte';
	import RaceLobby from '#lib/components/RaceLobby.svelte';
	import GameCanvas from '#lib/components/GameCanvas.svelte';
	import OverworldMap from '#lib/components/OverworldMap.svelte';
	import SplitsHud from '#lib/components/SplitsHud.svelte';
	import Scoreboard from '#lib/components/Scoreboard.svelte';
	import DosErrorModal from '#lib/components/DosErrorModal.svelte';
	import PeerStageNotifications from '#lib/components/PeerStageNotifications.svelte';
	import DropOutModal from '#lib/components/DropOutModal.svelte';
	import { achievementsStore } from '#lib/achievements/achievementsStore.svelte';
	import { pwaStore } from '#lib/pwa/pwaStore.svelte';

	let { data }: PageProps = $props();

	const store = new RaceStore();
	let configOpen = $state(false);
	let highScoresOpen = $state(false);
	let arcadeHighlight = $state<CompletedArcadeSubmission | null>(null);
	let achievementsOpen = $state(false);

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

	type PendingNavTarget =
		| { kind: 'internal'; path: string }
		| { kind: 'external'; href: string }
		| { kind: 'back' }
		| null;

	let dropOutModalOpen = $state(false);
	let allowLeaveNavigation = $state(false);
	let pendingNavTarget = $state<PendingNavTarget>(null);

	const roomId = $derived((page.params.roomId ?? data.roomId ?? 'KEEN01').toUpperCase());

	const ogMeta = $derived.by(() => {
		if (!store.connected) {
			return data.og;
		}
		const epMeta = EPISODE_META[store.episode];
		const levelLabel = formatLevelName(store.episode, store.startLevel);
		const diffLabel = DIFFICULTY_META[store.difficulty].label;
		const modeLabel = store.raceMode === 'level_by_level' ? 'Level-by-Level' : 'Full Episode';
		const count = store.players.length;
		const title = `KEEN RACE [${roomId}] — ${epMeta.code}: ${epMeta.title} · ${levelLabel}`;
		const description =
			`Join Commander Genius Ghost Race room ${roomId} · ` +
			`${epMeta.code} (${epMeta.title}) · ${levelLabel} · ${diffLabel} · ${modeLabel}` +
			(count > 0 ? ` · ${count} racer${count === 1 ? '' : 's'} in room` : '');
		const origin = typeof window !== 'undefined' ? window.location.origin : '';
		return {
			title,
			description,
			image: `${origin}/og-ep${store.episode}.png`,
			imageAlt: `Commander Genius Ghost Race — ${epMeta.code}: ${epMeta.title}`,
			url: data.og.url
		};
	});

	function openDropOutModal(target: PendingNavTarget = null) {
		if (!store.isActiveGame) return;
		pendingNavTarget = target;
		store.setExternalPause(true);
		dropOutModalOpen = true;
	}

	function cancelDropOut() {
		dropOutModalOpen = false;
		pendingNavTarget = null;
		store.setExternalPause(false);
		store.focusGameCanvas();
	}

	function confirmForfeit() {
		dropOutModalOpen = false;
		pendingNavTarget = null;
		store.setExternalPause(false);
		store.forfeitRace();
	}

	function confirmLeaveRoom() {
		const target = pendingNavTarget;
		dropOutModalOpen = false;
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

	function handleExitClick(e: MouseEvent) {
		if (store.isActiveGame) {
			e.preventDefault();
			openDropOutModal({ kind: 'internal', path: '/' });
		}
	}

	$effect(() => {
		if (dropOutModalOpen && !store.isActiveGame) {
			dropOutModalOpen = false;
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
			openDropOutModal(target);
		}
	});

	onMount(() => {
		const epParam = Number(page.url.searchParams.get('ep'));
		const initialEp: VorticonEpisode | undefined =
			epParam === 1 || epParam === 2 || epParam === 3 ? epParam : undefined;
		store.connect(roomId, initialEp);

		const onWinError = (ev: ErrorEvent) => {
			store.pushError('SYS', 'ERR_UNCAUGHT', ev.message || 'UNHANDLED RUNTIME EXCEPTION');
		};
		const onRejection = (ev: PromiseRejectionEvent) => {
			const reason = ev.reason instanceof Error ? ev.reason.message : String(ev.reason);
			store.pushError('SYS', 'ERR_PROMISE', reason);
		};
		const onBeforeUnload = (ev: BeforeUnloadEvent) => {
			if (store.isActiveGame && !allowLeaveNavigation) {
				openDropOutModal(null);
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

<svelte:head>
	<title>{ogMeta.title}</title>
	<meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="KEEN\RACE.EXE — Commander Genius" />
	<meta property="og:title" content={ogMeta.title} />
	<meta property="og:description" content={ogMeta.description} />
	<meta property="og:url" content={ogMeta.url} />
	<meta property="og:image" content={ogMeta.image} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={ogMeta.imageAlt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={ogMeta.title} />
	<meta name="twitter:description" content={ogMeta.description} />
	<meta name="twitter:image" content={ogMeta.image} />
</svelte:head>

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

<DropOutModal
	open={dropOutModalOpen}
	{store}
	onCancel={cancelDropOut}
	onForfeit={confirmForfeit}
	onLeaveRoom={confirmLeaveRoom}
/>

<PeerStageNotifications {store} />

{#if !pwaStore.isOnline && !store.connected}
	<div class="offline-gate-backdrop" role="dialog" aria-modal="true" aria-label="Internet connection required">
		<div class="dos-window offline-gate-card">
			<div class="dos-titlebar offline-gate-titlebar">
				<span>CONNECTION REQUIRED — ONLINE PLAY</span>
				<span>OFFLINE</span>
			</div>
			<div class="dos-body offline-gate-body">
				<p class="ega-text-yellow offline-gate-lead">
					ONLINE GHOST RACES REQUIRE AN INTERNET CONNECTION.
				</p>
				<p class="offline-gate-sub">
					WAITING FOR NETWORK TO RECONNECT TO ROOM <strong>{roomId}</strong>... YOU CAN ALSO JUMP
					INTO SOLO PRACTICE OFFLINE RIGHT NOW.
				</p>
				<div class="offline-gate-actions">
					<a href="/practice?ep={store.episode}" class="dos-btn dos-btn--primary">
						[ PLAY SOLO PRACTICE OFFLINE ]
					</a>
					<button type="button" class="dos-btn" onclick={confirmLeaveRoom}>
						[ BACK TO HOME ]
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}

<div class="race-shell">
	<header class="dos-window topbar">
		<div class="dos-titlebar">
			<span>RACE ROOM: {roomId} <span class="dos-cursor"></span></span>
			<div class="topbar-actions">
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

	<div class="race-grid">
		<div class="main-col" class:main-col--fullscreen={store.isFullscreen}>
			{#if store.assetsInitialized && !store.hasEpisodeAssets}
				<AssetDropzone {store} selectedEpisode={store.episode} />
			{/if}
			<GameCanvas
				{store}
				onOpenConfig={() => (configOpen = true)}
				onRequestDropOut={openDropOutModal}
				onLeaveRoom={confirmLeaveRoom}
			/>
		</div>

		<div class="side-col">
			<div class="clock-slot">
				<SplitsHud {store} />
			</div>
			<div class="panel-slot">
				{#if store.showLiveScoreboard}
					<Scoreboard
						{store}
						onRequestDropOut={openDropOutModal}
						onLeaveRoom={confirmLeaveRoom}
					/>
				{:else}
					<RaceLobby {store} onRequestDropOut={openDropOutModal} />
				{/if}
				<OverworldMap {store} />
			</div>
		</div>
	</div>
</div>

<style>
	.offline-gate-backdrop {
		position: fixed;
		inset: 0;
		z-index: 88;
		background-color: rgba(0, 0, 24, 0.86);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
	}

	.offline-gate-card {
		width: 100%;
		max-width: 540px;
		border-color: var(--ega-yellow);
	}

	.offline-gate-titlebar {
		background-color: var(--ega-brown);
		color: var(--ega-yellow);
	}

	.offline-gate-body {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 12px;
		padding: 18px 16px;
	}

	.offline-gate-lead {
		margin: 0;
		font-size: 14px;
		font-weight: 700;
	}

	.offline-gate-sub {
		margin: 0;
		font-size: 12px;
		color: var(--ega-lgrey);
		line-height: 1.5;
	}

	.offline-gate-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 10px;
		margin-top: 4px;
	}

	.race-shell {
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

	.exit-link {
		color: var(--ega-black);
		font-weight: 700;
	}

	.exit-link:hover {
		color: var(--ega-yellow);
		text-decoration: none;
	}

	.race-grid {
		display: grid;
		grid-template-columns: minmax(0, 1.55fr) minmax(320px, 1fr);
		gap: 14px;
		align-items: start;
	}

	.main-col,
	.side-col,
	.panel-slot {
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

	.clock-slot {
		position: sticky;
		top: 14px;
		z-index: 45;
	}

	@media (max-width: 980px) {
		.race-grid {
			grid-template-columns: 1fr;
		}

		.side-col {
			display: contents;
		}

		.clock-slot {
			position: static;
			order: -1;
		}

		.main-col {
			order: 0;
			position: sticky;
			top: 38px;
			z-index: 35;
		}

		.main-col--fullscreen {
			position: static;
			z-index: auto;
		}

		.panel-slot {
			order: 1;
		}
	}
</style>
