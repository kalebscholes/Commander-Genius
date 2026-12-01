<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { RaceStore } from '../net/raceStore.svelte';
	import type { LevelSplit, PlayerSnapshot } from '../net/protocol';
	import { EP2_CITY_LEVELS, formatLevelName, formatRaceClock, rgbToHex } from '../theme/ega';
	import { getAchievementDef } from '../achievements/catalog';
	import MedalIcon from './MedalIcon.svelte';

	interface Props {
		store: RaceStore;
		onRequestDropOut?: () => void;
		onLeaveRoom?: () => void;
	}

	interface StageCelebration {
		level: number;
		seq: number;
	}

	let { store, onRequestDropOut, onLeaveRoom }: Props = $props();

	let collapsed = $state(false);
	let expandedIds = $state<Record<number, boolean>>({});
	let celebrations = $state<Record<number, StageCelebration>>({});

	const prevStagesByPlayer = new Map<number, Set<number>>();
	const celebrationTimers = new Map<number, ReturnType<typeof setTimeout>>();
	let trackerInitialized = false;
	let celebrationSeq = 1;

	function getCompletedStageSet(player: PlayerSnapshot): Set<number> {
		const stages = new Set<number>();
		for (const lvlKey of Object.keys(player.levelSplits)) {
			const lvl = Number(lvlKey);
			if (lvl >= 1 && lvl <= 16) stages.add(lvl);
		}
		for (let lvl = 1; lvl <= 16; lvl++) {
			if ((player.completedMask & (1 << lvl)) !== 0) {
				stages.add(lvl);
			}
		}
		return stages;
	}

	function clearCelebration(playerId: number) {
		const timer = celebrationTimers.get(playerId);
		if (timer) {
			clearTimeout(timer);
			celebrationTimers.delete(playerId);
		}
		if (celebrations[playerId]) {
			const next = { ...celebrations };
			delete next[playerId];
			celebrations = next;
		}
	}

	function triggerCelebration(playerId: number, level: number) {
		const prevTimer = celebrationTimers.get(playerId);
		if (prevTimer) clearTimeout(prevTimer);

		const seq = celebrationSeq++;
		celebrations = {
			...celebrations,
			[playerId]: { level, seq }
		};

		const timer = setTimeout(() => {
			celebrationTimers.delete(playerId);
			if (celebrations[playerId]?.seq === seq) {
				const next = { ...celebrations };
				delete next[playerId];
				celebrations = next;
			}
		}, 2400);
		celebrationTimers.set(playerId, timer);
	}

	$effect(() => {
		const currentPlayers = store.players;
		const activeIds = new Set(currentPlayers.map((p) => p.playerId));

		// Prune departed players
		for (const knownId of Array.from(prevStagesByPlayer.keys())) {
			if (!activeIds.has(knownId)) {
				prevStagesByPlayer.delete(knownId);
				clearCelebration(knownId);
			}
		}

		for (const p of currentPlayers) {
			const currentSet = getCompletedStageSet(p);
			const prevSet = prevStagesByPlayer.get(p.playerId);

			if (!trackerInitialized || !prevSet) {
				prevStagesByPlayer.set(p.playerId, currentSet);
				continue;
			}

			if (currentSet.size < prevSet.size) {
				// Room reset or stage replay cleared progress
				prevStagesByPlayer.set(p.playerId, currentSet);
				clearCelebration(p.playerId);
				continue;
			}

			let newestLevel = 0;
			for (const lvl of currentSet) {
				if (!prevSet.has(lvl)) {
					newestLevel = Math.max(newestLevel, lvl);
				}
			}

			if (newestLevel > 0) {
				prevStagesByPlayer.set(p.playerId, currentSet);
				triggerCelebration(p.playerId, newestLevel);
			}
		}

		if (currentPlayers.length > 0) {
			trackerInitialized = true;
		}
	});

	onDestroy(() => {
		for (const timer of celebrationTimers.values()) {
			clearTimeout(timer);
		}
		celebrationTimers.clear();
	});

	function formatScore(score: number): string {
		return Math.max(0, Math.floor(score)).toLocaleString('en-US');
	}

	function formatGraceCountdown(ms: number): string {
		const totalSec = Math.max(0, Math.ceil(ms / 1000));
		const m = Math.floor(totalSec / 60);
		const s = totalSec % 60;
		return `${m}:${String(s).padStart(2, '0')}`;
	}

	function ep2CitiesSaved(mask: number): number {
		let count = 0;
		for (const lvl of EP2_CITY_LEVELS) {
			if ((mask & (1 << lvl)) !== 0) count++;
		}
		return count;
	}

	function splitEntries(splits: Record<number, LevelSplit>) {
		return Object.entries(splits)
			.map(([lvl, data]) => ({
				level: Number(lvl),
				timeMs: data.timeMs,
				durationMs: data.durationMs ?? data.timeMs,
				score: data.score,
				scoreDelta: data.scoreDelta ?? data.score
			}))
			.sort((a, b) => a.level - b.level);
	}

	function toggleRow(playerId: number) {
		expandedIds = {
			...expandedIds,
			[playerId]: !expandedIds[playerId]
		};
	}

	function handleRowKeydown(e: KeyboardEvent, playerId: number) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			toggleRow(playerId);
		}
	}
