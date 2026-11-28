<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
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

	const store = new RaceStore();
	let configOpen = $state(false);
	let highScoresOpen = $state(false);

	const roomId = $derived((page.params.roomId ?? 'KEEN01').toUpperCase());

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

		window.addEventListener('error', onWinError);
		window.addEventListener('unhandledrejection', onRejection);
		return () => {
			window.removeEventListener('error', onWinError);
			window.removeEventListener('unhandledrejection', onRejection);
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

<HighScoresModal
	open={highScoresOpen}
	onClose={() => (highScoresOpen = false)}
	initialEpisode={store.episode}
/>

<PeerStageNotifications {store} />

<div class="race-shell">
	<header class="dos-window topbar">
		<div class="dos-titlebar">
			<span>C:\KEEN\RACE&gt; ROOM: {roomId} <span class="dos-cursor"></span></span>
			<div class="topbar-actions">
				<button type="button" class="dos-btn config-btn" onclick={() => (highScoresOpen = true)}>
					[ HIGH SCORES ]
				</button>
				<button type="button" class="dos-btn config-btn" onclick={() => (configOpen = true)}>
					[ CONFIG / ASSETS ]
				</button>
				<a href="/" class="exit-link">[ ESC: EXIT TO DOS ]</a>
			</div>
		</div>
	</header>

	<DosErrorModal {store} />

	<div class="race-grid">
		<div class="main-col">
			{#if store.assetsInitialized && !store.hasEpisodeAssets}
				<AssetDropzone {store} selectedEpisode={store.episode} />
			{/if}
			<GameCanvas {store} onOpenConfig={() => (configOpen = true)} />
			<OverworldMap {store} />
		</div>

		<div class="side-col">
			<SplitsHud {store} />
			{#if store.showLiveScoreboard}
				<Scoreboard {store} />
			{:else}
				<RaceLobby {store} />
			{/if}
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
	}
</style>
