<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import { assetVault } from '../assets/assetVault.svelte';
	import { EPISODE_META } from '../theme/ega';
	import type { VorticonEpisode } from '../net/protocol';

	interface Props {
		store?: RaceStore;
		selectedEpisode?: VorticonEpisode;
		compact?: boolean;
	}

	let { store, selectedEpisode, compact = false }: Props = $props();

	let dragging = $state(false);
	let statusMsg = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);
	let warningMsgs = $state<string[]>([]);
	let persistToStorage = $state(true);
	let fileInput: HTMLInputElement | undefined = $state();

	const highlightedEpisode = $derived(selectedEpisode ?? store?.episode ?? 1);

	async function processFiles(fileList: FileList | File[]) {
		const files = Array.from(fileList);
		if (files.length === 0) return;

		errorMsg = null;
		warningMsgs = [];
		statusMsg = `LOADING ${files.length} FILE(S)...`;
		try {
			const res = store
				? await store.ingestAssetFiles(files, persistToStorage)
				: await assetVault.ingestFiles(files, persistToStorage);
			warningMsgs = res.warnings;
			if (res.written === 0) {
				errorMsg = 'NO KEEN 1–3 GAME FILES FOUND (*.CK1–CK3, KEEN1–3.EXE, OR .ZIP).';
				statusMsg = null;
			} else {
				statusMsg = `LOADED ${res.written} FILE(S) — READY TO PLAY!`;
			}
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'COULD NOT READ THOSE FILES.';
			statusMsg = null;
		}
	}

	function handleDrop(e: DragEvent) {
		e.preventDefault();
		dragging = false;
		if (e.dataTransfer?.files) {
			void processFiles(e.dataTransfer.files);
		}
	}

	function handleFileChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		if (input.files) {
			void processFiles(input.files);
			input.value = '';
		}
	}

	async function handleClear() {
		if (store) {
			await store.clearAssets();
		} else {
			await assetVault.clearAssets();
		}
		statusMsg = 'SAVED GAME FILES CLEARED FROM THIS DEVICE.';
		errorMsg = null;
		warningMsgs = [];
	}

	async function handleLoadBundledEp1() {
		errorMsg = null;
		warningMsgs = [];
		statusMsg = 'LOADING BUNDLED KEEN 1 SHAREWARE...';
		const res = store
			? await store.loadBundledEpisode1(persistToStorage)
			: await assetVault.loadBundledEpisode1(persistToStorage);
		if (res.loaded) {
			statusMsg = `LOADED EPISODE 1 (${res.written} FILES) — READY TO PLAY!`;
		} else {
			statusMsg = null;
			errorMsg = 'BUNDLED KEEN 1 ARCHIVE NOT FOUND AT /games/keen1.zip.';
		}
	}
</script>

<section class="dos-window" class:dos-window--dark={compact}>
	<div class="dos-titlebar">
		<span>GAME FILES</span>
		<span>SAVED ON THIS DEVICE</span>
	</div>
	<div class="dos-body space-y">
		<div
			class="dropzone"
			class:dropzone--compact={compact}
			class:dropzone--active={dragging}
			role="button"
			tabindex="0"
			aria-label="Choose or drop your Commander Keen 1-3 game files"
			ondragover={(e) => {
				e.preventDefault();
				dragging = true;
			}}
			ondragleave={() => (dragging = false)}
			ondrop={handleDrop}
			onclick={() => fileInput?.click()}
			onkeydown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					fileInput?.click();
				}
			}}
		>
			<div class="ega-text-yellow">
				TAP OR DROP YOUR KEEN 1–3 FILES (OR .ZIP) HERE
			</div>
			<div class="dropzone-sub">
				FILES STAY PRIVATE IN YOUR BROWSER — NEVER UPLOADED TO ANY SERVER.
			</div>
			<input
				bind:this={fileInput}
				type="file"
				multiple
				accept=".ck1,.ck2,.ck3,.exe,.zip,.pat,.CK1,.CK2,.CK3,.EXE,.ZIP"
				onchange={handleFileChange}
				style="display: none"
			/>
		</div>

		<div class="episode-status-row">
			{#each [1, 2, 3] as ep (ep)}
				{@const epNum = ep as VorticonEpisode}
				{@const ready = assetVault.assetsLoaded[epNum]}
				{@const selected = highlightedEpisode === epNum}
				<div class="ep-badge" class:ep-badge--ready={ready} class:ep-badge--selected={selected}>
					<span>{EPISODE_META[epNum].code}</span>
					<span>{ready ? '[READY]' : '[EMPTY]'}</span>
				</div>
			{/each}
		</div>

		<div class="controls-row">
			<label class="idbfs-toggle">
				<input type="checkbox" bind:checked={persistToStorage} />
				<span>REMEMBER FILES ON THIS DEVICE</span>
			</label>

			<div class="btn-group">
				{#if !assetVault.assetsLoaded[1] && assetVault.bundledEp1Available !== false}
					<button
						type="button"
						class="dos-btn dos-btn--sm dos-btn--primary"
						disabled={assetVault.bundledEp1Loading}
						onclick={handleLoadBundledEp1}
					>
						{assetVault.bundledEp1Loading ? '[ LOADING EP1... ]' : '[ LOAD KEEN 1 SHAREWARE ]'}
					</button>
				{/if}
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					disabled={!assetVault.anyLoaded}
					onclick={handleClear}
				>
					[ CLEAR SAVED FILES ]
				</button>
			</div>
		</div>

		{#if statusMsg}
			<div class="dos-status-ok">&gt; {statusMsg}</div>
		{/if}
		{#each warningMsgs as warn (warn)}
			<div class="dos-status-warn" role="status">
				<strong>[NOTE]</strong> {warn}
			</div>
		{/each}
		{#if errorMsg}
			<div class="dos-status-err" role="alert">
				<strong>[ERROR]</strong> {errorMsg}
			</div>
		{/if}
	</div>
</section>

<style>
	.space-y {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.dropzone {
		border: 2px dashed var(--ega-lcyan);
		background-color: var(--ega-black);
		padding: 16px 12px;
		text-align: center;
		cursor: pointer;
	}

	.dropzone--compact {
		padding: 12px 10px;
	}

	.dropzone--active,
	.dropzone:hover {
		border-color: var(--ega-yellow);
		background-color: #000044;
	}

	.dropzone-sub {
		margin-top: 6px;
		font-size: 12px;
		color: var(--ega-lgrey);
	}

	.episode-status-row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
	}

	@media (max-width: 480px) {
		.episode-status-row {
			grid-template-columns: 1fr;
		}
	}

	.ep-badge {
		display: flex;
		justify-content: space-between;
		padding: 4px 8px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
		font-size: 12px;
	}

	.ep-badge--ready {
		border-color: var(--ega-lgreen);
		color: var(--ega-lgreen);
	}

	.ep-badge--selected {
		box-shadow: inset 0 0 0 1px var(--ega-yellow);
	}

	.controls-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}

	.idbfs-toggle {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		cursor: pointer;
	}

	.btn-group {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}

	.dos-status-ok {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lgreen);
		color: var(--ega-lgreen);
		padding: 6px 8px;
		font-size: 12px;
	}

	.dos-status-warn {
		background-color: var(--ega-brown);
		border: 2px solid var(--ega-yellow);
		color: var(--ega-yellow);
		padding: 6px 8px;
		font-size: 12px;
	}

	.dos-status-err {
		background-color: var(--ega-red);
		border: 2px solid var(--ega-lred);
		color: var(--ega-white);
		padding: 6px 8px;
		font-size: 12px;
	}
</style>
