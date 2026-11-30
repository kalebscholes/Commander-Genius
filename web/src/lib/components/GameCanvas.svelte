<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import type { RaceStore } from '../net/raceStore.svelte';
	import { saveStateVault } from '../practice/saveStateVault.svelte';
	import { formatMoveBindingLabel, formatSdlKeyLabel } from '../input/keybindings';
	import { computeHighScoreRating } from '../scores/ranking';
	import { formatLevelName, formatRaceClock, rgbToHex } from '../theme/ega';
	import GhostOverlay from './GhostOverlay.svelte';
	import MedalIcon from './MedalIcon.svelte';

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
	const ghostModeLabel = $derived(
		store.ghostDisplayMode === 'full'
			? 'ALL'
			: store.ghostDisplayMode === 'sprites'
				? 'NO TAGS'
				: 'OFF'
	);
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
		if (store.isRaceLockedOut || store.isLateArrivalPending || store.showResultsPodium) {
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
		if (store.isRaceLockedOut || store.isLateArrivalPending || store.showResultsPodium) return;
		canvasEl?.focus();
	}

	function handleToggleGhostMode() {
		store.cycleGhostDisplayMode();
		if (store.engineStarted) {
			requestAnimationFrame(() => focusCanvas());
		}
	}

	function handleToggleSfx() {
		store.toggleSfx();
		if (store.engineStarted) {
			requestAnimationFrame(() => focusCanvas());
		}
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
				{#if !store.practiceMode}
					<button
						type="button"
						class="dos-btn fs-btn"
						title="Cycle Ghost Visibility (All / No Tags / Off)"
						onclick={handleToggleGhostMode}
					>
						[ GHOSTS: {ghostModeLabel} ]
					</button>
					<button
						type="button"
						class="dos-btn fs-btn"
						title="Toggle Race Sound Cues"
						onclick={handleToggleSfx}
					>
						[ SFX: {store.sfxEnabled ? 'ON' : 'OFF'} ]
					</button>
					{#if store.podiumDismissed && (store.selfFinished || store.allRacersConcluded)}
						<button
							type="button"
							class="dos-btn dos-btn--primary fs-btn"
							onclick={() => store.openPodium()}
						>
							[ RESULTS ]
						</button>
					{/if}
				{/if}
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
				<div
					class="fs-timer-pill"
					class:fs-timer-pill--paused={store.isPaused}
					class:fs-timer-pill--finished={store.selfFinished}
				>
					{#if store.status === 'countdown' && store.countdownRemainingMs > 0}
						<span class="ega-text-cyan">START IN {countdownSec}</span>
					{:else}
						<span class="fs-timer-value">{formatRaceClock(store.elapsedRaceMs)}</span>
						{#if store.selfFinished}
							<span class="fs-finish-badge">[ FINISH ]</span>
						{:else if store.isPaused}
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

			<div class="fs-hud-right">
				{#if !store.practiceMode && store.selfRank !== null && store.leaderGapLabel}
					<div class="fs-rank-pill" class:fs-rank-pill--lead={store.selfRank === 1}>
						<span>#{store.selfRank}/{store.activeRacerCount}</span>
						<span class="fs-gap-sep">·</span>
						<span>{store.leaderGapLabel}</span>
					</div>
				{/if}
				{#if !store.practiceMode && store.selfGraceRemainingMs > 0 && !store.isRaceLockedOut}
					<div
						class="fs-grace-pill"
						class:fs-grace-pill--urgent={store.selfGraceRemainingMs <= 60_000}
						title={store.selfGraceReason === 'finisher'
							? 'Racer finished — finish before timer expires'
							: `${store.paceGapStages}+ stages behind the pack`}
					>
						[!] {formatGraceCountdown(store.selfGraceRemainingMs)}
					</div>
				{/if}
			</div>
		</div>
	{:else}
		<div class="dos-titlebar">
			<span>GAME SCREEN</span>
			<div class="toolbar-actions">
				{#if store.practiceMode && !store.engineStarted && !store.isRaceLockedOut}
					<button
						type="button"
						class="dos-btn dos-btn--primary"
						disabled={!store.wasmReady || !store.hasEpisodeAssets}
						onclick={() => store.launchEngine()}
					>
						{#if !store.wasmReady}
							[ STARTING... ]
						{:else if !store.hasEpisodeAssets}
							[ NEED EP{store.episode} FILES ]
						{:else}
							[ START EPISODE {store.episode} ]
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
						title="Cycle Ghost Visibility (All / No Tags / Off)"
						onclick={handleToggleGhostMode}
					>
						[ GHOSTS: {ghostModeLabel} ]
					</button>
					<button
						type="button"
						class="dos-btn"
						title="Toggle Race Sound Cues"
						onclick={handleToggleSfx}
					>
						[ SFX: {store.sfxEnabled ? 'ON' : 'OFF'} ]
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

		{#if !store.isFullscreen && store.selfGraceRemainingMs > 0 && !store.isRaceLockedOut && !store.practiceMode}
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
								<p class="ega-text-cyan">STARTING GAME ENGINE...</p>
							{:else if !store.hasEpisodeAssets}
								<p class="ega-text-yellow">
									ADD EPISODE {store.episode} FILES ABOVE TO START PLAYING.
								</p>
								{#if onOpenConfig}
									<button type="button" class="dos-btn" onclick={onOpenConfig}>
										[ OPEN SETTINGS ]
									</button>
								{/if}
							{:else if store.practiceMode}
								<p class="ega-text-green">
									READY TO PLAY! JUMP TO ANY STAGE, LOAD A CHECKPOINT, OR START FROM THE TITLE SCREEN.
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
										[ START EPISODE {store.episode} ]
									</button>
								</div>
							{:else}
								<p class="ega-text-cyan">LOADING EPISODE {store.episode}...</p>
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
								A RACE IS ALREADY UNDERWAY. SET YOUR PLAYER NAME &amp; COLOR, THEN JOIN AT 00:00.00.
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
			{:else if store.showResultsPodium}
				<div class="canvas-overlay canvas-overlay--podium">
					<div class="dos-window dos-window--dark overlay-card overlay-card--podium">
						<div class="dos-titlebar">
							{store.allRacersConcluded
								? 'RACE COMPLETE — FINAL STANDINGS'
								: store.selfRank !== null
									? `YOU FINISHED #${store.selfRank}! — STANDINGS`
									: 'RACE STANDINGS'}
						</div>
						<div class="dos-body overlay-body">
							<div class="podium-table-wrap">
								<table class="podium-table">
									<thead>
										<tr>
											<th>#</th>
											<th>RACER</th>
											<th class="num">TIME / STATUS</th>
											<th class="num">STG</th>
											<th class="num">PTS</th>
											<th class="num">RATING</th>
										</tr>
									</thead>
									<tbody>
										{#each store.rankedScoreboard as p, idx (p.playerId)}
											{@const isSelf = p.playerId === store.selfId}
											{@const isDnf = Boolean(p.droppedOut)}
											{@const stagesCleared = store.getCompletedStageCount(p)}
											{@const totalScore = store.getAccumulatedScore(p)}
											{@const accumMs = store.getAccumulatedTimeMs(p)}
											{@const rating = computeHighScoreRating({
												score: totalScore,
												timeMs: p.finishedMs ?? accumMs,
												stagesCleared,
												difficulty: store.difficulty,
												raceMode: store.raceMode,
												status: p.finishedMs !== null ? 'finished' : 'gameover'
											}).total}
											<tr class:podium-self={isSelf} class:podium-dnf={isDnf}>
												<td>
													{#if isDnf}
														<span class="ega-text-red">-</span>
													{:else if idx === 0}
														<span class="ega-text-yellow">★ 1</span>
													{:else}
														<span>{idx + 1}</span>
													{/if}
												</td>
												<td class="podium-racer-cell">
													<div class="podium-racer">
														<span style="color: {rgbToHex(p.color)}">[■]</span>
														<span class="ega-text-white">{p.name}</span>
														{#if isSelf}
															<span class="ega-text-cyan">(YOU)</span>
														{/if}
													</div>
													{#if (p.achievements?.length ?? 0) > 0}
														{@const awards = p.achievements ?? []}
														<div class="podium-medals" aria-label="Medals earned">
															{#each awards.slice(0, 8) as award (award.id)}
																<MedalIcon id={award.id} count={award.count} size={16} />
															{/each}
															{#if awards.length > 8}
																<span class="podium-medal-more">+{awards.length - 8}</span>
															{/if}
														</div>
													{/if}
												</td>
												<td class="num">
													{#if isDnf}
														<span class="ega-text-red">DNF</span>
													{:else if p.finishedMs !== null}
														<span class="ega-text-green">{formatRaceClock(p.finishedMs)}</span>
													{:else if accumMs !== null}
														<span class="ega-text-yellow">{formatRaceClock(accumMs)}</span>
													{:else}
														<span class="ega-text-cyan">WAITING</span>
													{/if}
												</td>
												<td class="num">{stagesCleared}</td>
												<td class="num ega-text-cyan">{totalScore.toLocaleString('en-US')}</td>
												<td class="num ega-text-green">{rating.toLocaleString('en-US')}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>

							<div class="overlay-btn-row">
								{#if store.isHost}
									<button
										type="button"
										class="dos-btn dos-btn--primary"
										onclick={(e) => {
											e.stopPropagation();
											store.resetRace();
										}}
									>
										[ NEW RACE / RESET ROOM ]
									</button>
								{/if}
								<button
									type="button"
									class="dos-btn"
									onclick={(e) => {
										e.stopPropagation();
										store.dismissPodium();
									}}
								>
									[ SPECTATE / HIDE ]
								</button>
								{#if onLeaveRoom}
									<button
										type="button"
										class="dos-btn dos-btn--danger"
										onclick={(e) => {
											e.stopPropagation();
											onLeaveRoom();
										}}
									>
										[ LEAVE ROOM ]
									</button>
								{/if}
							</div>
						</div>
					</div>
				</div>
			{/if}

			{#if store.status === 'countdown' && store.countdownRemainingMs > 0}
				<div class="countdown-overlay">
					<div class="countdown-box">
						<div class="countdown-label">GET READY! STARTING IN</div>
						<div class="countdown-digit">{countdownSec}</div>
					</div>
				</div>
			{/if}
		</div>

		{#if !store.isFullscreen}
			<div class="controls-bar">
				<div class="controls-hint controls-hint--desktop">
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
				<div class="controls-hint controls-hint--mobile">
					<span class="ega-text-cyan">KEYBOARD RECOMMENDED FOR GAMEPLAY</span>
				</div>
			</div>

			{#if store.hasMacCtrlConflict}
				<div class="macos-warning">
					[!] MACOS WARNING: CTRL + ARROWS SWITCHES MISSION CONTROL DESKTOPS — OPEN [ CONFIG ] TO
					SWITCH KEYMAP.
				</div>
			{/if}
		{:else if store.activeStageSummary && !store.isRaceLockedOut}
			{@const s = store.activeStageSummary}
			{@const killPct = s.totalEnemies > 0 ? Math.round((s.enemiesKilled / s.totalEnemies) * 100) : 100}
			<div class="fs-stage-summary" role="status" aria-live="polite">
				<span class="ega-text-yellow">STAGE CLEARED — {formatLevelName(s.episode, s.levelId)}</span>
				{#if s.splitMs !== null}
					<span class="ega-text-green">{formatRaceClock(s.splitMs)}</span>
				{/if}
				<span>ENEMIES: <strong class="ega-text-yellow">{s.enemiesKilled}/{s.totalEnemies} ({killPct}%)</strong></span>
				<span>POINTS: <strong class="ega-text-cyan">+{s.pointsCollected.toLocaleString('en-US')}</strong></span>
				<span>SHOTS: <strong class="ega-text-white">{s.shotsFired}</strong></span>
				<span>LIVES: <strong class="ega-text-green">{s.lives}</strong></span>
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					aria-label="Dismiss stage summary"
					onclick={() => {
						store.dismissStageSummary();
						requestAnimationFrame(() => focusCanvas());
					}}
				>
					[ × ]
				</button>
			</div>
		{/if}
	</div>
</section>

{#if store.activeStageSummary && !store.isRaceLockedOut && !store.isFullscreen}
	{@const s = store.activeStageSummary}
	{@const killPct = s.totalEnemies > 0 ? Math.round((s.enemiesKilled / s.totalEnemies) * 100) : 100}
	<section class="dos-window dos-window--dark stage-summary-panel" role="status" aria-live="polite">
		<div class="dos-titlebar stage-summary-bar">
			<span>STAGE CLEARED — {formatLevelName(s.episode, s.levelId)}</span>
			<div class="stage-summary-right">
				{#if s.splitMs !== null}
					<span class="stage-summary-time">{formatRaceClock(s.splitMs)}</span>
				{/if}
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					aria-label="Dismiss stage summary"
					onclick={() => {
						store.dismissStageSummary();
						requestAnimationFrame(() => focusCanvas());
					}}
				>
					[ × ]
				</button>
			</div>
		</div>
		<div class="dos-body stage-summary-grid">
			<div class="stage-stat">
				<span class="stage-stat-label">ENEMIES</span>
				<span class="stage-stat-val ega-text-yellow">
					{s.enemiesKilled}/{s.totalEnemies}
					{#if s.totalEnemies > 0}
						<span class="stage-stat-sub">({killPct}%)</span>
					{/if}
				</span>
			</div>
			<div class="stage-stat">
				<span class="stage-stat-label">POINTS</span>
				<span class="stage-stat-val ega-text-cyan">
					+{s.pointsCollected.toLocaleString('en-US')}
					{#if s.itemsCollected > 0}
						<span class="stage-stat-sub">({s.itemsCollected} ITEMS)</span>
					{/if}
				</span>
			</div>
			<div class="stage-stat">
				<span class="stage-stat-label">SHOTS FIRED</span>
				<span class="stage-stat-val ega-text-white">{s.shotsFired}</span>
			</div>
			<div class="stage-stat">
				<span class="stage-stat-label">LIVES</span>
				<span class="stage-stat-val ega-text-green">
					{s.lives}
					{#if s.livesDelta !== 0}
						<span class="stage-stat-sub" class:ega-text-red={s.livesDelta < 0}>
							({s.livesDelta > 0 ? `+${s.livesDelta}` : s.livesDelta})
						</span>
					{/if}
				</span>
			</div>
		</div>
	</section>
{/if}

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
		min-height: 44px;
		height: auto;
		flex-shrink: 0;
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		align-items: center;
		gap: 8px 10px;
		padding: 6px 12px;
		background-color: #050814;
		border-bottom: 2px solid var(--ega-dgrey);
	}

	.fs-controls {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}

	@media (max-width: 768px) {
		.fs-topbar {
			grid-template-columns: 1fr;
			justify-items: center;
			padding: 6px 8px;
		}
		.fs-controls {
			justify-content: center;
		}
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

	.fs-timer-pill--finished {
		border-color: var(--ega-lgreen);
	}

	.fs-timer-value {
		color: var(--ega-yellow);
	}

	.fs-finish-badge {
		font-family: inherit;
		font-size: 12px;
		font-weight: 700;
		color: var(--ega-lgreen);
	}

	.fs-paused-badge {
		font-family: inherit;
		font-size: 12px;
		font-weight: 700;
		color: var(--ega-lred);
	}

	.fs-hud-right {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		min-width: 0;
	}

	.fs-rank-pill {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 2px 8px;
		background-color: var(--ega-black);
		border: 1px solid var(--ega-lcyan);
		color: var(--ega-lcyan);
		font-size: 11px;
		font-weight: 700;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 280px;
	}

	.fs-rank-pill--lead {
		border-color: var(--ega-lgreen);
		color: var(--ega-lgreen);
	}

	.fs-gap-sep {
		color: var(--ega-dgrey);
	}

	.fs-grace-pill {
		padding: 2px 8px;
		background-color: var(--ega-yellow);
		color: var(--ega-black);
		border: 1px solid var(--ega-lred);
		font-size: 11px;
		font-weight: 700;
		white-space: nowrap;
	}

	.fs-grace-pill--urgent {
		background-color: var(--ega-red);
		color: var(--ega-white);
		border-color: var(--ega-yellow);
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

	.canvas-overlay--podium {
		pointer-events: auto;
		z-index: 18;
		background-color: rgba(0, 6, 20, 0.86);
	}

	.overlay-card {
		max-width: 440px;
		text-align: center;
		pointer-events: auto;
	}

	.overlay-card--podium {
		max-width: 560px;
		width: 100%;
		border-color: var(--ega-yellow);
	}

	.podium-table-wrap {
		width: 100%;
		overflow-x: auto;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		padding: 6px;
	}

	.podium-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 11px;
		text-align: left;
	}

	.podium-table th {
		color: var(--ega-yellow);
		border-bottom: 1px solid var(--ega-lcyan);
		padding: 3px 5px;
		white-space: nowrap;
	}

	.podium-table td {
		padding: 4px 5px;
		border-bottom: 1px dashed var(--ega-dgrey);
		white-space: nowrap;
	}

	.podium-table th.num,
	.podium-table td.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.podium-racer-cell {
		white-space: nowrap;
		vertical-align: top;
	}

	.podium-racer {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.podium-medals {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 3px;
		margin-top: 3px;
		padding-left: 20px;
	}

	.podium-medal-more {
		font-size: 10px;
		font-weight: 700;
		color: var(--ega-yellow);
		background-color: var(--ega-black);
		border: 1px solid var(--ega-dgrey);
		padding: 0 3px;
		line-height: 1.3;
	}

	.podium-self td {
		background-color: #000055;
	}

	.podium-dnf td {
		opacity: 0.68;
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

	.controls-hint--mobile {
		display: none;
	}

	@media (max-width: 768px), (pointer: coarse) {
		.controls-hint--desktop {
			display: none;
		}
		.controls-hint--mobile {
			display: flex;
		}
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

	.fs-stage-summary {
		flex-shrink: 0;
		width: 100%;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 8px 14px;
		padding: 6px 12px;
		background-color: #050814;
		border-top: 2px solid var(--ega-yellow);
		font-size: 12px;
		color: var(--ega-lgrey);
	}

	.stage-summary-panel {
		width: 100%;
		border-color: var(--ega-yellow);
	}

	.stage-summary-bar {
		background-color: var(--ega-blue);
		color: var(--ega-yellow);
		font-size: 11px;
		gap: 8px;
	}

	.stage-summary-right {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}

	.stage-summary-time {
		color: var(--ega-lgreen);
		font-family: var(--font-vga);
		font-size: 14px;
	}

	.stage-summary-grid {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
		padding: 8px 10px;
	}

	.stage-stat {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 5px 6px;
		background-color: var(--ega-black);
		border: 1px solid var(--ega-dgrey);
	}

	.stage-stat-label {
		font-size: 10px;
		color: var(--ega-lgrey);
		letter-spacing: 0.04em;
	}

	.stage-stat-val {
		font-family: var(--font-vga);
		font-size: 16px;
		line-height: 1.15;
		font-weight: 700;
	}

	.stage-stat-sub {
		font-family: var(--font-dos);
		font-size: 10px;
		font-weight: 400;
		margin-left: 2px;
	}

	@media (max-width: 640px) {
		.stage-summary-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
