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
	import AchievementsModal from '#lib/components/AchievementsModal.svelte';
	import { achievementsStore } from '#lib/achievements/achievementsStore.svelte';
	import { pwaStore } from '#lib/pwa/pwaStore.svelte';
	import { buildApiBaseUrl } from '#lib/net/apiBase';

	let callsignInput = $state('');
	let roomInput = $state('');
	let selectedEpisode = $state<VorticonEpisode>(1);
	let configOpen = $state(false);
	let highScoresOpen = $state(false);
	let achievementsOpen = $state(false);
	let activePlayerCount = $state(0);
	let activeRoomCount = $state(0);
	let totalPlayTimeMs = $state(0);

	const canCreateSelected = $derived(assetVault.assetsLoaded[selectedEpisode]);

	function formatTotalPlayed(ms: number): string {
		if (ms <= 0) return '';
		const hours = ms / 3_600_000;
		if (hours < 0.1) {
			const mins = Math.max(1, Math.round(ms / 60_000));
			return `${mins} ${mins === 1 ? 'MIN' : 'MINS'} PLAYED`;
		}
		if (hours >= 100) {
			return `${Math.round(hours).toLocaleString('en-US')} HRS PLAYED`;
		}
		return `${hours.toFixed(1)} HRS PLAYED`;
	}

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
		achievementsStore.load();
		try {
			const stored = window.localStorage.getItem(CALLSIGN_STORAGE_KEY);
			if (stored) {
				callsignInput = sanitizeCallsign(stored);
			}
		} catch {
			// Ignore storage errors
		}

		let pollController: AbortController | null = null;
		const fetchLiveStats = async () => {
			if (!pwaStore.isOnline || document.visibilityState !== 'visible') {
				if (!pwaStore.isOnline) {
					activePlayerCount = 0;
					activeRoomCount = 0;
				}
				return;
			}
			pollController?.abort();
			pollController = new AbortController();
			try {
				const res = await fetch(`${buildApiBaseUrl()}/health`, {
					signal: pollController.signal,
					cache: 'no-store'
				});
				if (!res.ok) return;
				const data = (await res.json()) as {
					connections?: unknown;
					rooms?: unknown;
					totalPlayTimeMs?: unknown;
				};
				activePlayerCount =
					typeof data.connections === 'number' && Number.isFinite(data.connections)
						? Math.max(0, Math.round(data.connections))
						: 0;
				activeRoomCount =
					typeof data.rooms === 'number' && Number.isFinite(data.rooms)
						? Math.max(0, Math.round(data.rooms))
						: 0;
				if (typeof data.totalPlayTimeMs === 'number' && Number.isFinite(data.totalPlayTimeMs)) {
					totalPlayTimeMs = Math.max(0, Math.round(data.totalPlayTimeMs));
				}
			} catch {
				// Ignore transient network / abort errors
			}
		};

		void fetchLiveStats();
		const pollTimer = setInterval(() => {
			void fetchLiveStats();
		}, 15_000);
		const onVisibilityOrOnline = () => {
			void fetchLiveStats();
		};
		const onOffline = () => {
			activePlayerCount = 0;
			activeRoomCount = 0;
		};
		document.addEventListener('visibilitychange', onVisibilityOrOnline);
		window.addEventListener('online', onVisibilityOrOnline);
		window.addEventListener('offline', onOffline);

		return () => {
			clearInterval(pollTimer);
			pollController?.abort();
			document.removeEventListener('visibilitychange', onVisibilityOrOnline);
			window.removeEventListener('online', onVisibilityOrOnline);
			window.removeEventListener('offline', onOffline);
		};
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
		if (!pwaStore.isOnline || !assetVault.assetsLoaded[selectedEpisode]) return;
		const code = generateRoomCode();
		void goto(`/race/${code}?ep=${selectedEpisode}`);
	}

	function enterPractice() {
		if (!assetVault.assetsLoaded[selectedEpisode]) return;
		void goto(`/practice?ep=${selectedEpisode}`);
	}

	function joinRoom(e: Event) {
		e.preventDefault();
		if (!pwaStore.isOnline) return;
		const raw = roomInput.trim();
		if (!raw) return;

		// Support pasting a full invite URL (e.g. https://.../race/abc123?ep=2) case-insensitively
		const urlMatch = raw.match(/\/race\/([A-Za-z0-9_-]{1,32})(\?[^\s]*)?/i);
		if (urlMatch) {
			const code = urlMatch[1].toUpperCase();
			const query = urlMatch[2] ?? '';
			void goto(`/race/${code}${query}`);
			return;
		}

		const cleaned = raw.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 32);
		if (!cleaned) return;
		void goto(`/race/${cleaned}`);
	}
