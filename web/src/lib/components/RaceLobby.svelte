<script lang="ts">
	import type { RaceStore } from '../net/raceStore.svelte';
	import {
		DIFFICULTY_LEVELS,
		DIFFICULTY_META,
		EGA_SWATCHES,
		EPISODE_META,
		hexToRgb,
		rgbToHex
	} from '../theme/ega';
	import type { RGBColor, VorticonEpisode } from '../net/protocol';
	import MedalIcon from './MedalIcon.svelte';

	interface Props {
		store: RaceStore;
		onRequestDropOut?: () => void;
	}

	let { store, onRequestDropOut }: Props = $props();

	let nameInput = $state('KEEN_RACER');
	let isEditingName = $state(false);
	let colorHex = $state('#55FFFF');
	let alphaVal = $state(165);
	let copied = $state(false);

	const isRaceInProgress = $derived(store.status !== 'lobby');

	$effect(() => {
		if (!isEditingName) {
			nameInput = store.localName;
		}
		colorHex = rgbToHex(store.localColor);
		alphaVal = store.localAlpha;
	});

	function applyProfile(nextColor?: RGBColor) {
		const rgb = nextColor ?? hexToRgb(colorHex);
		colorHex = rgbToHex(rgb);
		store.updateProfile(nameInput, rgb, alphaVal);
		nameInput = store.localName;
	}

	async function copyInviteLink() {
		if (typeof window === 'undefined') return;
		try {
			const inviteUrl = new URL(
				`/race/${encodeURIComponent(store.roomId || 'KEEN01')}`,
				window.location.origin
			);
			inviteUrl.searchParams.set('ep', String(store.episode));
			inviteUrl.searchParams.set('lvl', String(store.startLevel));
			await navigator.clipboard.writeText(inviteUrl.toString());
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			// Ignore clipboard failures
		}
	}

	function handleWindowKeydown(e: KeyboardEvent) {
		const target = e.target as HTMLElement | null;
		const isEditable =
			target instanceof HTMLInputElement ||
			target instanceof HTMLTextAreaElement ||
			target instanceof HTMLSelectElement ||
			Boolean(target?.isContentEditable);
		if (isEditable) return;

		const isCanvasRacing =
			typeof document !== 'undefined' &&
			document.activeElement?.id === 'canvas' &&
			store.status === 'racing';

		const isReadyShortcut =
			e.key === 'F5' || (!isCanvasRacing && e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyR');
		const isStartShortcut =
			e.key === 'F10' ||
			(!isCanvasRacing && e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyS');

		if (isReadyShortcut && store.connected && !isRaceInProgress) {
			e.preventDefault();
			store.toggleReady();
		} else if (
			isStartShortcut &&
			store.isHost &&
			store.hasEpisodeAssets &&
			store.allPlayersReady &&
			!isRaceInProgress
		) {
			e.preventDefault();
			store.startRace(3);
		}
	}
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<section class="dos-window">
	<div class="dos-titlebar">
		<span>RACE LOBBY — ROOM {store.roomId}</span>
		<span class={store.connected ? 'ega-text-yellow' : 'ega-text-red'}>
			{store.connected ? 'ONLINE' : 'CONNECTING...'}
		</span>
	</div>

	<div class="dos-body lobby-stack">
		{#if store.isLateArrivalPending}
			<div class="late-join-banner">
				[ RACE IN PROGRESS — SET YOUR NAME &amp; COLOR, THEN CLICK JOIN TO START AT 00:00.00 ]
			</div>
		{:else if store.isPaused}
			<div class="paused-banner">
				[ GAME PAUSED — RESUME IN-GAME TO RETURN TO THE LIVE SCOREBOARD ]
			</div>
		{/if}

		{#if store.connectionError}
			<div class="ega-text-red">&gt; {store.connectionError}</div>
		{/if}

		<!-- Callsign + Invite -->
		<div class="row-split">
			<label class="field">
				<span class="field-label">PLAYER NAME:</span>
				<input
					class="dos-input"
					type="text"
					maxlength={14}
					placeholder="ENTER YOUR NAME"
					bind:value={nameInput}
					onfocus={() => (isEditingName = true)}
					onblur={() => {
						isEditingName = false;
						applyProfile();
					}}
					onchange={() => applyProfile()}
					onkeydown={(e) => {
						if (e.key === 'Enter') {
							e.currentTarget.blur();
						}
					}}
				/>
			</label>

			<div class="profile-btns">
				<button
					type="button"
					class="dos-btn"
					title="Save player name"
					onclick={() => {
						isEditingName = false;
						applyProfile();
					}}
				>
					[ SAVE ]
				</button>
				<button
					type="button"
					class="dos-btn"
					title="Randomize player name and ghost color"
					onclick={() => {
						isEditingName = false;
						store.randomizeProfile();
					}}
				>
					[ RANDOM ]
				</button>
				<button type="button" class="dos-btn" onclick={copyInviteLink}>
					{copied ? '[ COPIED! ]' : '[ COPY INVITE ]'}
				</button>
			</div>
		</div>

		<!-- Ghost Tint Picker -->
		<div class="tint-box">
			<div class="field-label">GHOST COLOR &amp; OPACITY:</div>
			<div class="swatch-row">
				{#each EGA_SWATCHES as sw (sw.hex)}
					<button
						type="button"
						class="swatch-btn"
						class:swatch-btn--active={colorHex === sw.hex}
						style="background-color: {sw.hex}"
						aria-label={`Ghost color ${sw.name}`}
						title={sw.name}
						onclick={() => applyProfile(sw.rgb)}
					></button>
				{/each}

				<label class="custom-picker">
					<span>CUSTOM:</span>
					<input
						type="color"
						bind:value={colorHex}
						onchange={() => applyProfile(hexToRgb(colorHex))}
					/>
				</label>

				<label class="alpha-slider">
					<span>OPACITY: {Math.round((alphaVal / 255) * 100)}%</span>
					<input
						type="range"
						min="64"
						max="230"
						bind:value={alphaVal}
						onchange={() => applyProfile()}
					/>
				</label>
			</div>
		</div>

		{#if !store.hasEpisodeAssets}
			<div class="ega-text-red ep-empty-note">
				THIS ROOM IS PLAYING {EPISODE_META[store.episode].code}: {EPISODE_META[store.episode].title.toUpperCase()} —
				ADD THOSE GAME FILES IN [ SETTINGS ] ABOVE TO PLAY.
			</div>
		{/if}

		<!-- Match Rules: Full Controls for Host in Lobby, Compact Summary for Non-Hosts / In-Game -->
		{#if store.isHost && !isRaceInProgress}
			<div class="episode-row">
				<span class="field-label">EPISODE:</span>
				<div class="ep-buttons">
					{#each ([1, 2, 3] as VorticonEpisode[]).filter((ep) => store.assetsLoaded[ep]) as epNum (epNum)}
						<button
							type="button"
							class="dos-btn"
							class:dos-btn--active={store.episode === epNum}
							onclick={() => store.setEpisode(epNum)}
						>
							{EPISODE_META[epNum].code}: {EPISODE_META[epNum].title}
						</button>
					{:else}
						<span class="ega-text-yellow ep-empty-note">
							NO EPISODES LOADED — OPEN [ SETTINGS ] ABOVE TO ADD GAME FILES
						</span>
					{/each}
				</div>
			</div>

			<div class="mode-grid">
				<div class="episode-row">
					<span class="field-label">RACE MODE:</span>
					<div class="ep-buttons">
						<button
							type="button"
							class="dos-btn"
							class:dos-btn--active={store.raceMode === 'full_episode'}
							onclick={() => store.setRaceMode('full_episode')}
						>
							FULL EPISODE RUN
						</button>
						<button
							type="button"
							class="dos-btn"
							class:dos-btn--active={store.raceMode === 'level_by_level'}
							onclick={() => store.setRaceMode('level_by_level')}
						>
							LEVEL-BY-LEVEL RUN
						</button>
					</div>
				</div>

				<div class="episode-row">
					<span class="field-label">
						DIFFICULTY:
						<span style="color: {DIFFICULTY_META[store.difficulty].color}">
							{DIFFICULTY_META[store.difficulty].label}
						</span>
					</span>
					<div class="ep-buttons">
						{#each DIFFICULTY_LEVELS as diff (diff)}
							<button
								type="button"
								class="dos-btn diff-btn"
								class:dos-btn--active={store.difficulty === diff}
								onclick={() => store.setDifficulty(diff)}
							>
								{DIFFICULTY_META[diff].label}
							</button>
						{/each}
					</div>
				</div>

				<label class="field">
					<span class="field-label">STARTING POINT:</span>
					<select
						class="dos-select"
						value={store.startLevel}
						onchange={(e) => store.setStartLevel(Number((e.currentTarget as HTMLSelectElement).value))}
					>
						{#if store.raceMode === 'full_episode'}
							<option value={0}>00 - OVERWORLD MAP (FULL RUN)</option>
						{/if}
						{#each Array.from({ length: 16 }, (_, i) => i + 1) as lvl (lvl)}
							<option value={lvl}>STAGE {String(lvl).padStart(2, '0')}</option>
						{/each}
					</select>
				</label>

				<div class="grace-grid">
					<label class="field">
						<span class="field-label">GRACE TIMER:</span>
						<select
							class="dos-select"
							value={store.graceMinutes}
							onchange={(e) =>
								store.setGraceConfig(
									Number((e.currentTarget as HTMLSelectElement).value),
									store.paceGapStages
								)}
						>
							<option value={0}>OFF (NO AUTO-DNF)</option>
							<option value={1}>1 MINUTE</option>
							<option value={2}>2 MINUTES</option>
							<option value={3}>3 MINUTES</option>
							<option value={5}>5 MINUTES</option>
							<option value={10}>10 MINUTES</option>
							<option value={15}>15 MINUTES</option>
						</select>
					</label>

					<label class="field">
						<span class="field-label">PACE-GAP LEAD:</span>
						<select
							class="dos-select"
							disabled={store.graceMinutes === 0}
							value={store.paceGapStages}
							onchange={(e) =>
								store.setGraceConfig(
									store.graceMinutes,
									Number((e.currentTarget as HTMLSelectElement).value)
								)}
						>
							{#each [1, 2, 3, 4, 5, 6, 8] as stages (stages)}
								<option value={stages}>{stages} {stages === 1 ? 'STAGE' : 'STAGES'} AHEAD</option>
							{/each}
						</select>
					</label>
				</div>
				<div class="rules-hint">
					Auto-finishes lagging or paused players after the grace timer so matches keep moving.
				</div>
			</div>
		{:else}
			<div class="rules-summary-card">
				<div class="rules-summary-head">
					<span>MATCH RULES</span>
					<span class="ega-text-yellow">
						{isRaceInProgress ? 'LOCKED IN PROGRESS' : 'SET BY HOST'}
					</span>
				</div>
				<div class="rules-summary-grid">
					<span>
						EPISODE:
						<strong class="ega-text-white">
							{EPISODE_META[store.episode].code}: {EPISODE_META[store.episode].title}
						</strong>
					</span>
					<span>
						MODE:
						<strong class="ega-text-cyan">
							{store.raceMode === 'level_by_level' ? 'LEVEL-BY-LEVEL' : 'FULL EPISODE'}
						</strong>
					</span>
					<span>
						DIFFICULTY:
						<strong style="color: {DIFFICULTY_META[store.difficulty].color}">
							{DIFFICULTY_META[store.difficulty].label}
						</strong>
					</span>
					<span>
						START:
						<strong class="ega-text-white">
							{store.startLevel === 0
								? 'OVERWORLD MAP'
								: `STAGE ${String(store.startLevel).padStart(2, '0')}`}
						</strong>
					</span>
					<span>
						GRACE TIMER:
						<strong class="ega-text-yellow">
							{store.graceMinutes === 0
								? 'OFF'
								: `${store.graceMinutes}m (${store.paceGapStages}+ STG GAP)`}
						</strong>
					</span>
				</div>
			</div>
		{/if}

		<!-- Racer Roster -->
		<div class="roster-box">
			<div class="roster-head">
				<span>CONNECTED RACERS ({store.readyCount}/{store.players.length} READY)</span>
				<span>{store.isHost ? 'YOU ARE HOST' : 'WAITING FOR HOST'}</span>
			</div>
			{#each store.players as p (p.playerId)}
				{@const hex = rgbToHex(p.color)}
				{@const isJoiningLate = isRaceInProgress && !p.droppedOut && (p.runStartAt ?? null) === null}
				<div class="roster-row">
					<div class="roster-identity">
						<span class="badge-name">
							<span style="color: {hex}">[■]</span>
							<span class="ega-text-white">{p.name}</span>
							{#if p.playerId === store.hostId}
								<span class="ega-text-yellow">[HOST]</span>
							{/if}
							{#if p.playerId === store.selfId}
								<span class="ega-text-cyan">(YOU)</span>
							{/if}
						</span>
						{#if (p.achievements?.length ?? 0) > 0}
							{@const awards = p.achievements ?? []}
							<div class="roster-medals" aria-label="Medals earned">
								{#each awards.slice(0, 8) as award (award.id)}
									<MedalIcon id={award.id} count={award.count} size={16} />
								{/each}
								{#if awards.length > 8}
									<span class="medal-overflow">+{awards.length - 8}</span>
								{/if}
							</div>
						{/if}
					</div>
					<span
						class={p.droppedOut
							? 'ega-text-red'
							: isJoiningLate
								? 'ega-text-cyan'
								: isRaceInProgress || p.ready
									? 'ega-text-green'
									: 'ega-text-yellow'}
					>
						{p.droppedOut
							? p.dnfReason === 'gameover'
								? '[DNF - 0 LIVES]'
								: '[DNF]'
							: isJoiningLate
								? '[JOINING]'
								: isRaceInProgress
									? '[RACING]'
									: p.ready
										? '[READY]'
										: '[STAND-BY]'}
					</span>
				</div>
			{/each}
		</div>

		<!-- Action Footer -->
		<div class="lobby-actions">
			<div class="left-actions">
				{#if store.isLateArrivalPending}
					<button
						type="button"
						class="dos-btn dos-btn--primary"
						disabled={!store.hasEpisodeAssets}
						onclick={() => store.joinActiveRace(3)}
					>
						[ JOIN RACE IN PROGRESS ]
					</button>
				{:else}
					<button
						type="button"
						class="dos-btn"
						class:dos-btn--active={Boolean(store.selfPlayer?.ready)}
						disabled={!store.connected || isRaceInProgress}
						title={store.lobbyHotkeys.readyTooltip}
						onclick={() => store.toggleReady()}
					>
						{store.selfPlayer?.ready
							? `[ ${store.lobbyHotkeys.readyLabel} - UNREADY ]`
							: `[ ${store.lobbyHotkeys.readyLabel} - READY UP ]`}
					</button>
				{/if}

				{#if store.canDropOut && onRequestDropOut}
					<button type="button" class="dos-btn dos-btn--danger" onclick={onRequestDropOut}>
						[ DROP OUT ]
					</button>
				{/if}
			</div>

			{#if store.isHost}
				<div class="host-btns">
					{#if store.status !== 'lobby'}
						<button type="button" class="dos-btn" onclick={() => store.resetRace()}>
							[ RESET ROOM ]
						</button>
					{/if}
					<button
						type="button"
						class="dos-btn dos-btn--danger"
						disabled={!store.hasEpisodeAssets || !store.allPlayersReady || isRaceInProgress}
						title={store.lobbyHotkeys.startTooltip}
						onclick={() => store.startRace(3)}
					>
						{#if !store.allPlayersReady}
							[ WAIT FOR READY ({store.readyCount}/{store.players.length}) ]
						{:else}
							[ {store.lobbyHotkeys.startLabel} - START RACE ]
						{/if}
					</button>
				</div>
			{/if}
		</div>
	</div>
</section>

<style>
	.lobby-stack {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.paused-banner {
		padding: 6px 8px;
		background-color: var(--ega-brown);
		border: 2px solid var(--ega-yellow);
		color: var(--ega-yellow);
		font-size: 11px;
		font-weight: 700;
		text-align: center;
	}

	.late-join-banner {
		padding: 6px 8px;
		background-color: #002233;
		border: 2px solid var(--ega-lcyan);
		color: var(--ega-lcyan);
		font-size: 11px;
		font-weight: 700;
		text-align: center;
	}

	.row-split {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 10px;
	}

	.profile-btns {
		display: inline-flex;
		gap: 6px;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		flex: 1;
		min-width: 180px;
	}

	.field-label {
		font-size: 12px;
		color: var(--ega-yellow);
		font-weight: 700;
	}

	.tint-box {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 8px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
	}

	.swatch-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.swatch-btn {
		width: 24px;
		height: 24px;
		border: 2px solid var(--ega-black);
		outline: 2px solid var(--ega-dgrey);
		cursor: pointer;
	}

	.swatch-btn--active {
		outline: 2px solid var(--ega-yellow);
		transform: scale(1.1);
	}

	.custom-picker,
	.alpha-slider {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		margin-left: 4px;
	}

	.episode-row {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.ep-buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.diff-btn {
		padding: 3px 8px;
		font-size: 11px;
	}

	.ep-empty-note {
		font-size: 11px;
		font-weight: 700;
	}

	.mode-grid {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 8px;
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
	}

	.grace-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
		gap: 8px;
	}

	.rules-hint {
		font-size: 11px;
		color: var(--ega-lgrey);
		line-height: 1.35;
	}

	.rules-summary-card {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-dgrey);
		padding: 8px 10px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.rules-summary-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-lcyan);
		border-bottom: 1px solid var(--ega-dgrey);
		padding-bottom: 4px;
	}

	.rules-summary-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
		gap: 4px 12px;
		font-size: 11px;
		color: var(--ega-lgrey);
	}

	@media (max-width: 768px), (pointer: coarse) {
		.swatch-btn {
			width: 32px;
			height: 32px;
		}
	}

	.roster-box {
		background-color: var(--ega-black);
		border: 2px solid var(--ega-lgrey);
		padding: 8px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.roster-head {
		display: flex;
		justify-content: space-between;
		font-size: 12px;
		color: var(--ega-lcyan);
		border-bottom: 1px solid var(--ega-dgrey);
		padding-bottom: 4px;
	}

	.roster-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}

	.roster-identity {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}

	.badge-name {
		display: inline-flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px;
	}

	.roster-medals {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 3px;
		padding-left: 22px;
	}

	.medal-overflow {
		font-size: 10px;
		font-weight: 700;
		color: var(--ega-yellow);
		background-color: var(--ega-black);
		border: 1px solid var(--ega-dgrey);
		padding: 0 3px;
		line-height: 1.3;
	}

	.lobby-actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 10px;
	}

	.left-actions,
	.host-btns {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
</style>
