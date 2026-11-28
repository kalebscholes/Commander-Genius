<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import { saveStateVault, type PracticeSaveRecord } from '../practice/saveStateVault.svelte';
	import { formatDefaultSaveName, formatSaveTimestamp } from '../practice/saveStateIo';
	import { DIFFICULTY_META, EPISODE_META, formatLevelName } from '../theme/ega';

	interface Props {
		store: RaceStore;
	}

	let { store }: Props = $props();

	let newSaveName = $state('');
	let filterMode = $state<'episode' | 'all'>('episode');
	let editingId = $state<string | null>(null);
	let editingText = $state('');
	let importInput: HTMLInputElement | undefined = $state();

	const activeQuickSave = $derived(saveStateVault.getQuickSave(store.episode));

	const visibleStates = $derived.by(() => {
		const list =
			filterMode === 'episode'
				? saveStateVault.listForEpisode(store.episode)
				: saveStateVault.states;
		return list;
	});

	const savePlaceholder = $derived.by(() => {
		const snap = store.localTelemetry;
		if (snap?.inGameplay) {
			return formatDefaultSaveName(store.episode, snap.levelId, snap.score);
		}
		return 'E.G. STAGE 04 — YORP JUMP';
	});

	async function handleCreateSave(e: Event) {
		e.preventDefault();
		const created = await store.savePracticeState(newSaveName);
		if (created) {
			newSaveName = '';
		}
	}

	function beginRename(rec: PracticeSaveRecord) {
		editingId = rec.id;
		editingText = rec.name;
	}

	function cancelRename() {
		editingId = null;
		editingText = '';
	}

	async function commitRename(id: string) {
		const next = editingText.trim();
		editingId = null;
		editingText = '';
		if (next) {
			await store.renamePracticeState(id, next);
		}
	}

	async function handleImportChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		if (input.files && input.files.length > 0) {
			await store.importPracticeStateFiles(Array.from(input.files));
			input.value = '';
		}
	}

	function isEditableTarget(target: EventTarget | null): boolean {
		if (!(target instanceof HTMLElement)) return false;
		const tag = target.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
		return target.isContentEditable;
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		if (!store.practiceMode) return;
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		if (isEditableTarget(e.target)) return;

		if (e.code === 'BracketLeft' || e.key === '[') {
			e.preventDefault();
			void store.quickSave();
		} else if (e.code === 'BracketRight' || e.key === ']') {
			e.preventDefault();
			void store.quickLoad();
		}
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<input
	bind:this={importInput}
	type="file"
	class="sr-input"
	accept=".cx1,.cx2,.cx3,.xml"
	multiple
	onchange={handleImportChange}
/>

<section class="dos-window saves-panel">
	<div class="dos-titlebar">
		<span>LOCAL SAVE STATES (INDEXEDDB)</span>
		<span>{saveStateVault.totalCount} SAVED</span>
	</div>

	<div class="dos-body saves-body">
		<!-- Quick-Save / Quick-Load Hotkey Row -->
		<div class="quick-box">
			<div class="quick-btns">
				<button
					type="button"
					class="dos-btn dos-btn--primary"
					disabled={!store.inGameplay || store.saveBusy}
					onclick={() => void store.quickSave()}
				>
					[ [: QUICK SAVE ]
				</button>
				<button
					type="button"
					class="dos-btn"
					disabled={!activeQuickSave || store.saveBusy || !store.wasmReady}
					onclick={() => void store.quickLoad()}
				>
					[ ]: QUICK LOAD ]
				</button>
			</div>
			<div class="quick-meta">
				{#if activeQuickSave}
					<span class="ega-text-green">EP{store.episode} Q-SAVE:</span>
					<span>
						{formatLevelName(activeQuickSave.episode, activeQuickSave.levelId)} ·
						{activeQuickSave.score.toLocaleString('en-US')} PTS ·
						{formatSaveTimestamp(activeQuickSave.updatedAt)}
					</span>
				{:else}
					<span class="ega-text-lgrey">
						NO EP{store.episode} QUICK-SAVE YET — PRESS <strong class="ega-text-yellow">[</strong> IN GAMEPLAY TO SAVE, <strong class="ega-text-yellow">]</strong> TO RELOAD
					</span>
				{/if}
			</div>
		</div>

		<!-- New Named Save State -->
		<form class="new-save-row" onsubmit={handleCreateSave}>
			<input
				type="text"
				class="dos-input save-name-input"
				maxlength={48}
				placeholder={savePlaceholder}
				bind:value={newSaveName}
				disabled={store.saveBusy}
			/>
			<button
				type="submit"
				class="dos-btn dos-btn--primary"
				disabled={!store.inGameplay || store.saveBusy}
			>
				[ + SAVE ]
			</button>
		</form>

		<!-- Status / Storage Feedback -->
		{#if store.saveStatusMsg}
			<div
				class="status-banner"
				class:status-banner--ok={store.saveStatusMsg.kind === 'ok'}
				class:status-banner--err={store.saveStatusMsg.kind === 'err'}
			>
				&gt; {store.saveStatusMsg.text}
			</div>
		{/if}

		{#if saveStateVault.storageWarning}
			<div class="status-banner status-banner--err">
				[!] {saveStateVault.storageWarning}
			</div>
		{/if}

		<!-- Filter & Import Bar -->
		<div class="toolbar-row">
			<div class="filter-tabs">
				<button
					type="button"
					class="dos-btn tab-btn"
					class:dos-btn--active={filterMode === 'episode'}
					onclick={() => (filterMode = 'episode')}
				>
					EP{store.episode} ({saveStateVault.countByEpisode[store.episode]})
				</button>
				<button
					type="button"
					class="dos-btn tab-btn"
					class:dos-btn--active={filterMode === 'all'}
					onclick={() => (filterMode = 'all')}
				>
					ALL ({saveStateVault.totalCount})
				</button>
			</div>

			<button
				type="button"
				class="dos-btn tab-btn"
				disabled={store.saveBusy}
				onclick={() => importInput?.click()}
			>
				[ IMPORT .CX ]
			</button>
		</div>

		<!-- Saved States List -->
		<div class="states-list">
			{#if !saveStateVault.initialized}
				<div class="empty-box ega-text-cyan">READING LOCAL SAVE VAULT...</div>
			{:else if visibleStates.length === 0}
				<div class="empty-box">
					<div class="ega-text-yellow">
						NO SAVED STATES {filterMode === 'episode' ? `FOR EPISODE ${store.episode}` : 'YET'}.
					</div>
					<div class="empty-hint">
						START A STAGE, THEN CLICK [ + SAVE ] OR PRESS [ TO SNAPSHOT YOUR STATE LOCALLY.
					</div>
				</div>
			{:else}
				{#each visibleStates as rec (rec.id)}
					{@const hasAssets = store.assetsLoaded[rec.episode]}
					{@const canOverwrite =
						store.inGameplay &&
						!store.saveBusy &&
						(store.localTelemetry?.episode === rec.episode || store.episode === rec.episode)}
					<div class="save-card" class:save-card--quick={rec.isQuickSave}>
						<div class="card-top">
							<div class="thumb-wrap">
								{#if rec.thumbnailDataUrl}
									<img
										src={rec.thumbnailDataUrl}
										alt={`Preview of ${rec.name}`}
										class="thumb-img"
									/>
								{:else}
									<div class="thumb-fallback">
										<span class="ega-text-yellow">{EPISODE_META[rec.episode].code}</span>
										<span class="ega-text-cyan">
											{rec.levelId === 0
												? 'MAP'
												: `S${String(rec.levelId).padStart(2, '0')}`}
										</span>
									</div>
								{/if}
							</div>

							<div class="card-info">
								{#if editingId === rec.id}
									<form
										class="rename-form"
										onsubmit={(e) => {
											e.preventDefault();
											void commitRename(rec.id);
										}}
									>
										<input
											type="text"
											class="dos-input rename-input"
											maxlength={48}
											bind:value={editingText}
											onkeydown={(e) => {
												if (e.key === 'Escape') {
													e.preventDefault();
													cancelRename();
												}
											}}
										/>
										<button type="submit" class="dos-btn card-btn">OK</button>
										<button type="button" class="dos-btn card-btn" onclick={cancelRename}>
											X
										</button>
									</form>
								{:else}
									<div class="card-title-row">
										{#if rec.isQuickSave}
											<span class="quick-badge">Q-SAVE</span>
										{/if}
										<span class="card-name" title={rec.name}>{rec.name}</span>
									</div>
								{/if}

								<div class="card-meta">
									<span class="ega-text-cyan">{EPISODE_META[rec.episode].code}</span>
									<span>·</span>
									<span>{formatLevelName(rec.episode, rec.levelId)}</span>
									<span>·</span>
									<span style="color: {DIFFICULTY_META[rec.difficulty].color}">
										{DIFFICULTY_META[rec.difficulty].short}
									</span>
								</div>

								<div class="card-meta card-meta--dim">
									<span>{rec.score.toLocaleString('en-US')} PTS</span>
									<span>·</span>
									<span>{rec.lives} LIVES</span>
									<span>·</span>
									<span>{formatSaveTimestamp(rec.updatedAt)}</span>
								</div>
							</div>
						</div>

						<div class="card-actions">
							<button
								type="button"
								class="dos-btn dos-btn--primary card-btn"
								disabled={!hasAssets || !store.wasmReady || store.saveBusy}
								title={hasAssets ? 'Load this save state' : `Missing EP${rec.episode} assets`}
								onclick={() => void store.loadPracticeState(rec.id)}
							>
								[ LOAD ]
							</button>
							<button
								type="button"
								class="dos-btn card-btn"
								disabled={!canOverwrite}
								title="Overwrite with current gameplay state"
								onclick={() =>
									void store.savePracticeState(rec.name, {
										overwriteId: rec.id,
										isQuickSave: rec.isQuickSave
									})}
							>
								[ OVR ]
							</button>
							<button
								type="button"
								class="dos-btn card-btn"
								disabled={store.saveBusy}
								title="Rename save state"
								onclick={() => beginRename(rec)}
							>
								[ REN ]
							</button>
							<button
								type="button"
								class="dos-btn card-btn"
								title="Export native .cx XML save file"
								onclick={() => store.exportPracticeState(rec.id)}
							>
								[ EXP ]
							</button>
							<button
								type="button"
								class="dos-btn card-btn card-btn--danger"
								disabled={store.saveBusy}
								title="Delete save state"
								onclick={() => void store.deletePracticeState(rec.id)}
							>
								[ DEL ]
							</button>
						</div>
					</div>
				{/each}
			{/if}
		</div>
	</div>
</section>

<style>
	.sr-input {
		display: none;
	}

	.saves-body {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.quick-box {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lgreen);
		padding: 8px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.quick-btns {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 6px;
	}

	.quick-btns .dos-btn {
		font-size: 11px;
		padding: 5px 6px;
	}

	.quick-meta {
		font-size: 11px;
		color: var(--ega-white);
		line-height: 1.3;
	}

	.new-save-row {
		display: flex;
		gap: 6px;
	}

	.save-name-input {
		flex: 1;
		min-width: 0;
		font-size: 12px;
		padding: 5px 8px;
	}

	.status-banner {
		padding: 5px 8px;
		font-size: 11px;
		font-weight: 700;
		background-color: var(--ega-black);
		border: 1px solid var(--ega-lcyan);
		color: var(--ega-lcyan);
		word-break: break-word;
	}

	.status-banner--ok {
		border-color: var(--ega-lgreen);
		color: var(--ega-lgreen);
	}

	.status-banner--err {
		border-color: var(--ega-lred);
		color: var(--ega-lred);
	}

	.toolbar-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		flex-wrap: wrap;
	}

	.filter-tabs {
		display: flex;
		gap: 4px;
	}

	.tab-btn {
		font-size: 11px;
		padding: 3px 7px;
	}

	.states-list {
		display: flex;
		flex-direction: column;
		gap: 8px;
		max-height: 460px;
		overflow-y: auto;
		padding-right: 2px;
	}

	.empty-box {
		background-color: var(--ega-black);
		border: 2px dashed var(--ega-dgrey);
		padding: 14px 10px;
		text-align: center;
		font-size: 12px;
	}

	.empty-hint {
		margin-top: 6px;
		font-size: 11px;
		color: var(--ega-lgrey);
	}

	.save-card {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-cyan);
		padding: 7px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.save-card--quick {
		border-color: var(--ega-lgreen);
	}

	.card-top {
		display: flex;
		gap: 8px;
		align-items: center;
	}

	.thumb-wrap {
		width: 80px;
		height: 50px;
		flex-shrink: 0;
		border: 1px solid var(--ega-dgrey);
		background-color: #060a14;
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.thumb-img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		image-rendering: pixelated;
	}

	.thumb-fallback {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		font-size: 11px;
		font-weight: 700;
		line-height: 1.2;
	}

	.card-info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}

	.card-title-row {
		display: flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
	}

	.quick-badge {
		background-color: var(--ega-lgreen);
		color: var(--ega-black);
		font-size: 9px;
		font-weight: 700;
		padding: 0 4px;
		flex-shrink: 0;
	}

	.card-name {
		color: var(--ega-white);
		font-weight: 700;
		font-size: 12px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.card-meta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		font-size: 11px;
		color: var(--ega-lgrey);
	}

	.card-meta--dim {
		font-size: 10px;
		color: var(--ega-lgrey);
		opacity: 0.85;
	}

	.rename-form {
		display: flex;
		gap: 4px;
	}

	.rename-input {
		flex: 1;
		min-width: 0;
		font-size: 11px;
		padding: 2px 5px;
	}

	.card-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}

	.card-btn {
		padding: 2px 6px;
		font-size: 10px;
	}

	.card-btn--danger:hover:not(:disabled) {
		background-color: var(--ega-red);
		color: var(--ega-white);
		border-color: var(--ega-lred);
	}
</style>
