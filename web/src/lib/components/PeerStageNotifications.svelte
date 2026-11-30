<script lang="ts">
	import { getAchievementDef } from '../achievements/catalog';
	import type { RaceStore } from '../net/raceStore.svelte';
	import { EPISODE_META, formatLevelName, formatRaceClock } from '../theme/ega';
	import MedalIcon from './MedalIcon.svelte';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();
</script>

{#if store.peerNotifications.length > 0}
	<div
		class="notif-stack"
		class:notif-stack--fullscreen={store.isFullscreen}
		aria-live="polite"
		aria-atomic="false"
	>
		{#each store.peerNotifications as item (item.id)}
			{@const achDef = item.kind === 'achievement' && item.achievementId ? getAchievementDef(item.achievementId) : undefined}
			<div
				class="notif-card"
				class:notif-card--episode={item.kind === 'episode'}
				class:notif-card--achievement={item.kind === 'achievement'}
				class:notif-card--dropout={item.kind === 'dropout' || item.kind === 'gameover' || item.kind === 'grace_timeout' || item.kind === 'left'}
				class:notif-card--joined={item.kind === 'joined'}
				class:notif-card--exiting={item.exiting}
				style="--peer-color: {item.colorHex};"
			>
				<div class="notif-accent"></div>
				<div class="notif-body">
					<div class="notif-top">
						{#if item.kind === 'achievement' && item.achievementId}
							<MedalIcon
								id={item.achievementId}
								count={item.achievementCount ?? 1}
								size={20}
								showTooltip={false}
							/>
							<span class="peer-name">{item.playerName}</span>
							<span class="action-tag action-tag--ach">
								MEDAL: {(achDef?.name ?? item.achievementId).toUpperCase()}
								{#if (item.achievementCount ?? 1) > 1}
									(×{item.achievementCount})
								{/if}
							</span>
						{:else}
							<svg
								class="ghost-icon"
								width="12"
								height="12"
								viewBox="0 0 12 12"
								shape-rendering="crispEdges"
								aria-hidden="true"
							>
								<path
									d="M3 1h6v1h1v1h1v7h-1v-1h-1v1h-2v-1h-2v1h-2v-1h-1v1h-1v-7h1v-1h1z"
									fill={item.colorHex}
								/>
								<rect x="3" y="4" width="2" height="2" fill="#000000" />
								<rect x="7" y="4" width="2" height="2" fill="#000000" />
							</svg>
							<span class="peer-name">{item.playerName}</span>
							{#if item.kind === 'episode'}
								<span class="action-tag action-tag--ep">
									★ FINISHED {EPISODE_META[store.episode].code}!
								</span>
							{:else if item.kind === 'gameover'}
								<span class="action-tag action-tag--drop">LOST ALL LIVES (DNF)</span>
							{:else if item.kind === 'grace_timeout'}
								<span class="action-tag action-tag--drop">TIMED OUT (DNF)</span>
							{:else if item.kind === 'dropout'}
								<span class="action-tag action-tag--drop">DROPPED OUT (DNF)</span>
							{:else if item.kind === 'left'}
								<span class="action-tag action-tag--drop">LEFT THE RACE</span>
							{:else if item.kind === 'joined'}
								<span class="action-tag action-tag--joined">JOINED THE RACE</span>
							{:else}
								<span class="action-tag">
									CLEARED {formatLevelName(store.episode, item.levelId)}
								</span>
							{/if}
						{/if}
					</div>

					{#if achDef}
						<div class="notif-meta">
							<span class="meta-ach-desc">{achDef.description}</span>
						</div>
					{:else if item.splitTimeMs !== null || (item.scoreDelta !== null && item.scoreDelta > 0)}
						<div class="notif-meta">
							{#if item.splitTimeMs !== null}
								<span class="meta-time">{formatRaceClock(item.splitTimeMs)}</span>
							{/if}
							{#if item.scoreDelta !== null && item.scoreDelta > 0}
								<span class="meta-pts">+{item.scoreDelta.toLocaleString('en-US')} PTS</span>
							{/if}
						</div>
					{/if}
				</div>
			</div>
		{/each}
	</div>
{/if}

<style>
	.notif-stack {
		position: fixed;
		top: 12px;
		right: 14px;
		z-index: 90;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 8px;
		pointer-events: none;
		max-width: min(360px, calc(100vw - 28px));
	}

	@media (max-width: 980px) {
		.notif-stack:not(.notif-stack--fullscreen) {
			top: 48px;
		}
	}

	.notif-card {
		display: flex;
		align-items: stretch;
		background-color: rgba(0, 0, 26, 0.94);
		border: 2px solid var(--peer-color, var(--ega-lcyan));
		box-shadow: 4px 4px 0 var(--ega-black);
		color: var(--ega-white);
		font-size: 12px;
		line-height: 1.25;
		overflow: hidden;
		transform-origin: top right;
		animation: notif-roll-down 280ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
		transition:
			transform 320ms cubic-bezier(0.4, 0, 1, 1),
			opacity 320ms ease;
	}

	.notif-card--episode {
		border-color: var(--ega-yellow);
		background-color: rgba(16, 16, 0, 0.96);
	}

	.notif-card--dropout {
		border-color: var(--ega-lred);
		background-color: rgba(28, 4, 4, 0.96);
	}

	.notif-card--joined {
		border-color: var(--ega-lcyan);
		background-color: rgba(0, 22, 28, 0.96);
	}

	.notif-card--exiting {
		animation: none;
		opacity: 0;
		transform: translateY(-22px) scaleY(0.78);
	}

	.notif-accent {
		width: 5px;
		background-color: var(--peer-color, var(--ega-lcyan));
		flex-shrink: 0;
	}

	.notif-body {
		padding: 6px 10px;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.notif-top {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
		font-weight: 700;
	}

	.ghost-icon {
		flex-shrink: 0;
		image-rendering: pixelated;
	}

	.peer-name {
		color: var(--peer-color, var(--ega-lcyan));
	}

	.action-tag {
		color: var(--ega-lgreen);
	}

	.action-tag--ep {
		color: var(--ega-yellow);
	}

	.action-tag--drop {
		color: var(--ega-lred);
	}

	.action-tag--joined {
		color: var(--ega-lcyan);
	}

	.action-tag--ach {
		color: var(--ega-yellow);
	}

	.notif-card--achievement {
		border-color: var(--ega-yellow);
		background-color: rgba(18, 12, 0, 0.96);
	}

	.notif-meta {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 11px;
		padding-left: 18px;
	}

	.meta-time {
		color: var(--ega-yellow);
		font-weight: 700;
	}

	.meta-pts {
		color: var(--ega-lcyan);
	}

	.meta-ach-desc {
		color: var(--ega-lgrey);
		padding-left: 8px;
	}

	@keyframes notif-roll-down {
		0% {
			opacity: 0;
			transform: translateY(-28px) scaleY(0.72);
		}
		100% {
			opacity: 1;
			transform: translateY(0) scaleY(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.notif-card {
			animation: none;
			transition: opacity 150ms ease;
		}

		.notif-card--exiting {
			transform: none;
		}
	}
</style>
