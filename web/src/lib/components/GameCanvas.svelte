<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import type { RaceStore } from '../net/raceStore.svelte';
	import { saveStateVault } from '../practice/saveStateVault.svelte';
	import { formatMoveBindingLabel, formatSdlKeyLabel } from '../input/keybindings';
	import { formatRaceClock } from '../theme/ega';
	import GhostOverlay from './GhostOverlay.svelte';

	interface Props {
		store: RaceStore;
		onOpenConfig?: () => void;
		onRequestDropOut?: () => void;
		onLeaveRoom?: () => void;
	}

	let { store, onOpenConfig, onRequestDropOut, onLeaveRoom }: Props = $props();

	let canvasEl: HTMLCanvasElement | undefined = $state();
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

	$effect(() => {
		if (
			!store.practiceMode &&
			store.wasmReady &&
			store.hasEpisodeAssets &&
			!store.engineStarted &&
			!store.isRaceLockedOut
		) {
			store.launchEngine();
		}
	});

	$effect(() => {
		if (!canvasEl) return;
		if (store.isRaceLockedOut || store.isLateArrivalPending) {
			canvasEl.blur();
			return;
		}
		const shouldFocus =
			store.engineStarted &&
			(store.practiceMode || store.status === 'countdown' || store.status === 'racing');
		if (shouldFocus) {
			requestAnimationFrame(() => canvasEl?.focus());
		}
	});

	$effect(() => {
		if (typeof document === 'undefined') return;
		const prev = document.body.style.overflow;
		if (store.isFullscreen) {
			document.body.style.overflow = 'hidden';
		}
		return () => {
			document.body.style.overflow = prev;
		};
	});

	onDestroy(() => {
		if (typeof document !== 'undefined') {
			document.body.style.overflow = '';
		}
	});

	function focusCanvas() {
		if (store.isRaceLockedOut || store.isLateArrivalPending) return;
		canvasEl?.focus();
	}

	function isEditableTarget(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
		return target.isContentEditable;
	}

	function formatGraceCountdown(ms: number): string {
		const totalSec = Math.max(0, Math.ceil(ms / 1000));
		const m = Math.floor(totalSec / 60);
		const s = totalSec % 60;
		return `${m}:${String(s).padStart(2, '0')}`;
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if (isEditableTarget(e.target)) return;
		if (e.code === 'Backslash' || e.key === '\\') {
			e.preventDefault();
			store.toggleFullscreen();
		}
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<section class="dos-window" class:fullscreen-stage={store.isFullscreen}>
	{#if store.isFullscreen}
		<div class="fs-topbar">
			<div class="fs-controls">
				<button
					type="button"
					class="dos-btn dos-btn--primary fs-btn"
					title="Exit Full Screen (\)"
					onclick={() => store.setFullscreen(false)}
				>
					[ EXIT FULLSCREEN (\) ]
				</button>
				{#if store.practiceMode}
					<button
						type="button"
						class="dos-btn fs-btn"
						disabled={!store.inGameplay || store.saveBusy}
						title="Quick Save ([)"
						onclick={() => void store.quickSave()}
					>
						[ [: Q-SAVE ]
					</button>
					<button
						type="button"
						class="dos-btn fs-btn"
						disabled={!hasQuickSave || store.saveBusy || !store.wasmReady}
						title="Quick Load (])"
						onclick={() => void store.quickLoad()}
					>
						[ ]: Q-LOAD ]
					</button>
				{/if}
				{#if store.canDropOut && onRequestDropOut}
					<button
						type="button"
						class="dos-btn dos-btn--danger fs-btn"
						onclick={onRequestDropOut}
					>
						[ DROP OUT ]
					</button>
				{/if}
			</div>

			{#if !store.practiceMode}
				<div class="fs-timer-pill" class:fs-timer-pill--paused={store.isPaused}>
					{#if store.status === 'countdown' && store.countdownRemainingMs > 0}
						<span class="ega-text-cyan">START IN {countdownSec}</span>
					{:else}
						<span class="fs-timer-value">{formatRaceClock(store.elapsedRaceMs)}</span>
						{#if store.isPaused}
							<span class="fs-paused-badge">[ PAUSED ]</span>
						{/if}
					{/if}
				</div>
			{:else if store.saveStatusMsg}
				<div
					class="fs-save-toast"
					class:fs-save-toast--ok={store.saveStatusMsg.kind === 'ok'}
					class:fs-save-toast--err={store.saveStatusMsg.kind === 'err'}
				>
					&gt; {store.saveStatusMsg.text}
				</div>
			{/if}

			<div class="fs-spacer"></div>
		</div>
	{:else}
		<div class="dos-titlebar">
			<span>VGA/EGA DISPLAY — 320x200 PIXEL-PERFECT</span>
			<div class="toolbar-actions">
				{#if store.practiceMode && !store.engineStarted && !store.isRaceLockedOut}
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
				{/if}
				<button
					type="button"
					class="dos-btn"
					title="Toggle Full Screen (\)"
					onclick={() => store.toggleFullscreen()}
				>
					[ FULLSCREEN ]
				</button>
			</div>
		</div>
	{/if}

	<div class="dos-body" class:fs-body={store.isFullscreen}>
		{#if initError}
			<div class="ega-text-red">&gt; WASM INIT ERROR: {initError}</div>
		{/if}

		{#if store.selfGraceRemainingMs > 0 && !store.isRaceLockedOut && !store.practiceMode}
			<div
				class="grace-banner"
				class:grace-banner--urgent={store.selfGraceRemainingMs <= 60_000}
				role="status"
			>
				{#if store.selfGraceReason === 'finisher'}
					[!] RACER FINISHED — FINISH WITHIN {formatGraceCountdown(store.selfGraceRemainingMs)} OR
					AUTO-DNF
				{:else}
					[!] PACK IS {store.paceGapStages}+ {store.paceGapStages === 1 ? 'STAGE' : 'STAGES'} AHEAD —
					CATCH UP WITHIN {formatGraceCountdown(store.selfGraceRemainingMs)} OR AUTO-DNF
				{/if}
			</div>
		{/if}

		<div class="dos-crt-frame" onclick={focusCanvas} role="presentation">
			<canvas
				bind:this={canvasEl}
				id="canvas"
				class="dos-crt-canvas"
				width="640"
				height="480"
				tabindex={store.isRaceLockedOut ? -1 : 0}
				oncontextmenu={(e) => e.preventDefault()}
			></canvas>

			{#if store.engineStarted && store.showGhostLabels && !store.practiceMode}
				<GhostOverlay
					markers={store.ghostMarkers}
					localLevelId={store.localTelemetry?.levelId ?? -1}
				/>
			{/if}

			{#if store.crtScanlines}
				<div class="dos-scanlines"></div>
			{/if}

			{#if store.isRaceLockedOut}
				<div class="canvas-overlay canvas-overlay--locked">
					<div class="dos-window dos-window--dark overlay-card overlay-card--dnf">
						<div class="dos-titlebar dos-titlebar--dnf">
							{store.selfDnfReason === 'gameover'
								? 'GAME OVER — DNF'
								: store.selfDnfReason === 'grace_timeout'
									? 'TIMED OUT — DNF'
									: 'FORFEITED — DNF'}
						</div>
						<div class="dos-body overlay-body">
							{#if store.selfDnfReason === 'gameover'}
								<p class="ega-text-red">
									YOU LOST ALL OF YOUR LIVES (DNF). RESTARTING IS DISABLED FOR THIS RACE.
								</p>
								<p class="ega-text-yellow">
									SPECTATE THE LIVE SCOREBOARD &amp; MAP OR WAIT FOR THE HOST TO RESET THE ROOM.
								</p>
							{:else if store.selfDnfReason === 'grace_timeout'}
								<p class="ega-text-red">
									YOUR {store.graceMinutes}-MINUTE GRACE TIMER EXPIRED (DNF).
								</p>
								<p class="ega-text-yellow">
									SPECTATE THE LIVE SCOREBOARD &amp; MAP OR WAIT FOR THE HOST TO RESET THE ROOM.
								</p>
							{:else}
								<p class="ega-text-yellow">
									YOU DROPPED OUT OF THIS RACE (DNF). SPECTATING LIVE RACE UNTIL ROOM RESET.
								</p>
							{/if}
							<div class="overlay-btn-row">
								{#if store.isHost}
									<button
										type="button"
										class="dos-btn"
										onclick={() => store.resetRace()}
									>
										[ RESET ROOM ]
									</button>
								{/if}
								{#if onLeaveRoom}
									<button
										type="button"
										class="dos-btn dos-btn--danger"
										onclick={onLeaveRoom}
									>
										[ LEAVE ROOM ]
									</button>
								{/if}
							</div>
						</div>
					</div>
				</div>
			{:else if !store.engineStarted}
				<div class="canvas-overlay">
					<div class="dos-window dos-window--dark overlay-card">
						<div class="dos-titlebar">
							{store.practiceMode ? 'PRACTICE STANDBY' : 'LOADING'}
						</div>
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
							{:else}
								<p class="ega-text-cyan">LOADING KEEN{store.episode}.EXE...</p>
							{/if}
						</div>
					</div>
				</div>
			{:else if store.isLateArrivalPending}
				<div class="canvas-overlay">
					<div class="dos-window dos-window--dark overlay-card">
						<div class="dos-titlebar">RACE IN PROGRESS</div>
						<div class="dos-body overlay-body">
							<p class="ega-text-cyan">
								A COMPETITIVE RACE IS CURRENTLY UNDERWAY. SET YOUR CALLSIGN/COLOR ON THE RIGHT,
								THEN ENTER AT 00:00.00.
							</p>
							<div class="overlay-btn-row">
								<button
									type="button"
									class="dos-btn dos-btn--primary"
									disabled={!store.hasEpisodeAssets}
									onclick={(e) => {
										e.stopPropagation();
										store.joinActiveRace(3);
									}}
								>
									[ JOIN RACE IN PROGRESS ]
								</button>
							</div>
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

		{#if !store.isFullscreen}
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
		{/if}
	</div>
</section>

<style>
	.fullscreen-stage {
		position: fixed;
		inset: 0;
		z-index: 60;
		margin: 0;
		padding: 0;
		border: none;
		box-shadow: none;
		background-color: var(--ega-black);
		display: flex;
		flex-direction: column;
	}

	.fs-topbar {
		height: 44px;
		flex-shrink: 0;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 10px;
		padding: 0 12px;
		background-color: #050814;
		border-bottom: 2px solid var(--ega-dgrey);
	}

	.fs-controls {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: nowrap;
	}

	.fs-btn {
		padding: 2px 8px;
		font-size: 11px;
		white-space: nowrap;
	}

	.fs-timer-pill {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 2px 14px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		font-family: var(--font-vga);
		font-size: 20px;
		line-height: 1.1;
		letter-spacing: 0.05em;
		color: var(--ega-yellow);
	}

	.fs-timer-pill--paused {
		border-color: var(--ega-yellow);
	}

	.fs-timer-value {
		color: var(--ega-yellow);
	}

	.fs-paused-badge {
		font-family: inherit;
		font-size: 12px;
		font-weight: 700;
		color: var(--ega-lred);
	}

	.fs-save-toast {
		font-size: 12px;
		font-weight: 700;
		color: var(--ega-lcyan);
		padding: 2px 10px;
		border: 1px solid var(--ega-lcyan);
		background-color: var(--ega-black);
		white-space: nowrap;
		max-width: 46vw;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.fs-save-toast--ok {
		color: var(--ega-lgreen);
		border-color: var(--ega-lgreen);
	}

	.fs-save-toast--err {
		color: var(--ega-lred);
		border-color: var(--ega-lred);
	}

	.fs-spacer {
		min-width: 0;
	}

	.fs-body {
		flex: 1;
		min-height: 0;
		padding: 8px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		background-color: var(--ega-black);
	}

	.fullscreen-stage .dos-crt-frame {
		width: min(calc(100vw - 16px), calc((100vh - 60px) * 4 / 3));
		max-width: 100%;
		max-height: calc(100vh - 60px);
		aspect-ratio: 4 / 3;
		border-width: 2px;
		box-shadow: 0 0 0 2px var(--ega-black);
	}

	.fullscreen-stage .dos-crt-canvas {
		width: 100%;
		height: 100%;
	}

	.toolbar-actions {
		display: flex;
		flex-wrap: wrap;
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

	.canvas-overlay--locked {
		pointer-events: auto;
		z-index: 20;
		background-color: rgba(16, 0, 0, 0.84);
	}

	.overlay-card {
		max-width: 440px;
		text-align: center;
		pointer-events: auto;
	}

	.overlay-card--dnf {
		border-color: var(--ega-lred);
	}

	.dos-titlebar--dnf {
		background-color: var(--ega-red);
		color: var(--ega-white);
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

	.grace-banner {
		margin-bottom: 6px;
		padding: 5px 10px;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-black);
		background-color: var(--ega-yellow);
		border: 2px solid var(--ega-lred);
		text-align: center;
		width: 100%;
	}

	.grace-banner--urgent {
		color: var(--ega-white);
		background-color: var(--ega-red);
		border-color: var(--ega-yellow);
	}
</style>
