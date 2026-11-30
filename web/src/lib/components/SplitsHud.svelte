<script lang="ts">
	import { onMount } from 'svelte';
	import type { RaceStore } from '../net/raceStore.svelte';
	import {
		DIFFICULTY_META,
		EPISODE_META,
		formatLevelName,
		formatRaceClock
	} from '../theme/ega';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();

	let sentinelEl = $state<HTMLDivElement | null>(null);
	let panelEl = $state<HTMLElement | null>(null);
	let isCompactViewport = $state(false);
	let sentinelAboveViewport = $state(false);
	let reservedHeight = $state(0);

	const isPinned = $derived(isCompactViewport && sentinelAboveViewport && !store.isFullscreen);

	const pinnedStatus = $derived.by(() => {
		if (store.isPaused) return { text: 'PAUSED', tone: 'paused' as const };
		if (store.selfDroppedOut) return { text: 'DNF', tone: 'dnf' as const };
		if (store.selfFinished) return { text: 'FINISH', tone: 'finish' as const };
		if (store.status === 'racing') return { text: 'LIVE', tone: 'live' as const };
		if (store.status === 'countdown') return { text: 'START', tone: 'countdown' as const };
		if (store.status === 'finished') return { text: 'DONE', tone: 'done' as const };
		return { text: 'LOBBY', tone: 'lobby' as const };
	});

	function measureUnstuckHeight() {
		if (!panelEl || isPinned) return;
		const h = Math.ceil(panelEl.getBoundingClientRect().height);
		if (h > 0) {
			reservedHeight = h;
		}
	}

	onMount(() => {
		const mql = window.matchMedia('(max-width: 980px)');

		const syncViewport = () => {
			isCompactViewport = mql.matches;
			if (!isCompactViewport) {
				sentinelAboveViewport = false;
				return;
			}
			if (sentinelEl) {
				const above = sentinelEl.getBoundingClientRect().top < 0;
				if (above && !sentinelAboveViewport) {
					measureUnstuckHeight();
				}
				sentinelAboveViewport = above;
			}
		};

		syncViewport();
		mql.addEventListener('change', syncViewport);

		let intersectionObs: IntersectionObserver | null = null;
		if (sentinelEl && typeof IntersectionObserver !== 'undefined') {
			intersectionObs = new IntersectionObserver(
				(entries) => {
					const entry = entries[0];
					if (!entry || !isCompactViewport) return;
					const above = !entry.isIntersecting && entry.boundingClientRect.top < 0;
					if (above && !sentinelAboveViewport) {
						measureUnstuckHeight();
					}
					sentinelAboveViewport = above;
				},
				{ threshold: [0] }
			);
			intersectionObs.observe(sentinelEl);
		}

		let resizeObs: ResizeObserver | null = null;
		if (panelEl && typeof ResizeObserver !== 'undefined') {
			resizeObs = new ResizeObserver(() => {
				measureUnstuckHeight();
			});
			resizeObs.observe(panelEl);
		}

		return () => {
			mql.removeEventListener('change', syncViewport);
			intersectionObs?.disconnect();
			resizeObs?.disconnect();
		};
	});

	$effect(() => {
		// Re-sync sticky threshold when leaving Full Screen mode on compact viewports
		if (!store.isFullscreen && isCompactViewport && sentinelEl) {
			const above = sentinelEl.getBoundingClientRect().top < 0;
			if (above && !sentinelAboveViewport) {
				measureUnstuckHeight();
			}
			sentinelAboveViewport = above;
		}
	});
</script>

<div
	class="splits-anchor"
	style:min-height={isPinned && reservedHeight > 0 ? `${reservedHeight}px` : undefined}
