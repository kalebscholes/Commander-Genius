<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import { EPISODE_META, rgbToHex } from '../theme/ega';

	interface Props {
		store: RaceStore;
	}

	interface RadarPin {
		playerId: number;
		name: string;
		colorHex: string;
		isSelf: boolean;
		normX: number;
		normY: number;
		stageId: number; // 0 = Overworld Map, 1..16 = inside stage
		offsetY: number;
	}

	let { store }: Props = $props();

	let collapsed = $state(false);
	let mapCanvas: HTMLCanvasElement | undefined = $state();

	const wm = $derived(store.worldMap);
	const localCompletedMask = $derived(
		store.selfPlayer?.completedMask ?? store.localTelemetry?.completedMask ?? 0
	);

	// Draw the loaded Overworld Map terrain + stages onto the crisp pixelated canvas
	$effect(() => {
		if (collapsed || !wm || !mapCanvas) return;
		const { width, height, grid } = wm;
		if (width <= 0 || height <= 0) return;

		if (mapCanvas.width !== width || mapCanvas.height !== height) {
			mapCanvas.width = width;
			mapCanvas.height = height;
		}

		const ctx = mapCanvas.getContext('2d');
		if (!ctx) return;

		const img = ctx.createImageData(width, height);
		const px = img.data;
		const completedMask = localCompletedMask;

		for (let i = 0; i < width * height; i++) {
			const cell = grid[i];
			let r = 14;
			let g = 22;
			let b = 46;

			if (cell === 1) {
				// Walkable ground / roads
				r = 46;
				g = 88;
				b = 114;
			} else if (cell === 2) {
				// Ship / Bean-with-Bacon Megarocket landmark
				r = 255;
				g = 170;
				b = 85;
			} else if (cell === 3) {
				// Teleporter / special landmark
				r = 170;
				g = 85;
				b = 255;
			} else if (cell >= 101 && cell <= 116) {
				const lvl = cell - 100;
				const done = (completedMask & (1 << lvl)) !== 0;
				if (done) {
					// Completed stage — EGA Light Green
					r = 85;
					g = 255;
					b = 85;
				} else {
					// Uncompleted stage — EGA Yellow
					r = 255;
					g = 255;
					b = 85;
				}
			}

			const idx = i * 4;
			px[idx] = r;
			px[idx + 1] = g;
			px[idx + 2] = b;
			px[idx + 3] = 255;
		}

		ctx.putImageData(img, 0, 0);
	});

	// Compute live Overworld Map pins for EVERY player (self + all remote racers)
	const playerPins = $derived.by((): RadarPin[] => {
		if (!wm || wm.width <= 0 || wm.height <= 0) return [];

		const rawPins: Omit<RadarPin, 'offsetY'>[] = [];
		const addedIds = new Set<number>();

		const resolveTilePos = (
			levelId: number,
			worldXCsf: number | null,
			worldYCsf: number | null
		): { tx: number; ty: number } | null => {
			if (levelId === 0 && worldXCsf !== null && worldYCsf !== null) {
				return { tx: worldXCsf / 512, ty: worldYCsf / 512 };
			}
			if (levelId >= 1 && levelId <= 16) {
				const st = wm.stages[levelId];
				if (st) return { tx: st.tileX, ty: st.tileY };
			}
			if (worldXCsf !== null && worldYCsf !== null) {
				return { tx: worldXCsf / 512, ty: worldYCsf / 512 };
			}
			return null;
		};

		for (const p of store.players) {
			const isSelf = p.playerId === store.selfId;
			let levelId = p.levelId;
			let posX: number | null = null;
			let posY: number | null = null;

			if (isSelf && store.localTelemetry?.inGameplay) {
				levelId = store.localTelemetry.levelId;
				if (levelId === 0) {
					posX = store.localTelemetry.x;
					posY = store.localTelemetry.y;
				}
			} else if (!isSelf) {
				const peerPos = store.peerWorldPos[p.playerId];
				if (peerPos) {
					levelId = peerPos.levelId;
					if (peerPos.levelId === 0) {
						posX = peerPos.x;
						posY = peerPos.y;
					}
				} else if (p.lastWorldX !== null && p.lastWorldY !== null) {
					posX = p.lastWorldX;
					posY = p.lastWorldY;
				}
			}

			const tile = resolveTilePos(levelId, posX, posY);
			if (!tile) continue;

			const normX = Math.max(0.03, Math.min(0.97, (tile.tx + 0.5) / wm.width));
			const normY = Math.max(0.06, Math.min(0.94, (tile.ty + 0.5) / wm.height));
			rawPins.push({
				playerId: p.playerId,
				name: p.name,
				colorHex: rgbToHex(p.color),
				isSelf,
				normX,
				normY,
				stageId: levelId >= 1 && levelId <= 16 ? levelId : 0
			});
			addedIds.add(p.playerId);
		}

		// Solo / offline fallback so local player still appears on the overall map
		if (
			store.selfId === 0 &&
			store.localTelemetry?.inGameplay &&
			!addedIds.has(0)
		) {
			const lvl = store.localTelemetry.levelId;
			const tile = resolveTilePos(
				lvl,
				lvl === 0 ? store.localTelemetry.x : null,
				lvl === 0 ? store.localTelemetry.y : null
			);
			if (tile) {
				rawPins.push({
					playerId: 0,
					name: store.localName,
					colorHex: rgbToHex(store.localColor),
					isSelf: true,
					normX: Math.max(0.03, Math.min(0.97, (tile.tx + 0.5) / wm.width)),
					normY: Math.max(0.06, Math.min(0.94, (tile.ty + 0.5) / wm.height)),
					stageId: lvl >= 1 && lvl <= 16 ? lvl : 0
				});
			}
		}

		// Stagger labels vertically if multiple players occupy the same stage entrance / tile
		const bucketCounts = new Map<string, number>();
		return rawPins.map((pin) => {
			const bucket = `${Math.round(pin.normX * 18)}_${Math.round(pin.normY * 14)}`;
			const idx = bucketCounts.get(bucket) ?? 0;
			bucketCounts.set(bucket, idx + 1);
			return {
				...pin,
				offsetY: idx * -16
			};
		});
	});

	// Camera viewport rectangle (320x200 = 20 x 12.5 tiles) when local player is on the Overworld Map
	const cameraBox = $derived.by(() => {
		if (!wm || wm.width <= 0 || wm.height <= 0) return null;
		const tel = store.localTelemetry;
		if (!tel || !tel.inGameplay || tel.levelId !== 0) return null;

		const viewTilesW = Math.min(wm.width, 20);
		const viewTilesH = Math.min(wm.height, 12.5);
		const centerTx = tel.x / 512 + 0.5;
		const centerTy = tel.y / 512 + 0.5;
		const leftTile = Math.max(0, Math.min(wm.width - viewTilesW, centerTx - viewTilesW / 2));
		const topTile = Math.max(0, Math.min(wm.height - viewTilesH, centerTy - viewTilesH / 2));

		return {
			leftPct: (leftTile / wm.width) * 100,
			topPct: (topTile / wm.height) * 100,
			widthPct: (viewTilesW / wm.width) * 100,
			heightPct: (viewTilesH / wm.height) * 100
		};
	});
