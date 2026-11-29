<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { EPISODE_META, generateRandomCallsign } from '#lib/theme/ega';
	import type { VorticonEpisode } from '#lib/net/protocol';
	import { CALLSIGN_STORAGE_KEY, sanitizeCallsign } from '#lib/net/raceStore.svelte';
	import { assetVault } from '#lib/assets/assetVault.svelte';
	import { saveStateVault } from '#lib/practice/saveStateVault.svelte';
	import AssetDropzone from '#lib/components/AssetDropzone.svelte';
	import ConfigModal from '#lib/components/ConfigModal.svelte';
	import HighScoresModal from '#lib/components/HighScoresModal.svelte';

	let callsignInput = $state('');
	let roomInput = $state('');
	let selectedEpisode = $state<VorticonEpisode>(1);
	let configOpen = $state(false);
	let highScoresOpen = $state(false);

	const canCreateSelected = $derived(assetVault.assetsLoaded[selectedEpisode]);

	function persistCallsign(raw: string) {
		const cleaned = sanitizeCallsign(raw);
		callsignInput = cleaned;
		if (typeof window === 'undefined') return;
		try {
			if (cleaned) {
				window.localStorage.setItem(CALLSIGN_STORAGE_KEY, cleaned);
			} else {
				window.localStorage.removeItem(CALLSIGN_STORAGE_KEY);
			}
		} catch {
			// Ignore storage quota / privacy mode errors
		}
	}

	function rollRandomCallsign() {
		persistCallsign(generateRandomCallsign());
	}

	onMount(() => {
		void assetVault.init();
		void saveStateVault.init();
		try {
			const stored = window.localStorage.getItem(CALLSIGN_STORAGE_KEY);
			if (stored) {
				callsignInput = sanitizeCallsign(stored);
			}
		} catch {
			// Ignore storage errors
		}
	});

	$effect(() => {
		if (!assetVault.assetsLoaded[selectedEpisode] && assetVault.loadedEpisodes.length > 0) {
			selectedEpisode = assetVault.loadedEpisodes[0];
		}
	});

	function generateRoomCode(): string {
		const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
		let out = '';
		for (let i = 0; i < 6; i++) {
			out += chars[Math.floor(Math.random() * chars.length)];
		}
		return out;
	}

	function createRoom() {
		if (!assetVault.assetsLoaded[selectedEpisode]) return;
		const code = generateRoomCode();
		void goto(`/race/${code}?ep=${selectedEpisode}`);
	}

	function enterPractice() {
		if (!assetVault.assetsLoaded[selectedEpisode]) return;
		void goto(`/practice?ep=${selectedEpisode}`);
	}

	function joinRoom(e: Event) {
		e.preventDefault();
		const cleaned = roomInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
		if (!cleaned) return;
		void goto(`/race/${cleaned}`);
	}
</script>

<svelte:head>
	<title>KEEN\RACE.EXE — Commander Genius Vorticons Ghost Race</title>
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="KEEN\RACE.EXE — Commander Genius" />
	<meta property="og:title" content="Commander Genius — Vorticons Ghost Race" />
	<meta
		property="og:description"
		content="Real-time multiplayer Commander Keen Vorticons ghost racing & solo practice directly in your browser."
	/>
	<meta property="og:image" content="/og-ep1.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="Commander Genius Vorticons Ghost Race" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="Commander Genius — Vorticons Ghost Race" />
	<meta
		name="twitter:description"
		content="Real-time multiplayer Commander Keen Vorticons ghost racing & solo practice directly in your browser."
	/>
	<meta name="twitter:image" content="/og-ep1.png" />
</svelte:head>

<ConfigModal
	open={configOpen}
	onClose={() => (configOpen = false)}
	selectedEpisode={selectedEpisode}
/>

<HighScoresModal
	open={highScoresOpen}
	onClose={() => (highScoresOpen = false)}
	initialEpisode={selectedEpisode}
/>

<main class="boot-shell">
	<div class="dos-window boot-card">
		<div class="dos-titlebar">
			<span>COMMANDER GENIUS // VORTICONS GHOST RACE</span>
			<div class="titlebar-right">
				<button type="button" class="dos-btn config-btn" onclick={() => (highScoresOpen = true)}>
					[ HIGH SCORES ]
				</button>
				<button type="button" class="dos-btn config-btn" onclick={() => (configOpen = true)}>
					[ CONFIG ({assetVault.loadedCount}/3 EP) ]
				</button>
			</div>
		</div>

		<div class="dos-body boot-body">
			<pre class="ascii-banner">
 _  __ _____ _____ _   _   ____      _    ____ _____