</script>

<section class="dos-window">
	<div class="dos-titlebar">
		<span>LIVE SCOREBOARD</span>
		<div class="sb-header-actions">
			<span class="sb-mode-tag">
				{store.raceMode === 'level_by_level' ? 'LEVEL-BY-LEVEL' : 'FULL EPISODE'}
			</span>
			<button
				type="button"
				class="dos-btn toggle-btn"
				aria-expanded={!collapsed}
				onclick={() => (collapsed = !collapsed)}
			>
				{collapsed ? '[ + ]' : '[ - ]'}
			</button>
		</div>
	</div>

	{#if !collapsed}
		<div class="dos-body sb-wrap">
		{#if store.selfDroppedOut}
			<div class="spectator-banner">
				<span>
					{#if store.selfDnfReason === 'gameover'}
						[ OUT OF LIVES (DNF) — RESTART DISABLED · SPECTATING LIVE RACE ]
					{:else if store.selfDnfReason === 'grace_timeout'}
						[ GRACE TIMER EXPIRED (DNF) — SPECTATING LIVE RACE ]
					{:else}
						[ YOU DROPPED OUT (DNF) — SPECTATING LIVE RACE ]
					{/if}
				</span>
				<div class="spectator-actions">
					{#if store.isHost}
						<button type="button" class="dos-btn sb-btn" onclick={() => store.resetRace()}>
							[ RESET ROOM ]
						</button>
					{/if}
					{#if onLeaveRoom}
						<button type="button" class="dos-btn dos-btn--danger sb-btn" onclick={onLeaveRoom}>
							[ LEAVE ROOM ]
						</button>
					{/if}
				</div>
			</div>
		{/if}

		{#if store.rankedScoreboard.length === 0}
			<div class="sb-empty">NO RACERS CONNECTED YET.</div>
		{:else}
			<table class="sb-table">
				<thead>
					<tr>
						<th class="rank-col">#</th>
						<th>RACER</th>
						<th class="num">ACCUM. TIME</th>
						<th class="num">SCORE</th>
						<th class="num">STG</th>
					</tr>
				</thead>
				<tbody>
					{#each store.rankedScoreboard as p, idx (p.playerId)}
						{@const hex = rgbToHex(p.color)}
						{@const splits = splitEntries(p.levelSplits)}
						{@const isSelf = p.playerId === store.selfId}
						{@const isDnf = Boolean(p.droppedOut)}
						{@const isGameOverDnf = isDnf && p.dnfReason === 'gameover'}
						{@const isGraceTimeoutDnf = isDnf && p.dnfReason === 'grace_timeout'}
						{@const isForfeitDnf = isDnf && !isGameOverDnf && !isGraceTimeoutDnf}
						{@const isWaitingToJoin =
							!isDnf && store.status !== 'lobby' && (p.runStartAt ?? null) === null}
						{@const isPlayerPaused = !isDnf && Boolean(p.isPaused) && store.status !== 'lobby'}
						{@const graceRemainingMs = store.getGraceRemainingMs(p)}
						{@const isExpanded = Boolean(expandedIds[p.playerId])}
						{@const celebration = celebrations[p.playerId]}
						{@const accumMs = store.getAccumulatedTimeMs(p)}
						{@const totalScore = store.getAccumulatedScore(p)}
						{@const stageCount = store.getCompletedStageCount(p)}
						{@const inActiveUnfinishedStage =
							!isDnf &&
							!isWaitingToJoin &&
							p.levelId >= 1 &&
							!p.levelSplits[p.levelId] &&
							store.status === 'racing'}
						<tr
							class="sb-row"
							class:sb-self={isSelf}
							class:sb-dnf={isDnf}
							class:sb-expanded={isExpanded}
							class:sb-celebrating={Boolean(celebration)}
							role="button"
							tabindex="0"
							aria-expanded={isExpanded}
							title="Click to show or hide per-level details"
							onclick={() => toggleRow(p.playerId)}
							onkeydown={(e) => handleRowKeydown(e, p.playerId)}
						>
							<td class="rank-cell">
								<span class="twist">{isExpanded ? '▼' : '▶'}</span>
								{#if isDnf}
									<span class="ega-text-red">-</span>
								{:else if idx === 0}
									<span class="ega-text-yellow">1</span>
								{:else if idx === 1}
									<span class="ega-text-white">2</span>
								{:else if idx === 2}
									<span class="ega-text-cyan">3</span>
								{:else}
									<span>{idx + 1}</span>
								{/if}
							</td>
							<td class="racer-cell">
								<div class="racer-line">
									<span style="color: {hex}">[■]</span>
									<span class="ega-text-white">{p.name}</span>
									{#if isSelf}
										<span class="you-tag">(YOU)</span>
									{/if}
									{#if isDnf}
										<span class="dnf-badge">[DNF]</span>
									{:else}
										<span class="lives-tag">x{Math.max(0, p.lives)}</span>
										{#if isPlayerPaused}
											<span class="paused-tag">[PAUSED]</span>
										{/if}
										{#if graceRemainingMs !== null}
											<span
												class="warn-tag"
												title={p.graceReason === 'finisher'
													? 'Finisher grace timer active'
													: `${store.paceGapStages}+ stages behind the pack`}
											>
												[WARN {formatGraceCountdown(graceRemainingMs)}]
											</span>
										{/if}
									{/if}
									{#if celebration && !isDnf}
										{#key celebration.seq}
											<span class="stage-clear-badge" aria-live="polite">
												★ S{String(celebration.level).padStart(2, '0')} CLEAR!
											</span>
										{/key}
									{/if}
								</div>
								{#if (p.achievements?.length ?? 0) > 0}
									{@const awards = p.achievements ?? []}
									<div class="racer-medals" aria-label="Medals earned">
										{#each awards.slice(0, 8) as award (award.id)}
											<MedalIcon id={award.id} count={award.count} size={16} />
										{/each}
										{#if awards.length > 8}
											<span class="medal-overflow" title="{awards.length - 8} more medals">
												+{awards.length - 8}
											</span>
										{/if}
									</div>
								{/if}
							</td>
							<td class="num">
								{#if isGameOverDnf}
									<span class="ega-text-red">OUT OF LIVES</span>
								{:else if isGraceTimeoutDnf}
									<span class="ega-text-red">TIMED OUT</span>
								{:else if isForfeitDnf}
									<span class="ega-text-red">DROPPED</span>
								{:else if isWaitingToJoin}
									<span class="ega-text-cyan">WAITING</span>
								{:else if accumMs !== null}
									<span
										class={p.finishedMs !== null
											? 'ega-text-green'
											: isPlayerPaused
												? 'ega-text-cyan'
												: 'ega-text-yellow'}
									>
										{formatRaceClock(accumMs)}
									</span>
								{:else}
									<span class="muted">--:--.--</span>
								{/if}
							</td>
							<td class="num ega-text-cyan">{isForfeitDnf ? '--' : formatScore(totalScore)}</td>
							<td class="num">{isForfeitDnf ? '--' : stageCount}</td>
						</tr>

						{#if isExpanded}
							{@const effectiveItemsMask =
								isSelf && !isDnf && store.localTelemetry?.inGameplay
									? store.raceMode === 'level_by_level'
										? p.itemsMask | store.localTelemetry.itemsMask
										: store.localTelemetry.itemsMask
									: p.itemsMask}
							{@const pogo = (effectiveItemsMask & (1 << 6)) !== 0}
							{@const joy = (effectiveItemsMask & (1 << 0)) !== 0}
							{@const bat = (effectiveItemsMask & (1 << 1)) !== 0}
							{@const vac = (effectiveItemsMask & (1 << 2)) !== 0}
							{@const whs = (effectiveItemsMask & (1 << 3)) !== 0}
							<tr class="details-row">
								<td colspan="5">
									<div class="details-box">
										<div class="details-head">
											<span>{p.name} — LEVEL BREAKDOWN</span>
											<span class={isDnf ? 'ega-text-red' : 'ega-text-cyan'}>
												{isGameOverDnf
													? 'STATUS: OUT OF LIVES (DNF)'
													: isGraceTimeoutDnf
														? 'STATUS: TIMED OUT (DNF)'
														: isForfeitDnf
															? 'STATUS: DROPPED OUT (DNF)'
															: `NOW: ${formatLevelName(store.episode, p.levelId)}`}
											</span>
										</div>

										{#if !isForfeitDnf}
											<div class="details-objectives">
												{#if store.episode === 1}
													<span class="obj-label">ITEMS:</span>
													<span class="parts-row">
														<span class="part-chip" class:part-on--pogo={pogo}>[POGO]</span>
														<span class="part-chip" class:part-on={joy}>[JOY]</span>
														<span class="part-chip" class:part-on={bat}>[BAT]</span>
														<span class="part-chip" class:part-on={vac}>[VAC]</span>
														<span class="part-chip" class:part-on={whs}>[WHS]</span>
													</span>
												{:else if store.episode === 2}
													<span class="obj-label">OBJECTIVE:</span>
													<span class="ega-text-yellow">
														CITIES SAVED: {ep2CitiesSaved(p.completedMask)}/8
													</span>
												{:else}
													<span class="obj-label">OBJECTIVE:</span>
													<span class={(p.completedMask & (1 << 16)) !== 0 ? 'ega-text-green' : 'ega-text-lgrey'}>
														MORTIMER: {(p.completedMask & (1 << 16)) !== 0 ? 'DEFEATED' : 'ALIVE'}
													</span>
												{/if}
											</div>
										{/if}

										{#if (p.achievements?.length ?? 0) > 0}
											{@const awards = p.achievements ?? []}
											<div class="details-medals">
												<span class="obj-label">MEDALS:</span>
												<div class="details-medal-chips">
													{#each awards as award (award.id)}
														{@const def = getAchievementDef(award.id)}
														<span
															class="details-medal-chip"
															title={def ? `${def.name} — ${def.description}` : award.id}
														>
															<MedalIcon id={award.id} count={award.count} size={18} />
															<span class="details-medal-name">
																{def?.name ?? award.id}
																{#if award.count > 1}
																	<span class="ega-text-yellow">×{award.count}</span>
																{/if}
															</span>
														</span>
													{/each}
												</div>
											</div>
										{/if}

										{#if isForfeitDnf}
											<div class="details-empty ega-text-red">
												RACER FORFEITED THIS RACE (PROGRESS ERASED).
											</div>
										{:else if splits.length === 0 && !inActiveUnfinishedStage}
											<div class="details-empty">
												{isGameOverDnf
													? 'LOST ALL LIVES BEFORE CLEARING A STAGE.'
													: 'NO STAGES COMPLETED YET.'}
											</div>
										{:else}
											<table class="level-table">
												<thead>
													<tr>
														<th>STAGE</th>
														<th class="num">LVL TIME</th>
														<th class="num">DELTA</th>
														<th class="num">ACCUM</th>
														<th class="num">LVL PTS</th>
														<th class="num">TOTAL</th>
													</tr>
												</thead>
												<tbody>
													{#each splits as sp (sp.level)}
														{@const bestInfo = store.fastestStageSplitMs[sp.level]}
														{@const isFastestStage = Boolean(
															bestInfo && bestInfo.count >= 2 && sp.durationMs <= bestInfo.durationMs
														)}
														{@const deltaMs =
															bestInfo && bestInfo.count >= 2
																? sp.durationMs - bestInfo.durationMs
																: null}
														<tr class:fastest-stage-row={isFastestStage}>
															<td class="ega-text-white">
																{formatLevelName(store.episode, sp.level)}
															</td>
															<td class="num ega-text-yellow">
																{formatRaceClock(sp.durationMs)}
															</td>
															<td class="num">
																{#if deltaMs === null}
																	<span class="muted">--</span>
																{:else if deltaMs <= 0}
																	<span class="ega-text-green delta-best">BEST</span>
																{:else}
																	<span class="ega-text-red">+{formatRaceClock(deltaMs)}</span>
																{/if}
															</td>
															<td class="num ega-text-green">
																{formatRaceClock(sp.timeMs)}
															</td>
															<td class="num ega-text-cyan">
																+{formatScore(sp.scoreDelta)}
															</td>
															<td class="num">{formatScore(sp.score)}</td>
														</tr>
													{/each}

													{#if inActiveUnfinishedStage}
														<tr class="active-stage-row">
															<td class="ega-text-yellow">
																{formatLevelName(store.episode, p.levelId)} [ACTIVE]
															</td>
															<td class="num ega-text-yellow">
																{store.raceMode === 'level_by_level'
																	? formatRaceClock(store.elapsedRaceMs)
																	: 'IN PROG'}
															</td>
															<td class="num muted">--</td>
															<td class="num ega-text-yellow">
																{accumMs !== null ? formatRaceClock(accumMs) : '--:--.--'}
															</td>
															<td class="num muted">--</td>
															<td class="num ega-text-cyan">{formatScore(totalScore)}</td>
														</tr>
													{/if}
												</tbody>
											</table>
										{/if}
									</div>
								</td>
							</tr>
						{/if}
					{/each}
				</tbody>
			</table>

			<div class="sb-footer-row">
				<div class="sb-footer">
					TAP ANY RACER FOR STAGE SPLITS · ESC TO PAUSE
				</div>
				<div class="sb-footer-actions">
					{#if store.podiumDismissed && (store.selfFinished || store.allRacersConcluded)}
						<button
							type="button"
							class="dos-btn dos-btn--primary sb-btn"
							onclick={() => store.openPodium()}
						>
							[ PODIUM ]
						</button>
					{/if}
					{#if store.isHost && store.status !== 'lobby'}
						<button
							type="button"
							class="dos-btn sb-btn"
							onclick={() => store.resetRace()}
						>
							[ RESET ROOM ]
						</button>
					{/if}
					{#if store.canDropOut && onRequestDropOut}
						<button
							type="button"
							class="dos-btn dos-btn--danger sb-btn"
							onclick={onRequestDropOut}
						>
							[ DROP OUT ]
						</button>
					{/if}
				</div>
			</div>
		{/if}
		</div>
	{/if}
</section>

<style>
	.sb-header-actions {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}

	.sb-mode-tag {
		font-size: 11px;
	}

	.toggle-btn {
		padding: 1px 6px;
		font-size: 10px;
	}

	.spectator-banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 7px 9px;
		margin-bottom: 8px;
		background-color: #1c0404;
		border: 2px solid var(--ega-lred);
		color: var(--ega-yellow);
		font-size: 11px;
		font-weight: 700;
	}

	.spectator-actions {
		display: flex;
		gap: 6px;
	}

	.sb-btn {
		padding: 2px 7px;
		font-size: 11px;
		white-space: nowrap;
	}

	.sb-dnf {
		opacity: 0.68;
	}

	.dnf-badge {
		margin-left: 4px;
		font-size: 10px;
		font-weight: 700;
		color: var(--ega-lred);
	}

	.sb-footer-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-top: 6px;
	}

	.sb-footer-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.delta-best {
		font-weight: 700;
	}

	.sb-wrap {
		background-color: var(--ega-black);
		padding: 8px;
		overflow-x: auto;
	}

	.sb-empty {
		font-size: 12px;
		color: var(--ega-lgrey);
		text-align: center;
		padding: 8px;
	}

	.sb-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 12px;
	}

	.sb-table th {
		text-align: left;
		color: var(--ega-yellow);
		border-bottom: 2px solid var(--ega-lcyan);
		padding: 4px 5px;
		white-space: nowrap;
	}

	.sb-table td {
		padding: 6px 5px;
		border-bottom: 1px dashed var(--ega-dgrey);
	}

	.sb-table th.num,
	.sb-table td.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.sb-row {
		cursor: pointer;
	}

	.sb-row:hover td {
		background-color: #003366;
	}

	.sb-row:focus-visible {
		outline: 2px solid var(--ega-yellow);
		outline-offset: -2px;
	}

	.sb-self td {
		background-color: #000055;
	}

	.sb-expanded td {
		border-bottom-style: solid;
		border-bottom-color: var(--ega-lcyan);
	}

	.rank-col {
		width: 40px;
	}

	.rank-cell {
		font-weight: 700;
		white-space: nowrap;
	}

	.twist {
		display: inline-block;
		width: 14px;
		color: var(--ega-lcyan);
		font-size: 10px;
	}

	.racer-cell {
		white-space: nowrap;
		vertical-align: top;
	}

	.racer-line {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 2px;
	}

	.racer-medals {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 3px;
		margin-top: 3px;
		padding-left: 20px;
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

	.you-tag {
		margin-left: 4px;
		font-size: 10px;
		font-weight: 700;
		color: var(--ega-lcyan);
	}

	.lives-tag {
		margin-left: 4px;
		font-size: 10px;
		color: var(--ega-lred);
	}

	.paused-tag {
		margin-left: 4px;
		font-size: 10px;
		font-weight: 700;
		color: var(--ega-lcyan);
	}

	.warn-tag {
		margin-left: 4px;
		padding: 0 3px;
		font-size: 10px;
		font-weight: 700;
		color: var(--ega-black);
		background-color: var(--ega-yellow);
		border: 1px solid var(--ega-lred);
	}

	.sb-celebrating td {
		animation: ega-row-pulse 2.4s steps(2, end) forwards;
	}

	.stage-clear-badge {
		display: inline-block;
		margin-left: 6px;
		padding: 1px 5px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.04em;
		color: var(--ega-black);
		background-color: var(--ega-yellow);
		border: 1px solid var(--ega-white);
		box-shadow: 2px 2px 0 var(--ega-black);
		vertical-align: middle;
		animation: stage-clear-pop 2.4s ease-out forwards;
	}

	@keyframes ega-row-pulse {
		0% {
			background-color: #1f3d1f;
		}
		20% {
			background-color: #3a3200;
		}
		40% {
			background-color: #003a45;
		}
		60% {
			background-color: #1f3d1f;
		}
		100% {
			background-color: transparent;
		}
	}

	@keyframes stage-clear-pop {
		0% {
			opacity: 0;
			transform: translateY(4px) scale(0.8);
			background-color: var(--ega-yellow);
			color: var(--ega-black);
		}
		10% {
			opacity: 1;
			transform: translateY(-4px) scale(1.12);
			background-color: var(--ega-lgreen);
			color: var(--ega-black);
		}
		20% {
			transform: translateY(0px) scale(1);
			background-color: var(--ega-yellow);
			color: var(--ega-black);
		}
		32% {
			transform: translateY(-3px) scale(1.06);
			background-color: var(--ega-lcyan);
			color: var(--ega-black);
		}
		44% {
			transform: translateY(0px) scale(1);
			background-color: var(--ega-lgreen);
			color: var(--ega-black);
		}
		65% {
			opacity: 1;
			transform: translateY(0px) scale(1);
			background-color: var(--ega-yellow);
			color: var(--ega-black);
		}
		85% {
			opacity: 0.85;
			transform: translateY(-2px) scale(1);
		}
		100% {
			opacity: 0;
			transform: translateY(-6px) scale(0.95);
		}
	}

	.muted {
		color: var(--ega-dgrey);
	}

	.details-row td {
		padding: 4px 2px 8px;
		background-color: #000818;
		border-bottom: 2px solid var(--ega-dgrey);
	}

	.details-box {
		border: 2px solid var(--ega-cyan);
		background-color: var(--ega-black);
		padding: 6px;
	}

	.details-head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 6px;
		font-size: 11px;
		font-weight: 700;
		color: var(--ega-yellow);
		border-bottom: 1px solid var(--ega-dgrey);
		padding-bottom: 4px;
		margin-bottom: 4px;
	}

	.details-objectives {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		font-size: 11px;
		padding: 4px 0 6px;
		margin-bottom: 4px;
		border-bottom: 1px dashed var(--ega-dgrey);
	}

	.obj-label {
		color: var(--ega-lgrey);
		font-weight: 700;
	}

	.parts-row {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 4px;
		font-weight: 700;
	}

	.part-chip {
		padding: 1px 4px;
		color: var(--ega-dgrey);
		background-color: #0b0b0b;
		border: 1px solid #2e2e2e;
		font-size: 10px;
		letter-spacing: 0.03em;
	}

	.part-chip.part-on {
		color: var(--ega-black);
		background-color: var(--ega-lgreen);
		border-color: var(--ega-white);
	}

	.part-chip.part-on--pogo {
		color: var(--ega-black);
		background-color: var(--ega-yellow);
		border-color: var(--ega-white);
	}

	.details-medals {
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 5px 0 6px;
		margin-bottom: 4px;
		border-bottom: 1px dashed var(--ega-dgrey);
		font-size: 11px;
	}

	.details-medal-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
	}

	.details-medal-chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 2px 6px 2px 3px;
		background-color: #0b1024;
		border: 1px solid var(--ega-dgrey);
		color: var(--ega-white);
		font-size: 10px;
	}

	.details-medal-name {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-weight: 700;
	}

	.details-empty {
		font-size: 11px;
		color: var(--ega-lgrey);
		padding: 4px 0;
	}

	.level-table {
		width: 100%;
		border-collapse: collapse;
		font-size: 11px;
	}

	.level-table th {
		color: var(--ega-lgrey);
		border-bottom: 1px solid var(--ega-dgrey);
		padding: 3px 4px;
		font-size: 10px;
	}

	.level-table td {
		padding: 3px 4px;
		border-bottom: 1px dotted var(--ega-dgrey);
	}

	.active-stage-row td {
		background-color: #1a1400;
	}

	.fastest-stage-row td {
		background-color: #062812;
		border-bottom-color: var(--ega-lgreen);
	}

	.fastest-stage-row td:first-child {
		box-shadow: inset 3px 0 0 var(--ega-lgreen);
		color: var(--ega-lgreen);
		font-weight: 700;
	}

	.sb-footer {
		margin-top: 8px;
		font-size: 10px;
		color: var(--ega-lgrey);
		text-align: center;
	}
</style>
