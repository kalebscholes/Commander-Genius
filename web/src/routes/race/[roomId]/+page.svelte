<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import { RaceStore } from '#lib/net/raceStore.svelte';
	import type { VorticonEpisode } from '#lib/net/protocol';
	import { DIFFICULTY_META, EPISODE_META, formatLevelName } from '#lib/theme/ega';
	import AssetDropzone from '#lib/components/AssetDropzone.svelte';
	import ConfigModal from '#lib/components/ConfigModal.svelte';
	import HighScoresModal from '#lib/components/HighScoresModal.svelte';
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

	let { data }: PageProps = $props();

	const store = new RaceStore();
	let configOpen = $state(false);
	let highScoresOpen = $state(false);
	let achievementsOpen = $state(false);
	let dropOutModalOpen = $state(false);
	let allowLeaveNavigation = $state(false);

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

	function openDropOutModal() {
		if (!store.canDropOut) return;
		dropOutModalOpen = true;
	}

	function cancelDropOut() {
		dropOutModalOpen = false;
		store.focusGameCanvas();
	}

	function confirmForfeit() {
		dropOutModalOpen = false;
		store.forfeitRace();
	}

	function confirmLeaveRoom() {
		dropOutModalOpen = false;
		allowLeaveNavigation = true;
		store.disconnect();
		void goto('/');
	}

	function handleExitClick(e: MouseEvent) {
		if (store.canDropOut) {
			e.preventDefault();
			dropOutModalOpen = true;
		}
	}

	beforeNavigate((nav) => {
		if (store.canDropOut && !allowLeaveNavigation) {
			nav.cancel();
			dropOutModalOpen = true;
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
			if (store.canDropOut && !allowLeaveNavigation) {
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

<HighScoresModal
	open={highScoresOpen}
	onClose={() => (highScoresOpen = false)}
	initialEpisode={store.episode}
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
				<button type="button" class="dos-btn dos-btn--sm" onclick={() => (highScoresOpen = true)}>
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
