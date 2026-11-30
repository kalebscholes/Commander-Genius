<script lang="ts">
	import { pwaStore } from '#lib/pwa/pwaStore.svelte';

	function retryNavigation() {
		if (typeof window !== 'undefined') {
			window.location.reload();
		}
	}
</script>

<svelte:head>
	<title>Offline — Connection Required | Commander Keen</title>
</svelte:head>

<main class="offline-shell">
	<section class="dos-window offline-card">
		<div class="dos-titlebar offline-titlebar">
			<span>CONNECTION REQUIRED — ONLINE PLAY</span>
			<span>{pwaStore.isOnline ? 'BACK ONLINE' : 'OFFLINE MODE'}</span>
		</div>

		<div class="dos-body offline-body">
			<div class="offline-badge">
				{#if pwaStore.isOnline}
					INTERNET CONNECTION RESTORED!
				{:else}
					NO INTERNET CONNECTION DETECTED
				{/if}
			</div>

			<p class="offline-copy">
				ONLINE GHOST RACES AND SHARED ROOM LINKS REQUIRE AN ACTIVE INTERNET CONNECTION.
			</p>

			<p class="offline-sub">
				YOU CAN STILL PLAY <strong class="ega-text-yellow">SOLO PRACTICE MODE</strong> COMPLETELY
				OFFLINE WITH EPISODE 1 SHAREWARE, YOUR SAVED EPISODES, CHECKPOINTS, AND MEDALS!
			</p>

			<div class="offline-actions">
				<a href="/practice" class="dos-btn dos-btn--primary">
					[ PLAY SOLO PRACTICE OFFLINE ]
				</a>
				<a href="/" class="dos-btn">[ BACK TO HOME ]</a>
				<button type="button" class="dos-btn" onclick={retryNavigation}>
					[ RETRY CONNECTION ]
				</button>
			</div>
		</div>
	</section>
</main>

<style>
	.offline-shell {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 20px 14px;
	}

	.offline-card {
		width: 100%;
		max-width: 620px;
		border-color: var(--ega-yellow);
	}

	.offline-titlebar {
		background-color: var(--ega-brown);
		color: var(--ega-yellow);
	}

	.offline-body {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 14px;
		padding: 20px 16px;
	}

	.offline-badge {
		padding: 5px 12px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-yellow);
		color: var(--ega-yellow);
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.04em;
	}

	.offline-copy {
		margin: 0;
		color: var(--ega-white);
		font-size: 14px;
		line-height: 1.5;
	}

	.offline-sub {
		margin: 0;
		color: var(--ega-lgrey);
		font-size: 12px;
		line-height: 1.5;
	}

	.offline-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 10px;
		margin-top: 4px;
	}
</style>
