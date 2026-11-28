<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();

	let copied = $state(false);

	const fatal = $derived(store.activeFatalError);
	const warnings = $derived(store.nonFatalErrors);

	function handleRetry() {
		if (!fatal) return;
		const retryFn = fatal.retry;
		store.dismissError(fatal.id);
		retryFn?.();
	}

	function handleIgnore() {
		if (!fatal) return;
		store.dismissError(fatal.id);
	}

	async function copyErrorLog() {
		const text = store.errors
			.map((e) => `[${e.timestamp}] [${e.source}] ${e.code}: ${e.message}`)
			.join('\n');
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			// Ignore clipboard failures
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!fatal) return;
		const key = e.key.toLowerCase();
		if (key === 'i' || key === 'escape') {
			e.preventDefault();
			handleIgnore();
		} else if (key === 'r' && fatal.retry) {
			e.preventDefault();
			handleRetry();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Non-fatal DOS ERR.LOG Console Banner -->
{#if warnings.length > 0}
	<div class="dos-window dos-window--alert" role="alert">
		<div class="dos-titlebar dos-titlebar--red">
			<span>C:\DOS\ERR.LOG — {warnings.length} SYSTEM WARNING(S)</span>
			<button type="button" class="dos-btn err-clear-btn" onclick={() => store.clearErrors()}>
				[ CLEAR ALL ]
			</button>
		</div>
		<div class="dos-body err-log-list">
			{#each warnings as err (err.id)}
				<div class="err-row">
					<div class="err-msg">
						<span class="ega-text-yellow">[{err.timestamp}]</span>
						<span class="ega-text-white">[{err.source}:{err.code}]</span>
						<span class="ega-text-red">{err.message}</span>
					</div>
					<div class="err-actions">
						{#if err.retry}
							<button
								type="button"
								class="dos-btn err-mini-btn"
								onclick={() => {
									const fn = err.retry;
									store.dismissError(err.id);
									fn?.();
								}}
							>
								[ RETRY ]
							</button>
						{/if}
						<button
							type="button"
							class="dos-btn err-mini-btn"
							onclick={() => store.dismissError(err.id)}
						>
							[ IGNORE ]
						</button>
					</div>
				</div>
			{/each}
		</div>
	</div>
{/if}

<!-- Fatal MS-DOS INT 24h Critical Error Dialog -->
{#if fatal}
	<div class="dos-modal-backdrop" role="dialog" aria-modal="true" aria-label="Critical DOS Error">
		<div class="dos-window dos-window--alert dos-modal-box">
			<div class="dos-titlebar dos-titlebar--red">
				<span>*** CRITICAL DOS ERROR — INT 24H ***</span>
				<span>{fatal.source}:{fatal.code}</span>
			</div>

			<div class="dos-body dos-modal-body">
				<div class="fault-banner">
					GENERAL PROTECTION FAULT IN {fatal.source} SUBSYSTEM AT {fatal.timestamp}
				</div>

				<pre class="fault-trace">{fatal.message}</pre>

				<div class="abort-retry-line">
					Abort, Retry, Ignore? <span class="dos-cursor"></span>
				</div>

				<div class="modal-buttons">
					{#if fatal.retry}
						<button type="button" class="dos-btn dos-btn--primary" onclick={handleRetry}>
							[ R - RETRY ]
						</button>
					{/if}
					<button type="button" class="dos-btn dos-btn--danger" onclick={handleIgnore}>
						[ I - IGNORE ]
					</button>
					<button type="button" class="dos-btn" onclick={copyErrorLog}>
						{copied ? '[ COPIED! ]' : '[ COPY LOG ]'}
					</button>
					<a href="/" class="dos-btn">[ A - ABORT TO DOS ]</a>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.err-clear-btn,
	.err-mini-btn {
		padding: 2px 8px;
		font-size: 11px;
	}

	.err-log-list {
		background-color: var(--ega-black);
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-height: 150px;
		overflow-y: auto;
	}

	.err-row {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		border-bottom: 1px dashed var(--ega-dgrey);
		padding-bottom: 4px;
		font-size: 12px;
	}

	.err-row:last-child {
		border-bottom: none;
		padding-bottom: 0;
	}

	.err-msg {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.err-actions {
		display: flex;
		gap: 6px;
	}

	.dos-modal-backdrop {
		position: fixed;
		inset: 0;
		z-index: 9999;
		background-color: rgba(0, 0, 0, 0.82);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
	}

	.dos-modal-box {
		width: 100%;
		max-width: 600px;
		background-color: var(--ega-red);
		color: var(--ega-white);
	}

	.dos-modal-body {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.fault-banner {
		font-weight: 700;
		color: var(--ega-yellow);
		font-size: 13px;
	}

	.fault-trace {
		margin: 0;
		padding: 10px;
		background-color: var(--ega-black);
		color: var(--ega-lred);
		border: 2px solid var(--ega-white);
		font-family: var(--font-dos);
		font-size: 12px;
		white-space: pre-wrap;
		word-break: break-word;
		max-height: 200px;
		overflow-y: auto;
	}

	.abort-retry-line {
		font-weight: 700;
		color: var(--ega-white);
		font-size: 14px;
	}

	.modal-buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
