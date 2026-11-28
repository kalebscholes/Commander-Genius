<script lang="ts">
	import { onMount } from 'svelte';
	import type { RaceStore } from '../net/raceStore.svelte';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state();
	let scanlinesEnabled = $state(true);
	let initError = $state<string | null>(null);

	const countdownSec = $derived(Math.ceil(store.countdownRemainingMs / 1000));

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

			{#if scanlinesEnabled}
				<div class="dos-scanlines"></div>
			{/if}

			{#if !store.engineStarted}
				<div class="canvas-overlay">
					<div class="dos-window dos-window--dark overlay-card">
						<div class="dos-titlebar">STANDBY</div>
						<div class="dos-body">
							{#if !store.wasmReady}
								<p class="ega-text-cyan">INITIALIZING WEBASSEMBLY RUNTIME...</p>
							{:else if !store.hasEpisodeAssets}
								<p class="ega-text-yellow">
									DROP EPISODE {store.episode} FILES ABOVE TO BOOT COMMANDER GENIUS.
								</p>
							{:else if store.connected && !store.allPlayersReady}
								<p class="ega-text-yellow">
									ASSETS LOADED. ALL RACERS MUST PRESS [ F5 - READY UP ] ({store.readyCount}/{store.players.length} READY).
								</p>
							{:else}
								<p class="ega-text-green">
									{store.connected ? 'ALL RACERS READY.' : 'ASSETS READY.'} CLICK [ BOOT KEEN{store.episode}.EXE ] OR [ F10 - START RACE ].
								</p>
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

		<div class="controls-hint">
			<span>KEYS: ARROWS = MOVE | CTRL = JUMP | ALT = POGO | SPACE = RAYGUN | ESC = MENU</span>
		</div>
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

	.controls-hint {
		margin-top: 8px;
		font-size: 12px;
		color: var(--ega-lgrey);
		text-align: center;
	}
</style>
