<script lang="ts">
	import { onMount } from 'svelte';
	import '../app.css';
	import favicon from '#lib/assets/favicon.svg';
	import { pwaStore } from '#lib/pwa/pwaStore.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	onMount(() => {
		pwaStore.init();
	});
</script>

<svelte:head>
	<link rel="icon" type="image/svg+xml" href={favicon} />
	<link rel="icon" href="/favicon.ico" sizes="any" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
</svelte:head>

{@render children()}

{#if pwaStore.updateAvailable}
	<div class="pwa-update-bar" role="status" aria-live="polite">
		<div class="dos-window pwa-update-window">
			<div class="pwa-update-inner">
				<span class="ega-text-yellow">NEW VERSION READY FOR OFFLINE &amp; ONLINE PLAY</span>
				<div class="pwa-update-actions">
					<button
						type="button"
						class="dos-btn dos-btn--sm dos-btn--primary"
						onclick={() => pwaStore.applyUpdate()}
					>
						[ RELOAD TO UPDATE ]
					</button>
					<button
						type="button"
						class="dos-btn dos-btn--sm"
						onclick={() => pwaStore.dismissUpdate()}
					>
						[ LATER ]
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.pwa-update-bar {
		position: fixed;
		left: 12px;
		right: 12px;
		bottom: 12px;
		z-index: 95;
		display: flex;
		justify-content: center;
		pointer-events: none;
	}

	.pwa-update-window {
		pointer-events: auto;
		max-width: 640px;
		width: 100%;
		border-color: var(--ega-yellow);
		background-color: var(--ega-black);
	}

	.pwa-update-inner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px 12px;
		padding: 8px 12px;
		font-size: 12px;
		font-weight: 700;
	}

	.pwa-update-actions {
		display: flex;
		align-items: center;
		gap: 8px;
	}
</style>
