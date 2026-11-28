<script lang="ts">
	import { goto } from '$app/navigation';
	import { EPISODE_META } from '#lib/theme/ega';
	import type { VorticonEpisode } from '#lib/net/protocol';

	let roomInput = $state('');
	let selectedEpisode = $state<VorticonEpisode>(1);

	function generateRoomCode(): string {
		const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
		let out = '';
		for (let i = 0; i < 6; i++) {
			out += chars[Math.floor(Math.random() * chars.length)];
		}
		return out;
	}

	function createRoom() {
		const code = generateRoomCode();
		void goto(`/race/${code}?ep=${selectedEpisode}`);
	}

	function joinRoom(e: Event) {
		e.preventDefault();
		const cleaned = roomInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
		if (!cleaned) return;
		void goto(`/race/${cleaned}`);
	}
</script>

<main class="boot-shell">
	<div class="dos-window boot-card">
		<div class="dos-titlebar">
			<span>COMMANDER GENIUS // VORTICONS GHOST RACE</span>
			<span>MS-DOS 3.30 / EGA 16-COLOR</span>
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
				C:\KEEN\RACE&gt; <span class="ega-text-white">SELECT MISSION OR ENTER ROOM CODE</span>
				<span class="dos-cursor"></span>
			</p>

			<div class="split-grid">
				<!-- Create Room -->
				<div class="dos-window dos-window--dark subpanel">
					<div class="dos-titlebar">1. CREATE NEW RACE ROOM</div>
					<div class="dos-body subpanel-body">
						<div class="ep-list">
							{#each [1, 2, 3] as ep (ep)}
								{@const epNum = ep as VorticonEpisode}
								<button
									type="button"
									class="dos-btn ep-choice"
									class:dos-btn--active={selectedEpisode === epNum}
									onclick={() => (selectedEpisode = epNum)}
								>
									<span>{EPISODE_META[epNum].code}: {EPISODE_META[epNum].title}</span>
									<span class="ep-goal">{EPISODE_META[epNum].goalLabel}</span>
								</button>
							{/each}
						</div>

						<button type="button" class="dos-btn dos-btn--primary" onclick={createRoom}>
							[ LAUNCH NEW ROOM ]
						</button>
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
		max-width: 860px;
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
	}

	.ep-goal {
		font-size: 11px;
		opacity: 0.85;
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
</style>
