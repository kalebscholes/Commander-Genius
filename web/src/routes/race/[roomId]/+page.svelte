<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { RaceStore } from '#lib/net/raceStore.svelte';
	import type { VorticonEpisode } from '#lib/net/protocol';
	import AssetDropzone from '#lib/components/AssetDropzone.svelte';
	import ConfigModal from '#lib/components/ConfigModal.svelte';
	import HighScoresModal from '#lib/components/HighScoresModal.svelte';
	import RaceLobby from '#lib/components/RaceLobby.svelte';
	import GameCanvas from '#lib/components/GameCanvas.svelte';
	import OverworldMap from '#lib/components/OverworldMap.svelte';
	import SplitsHud from '#lib/components/SplitsHud.svelte';
	import Scoreboard from '#lib/components/Scoreboard.svelte';
	import DosErrorModal from '#lib/components/DosErrorModal.svelte';
	import PeerStageNotifications from '#lib/components/PeerStageNotifications.svelte';
	import DropOutModal from '#lib/components/DropOutModal.svelte';

	const store = new RaceStore();
	let configOpen = $state(false);
	let highScoresOpen = $state(false);
	let dropOutModalOpen = $state(false);
	let allowLeaveNavigation = $state(false);

	const roomId = $derived((page.params.roomId ?? 'KEEN01').toUpperCase());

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
	<meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />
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
			<span>C:\KEEN\RACE&gt; ROOM: {roomId} <span class="dos-cursor"></span></span>
			<div class="topbar-actions">
				{#if store.canDropOut}
					<button type="button" class="dos-btn dos-btn--danger config-btn" onclick={openDropOutModal}>
						[ DROP OUT ]
					</button>
				{/if}
				<button type="button" class="dos-btn config-btn" onclick={() => (highScoresOpen = true)}>
					[ HIGH SCORES ]
				</button>
				<button type="button" class="dos-btn config-btn" onclick={() => (configOpen = true)}>
					[ CONFIG / ASSETS ]
				</button>
				<a href="/" class="exit-link" onclick={handleExitClick}>[ ESC: EXIT TO DOS ]</a>
			</div>
		</div>
	</header>

	<DosErrorModal {store} />

	<div class="race-grid">
		<div class="main-col">
			{#if store.assetsInitialized && !store.hasEpisodeAssets}
				<AssetDropzone {store} selectedEpisode={store.episode} />
			{/if}
			<GameCanvas
				{store}
				onOpenConfig={() => (configOpen = true)}
				onRequestDropOut={openDropOutModal}
				onLeaveRoom={confirmLeaveRoom}
			/>
			<OverworldMap {store} />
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
		gap: 10px;
	}

	.config-btn {
		padding: 1px 8px;
		font-size: 11px;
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
	.side-col {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}

	@media (max-width: 980px) {
		.race-grid {
			grid-template-columns: 1fr;
		}

		.side-col {
			display: contents;
		}

		.clock-slot {
			order: -1;
		}

		.main-col {
			order: 0;
		}

		.panel-slot {
			order: 1;
		}
	}
</style>
