<script lang="ts">
	import type { GhostOverlayMarker } from '../net/raceStore.svelte';

	interface Props {
		markers: GhostOverlayMarker[];
		localLevelId?: number;
	}

	let { markers, localLevelId = -1 }: Props = $props();

	function arrowAngleDeg(dirX: number, dirY: number): number {
		return Math.round((Math.atan2(dirY, dirX) * 180) / Math.PI);
	}
</script>

{#if markers.length > 0}
	<div class="ghost-overlay" aria-hidden="true">
		{#each markers as m (m.playerId)}
			{@const inStageOnWorldMap = localLevelId === 0 && m.levelId >= 1 && m.levelId <= 16}
			{#if m.onScreen}
				<div
					class="ghost-tag ghost-tag--onscreen"
					style="left: {m.normX * 100}%; top: {m.normY * 100}%; --ghost-color: {m.colorHex};"
				>
					<div class="ghost-pill">
						<svg
							class="ghost-icon"
							viewBox="0 0 12 12"
							width="12"
							height="12"
							shape-rendering="crispEdges"
						>
							<!-- Retro 12x12 pixel-art ghost silhouette -->
							<rect x="4" y="1" width="4" height="1" fill="currentColor" />
							<rect x="2" y="2" width="8" height="1" fill="currentColor" />
							<rect x="1" y="3" width="10" height="6" fill="currentColor" />
							<!-- Wavy ghost skirt -->
							<rect x="1" y="9" width="2" height="2" fill="currentColor" />
							<rect x="5" y="9" width="2" height="2" fill="currentColor" />
							<rect x="9" y="9" width="2" height="2" fill="currentColor" />
							<rect x="3" y="9" width="2" height="1" fill="currentColor" />
							<rect x="7" y="9" width="2" height="1" fill="currentColor" />
							<!-- Pixel eyes -->
							<rect x="3" y="4" width="2" height="2" fill="#000000" />
							<rect x="7" y="4" width="2" height="2" fill="#000000" />
							<rect x="4" y="4" width="1" height="1" fill="#FFFFFF" />
							<rect x="8" y="4" width="1" height="1" fill="#FFFFFF" />
						</svg>
						<span class="ghost-name">{m.name}</span>
						{#if inStageOnWorldMap}
							<span class="ghost-stage">S{String(m.levelId).padStart(2, '0')}</span>
						{/if}
					</div>
					<div class="ghost-caret"></div>
				</div>
			{:else}
				<div
					class="ghost-tag ghost-tag--edge"
					style="left: {m.normX * 100}%; top: {m.normY * 100}%; --ghost-color: {m.colorHex};"
				>
					<div class="ghost-pill ghost-pill--edge">
						<svg
							class="edge-arrow"
							viewBox="0 0 10 10"
							width="10"
							height="10"
							shape-rendering="crispEdges"
							style="transform: rotate({arrowAngleDeg(m.dirX, m.dirY)}deg);"
						>
							<polygon points="1,1 9,5 1,9 3,5" fill="currentColor" />
						</svg>
						<svg
							class="ghost-icon"
							viewBox="0 0 12 12"
							width="12"
							height="12"
							shape-rendering="crispEdges"
						>
							<rect x="4" y="1" width="4" height="1" fill="currentColor" />
							<rect x="2" y="2" width="8" height="1" fill="currentColor" />
							<rect x="1" y="3" width="10" height="6" fill="currentColor" />
							<rect x="1" y="9" width="2" height="2" fill="currentColor" />
							<rect x="5" y="9" width="2" height="2" fill="currentColor" />
							<rect x="9" y="9" width="2" height="2" fill="currentColor" />
							<rect x="3" y="9" width="2" height="1" fill="currentColor" />
							<rect x="7" y="9" width="2" height="1" fill="currentColor" />
							<rect x="3" y="4" width="2" height="2" fill="#000000" />
							<rect x="7" y="4" width="2" height="2" fill="#000000" />
							<rect x="4" y="4" width="1" height="1" fill="#FFFFFF" />
							<rect x="8" y="4" width="1" height="1" fill="#FFFFFF" />
						</svg>
						<span class="ghost-name">{m.name}</span>
						{#if inStageOnWorldMap}
							<span class="ghost-stage">S{String(m.levelId).padStart(2, '0')}</span>
						{/if}
						<span class="ghost-dist">{m.distTiles}T</span>
					</div>
				</div>
			{/if}
		{/each}
	</div>
{/if}

<style>
	.ghost-overlay {
		position: absolute;
		inset: 0;
		pointer-events: none;
		overflow: hidden;
		z-index: 4;
	}

	.ghost-tag {
		position: absolute;
		will-change: left, top;
		display: flex;
		flex-direction: column;
		align-items: center;
	}

	.ghost-tag--onscreen {
		transform: translate(-50%, calc(-100% - 6px));
	}

	.ghost-tag--edge {
		transform: translate(-50%, -50%);
	}

	.ghost-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 5px;
		background-color: rgba(0, 0, 0, 0.84);
		border: 1px solid var(--ghost-color);
		box-shadow: 2px 2px 0 rgba(0, 0, 0, 0.9);
		color: var(--ghost-color);
		font-family: var(--font-dos);
		font-size: 10px;
		font-weight: 700;
		line-height: 1;
		letter-spacing: 0.03em;
		white-space: nowrap;
		text-transform: uppercase;
	}

	.ghost-pill--edge {
		background-color: rgba(0, 0, 24, 0.9);
		border-width: 2px;
		padding: 2px 6px;
	}

	.ghost-icon {
		flex-shrink: 0;
		display: block;
		animation: ghost-bob 0.9s steps(2, end) infinite;
	}

	.edge-arrow {
		flex-shrink: 0;
		display: block;
	}

	.ghost-name {
		color: var(--ghost-color);
		text-shadow: 1px 1px 0 #000000;
	}

	.ghost-stage {
		padding: 0 3px;
		background-color: var(--ega-yellow);
		color: var(--ega-black);
		font-size: 9px;
		font-weight: 700;
	}

	.ghost-dist {
		color: var(--ega-yellow);
		font-size: 9px;
		padding-left: 2px;
		border-left: 1px solid rgba(255, 255, 255, 0.25);
	}

	.ghost-caret {
		width: 0;
		height: 0;
		border-left: 4px solid transparent;
		border-right: 4px solid transparent;
		border-top: 5px solid var(--ghost-color);
		filter: drop-shadow(1px 1px 0 #000000);
	}

	@keyframes ghost-bob {
		0% {
			transform: translateY(0px);
		}
		50% {
			transform: translateY(-1px);
		}
		100% {
			transform: translateY(0px);
		}
	}
</style>