>
	<div class="sticky-sentinel" bind:this={sentinelEl} aria-hidden="true"></div>

	<aside
		class="dos-window splits-panel"
		class:splits-panel--pinned={isPinned}
		class:splits-panel--paused={store.isPaused}
		class:splits-panel--dnf={store.selfDroppedOut}
		bind:this={panelEl}
	>
		<div class="dos-titlebar">
			<span>RACE CLOCK</span>
			<span>{EPISODE_META[store.episode].code} // {DIFFICULTY_META[store.difficulty].label}</span>
		</div>

		<div class="dos-body splits-stack">
			<!-- Synchronized Race Clock -->
			<div class="clock-box" class:clock-box--paused={store.isPaused}>
				<div class="pinned-meta" aria-hidden={!isPinned}>
					<span class="pinned-title">RACE CLOCK</span>
					<span class="pinned-ep">{EPISODE_META[store.episode].code}</span>
					<span class="pinned-diff" style="color: {DIFFICULTY_META[store.difficulty].color}">
						{DIFFICULTY_META[store.difficulty].label}
					</span>
					{#if !store.practiceMode && store.selfRank !== null}
						<span class="pinned-rank">#{store.selfRank}/{store.activeRacerCount}</span>
					{/if}
				</div>

				<div class="clock-label">
					{store.raceMode === 'level_by_level' ? 'LEVEL-BY-LEVEL' : 'FULL EPISODE'} //
					<span style="color: {DIFFICULTY_META[store.difficulty].color}">
						{DIFFICULTY_META[store.difficulty].label}
					</span>
					// {formatLevelName(store.episode, store.startLevel)}
				</div>

				<div class="clock-readout">
					<span class="pinned-status pinned-status--{pinnedStatus.tone}">
						[{pinnedStatus.text}]
					</span>
					<div class="clock-value" class:clock-value--finished={store.selfFinished}>
						{formatRaceClock(store.elapsedRaceMs)}
					</div>
				</div>

				{#if !store.practiceMode && store.selfRank !== null && store.leaderGapLabel}
					<div class="rank-gap-strip" class:rank-gap-strip--lead={store.selfRank === 1}>
						<span class="rank-pill">RANK #{store.selfRank}/{store.activeRacerCount}</span>
						<span class="gap-sep">·</span>
						<span class="gap-text">{store.leaderGapLabel}</span>
					</div>
				{/if}

				{#if store.selfFinished}
					<div class="finish-tag">[ RUN COMPLETE — CLOCK LOCKED ]</div>
				{:else if store.isPaused}
					<div class="paused-tag">
						{store.externalPause ? '[ TIMER PAUSED — LEAVE WARNING ]' : '[ TIMER PAUSED — MENU OPEN ]'}
					</div>
				{:else}
					<div class="seed-badge">
						{store.status === 'lobby'
							? 'WAITING IN LOBBY'
							: store.status === 'countdown'
								? 'STARTING SOON...'
								: store.status === 'finished'
									? 'RACE COMPLETE'
									: 'RACE IN PROGRESS'}
					</div>
				{/if}
			</div>
		</div>
	</aside>
</div>

<style>
	.splits-anchor {
		position: relative;
		width: 100%;
	}

	.sticky-sentinel {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		height: 1px;
		pointer-events: none;
	}

	.splits-panel {
		height: 100%;
	}

	.splits-stack {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.clock-box {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		padding: 10px;
		text-align: center;
	}

	.clock-box--paused {
		border-color: var(--ega-yellow);
	}

	.pinned-meta,
	.pinned-status {
		display: none;
	}

	.clock-readout {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
	}

	.paused-tag {
		margin-top: 4px;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-yellow);
	}

	.clock-label {
		font-size: 11px;
		color: var(--ega-lcyan);
		font-weight: 700;
	}

	.clock-value {
		font-family: var(--font-vga);
		font-size: 42px;
		line-height: 1.05;
		color: var(--ega-yellow);
		letter-spacing: 0.04em;
	}

	.clock-value--finished {
		color: var(--ega-lgreen);
	}

	.rank-gap-strip {
		margin-top: 6px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex-wrap: wrap;
		gap: 6px;
		padding: 2px 8px;
		border: 1px solid var(--ega-dgrey);
		background-color: #050814;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-lcyan);
	}

	.rank-gap-strip--lead {
		border-color: var(--ega-lgreen);
		color: var(--ega-lgreen);
	}

	.rank-pill {
		color: var(--ega-yellow);
	}

	.gap-sep {
		color: var(--ega-dgrey);
	}

	.finish-tag {
		margin-top: 4px;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-lgreen);
	}

	.seed-badge {
		margin-top: 4px;
		font-size: 11px;
		color: var(--ega-lgrey);
	}

	/* Compact fixed header mode when scrolled on smaller screens (<= 980px) */
	.splits-panel--pinned {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		z-index: 45;
		height: auto;
		background-color: #050814;
		border: none;
		border-bottom: 2px solid var(--ega-lcyan);
		box-shadow: 0 4px 0 rgba(0, 0, 0, 0.85);
		animation: sticky-clock-in 160ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
	}

	.splits-panel--pinned.splits-panel--paused {
		border-bottom-color: var(--ega-yellow);
	}

	.splits-panel--pinned.splits-panel--dnf {
		border-bottom-color: var(--ega-lred);
	}

	.splits-panel--pinned .dos-titlebar,
	.splits-panel--pinned .clock-label,
	.splits-panel--pinned .rank-gap-strip,
	.splits-panel--pinned .finish-tag,
	.splits-panel--pinned .paused-tag,
	.splits-panel--pinned .seed-badge {
		display: none;
	}

	.splits-panel--pinned .splits-stack {
		padding: 0;
		gap: 0;
	}

	.splits-panel--pinned .clock-box {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 5px 12px;
		border: none;
		background-color: transparent;
		text-align: left;
	}

	.splits-panel--pinned .pinned-meta {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.04em;
		white-space: nowrap;
	}

	.pinned-title {
		color: var(--ega-lcyan);
	}

	.pinned-ep {
		color: var(--ega-white);
		padding: 1px 5px;
		background-color: var(--ega-blue);
		border: 1px solid var(--ega-lcyan);
		font-size: 11px;
	}

	.pinned-diff {
		font-size: 11px;
	}

	.pinned-rank {
		font-size: 11px;
		color: var(--ega-yellow);
	}

	.splits-panel--pinned .clock-readout {
		flex-shrink: 0;
		gap: 8px;
	}

	.splits-panel--pinned .pinned-status {
		display: inline-block;
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.04em;
	}

	.pinned-status--live,
	.pinned-status--finish {
		color: var(--ega-lgreen);
	}

	.pinned-status--paused,
	.pinned-status--done {
		color: var(--ega-yellow);
	}

	.pinned-status--dnf {
		color: var(--ega-lred);
	}

	.pinned-status--countdown {
		color: var(--ega-lcyan);
	}

	.pinned-status--lobby {
		color: var(--ega-lgrey);
	}

	.splits-panel--pinned .clock-value {
		font-size: 24px;
		line-height: 1;
		letter-spacing: 0.05em;
	}

	@media (max-width: 440px) {
		.splits-panel--pinned .pinned-title {
			display: none;
		}
	}

	@keyframes sticky-clock-in {
		0% {
			opacity: 0.6;
			transform: translateY(-100%);
		}
		100% {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.splits-panel--pinned {
			animation: none;
		}
	}
</style>
