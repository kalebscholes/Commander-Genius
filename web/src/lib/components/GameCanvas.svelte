<script lang="ts">
	import { onMount } from 'svelte';
	import type { RaceStore } from '../net/raceStore.svelte';
	import { saveStateVault } from '../practice/saveStateVault.svelte';
	import { formatMoveBindingLabel, formatSdlKeyLabel } from '../input/keybindings';
	import GhostOverlay from './GhostOverlay.svelte';

	interface Props {
		store: RaceStore;
		onOpenConfig?: () => void;
	}

	let { store, onOpenConfig }: Props = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state();
	let scanlinesEnabled = $state(true);
	let initError = $state<string | null>(null);

	const countdownSec = $derived(Math.ceil(store.countdownRemainingMs / 1000));
	const hasQuickSave = $derived(saveStateVault.getQuickSave(store.episode) !== null);
	const moveLabel = $derived(formatMoveBindingLabel(store.activeBindings, store.browserOS));
	const jumpLabel = $derived(formatSdlKeyLabel(store.activeBindings.jump, store.browserOS));
	const pogoLabel = $derived(formatSdlKeyLabel(store.activeBindings.pogo, store.browserOS));
	const fireLabel = $derived(formatSdlKeyLabel(store.activeBindings.fire, store.browserOS));
	const statusLabel = $derived(formatSdlKeyLabel(store.activeBindings.status, store.browserOS));
	const menuLabel = $derived(formatSdlKeyLabel(store.activeBindings.back, store.browserOS));

	onMount(() => {
		if (!canvasEl) return;
		store.initWasm(canvasEl).catch((err) => {
			initError = err instanceof Error ? err.message : 'FAILED TO LOAD WASM ENGINE';
		});
	});

	function focusCanvas() {
		canvasEl?.focus();
	}
</script>