| |/ /| ____| ____| \ | | |  _ \    / \  / ___| ____|
| ' / |  _| |  _| |  \| | | |_) |  / _ \| |   |  _|
| . \ | |___| |___| |\  | |  _ &lt;  / ___ \ |___| |___
|_|\_\|_____|_____|_| \_| |_| \_\/_/   \_\____|_____|
			</pre>

			<p class="prompt-line">
				C:\KEEN\RACE&gt;
				<span class="ega-text-white">
					{#if !assetVault.initialized}
						SCANNING LOCAL ASSET CACHE...
					{:else if !assetVault.anyLoaded}
						LOAD EPISODE ASSETS BELOW TO CREATE A RACE ROOM OR PRACTICE
					{:else}
						SELECT MISSION, PRACTICE SOLO, OR ENTER ROOM CODE
					{/if}
				</span>
				<span class="dos-cursor"></span>
			</p>

			{#if assetVault.initialized && !assetVault.anyLoaded}
				<AssetDropzone {selectedEpisode} />
			{:else if assetVault.anyLoaded}
				<div class="asset-summary-bar">
					<div class="summary-badges">
						<span class="ega-text-yellow">MOUNTED ASSETS:</span>
						{#each [1, 2, 3] as ep (ep)}
							{@const epNum = ep as VorticonEpisode}
							<span class={assetVault.assetsLoaded[epNum] ? 'ega-text-green' : 'ega-text-muted'}>
								EP{epNum} {assetVault.assetsLoaded[epNum] ? '[READY]' : '[EMPTY]'}
							</span>
						{/each}
					</div>
					<button type="button" class="dos-btn summary-btn" onclick={() => (configOpen = true)}>
						[ CONFIG / ASSETS ]
					</button>
				</div>
			{/if}

			<div class="callsign-bar">
				<label class="callsign-field">
					<span class="ega-text-yellow">RACER CALLSIGN:</span>
					<input
						class="dos-input callsign-input"
						type="text"
						maxlength={14}
						placeholder="RANDOM IF BLANK"
						bind:value={callsignInput}
						oninput={(e) => persistCallsign((e.currentTarget as HTMLInputElement).value)}
						onblur={() => persistCallsign(callsignInput)}
					/>
				</label>
				<button
					type="button"
					class="dos-btn summary-btn"
					title="Generate random callsign"
					onclick={rollRandomCallsign}
				>
					[ RND ]
				</button>
			</div>

			<div class="split-grid">
				<!-- Create Room -->
				<div class="dos-window dos-window--dark subpanel">
					<div class="dos-titlebar">
						<span>1. CREATE NEW RACE ROOM</span>
						<span>{assetVault.loadedCount}/3 READY</span>
					</div>
					<div class="dos-body subpanel-body">
						<div class="ep-list">
							{#each [1, 2, 3] as ep (ep)}
								{@const epNum = ep as VorticonEpisode}
								{@const ready = assetVault.assetsLoaded[epNum]}
								<button
									type="button"
									class="dos-btn ep-choice"
									class:dos-btn--active={ready && selectedEpisode === epNum}
									disabled={!ready}
									onclick={() => (selectedEpisode = epNum)}
								>
									<span class="ep-title">
										{EPISODE_META[epNum].code}: {EPISODE_META[epNum].title}
									</span>
									<span class="ep-meta">
										{#if ready}
											<span class="ep-goal">{EPISODE_META[epNum].goalLabel}</span>
											<span class="ep-tag-ready">[READY]</span>
										{:else}
											<span class="ep-tag-empty">[NO ASSETS]</span>
										{/if}
									</span>
								</button>
							{/each}
						</div>

						<div class="create-actions">
							<button
								type="button"
								class="dos-btn dos-btn--primary"
								disabled={!canCreateSelected}
								onclick={createRoom}
							>
								{#if !assetVault.anyLoaded}
									[ LOAD ASSETS FIRST ]
								{:else if !canCreateSelected}
									[ NEED EP{selectedEpisode} ASSETS ]
								{:else}
									[ LAUNCH EP{selectedEpisode} ROOM ]
								{/if}
							</button>

							{#if assetVault.anyLoaded && assetVault.loadedCount < 3}
								<button
									type="button"
									class="dos-btn load-more-btn"
									onclick={() => (configOpen = true)}
								>
									[ + LOAD MORE IN CONFIG ]
								</button>
							{/if}
						</div>
					</div>
				</div>

				<!-- Join Room -->
				<form class="dos-window dos-window--dark subpanel" onsubmit={joinRoom}>
					<div class="dos-titlebar">2. JOIN EXISTING ROOM</div>
					<div class="dos-body subpanel-body">
						<label class="field">
							<span class="ega-text-yellow">ROOM CODE:</span>
							<input
								class="dos-input"
								type="text"
								placeholder="E.G. MARS89"
								maxlength={20}
								bind:value={roomInput}
							/>
						</label>

						<p class="note-text">
							SIDE-BY-SIDE ZERO-LATENCY LOCAL SIMULATION WITH REAL-TIME TINTED GHOSTS OVER
							WEBSOCKETS. BRING YOUR OWN *.CK1-CK3 + KEEN*.EXE FILES.
						</p>

						<button
							type="submit"
							class="dos-btn dos-btn--primary"
							disabled={roomInput.trim().length === 0}
						>
							[ CONNECT TO ROOM ]
						</button>
					</div>
				</form>
			</div>

			<!-- Solo Practice Mode -->
			<div class="dos-window dos-window--dark practice-banner">
				<div class="dos-titlebar">
					<span>3. SOLO PRACTICE MODE (OFFLINE SAVE STATES)</span>
					<span>
						SAVES: {saveStateVault.totalCount} LOCAL
						{#if saveStateVault.countByEpisode[selectedEpisode] > 0}
							({saveStateVault.countByEpisode[selectedEpisode]} EP{selectedEpisode})
						{/if}
					</span>
				</div>
				<div class="dos-body practice-banner-body">
					<p class="note-text">
						TRAIN ANY STAGE AT ANY DIFFICULTY WITH UNLIMITED LOCAL BROWSER SAVE STATES, INSTANT
						QUICK-SAVE (<strong class="ega-text-yellow">[</strong>) / QUICK-LOAD (<strong class="ega-text-yellow">]</strong>),
						AND .CX FILE EXPORT/IMPORT. EXCLUDED FROM HIGH SCORES.
					</p>
					<button
						type="button"
						class="dos-btn dos-btn--primary practice-launch-btn"
						disabled={!canCreateSelected}
						onclick={enterPractice}
					>
						{#if !assetVault.anyLoaded}
							[ LOAD ASSETS FIRST ]
						{:else if !canCreateSelected}
							[ NEED EP{selectedEpisode} ASSETS ]
						{:else}
							[ ENTER EP{selectedEpisode} PRACTICE ]
						{/if}
					</button>
				</div>
			</div>
		</div>
	</div>
</main>

<style>
	.boot-shell {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 24px 16px;
	}

	.boot-card {
		width: 100%;
		max-width: 900px;
	}

	.titlebar-right {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.config-btn {
		padding: 1px 8px;
		font-size: 11px;
	}

	.boot-body {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}

	.ascii-banner {
		margin: 0;
		padding: 10px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		color: var(--ega-yellow);
		font-size: 12px;
		line-height: 1.15;
		overflow-x: auto;
	}

	.prompt-line {
		margin: 0;
		color: var(--ega-lgreen);
		font-weight: 700;
	}

	.asset-summary-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 8px 10px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lgreen);
		font-size: 12px;
	}

	.summary-badges {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px;
		font-weight: 700;
	}

	.ega-text-muted {
		color: var(--ega-lgrey);
		opacity: 0.7;
	}

	.summary-btn {
		padding: 2px 8px;
		font-size: 11px;
	}

	.callsign-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 8px 12px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
	}

	.callsign-field {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		flex: 1;
		min-width: 220px;
		font-size: 12px;
		font-weight: 700;
	}

	.callsign-input {
		flex: 1;
		min-width: 150px;
		max-width: 240px;
		padding: 3px 8px;
		font-size: 13px;
	}

	.split-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
		gap: 14px;
	}

	.subpanel {
		display: flex;
		flex-direction: column;
	}

	.subpanel-body {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: 12px;
		flex: 1;
	}

	.ep-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.ep-choice {
		justify-content: space-between;
		text-align: left;
		width: 100%;
		gap: 8px;
	}

	.ep-title {
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.ep-meta {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
	}

	.ep-goal {
		font-size: 11px;
		opacity: 0.85;
	}

	.ep-tag-ready {
		font-size: 11px;
		color: var(--ega-lgreen);
		font-weight: 700;
	}

	.ep-tag-empty {
		font-size: 11px;
		color: var(--ega-lgrey);
	}

	.create-actions {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.load-more-btn {
		font-size: 11px;
		padding: 4px 8px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.note-text {
		margin: 0;
		font-size: 12px;
		color: var(--ega-lgrey);
	}

	.practice-banner-body {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	.practice-banner-body .note-text {
		flex: 1;
		min-width: 240px;
	}

	.practice-launch-btn {
		white-space: nowrap;
	}
</style>