</script>

<section class="dos-window radar-panel">
	<div class="dos-titlebar">
		<span>
			C:\KEEN\RADAR.DAT — {EPISODE_META[store.episode].code} OVERALL MAP
		</span>
		<div class="radar-actions">
			<span class="pin-count">{playerPins.length} ON MAP</span>
			<button type="button" class="dos-btn toggle-btn" onclick={() => (collapsed = !collapsed)}>
				{collapsed ? '[ SHOW ]' : '[ HIDE ]'}
			</button>
		</div>
	</div>

	{#if !collapsed}
		<div class="dos-body radar-body">
			{#if !wm}
				<div class="radar-empty">
					BOOT KEEN{store.episode}.EXE TO LOAD THE {EPISODE_META[store.episode].title.toUpperCase()}
					OVERALL MAP.
				</div>
			{:else}
				<div
					class="radar-viewport"
					style="aspect-ratio: {wm.width} / {wm.height};"
				>
					<canvas bind:this={mapCanvas} class="radar-canvas"></canvas>

					<!-- Active CRT camera viewport box -->
					{#if cameraBox}
						<div
							class="camera-box"
							style="left: {cameraBox.leftPct}%; top: {cameraBox.topPct}%; width: {cameraBox.widthPct}%; height: {cameraBox.heightPct}%;"
						></div>
					{/if}

					<!-- Stage entrance labels -->
					{#each Object.values(wm.stages) as st (st.level)}
						{@const done = (localCompletedMask & (1 << st.level)) !== 0}
						<span
							class="stage-dot-label"
							class:stage-dot-label--done={done}
							style="left: {((st.tileX + 0.5) / wm.width) * 100}%; top: {((st.tileY + 0.5) / wm.height) * 100}%;"
						>
							{String(st.level).padStart(2, '0')}
						</span>
					{/each}

					<!-- Live player markers -->
					{#each playerPins as pin (pin.playerId)}
						<div
							class="radar-pin"
							class:radar-pin--self={pin.isSelf}
							style="left: {pin.normX * 100}%; top: {pin.normY * 100}%; --pin-color: {pin.colorHex};"
						>
							<div
								class="radar-label"
								style="transform: translate(-50%, calc(-100% - 6px + {pin.offsetY}px));"
							>
								<svg
									class="radar-ghost-icon"
									viewBox="0 0 12 12"
									width="10"
									height="10"
									shape-rendering="crispEdges"
								>
									<rect x="4" y="1" width="4" height="1" fill="currentColor" />
									<rect x="2" y="2" width="8" height="1" fill="currentColor" />
									<rect x="1" y="3" width="10" height="6" fill="currentColor" />
									<rect x="1" y="9" width="2" height="2" fill="currentColor" />
									<rect x="5" y="9" width="2" height="2" fill="currentColor" />
									<rect x="9" y="9" width="2" height="2" fill="currentColor" />
									<rect x="3" y="4" width="2" height="2" fill="#000000" />
									<rect x="7" y="4" width="2" height="2" fill="#000000" />
								</svg>
								<span>{pin.name}</span>
								{#if pin.stageId > 0}
									<span class="radar-stage-tag">S{String(pin.stageId).padStart(2, '0')}</span>
								{/if}
							</div>
							<span class="radar-beacon"></span>
						</div>
					{/each}
				</div>

				<div class="radar-legend">
					<span><i class="swatch swatch-path"></i> PATH</span>
					<span><i class="swatch swatch-stage"></i> STAGE</span>
					<span><i class="swatch swatch-done"></i> CLEARED</span>
					<span><i class="swatch swatch-ship"></i> SHIP</span>
					<span><i class="swatch swatch-cam"></i> VIEW</span>
				</div>
			{/if}
		</div>
	{/if}
</section>

<style>
	.radar-actions {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}

	.pin-count {
		font-size: 11px;
	}

	.toggle-btn {
		padding: 1px 6px;
		font-size: 10px;
	}

	.radar-body {
		display: flex;
		flex-direction: column;
		gap: 8px;
		background-color: var(--ega-black);
	}

	.radar-empty {
		padding: 18px 10px;
		text-align: center;
		font-size: 11px;
		color: var(--ega-lgrey);
		border: 1px dashed var(--ega-dgrey);
	}

	.radar-viewport {
		position: relative;
		width: 100%;
		max-height: 290px;
		margin: 0 auto;
		background-color: #090e1f;
		border: 2px solid var(--ega-lcyan);
		overflow: hidden;
	}

	.radar-canvas {
		display: block;
		width: 100%;
		height: 100%;
		image-rendering: pixelated;
		image-rendering: crisp-edges;
	}

	.camera-box {
		position: absolute;
		border: 1px dashed var(--ega-lcyan);
		background-color: rgba(85, 255, 255, 0.08);
		box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55);
		pointer-events: none;
		z-index: 2;
	}

	.stage-dot-label {
		position: absolute;
		transform: translate(-50%, 6px);
		font-size: 9px;
		font-weight: 700;
		color: var(--ega-yellow);
		text-shadow: 1px 1px 0 #000000, -1px -1px 0 #000000;
		pointer-events: none;
		opacity: 0.85;
	}

	.stage-dot-label--done {
		color: var(--ega-lgreen);
	}

	.radar-pin {
		position: absolute;
		transform: translate(-50%, -50%);
		pointer-events: none;
		z-index: 3;
	}

	.radar-pin--self {
		z-index: 5;
	}

	.radar-beacon {
		display: block;
		width: 9px;
		height: 9px;
		background-color: var(--pin-color);
		border: 2px solid #000000;
		box-shadow: 0 0 0 1px var(--pin-color);
		animation: beacon-pulse 1.1s steps(2, end) infinite;
	}

	.radar-pin--self .radar-beacon {
		width: 10px;
		height: 10px;
		border-color: var(--ega-white);
	}

	.radar-label {
		position: absolute;
		left: 50%;
		top: 0;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 1px 4px;
		background-color: rgba(0, 0, 0, 0.86);
		border: 1px solid var(--pin-color);
		color: var(--pin-color);
		font-size: 9px;
		font-weight: 700;
		line-height: 1.1;
		white-space: nowrap;
		text-transform: uppercase;
		box-shadow: 1px 1px 0 #000000;
	}

	.radar-ghost-icon {
		display: block;
		flex-shrink: 0;
	}

	.radar-stage-tag {
		padding: 0 2px;
		background-color: var(--ega-yellow);
		color: var(--ega-black);
		font-size: 8px;
	}

	.radar-legend {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 12px;
		font-size: 10px;
		color: var(--ega-lgrey);
	}

	.swatch {
		display: inline-block;
		width: 8px;
		height: 8px;
		vertical-align: middle;
		margin-right: 3px;
		border: 1px solid #000000;
	}

	.swatch-path {
		background-color: #2e5872;
	}
	.swatch-stage {
		background-color: #ffff55;
	}
	.swatch-done {
		background-color: #55ff55;
	}
	.swatch-ship {
		background-color: #ffaa55;
	}
	.swatch-cam {
		background-color: rgba(85, 255, 255, 0.16);
		border: 1px dashed var(--ega-lcyan);
	}

	@keyframes beacon-pulse {
		0% {
			transform: scale(1);
		}
		50% {
			transform: scale(1.22);
		}
		100% {
			transform: scale(1);
		}
	}
</style>
