<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import type { VorticonEpisode } from '../net/protocol';
	import AssetDropzone from './AssetDropzone.svelte';
	import {
		detectBrowserOS,
		getDefaultPresetForOS,
		getOsBadgeLabel,
		type BrowserOS,
		type ControlPresetId,
		type StoredControlMode
	} from '../input/keybindings';

	interface Props {
		open: boolean;
		onClose: () => void;
		store?: RaceStore;
		selectedEpisode?: VorticonEpisode;
	}

	let { open, onClose, store, selectedEpisode }: Props = $props();

	const CONTROL_PRESET_STORAGE_KEY = 'cg_control_preset';
	const CRT_SCANLINES_STORAGE_KEY = 'cg_crt_scanlines';
	const GHOST_LABELS_STORAGE_KEY = 'cg_ghost_labels';

	let localOS = $state<BrowserOS>('windows');
	let localMode = $state<StoredControlMode>('classic');
	let localCrt = $state(true);
	let localLabels = $state(true);

	$effect(() => {
		if (!open || typeof window === 'undefined' || store) return;
		localOS = detectBrowserOS();
		const fallback = getDefaultPresetForOS(localOS);
		try {
			const saved = window.localStorage.getItem(CONTROL_PRESET_STORAGE_KEY);
			if (saved === 'macos' || saved === 'classic' || saved === 'zx' || saved === 'custom') {
				localMode = saved;
			} else {
				localMode = fallback;
			}
			const savedCrt = window.localStorage.getItem(CRT_SCANLINES_STORAGE_KEY);
			localCrt = savedCrt === null ? true : savedCrt !== '0';
			const savedLabels = window.localStorage.getItem(GHOST_LABELS_STORAGE_KEY);
			localLabels = savedLabels === null ? true : savedLabels !== '0';
		} catch {
			localMode = fallback;
		}
	});

	const activeOS = $derived(store ? store.browserOS : localOS);
	const activeMode = $derived(store ? store.controlMode : localMode);
	const activeCrt = $derived(store ? store.crtScanlines : localCrt);
	const activeLabels = $derived(store ? store.showGhostLabels : localLabels);
	const osBadge = $derived(getOsBadgeLabel(activeOS));

	const PRESETS: { id: ControlPresetId; label: string; desc: string }[] = [
		{ id: 'macos', label: 'MACOS', desc: 'SHIFT = JUMP | OPT = POGO | SPACE = FIRE' },
		{ id: 'classic', label: 'CLASSIC', desc: 'CTRL = JUMP | ALT = POGO | SPACE = FIRE' },
		{ id: 'zx', label: 'Z-X', desc: 'Z = JUMP | X = POGO | SPACE = FIRE' }
	];

	function selectPreset(id: ControlPresetId) {
		if (store) {
			void store.selectControlPreset(id);
			return;
		}
		localMode = id;
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(CONTROL_PRESET_STORAGE_KEY, id);
			} catch {
				// Ignore storage errors
			}
		}
	}

	function toggleCrt() {
		if (store) {
			store.toggleCrtScanlines();
			return;
		}
		localCrt = !localCrt;
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(CRT_SCANLINES_STORAGE_KEY, localCrt ? '1' : '0');
			} catch {
				// Ignore storage errors
			}
		}
	}

	function toggleLabels() {
		if (store) {
			store.toggleGhostLabels();
			return;
		}
		localLabels = !localLabels;
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(GHOST_LABELS_STORAGE_KEY, localLabels ? '1' : '0');
			} catch {
				// Ignore storage errors
			}
		}
	}

	function closeModal() {
		onClose();
		if (store && typeof window !== 'undefined') {
			requestAnimationFrame(() => store.focusGameCanvas());
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			e.preventDefault();
			closeModal();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="config-backdrop"
		role="dialog"
		aria-modal="true"
		aria-label="System and Asset Configuration"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) closeModal();
		}}
		onkeydown={(e) => {
			if (e.key === 'Escape') closeModal();
		}}
	>
		<div class="dos-window config-modal">
			<div class="dos-titlebar">
				<span>C:\KEEN\CONFIG.EXE — SYSTEM &amp; ASSET CONFIG</span>
				<button type="button" class="dos-btn close-btn" onclick={closeModal}>
					[ ESC / CLOSE ]
				</button>
			</div>

			<div class="dos-body config-body">
				<AssetDropzone {store} {selectedEpisode} compact />

				<section class="dos-window dos-window--dark">
					<div class="dos-titlebar">
						<span>KEYMAP PRESET (OS: {osBadge})</span>
						<span>{activeMode.toUpperCase()}</span>
					</div>
					<div class="dos-body keymap-body">
						<div class="preset-grid">
							{#each PRESETS as p (p.id)}
								<button
									type="button"
									class="dos-btn preset-choice"
									class:dos-btn--active={activeMode === p.id}
									onclick={() => selectPreset(p.id)}
								>
									<span>[ {p.label} ]</span>
									<span class="preset-desc">{p.desc}</span>
								</button>
							{/each}
						</div>
						{#if activeOS === 'macos' && activeMode === 'classic'}
							<div class="macos-note">
								[!] MACOS NOTE: CTRL + ARROWS SWITCHES MISSION CONTROL DESKTOPS.
							</div>
						{/if}
					</div>
				</section>

				<section class="dos-window dos-window--dark">
					<div class="dos-titlebar">
						<span>DISPLAY OPTIONS</span>
						<span>CRT: {activeCrt ? 'ON' : 'OFF'}</span>
					</div>
					<div class="dos-body display-opts-body">
						<div class="display-opts-grid">
							<button
								type="button"
								class="dos-btn opt-btn"
								class:dos-btn--active={activeCrt}
								onclick={toggleCrt}
							>
								{activeCrt ? '[ CRT: ON ]' : '[ CRT: OFF ]'}
							</button>
							<button
								type="button"
								class="dos-btn opt-btn"
								class:dos-btn--active={activeLabels}
								onclick={toggleLabels}
							>
								{activeLabels ? '[ LABELS: ON ]' : '[ LABELS: OFF ]'}
							</button>
						</div>
					</div>
				</section>

				<div class="modal-footer">
					<span class="footer-hint">FILES STAY LOCAL IN YOUR BROWSER — NEVER UPLOADED.</span>
					<button type="button" class="dos-btn dos-btn--primary" onclick={closeModal}>
						[ DONE ]
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.config-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		background-color: rgba(0, 0, 0, 0.8);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
		overflow-y: auto;
	}

	.config-modal {
		width: 100%;
		max-width: 720px;
		box-shadow: 10px 10px 0 var(--ega-black);
	}

	.close-btn {
		padding: 1px 8px;
		font-size: 11px;
	}

	.config-body {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.keymap-body {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.preset-grid {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.preset-choice {
		justify-content: space-between;
		text-align: left;
		width: 100%;
		font-size: 12px;
	}

	.preset-desc {
		font-size: 11px;
		opacity: 0.9;
	}

	.macos-note {
		padding: 5px 8px;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-yellow);
		background-color: var(--ega-brown);
		border: 2px solid var(--ega-yellow);
	}

	.display-opts-body {
		padding: 8px 10px;
	}

	.display-opts-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}

	.opt-btn {
		font-size: 12px;
		padding: 6px 8px;
	}

	.modal-footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding-top: 4px;
	}

	.footer-hint {
		font-size: 11px;
		color: var(--ega-lgrey);
	}

	@media (max-width: 560px) {
		.display-opts-grid {
			grid-template-columns: 1fr;
		}
	}
</style>