</script>

<svelte:head>
	<title>Commander Keen — Vorticons Ghost Race</title>
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="Commander Keen — Ghost Race" />
	<meta property="og:title" content="Commander Keen — Vorticons Ghost Race" />
	<meta
		property="og:description"
		content="Real-time multiplayer Commander Keen Vorticons ghost racing & solo practice directly in your browser."
	/>
	<meta property="og:image" content="/og-ep1.png" />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content="Commander Keen Vorticons Ghost Race" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="Commander Keen — Vorticons Ghost Race" />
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

<AchievementsModal open={achievementsOpen} onClose={() => (achievementsOpen = false)} />

<main class="boot-shell">
	<div class="dos-window boot-card">
		<div class="dos-titlebar">
			<span>COMMANDER KEEN — GHOST RACE</span>
			<div class="titlebar-right">
				{#if pwaStore.canInstall}
					<button
						type="button"
						class="dos-btn dos-btn--sm dos-btn--primary"
						onclick={() => void pwaStore.promptInstall()}
					>
						[ INSTALL APP ]
					</button>
				{/if}
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					onclick={() => (achievementsOpen = true)}
				>
					[ MEDALS ({achievementsStore.unlockedCount}/{achievementsStore.totalCount}) ]
				</button>
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					onclick={() => (highScoresOpen = true)}
				>
					[ LEADERBOARD ]
				</button>
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					onclick={() => (configOpen = true)}
				>
					[ SETTINGS ({assetVault.loadedCount}/3) ]
				</button>
			</div>
		</div>

		<div class="dos-body boot-body">
			<pre class="ascii-banner" aria-hidden="true">
 _  __ _____ _____ _   _   ____      _    ____ _____
| |/ /| ____| ____| \ | | |  _ \    / \  / ___| ____|
| ' / |  _| |  _| |  \| | | |_) |  / _ \| |   |  _|
| . \ | |___| |___| |\  | |  _ &lt;  / ___ \ |___| |___
|_|\_\|_____|_____|_| \_| |_| \_\/_/   \_\____|_____|
			</pre>
			<div class="mobile-hero" aria-hidden="true">KEEN RACE</div>

			{#if !pwaStore.isOnline}
				<div class="offline-banner" role="status">
					[ OFFLINE MODE ] — SOLO PRACTICE WORKS OFFLINE. RECONNECT TO THE INTERNET FOR ONLINE RACES.
				</div>
			{/if}

			<p class="prompt-line">
				&gt;
				<span class="ega-text-white">
					{#if !assetVault.initialized}
						CHECKING YOUR SAVED GAME FILES...
					{:else if !assetVault.anyLoaded}
						ADD YOUR KEEN 1–3 FILES BELOW TO START RACING OR PRACTICING
					{:else if !pwaStore.isOnline}
						OFFLINE MODE: PICK AN EPISODE BELOW TO LAUNCH SOLO PRACTICE
					{:else}
						PICK AN EPISODE TO RACE, PRACTICE SOLO, OR JOIN A FRIEND'S ROOM
					{/if}
				</span>
				<span class="dos-cursor"></span>
			</p>

			{#if assetVault.initialized && !assetVault.anyLoaded}
				<div class="onboarding-strip">
					<div class="onboard-step">
						<span class="step-num">1</span>
						<div>
							<div class="step-title">ADD GAME FILES</div>
							<div class="step-desc">Drop your Keen 1–3 files or .zip. They stay private on your device.</div>
						</div>
					</div>
					<div class="onboard-step">
						<span class="step-num">2</span>
						<div>
							<div class="step-title">CREATE OR PRACTICE</div>
							<div class="step-desc">Host a live ghost race or train solo with checkpoints.</div>
						</div>
					</div>
					<div class="onboard-step">
						<span class="step-num">3</span>
						<div>
							<div class="step-title">SHARE &amp; RACE LIVE</div>
							<div class="step-desc">Send your room link to friends and race side-by-side!</div>
						</div>
					</div>
				</div>
				<AssetDropzone {selectedEpisode} />
			{:else if assetVault.anyLoaded}
				<div class="asset-summary-bar">
					<div class="summary-badges">
						<span class="ega-text-yellow">INSTALLED EPISODES:</span>
						{#each [1, 2, 3] as ep (ep)}
							{@const epNum = ep as VorticonEpisode}
							<span class={assetVault.assetsLoaded[epNum] ? 'ega-text-green' : 'ega-text-muted'}>
								EP{epNum} {assetVault.assetsLoaded[epNum] ? '[READY]' : '[EMPTY]'}
							</span>
						{/each}
					</div>
					<button type="button" class="dos-btn dos-btn--sm" onclick={() => (configOpen = true)}>
						[ + ADD MORE ]
					</button>
				</div>
			{/if}

			<div class="callsign-bar">
				<label class="callsign-field">
					<span class="ega-text-yellow">YOUR PLAYER NAME:</span>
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
					class="dos-btn dos-btn--sm"
					title="Generate a random player name"
					onclick={rollRandomCallsign}
				>
					[ RANDOM ]
				</button>
			</div>

			<div class="split-grid">
				<!-- Create Room -->
				<div class="dos-window dos-window--dark subpanel">
					<div class="dos-titlebar">
						<span>1. CREATE A RACE ROOM</span>
						<span>{pwaStore.isOnline ? `${assetVault.loadedCount}/3 READY` : 'ONLINE ONLY'}</span>
					</div>
					<div class="dos-body subpanel-body">
						<div class="ep-list">
							{#each [1, 2, 3] as ep (ep)}
								{@const epNum = ep as VorticonEpisode}
								{#if assetVault.assetsLoaded[epNum]}
									<button
										type="button"
										class="dos-btn ep-choice"
										class:dos-btn--active={selectedEpisode === epNum}
										onclick={() => (selectedEpisode = epNum)}
									>
										<span class="ep-title">
											{EPISODE_META[epNum].code}: {EPISODE_META[epNum].title}
										</span>
										<span class="ep-meta">
											<span class="ep-goal">{EPISODE_META[epNum].goalLabel}</span>
											<span class="ep-tag-ready">[READY]</span>
										</span>
									</button>
								{/if}
							{/each}
						</div>

						<div class="create-actions">
							<button
								type="button"
								class="dos-btn dos-btn--primary"
								disabled={!canCreateSelected || !pwaStore.isOnline}
								title={!pwaStore.isOnline ? 'Reconnect to the internet to host an online race' : undefined}
								onclick={createRoom}
							>
								{#if !pwaStore.isOnline}
									[ REQUIRES INTERNET ]
								{:else if !assetVault.anyLoaded}
									[ ADD GAME FILES FIRST ]
								{:else if !canCreateSelected}
									[ NEED EP{selectedEpisode} FILES ]
								{:else}
									[ CREATE EP{selectedEpisode} ROOM ]
								{/if}
							</button>
						</div>
					</div>
				</div>

				<!-- Join Room -->
				<form class="dos-window dos-window--dark subpanel" onsubmit={joinRoom}>
					<div class="dos-titlebar">
						<span>2. JOIN A FRIEND'S ROOM</span>
						{#if !pwaStore.isOnline}
							<span>ONLINE ONLY</span>
						{/if}
					</div>
					<div class="dos-body subpanel-body">
						<label class="field">
							<span class="ega-text-yellow">ROOM CODE:</span>
							<input
								class="dos-input"
								type="text"
								placeholder={pwaStore.isOnline ? 'CODE OR INVITE LINK' : 'REQUIRES INTERNET'}
								maxlength={256}
								disabled={!pwaStore.isOnline}
								bind:value={roomInput}
							/>
						</label>

						<p class="note-text">
							{#if pwaStore.isOnline}
								RACE LIVE SIDE-BY-SIDE WITH TINTED PLAYER GHOSTS, SHARED SCOREBOARDS, AND STAGE
								SPLITS.
							{:else}
								ONLINE MULTIPLAYER REQUIRES AN INTERNET CONNECTION. USE SOLO PRACTICE BELOW TO PLAY
								OFFLINE!
							{/if}
						</p>

						<button
							type="submit"
							class="dos-btn dos-btn--primary"
							disabled={!pwaStore.isOnline || roomInput.trim().length === 0}
						>
							{pwaStore.isOnline ? '[ JOIN ROOM ]' : '[ REQUIRES INTERNET ]'}
						</button>
					</div>
				</form>
			</div>

			<!-- Solo Practice Mode -->
			<div class="dos-window dos-window--dark practice-banner">
				<div class="dos-titlebar">
					<span>3. SOLO PRACTICE MODE {!pwaStore.isOnline ? '· OFFLINE READY' : ''}</span>
					<span>
						{saveStateVault.totalCount} SAVED
						{#if saveStateVault.countByEpisode[selectedEpisode] > 0}
							({saveStateVault.countByEpisode[selectedEpisode]} EP{selectedEpisode})
						{/if}
					</span>
				</div>
				<div class="dos-body practice-banner-body">
					<p class="note-text">
						TRAIN ANY STAGE AT ANY DIFFICULTY WITH INSTANT CHECKPOINTS, QUICK-SAVE (<strong
							class="ega-text-yellow">[</strong
						>) / QUICK-LOAD (<strong class="ega-text-yellow">]</strong>), AND SHAREABLE SAVE
						BACKUPS. WORKS COMPLETELY OFFLINE.
					</p>
					<button
						type="button"
						class="dos-btn dos-btn--primary practice-launch-btn"
						disabled={!canCreateSelected}
						onclick={enterPractice}
					>
						{#if !assetVault.anyLoaded}
							[ ADD GAME FILES FIRST ]
						{:else if !canCreateSelected}
							[ NEED EP{selectedEpisode} FILES ]
						{:else if !pwaStore.isOnline}
							[ PRACTICE EP{selectedEpisode} · OFFLINE ]
						{:else}
							[ PRACTICE EP{selectedEpisode} ]
						{/if}
					</button>
				</div>
			</div>

			{#if pwaStore.isOnline && (activePlayerCount > 0 || totalPlayTimeMs > 0)}
				{@const hoursLabel = formatTotalPlayed(totalPlayTimeMs)}
				<div class="live-stats-footer" aria-live="polite">
					{#if activePlayerCount > 0}
						<span class="live-stats-item">
							<span class="live-dot" aria-hidden="true"></span>
							<strong class="ega-text-lgreen">{activePlayerCount}</strong>
							<span>{activePlayerCount === 1 ? 'PLAYER' : 'PLAYERS'} PLAYING</span>
						</span>
						{#if activeRoomCount > 0}
							<span class="live-sep" aria-hidden="true">·</span>
							<span class="live-stats-item">
								<strong class="ega-text-cyan">{activeRoomCount}</strong>
								<span>{activeRoomCount === 1 ? 'ROOM' : 'ROOMS'}</span>
							</span>
						{/if}
					{/if}
					{#if hoursLabel}
						{#if activePlayerCount > 0}
							<span class="live-sep" aria-hidden="true">·</span>
						{/if}
						<span class="live-stats-item">
							<strong class="ega-text-yellow">{hoursLabel}</strong>
						</span>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</main>

<style>
	.offline-banner {
		padding: 7px 10px;
		background-color: var(--ega-brown);
		border: 2px solid var(--ega-yellow);
		color: var(--ega-yellow);
		font-size: 12px;
		font-weight: 700;
		text-align: center;
	}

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
		flex-wrap: wrap;
		gap: 8px;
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

	.mobile-hero {
		display: none;
		padding: 10px 12px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		color: var(--ega-yellow);
		font-family: var(--font-vga);
		font-size: 36px;
		line-height: 1;
		letter-spacing: 0.08em;
		text-align: center;
	}

	@media (max-width: 640px) {
		.ascii-banner {
			display: none;
		}
		.mobile-hero {
			display: block;
		}
	}

	.onboarding-strip {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 10px;
	}

	@media (max-width: 720px) {
		.onboarding-strip {
			grid-template-columns: 1fr;
		}
	}

	.onboard-step {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 8px 10px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
	}

	.step-num {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		flex-shrink: 0;
		background-color: var(--ega-cyan);
		color: var(--ega-black);
		font-weight: 700;
		font-size: 13px;
	}

	.step-title {
		font-size: 12px;
		font-weight: 700;
		color: var(--ega-yellow);
	}

	.step-desc {
		font-size: 11px;
		color: var(--ega-lgrey);
		line-height: 1.35;
		margin-top: 2px;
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

	.create-actions {
		display: flex;
		flex-direction: column;
		gap: 8px;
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

	.live-stats-footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 6px 10px;
		padding: 6px 12px;
		background-color: var(--ega-black);
		border: 1px solid var(--ega-dgrey);
		font-size: 12px;
		color: var(--ega-lgrey);
	}

	.live-stats-item {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}

	.live-dot {
		width: 8px;
		height: 8px;
		background-color: var(--ega-lgreen);
		display: inline-block;
		animation: livePulse 1.6s steps(2, start) infinite;
	}

	.live-sep {
		color: var(--ega-dgrey);
	}

	@keyframes livePulse {
		0%,
		100% {
			opacity: 1;
		}
		50% {
			opacity: 0.35;
		}
	}
</style>