<section class="dos-window">
	<div class="dos-titlebar">
		<span>VGA/EGA DISPLAY — 320x200 PIXEL-PERFECT</span>
		<div class="toolbar-actions">
			{#if !store.engineStarted}
				<button
					type="button"
					class="dos-btn dos-btn--primary"
					disabled={!store.wasmReady || !store.hasEpisodeAssets}
					onclick={() => store.launchEngine()}
				>
					{#if !store.wasmReady}
						[ LOADING WASM... ]
					{:else if !store.hasEpisodeAssets}
						[ NEED EP{store.episode} FILES ]
					{:else}
						[ BOOT KEEN{store.episode}.EXE ]
					{/if}
				</button>
			{/if}
			{#if store.practiceMode}
				<button
					type="button"
					class="dos-btn"
					disabled={!store.inGameplay || store.saveBusy}
					title="Quick Save ([)"
					onclick={() => void store.quickSave()}
				>
					[ [: Q-SAVE ]
				</button>
				<button
					type="button"
					class="dos-btn"
					disabled={!hasQuickSave || store.saveBusy || !store.wasmReady}
					title="Quick Load (])"
					onclick={() => void store.quickLoad()}
				>
					[ ]: Q-LOAD ]
				</button>
			{:else}
				<button
					type="button"
					class="dos-btn"
					onclick={() => store.toggleGhostLabels()}
				>
					{store.showGhostLabels ? '[ LABELS: ON ]' : '[ LABELS: OFF ]'}
				</button>
			{/if}
			<button
				type="button"
				class="dos-btn"
				onclick={() => (scanlinesEnabled = !scanlinesEnabled)}
			>
				{scanlinesEnabled ? '[ CRT: ON ]' : '[ CRT: OFF ]'}
			</button>
			<button type="button" class="dos-btn" onclick={focusCanvas}> [ FOCUS KEYS ] </button>
		</div>
	</div>

	<div class="dos-body">
		{#if initError}
			<div class="ega-text-red">&gt; WASM INIT ERROR: {initError}</div>
		{/if}

		<div class="dos-crt-frame" onclick={focusCanvas} role="presentation">
			<canvas
				bind:this={canvasEl}
				id="canvas"
				class="dos-crt-canvas"
				width="640"
				height="480"
				tabindex="0"
				oncontextmenu={(e) => e.preventDefault()}
			></canvas>

			{#if store.engineStarted && store.showGhostLabels && !store.practiceMode}
				<GhostOverlay
					markers={store.ghostMarkers}
					localLevelId={store.localTelemetry?.levelId ?? -1}
				/>
			{/if}

			{#if scanlinesEnabled}
				<div class="dos-scanlines"></div>
			{/if}

			{#if !store.engineStarted}
				<div class="canvas-overlay">
					<div class="dos-window dos-window--dark overlay-card">
						<div class="dos-titlebar">{store.practiceMode ? 'PRACTICE STANDBY' : 'STANDBY'}</div>
						<div class="dos-body overlay-body">
							{#if !store.wasmReady}
								<p class="ega-text-cyan">INITIALIZING WEBASSEMBLY RUNTIME...</p>
							{:else if !store.hasEpisodeAssets}
								<p class="ega-text-yellow">
									DROP EPISODE {store.episode} FILES ABOVE TO BOOT COMMANDER GENIUS.
								</p>
								{#if onOpenConfig}
									<button type="button" class="dos-btn" onclick={onOpenConfig}>
										[ OPEN ASSET CONFIG ]
									</button>
								{/if}
							{:else if store.practiceMode}
								<p class="ega-text-green">
									ASSETS READY. WARP TO ANY STAGE, LOAD A SAVED STATE ON THE RIGHT, OR BOOT THE TITLE SCREEN.
								</p>
								<div class="overlay-btn-row">
									<button
										type="button"
										class="dos-btn dos-btn--primary"
										onclick={() => store.startPracticeStage(store.startLevel)}
									>
										[ START PRACTICE ]
									</button>
									<button
										type="button"
										class="dos-btn"
										onclick={() => store.launchEngine()}
									>
										[ BOOT KEEN{store.episode}.EXE ]
									</button>
								</div>
							{:else if store.connected && !store.allPlayersReady}
								<p class="ega-text-yellow">
									ASSETS LOADED. ALL RACERS MUST PRESS [ {store.lobbyHotkeys.readyLabel} - READY UP ] ({store.readyCount}/{store.players.length} READY).
								</p>
								<button
									type="button"
									class="dos-btn dos-btn--primary"
									onclick={() => store.launchEngine()}
								>
									[ BOOT KEEN{store.episode}.EXE ]
								</button>
							{:else}
								<p class="ega-text-green">
									{store.connected ? 'ALL RACERS READY.' : 'ASSETS READY.'} CLICK [ BOOT KEEN{store.episode}.EXE ] OR [ {store.lobbyHotkeys.startLabel} - START RACE ].
								</p>
								<button
									type="button"
									class="dos-btn dos-btn--primary"
									onclick={() => store.launchEngine()}
								>
									[ BOOT KEEN{store.episode}.EXE ]
								</button>
							{/if}
						</div>
					</div>
				</div>
			{/if}

			{#if store.status === 'countdown' && store.countdownRemainingMs > 0}
				<div class="countdown-overlay">
					<div class="countdown-box">
						<div class="countdown-label">SYNCING RNG &amp; STARTING IN</div>
						<div class="countdown-digit">{countdownSec}</div>
					</div>
				</div>
			{/if}
		</div>

		<div class="controls-bar">
			<div class="controls-hint">
				<span class="os-badge">[{store.osBadge}]</span>
				<span>
					MOVE: <strong class="key-cap">{moveLabel}</strong> | JUMP:
					<strong class="key-cap">{jumpLabel}</strong> | POGO:
					<strong class="key-cap">{pogoLabel}</strong> | RAYGUN:
					<strong class="key-cap">{fireLabel}</strong> | STATUS:
					<strong class="key-cap">{statusLabel}</strong> | MENU:
					<strong class="key-cap">{menuLabel}</strong>
				</span>
			</div>
		</div>

		{#if store.hasMacCtrlConflict}
			<div class="macos-warning">
				[!] MACOS WARNING: CTRL + ARROWS SWITCHES MISSION CONTROL DESKTOPS — OPEN [ CONFIG ] TO
				SWITCH KEYMAP.
			</div>
		{/if}
	</div>
</section>

<style>
	.toolbar-actions {
		display: flex;
		gap: 6px;
	}

	.toolbar-actions .dos-btn {
		padding: 2px 8px;
		font-size: 11px;
	}

	.canvas-overlay,
	.countdown-overlay {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background-color: rgba(0, 0, 0, 0.72);
		pointer-events: none;
		padding: 16px;
	}

	.overlay-card {
		max-width: 440px;
		text-align: center;
		pointer-events: auto;
	}

	.overlay-body {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}

	.overlay-body p {
		margin: 0;
	}

	.overlay-btn-row {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}

	.countdown-box {
		border: 4px double var(--ega-yellow);
		background-color: var(--ega-blue);
		padding: 18px 34px;
		text-align: center;
		box-shadow: 6px 6px 0 var(--ega-black);
	}

	.countdown-label {
		font-size: 13px;
		color: var(--ega-lcyan);
		font-weight: 700;
	}

	.countdown-digit {
		font-family: var(--font-vga);
		font-size: 72px;
		line-height: 1;
		color: var(--ega-yellow);
		margin-top: 4px;
	}

	.controls-bar {
		margin-top: 8px;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 8px;
		padding: 6px 8px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
	}

	.controls-hint {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 6px;
		font-size: 12px;
		color: var(--ega-lgrey);
	}

	.os-badge {
		color: var(--ega-lcyan);
		font-weight: 700;
	}

	.key-cap {
		color: var(--ega-yellow);
		font-weight: 700;
	}

	.macos-warning {
		margin-top: 6px;
		padding: 5px 8px;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-yellow);
		background-color: var(--ega-brown);
		border: 2px solid var(--ega-yellow);
		text-align: center;
	}
</style>
