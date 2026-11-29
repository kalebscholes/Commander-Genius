<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { page } from '$app/state';
	import { RaceStore } from '#lib/net/raceStore.svelte';
	import type { VorticonEpisode } from '#lib/net/protocol';
	import AssetDropzone from '#lib/components/AssetDropzone.svelte';
	import ConfigModal from '#lib/components/ConfigModal.svelte';
	import HighScoresModal from '#lib/components/HighScoresModal.svelte';
	import GameCanvas from '#lib/components/GameCanvas.svelte';
	import OverworldMap from '#lib/components/OverworldMap.svelte';
	import PracticeControls from '#lib/components/PracticeControls.svelte';
	import SaveStatesPanel from '#lib/components/SaveStatesPanel.svelte';
	import DosErrorModal from '#lib/components/DosErrorModal.svelte';

	const store = new RaceStore();
	let configOpen = $state(false);
	let highScoresOpen = $state(false);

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

<div class="practice-shell">
	<header class="dos-window topbar">
		<div class="dos-titlebar">
			<span>
				SOLO PRACTICE — EPISODE {store.episode}
				<span class="dos-cursor"></span>
			</span>
			<div class="topbar-actions">
				<span class="practice-pill">SOLO OFFLINE</span>
				<button type="button" class="dos-btn dos-btn--sm" onclick={() => (highScoresOpen = true)}>
					[ LEADERBOARD ]
				</button>
				<button type="button" class="dos-btn dos-btn--sm" onclick={() => (configOpen = true)}>
					[ SETTINGS ]
				</button>
				<a href="/" class="exit-link">[ HOME ]</a>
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
