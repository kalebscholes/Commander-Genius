<script lang="ts">
	import type { CompletedArcadeSubmission, RaceStore } from '../net/raceStore.svelte';
	import { getSavedArcadeTag } from '../scores/highScores.svelte';
	import { achievementsStore } from '../achievements/achievementsStore.svelte';
	import { getAchievementTargets } from '../achievements/catalog';
	import { DIFFICULTY_META, EPISODE_META, formatRaceClock } from '../theme/ega';
	import { raceSfx } from '../audio/raceSfx';
	import MedalIcon from './MedalIcon.svelte';

	interface Props {
		store: RaceStore;
		onSubmitted: (result: CompletedArcadeSubmission) => void;
	}

	let { store, onSubmitted }: Props = $props();

	const REQUIRED_CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
	const OPTIONAL_CHARSET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
	const MAX_SLOTS = 6;
	const MIN_CHARS = 3;

	let slots = $state<string[]>(['K', 'E', 'E', 'N', '', '']);
	let activeSlot = $state(0);
	let lastPromptKey = $state<string | null>(null);
	let modalEl = $state<HTMLDivElement | null>(null);

	const pending = $derived(store.pendingArcadeScore);
	const isOpen = $derived(pending !== null);

	const assembledTag = $derived(slots.join('').replace(/[^A-Z0-9]/g, '').slice(0, MAX_SLOTS));
	const canSubmit = $derived(assembledTag.length >= MIN_CHARS && !store.submittingArcadeScore);

	const nextHallOfFamerRank = $derived(achievementsStore.getNextRank('hall_of_famer'));
	const nextHallOfFamerTarget = $derived(
		getAchievementTargets('hall_of_famer', nextHallOfFamerRank).maxGlobalRank ?? 10
	);
	const projectsHallOfFamerUnlock = $derived(
		Boolean(
			pending?.canSubmitGlobal &&
				pending.projectedGlobalRank !== null &&
				pending.projectedGlobalRank <= nextHallOfFamerTarget
		)
	);

	function loadTagIntoSlots(raw: string) {
		const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX_SLOTS);
		const next: string[] = [];
		for (let i = 0; i < MAX_SLOTS; i++) {
			if (i < cleaned.length) {
				next.push(cleaned[i]);
			} else if (i < MIN_CHARS) {
				next.push('A');
			} else {
				next.push('');
			}
		}
		slots = next;
		activeSlot = Math.min(Math.max(0, cleaned.length), MAX_SLOTS - 1);
	}

	$effect(() => {
		if (!pending) {
			lastPromptKey = null;
			return;
		}
		const key = `${pending.episode}:${pending.score}:${pending.rating}:${pending.status}`;
		if (key !== lastPromptKey) {
			lastPromptKey = key;
			const saved = getSavedArcadeTag(store.localName);
			loadTagIntoSlots(saved);
			activeSlot = 0;
			requestAnimationFrame(() => modalEl?.focus());
		}
	});

	function compactOptionalSlots() {
		// Ensure no blank gap appears between filled optional slots (indices 3..5)
		const required = slots.slice(0, MIN_CHARS).map((c) => (c && /[A-Z0-9]/.test(c) ? c : 'A'));
		const optional = slots
			.slice(MIN_CHARS)
			.filter((c) => c && /[A-Z0-9]/.test(c));
		while (optional.length < MAX_SLOTS - MIN_CHARS) {
			optional.push('');
		}
		slots = [...required, ...optional];
	}

	function cycleSlot(index: number, delta: 1 | -1) {
		activeSlot = index;
		const charset = index < MIN_CHARS ? REQUIRED_CHARSET : OPTIONAL_CHARSET;
		const curChar = slots[index] || (index < MIN_CHARS ? 'A' : ' ');
		const curIdx = Math.max(0, charset.indexOf(curChar));
		const nextIdx = (curIdx + delta + charset.length) % charset.length;
		const nextChar = charset[nextIdx];
		slots = slots.map((c, i) => (i === index ? (nextChar === ' ' ? '' : nextChar) : c));
		if (index >= MIN_CHARS) {
			compactOptionalSlots();
		}
		raceSfx.playArcadeTick();
	}

	function setSlotChar(index: number, ch: string) {
		const upper = ch.toUpperCase();
		if (!/^[A-Z0-9]$/.test(upper)) return;
		const next = [...slots];
		// If writing into an optional slot beyond a blank optional slot, fill the first blank optional slot
		let targetIdx = index;
		if (targetIdx >= MIN_CHARS) {
			for (let i = MIN_CHARS; i < targetIdx; i++) {
				if (!next[i]) {
					targetIdx = i;
					break;
				}
			}
		}
		next[targetIdx] = upper;
		slots = next;
		activeSlot = Math.min(MAX_SLOTS - 1, targetIdx + 1);
		raceSfx.playArcadeTick();
	}

	function handleQuickInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		const cleaned = target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX_SLOTS);
		target.value = cleaned;
		const next: string[] = [];
		for (let i = 0; i < MAX_SLOTS; i++) {
			next.push(cleaned[i] ?? '');
		}
		slots = next;
		activeSlot = Math.min(MAX_SLOTS - 1, cleaned.length);
		raceSfx.playArcadeTick();
	}

	function handleBackspace() {
		const next = [...slots];
		if (activeSlot >= MIN_CHARS && next[activeSlot]) {
			next[activeSlot] = '';
			slots = next;
			compactOptionalSlots();
			raceSfx.playArcadeTick();
			return;
		}
		if (activeSlot > 0) {
			const prev = activeSlot - 1;
			activeSlot = prev;
			if (prev >= MIN_CHARS) {
				next[prev] = '';
				slots = next;
				compactOptionalSlots();
			}
			raceSfx.playArcadeTick();
		}
	}

	async function handleSubmit() {
		if (!canSubmit) return;
		const res = await store.submitPendingArcadeScore(assembledTag);
		if (res) {
			onSubmitted(res);
		}
	}

	function handleSkip() {
		if (store.submittingArcadeScore) return;
		store.skipPendingArcadeScore();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (!isOpen) return;
		const target = e.target as HTMLElement | null;
		const isInput = target instanceof HTMLInputElement;

		if (e.key === 'Escape') {
			e.preventDefault();
			handleSkip();
			return;
		}
		if (e.key === 'Enter') {
			e.preventDefault();
			void handleSubmit();
			return;
		}
		if (isInput) return;

		if (e.key === 'ArrowUp') {
			e.preventDefault();
			cycleSlot(activeSlot, 1);
		} else if (e.key === 'ArrowDown') {
			e.preventDefault();
			cycleSlot(activeSlot, -1);
		} else if (e.key === 'ArrowLeft') {
			e.preventDefault();
			activeSlot = Math.max(0, activeSlot - 1);
			raceSfx.playArcadeTick();
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			activeSlot = Math.min(MAX_SLOTS - 1, activeSlot + 1);
			raceSfx.playArcadeTick();
		} else if (e.key === 'Backspace') {
			e.preventDefault();
			handleBackspace();
		} else if (e.key === 'Delete' && activeSlot >= MIN_CHARS) {
			e.preventDefault();
			slots = slots.map((c, i) => (i === activeSlot ? '' : c));
			compactOptionalSlots();
			raceSfx.playArcadeTick();
		} else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
			if (/^[a-zA-Z0-9]$/.test(e.key)) {
				e.preventDefault();
				setSlotChar(activeSlot, e.key);
			}
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if isOpen && pending}
	{@const epMeta = EPISODE_META[pending.episode]}
	{@const diffMeta = DIFFICULTY_META[pending.difficulty] ?? DIFFICULTY_META[2]}
	<div
		class="arcade-backdrop"
		data-capture-keyboard="true"
		role="dialog"
		aria-modal="true"
		aria-label="Arcade High Score Initials Entry"
		tabindex="-1"
		bind:this={modalEl}
	>
		<div class="dos-window dos-window--dark arcade-modal">
			<div class="dos-titlebar arcade-titlebar">
				<span>
					★ HALL OF FAME — ENTER YOUR INITIALS ({epMeta.code}) ★
				</span>
				<button
					type="button"
					class="dos-btn dos-btn--sm"
					disabled={store.submittingArcadeScore}
					onclick={handleSkip}
				>
					[ SKIP ]
				</button>
			</div>

			<div class="dos-body arcade-body">
				<!-- Marquee Qualification Banner -->
				{#if pending.qualifiesGlobalTop10 && pending.projectedGlobalRank !== null}
					<div class="marquee-banner marquee-banner--top10">
						<div class="marquee-title">
							★ GLOBAL TOP 10 QUALIFIER — RANK #{pending.projectedGlobalRank} ★
						</div>
						<div class="marquee-sub">
							YOUR {epMeta.code} RUN CRACKED THE GLOBAL TOP 10! ENTER YOUR TAG TO CLAIM YOUR SPOT.
						</div>
						{#if projectsHallOfFamerUnlock}
							<div class="medal-callout">
								<MedalIcon id="hall_of_famer" count={nextHallOfFamerRank} size={24} showTooltip={false} />
								<span>
									SUBMITTING UNLOCKS
									<strong class="ega-text-yellow">HALL OF FAMER</strong>
									{#if nextHallOfFamerRank > 1}
										<strong class="ega-text-cyan">(×{nextHallOfFamerRank} · TOP {nextHallOfFamerTarget})</strong>
									{:else}
										<strong class="ega-text-cyan">(GOLD MEDAL)</strong>
									{/if}
								</span>
							</div>
						{/if}
					</div>
				{:else if pending.qualifiesGlobal && pending.projectedGlobalRank !== null}
					<div class="marquee-banner marquee-banner--global">
						<div class="marquee-title">
							★ NEW GLOBAL HIGH SCORE — RANK #{pending.projectedGlobalRank} ★
						</div>
						<div class="marquee-sub">
							YOUR {epMeta.code} RUN QUALIFIED FOR THE GLOBAL TOP 25!
						</div>
					</div>
				{:else}
					<div class="marquee-banner marquee-banner--local">
						<div class="marquee-title">
							★ NEW PERSONAL RECORD — LOCAL #{pending.projectedLocalRank ?? 1} ★
						</div>
						<div class="marquee-sub">
							{#if pending.loadedSaveThisRun}
								SAVE STATE LOADED THIS RUN — ELIGIBLE FOR LOCAL [ MY BESTS ] ONLY (EXCLUDED FROM GLOBAL).
							{:else if !pending.canSubmitGlobal}
								GLOBAL SERVER OFFLINE — SAVING TO LOCAL [ MY BESTS ] ON THIS DEVICE.
							{:else}
								ENTER YOUR TAG TO RECORD THIS RUN IN YOUR LOCAL HALL OF FAME.
							{/if}
						</div>
					</div>
				{/if}

				<!-- Run Stats Summary -->
				<div class="run-stats-grid">
					<div class="stat-cell">
						<span class="stat-label">RATING</span>
						<span class="stat-val ega-text-green">{pending.rating.toLocaleString('en-US')}</span>
					</div>
					<div class="stat-cell">
						<span class="stat-label">SCORE</span>
						<span class="stat-val ega-text-yellow">{pending.score.toLocaleString('en-US')}</span>
					</div>
					<div class="stat-cell">
						<span class="stat-label">TIME</span>
						<span class="stat-val ega-text-cyan">
							{pending.timeMs !== null ? formatRaceClock(pending.timeMs) : '--:--.--'}
						</span>
					</div>
					<div class="stat-cell">
						<span class="stat-label">DIFF</span>
						<span class="stat-val" style="color: {diffMeta.color};">{diffMeta.label}</span>
					</div>
					<div class="stat-cell">
						<span class="stat-label">STAGES</span>
						<span class="stat-val ega-text-white">{pending.stagesCleared}/16</span>
					</div>
					<div class="stat-cell">
						<span class="stat-label">RESULT</span>
						<span class="stat-val {pending.status === 'finished' ? 'ega-text-green' : 'ega-text-red'}">
							{pending.status === 'finished' ? 'CLEAR' : 'G.OVER'}
						</span>
					</div>
				</div>

				<!-- Classic 6-Slot Arcade Wheel Entry -->
				<div class="wheel-section">
					<div class="wheel-heading">
						<span>ENTER ARCADE TAG (3–6 CHARS)</span>
						<span class="ega-text-yellow">TAG: {assembledTag || '---'}</span>
					</div>

					<div class="wheel-slots" role="group" aria-label="Arcade tag character slots">
						{#each slots as ch, idx (idx)}
							{@const isActive = activeSlot === idx}
							{@const isOptional = idx >= MIN_CHARS}
							<div
								class="wheel-slot"
								class:wheel-slot--active={isActive}
								class:wheel-slot--optional={isOptional && !ch}
							>
								<button
									type="button"
									class="wheel-arrow"
									aria-label="Next character for slot {idx + 1}"
									onclick={() => cycleSlot(idx, 1)}
								>
									▲
								</button>
								<button
									type="button"
									class="wheel-tile"
									aria-label="Slot {idx + 1}: {ch || 'blank'}"
									onclick={() => {
										activeSlot = idx;
										raceSfx.playArcadeTick();
									}}
								>
									<span class="wheel-char">{ch || '·'}</span>
									{#if isActive}
										<span class="wheel-cursor" aria-hidden="true"></span>
									{/if}
								</button>
								<button
									type="button"
									class="wheel-arrow"
									aria-label="Previous character for slot {idx + 1}"
									onclick={() => cycleSlot(idx, -1)}
								>
									▼
								</button>
								<span class="slot-num">{isOptional ? 'OPT' : `#${idx + 1}`}</span>
							</div>
						{/each}
					</div>

					<div class="wheel-controls-row">
						<span class="wheel-hint">
							↑/↓ CYCLE · ←/→ MOVE · TYPE A-Z / 0-9 · ENTER TO POST
						</span>
						<label class="quick-type-wrap">
							<span class="quick-type-label">TYPE:</span>
							<input
								type="text"
								class="dos-input quick-type-input"
								value={assembledTag}
								maxlength={MAX_SLOTS}
								autocomplete="off"
								autocapitalize="characters"
								spellcheck="false"
								aria-label="Type 3 to 6 character arcade tag"
								oninput={handleQuickInput}
							/>
						</label>
					</div>
				</div>

				<!-- Footer Actions -->
				<div class="arcade-actions">
					<button
						type="button"
						class="dos-btn"
						disabled={store.submittingArcadeScore}
						onclick={handleSkip}
					>
						[ SKIP (DON'T POST) ]
					</button>
					<button
						type="button"
						class="dos-btn dos-btn--primary submit-btn"
						disabled={!canSubmit}
						onclick={() => void handleSubmit()}
					>
						{#if store.submittingArcadeScore}
							[ POSTING SCORE... ]
						{:else if pending.canSubmitGlobal}
							[ ★ SUBMIT TO GLOBAL BOARD ]
						{:else}
							[ ★ SAVE TO MY BESTS ]
						{/if}
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.arcade-backdrop {
		position: fixed;
		inset: 0;
		z-index: 120;
		background-color: rgba(0, 0, 0, 0.84);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 12px;
		outline: none;
	}

	.arcade-modal {
		width: 100%;
		max-width: 620px;
		border-color: var(--ega-yellow);
		box-shadow: 0 0 0 2px #000, 0 0 28px rgba(255, 255, 85, 0.25);
	}

	.arcade-titlebar {
		background-color: var(--ega-yellow);
		color: var(--ega-black);
		font-weight: 700;
	}

	.arcade-body {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.marquee-banner {
		padding: 10px 12px;
		border: 2px solid var(--ega-lcyan);
		background-color: #000024;
		text-align: center;
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.marquee-banner--top10 {
		border-color: var(--ega-yellow);
		background: linear-gradient(180deg, #241900 0%, #090600 100%);
		animation: top10Pulse 1.1s steps(2, end) infinite;
	}

	.marquee-banner--global {
		border-color: var(--ega-lcyan);
		background-color: #001824;
	}

	.marquee-banner--local {
		border-color: var(--ega-lgreen);
		background-color: #001a08;
	}

	.marquee-title {
		font-size: 14px;
		font-weight: 700;
		letter-spacing: 0.06em;
		color: var(--ega-yellow);
	}

	.marquee-banner--global .marquee-title {
		color: var(--ega-lcyan);
	}

	.marquee-banner--local .marquee-title {
		color: var(--ega-lgreen);
	}

	.marquee-sub {
		font-size: 11px;
		color: var(--ega-white);
	}

	.medal-callout {
		margin-top: 4px;
		padding: 5px 8px;
		border: 1px dashed var(--ega-yellow);
		background-color: rgba(0, 0, 0, 0.65);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		font-size: 11px;
		color: var(--ega-white);
		align-self: center;
	}

	.run-stats-grid {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 6px;
		padding: 8px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
	}

	.stat-cell {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
	}

	.stat-label {
		font-size: 9px;
		color: var(--ega-lgrey);
		letter-spacing: 0.05em;
	}

	.stat-val {
		font-size: 12px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	.wheel-section {
		padding: 12px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lcyan);
		display: flex;
		flex-direction: column;
		gap: 10px;
	}

	.wheel-heading {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-lcyan);
	}

	.wheel-slots {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		gap: 8px;
	}

	.wheel-slot {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
	}

	.wheel-arrow {
		width: 100%;
		padding: 3px 0;
		background-color: #00003a;
		border: 1px solid var(--ega-dgrey);
		color: var(--ega-lcyan);
		font-family: inherit;
		font-size: 11px;
		cursor: pointer;
	}

	.wheel-arrow:hover {
		background-color: var(--ega-blue);
		color: var(--ega-yellow);
		border-color: var(--ega-lcyan);
	}

	.wheel-tile {
		position: relative;
		width: 100%;
		height: 54px;
		background-color: #050518;
		border: 2px solid var(--ega-dgrey);
		color: var(--ega-white);
		font-family: inherit;
		font-size: 28px;
		font-weight: 700;
		display: flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}

	.wheel-slot--optional .wheel-tile {
		color: var(--ega-dgrey);
		border-style: dashed;
	}

	.wheel-slot--active .wheel-tile {
		border-color: var(--ega-yellow);
		border-style: solid;
		background-color: #1c1800;
		color: var(--ega-yellow);
		box-shadow: inset 0 0 10px rgba(255, 255, 85, 0.25);
	}

	.wheel-char {
		line-height: 1;
	}

	.wheel-cursor {
		position: absolute;
		bottom: 5px;
		left: 22%;
		right: 22%;
		height: 3px;
		background-color: var(--ega-yellow);
		animation: cursorBlink 0.7s steps(2, start) infinite;
	}

	.slot-num {
		font-size: 9px;
		color: var(--ega-lgrey);
	}

	.wheel-slot--active .slot-num {
		color: var(--ega-yellow);
		font-weight: 700;
	}

	.wheel-controls-row {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		padding-top: 4px;
		border-top: 1px dashed var(--ega-dgrey);
	}

	.wheel-hint {
		font-size: 10px;
		color: var(--ega-lgrey);
	}

	.quick-type-wrap {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	.quick-type-label {
		font-size: 10px;
		color: var(--ega-lcyan);
		font-weight: 700;
	}

	.quick-type-input {
		width: 82px;
		padding: 2px 6px;
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		text-align: center;
	}

	.arcade-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
	}

	.submit-btn {
		font-weight: 700;
	}

	@keyframes cursorBlink {
		0%,
		49% {
			opacity: 1;
		}
		50%,
		100% {
			opacity: 0;
		}
	}

	@keyframes top10Pulse {
		0% {
			border-color: var(--ega-yellow);
		}
		50% {
			border-color: var(--ega-lcyan);
		}
		100% {
			border-color: var(--ega-yellow);
		}
	}

	@media (max-width: 560px) {
		.run-stats-grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		.wheel-tile {
			height: 44px;
			font-size: 22px;
		}
	}
</style>
