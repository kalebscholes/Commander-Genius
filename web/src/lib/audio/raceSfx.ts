class RaceSfxEngine {
	private ctx: AudioContext | null = null;
	enabled = true;

	private getContext(): AudioContext | null {
		if (!this.enabled || typeof window === 'undefined') return null;
		const AudioCtx =
			window.AudioContext ||
			(window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioCtx) return null;
		if (!this.ctx) {
			try {
				this.ctx = new AudioCtx();
			} catch {
				return null;
			}
		}
		if (this.ctx.state === 'suspended') {
			void this.ctx.resume().catch(() => {});
		}
		return this.ctx;
	}

	private tone(freqHz: number, durationSec: number, delaySec = 0, gainLevel = 0.05) {
		const ctx = this.getContext();
		if (!ctx) return;
		try {
			const start = ctx.currentTime + delaySec;
			const osc = ctx.createOscillator();
			const gain = ctx.createGain();
			osc.type = 'square';
			osc.frequency.setValueAtTime(freqHz, start);

			gain.gain.setValueAtTime(0.0001, start);
			gain.gain.linearRampToValueAtTime(gainLevel, start + 0.008);
			gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

			osc.connect(gain);
			gain.connect(ctx.destination);
			osc.start(start);
			osc.stop(start + durationSec + 0.01);
		} catch {
			// Ignore WebAudio scheduling errors
		}
	}

	playCountdownTick() {
		this.tone(440, 0.09, 0, 0.045);
	}

	playRaceGo() {
		this.tone(880, 0.08, 0, 0.055);
		this.tone(1174.66, 0.16, 0.08, 0.06);
	}

	playPeerClear() {
		this.tone(523.25, 0.06, 0, 0.035);
		this.tone(659.25, 0.09, 0.06, 0.04);
	}

	playPeerJoin() {
		this.tone(587.33, 0.05, 0, 0.03);
		this.tone(783.99, 0.08, 0.05, 0.035);
	}

	playRaceFinish() {
		this.tone(523.25, 0.08, 0, 0.05);
		this.tone(659.25, 0.08, 0.08, 0.05);
		this.tone(783.99, 0.08, 0.16, 0.05);
		this.tone(1046.5, 0.22, 0.24, 0.06);
	}

	playGraceWarn() {
		this.tone(659.25, 0.11, 0, 0.055);
		this.tone(440, 0.16, 0.12, 0.055);
	}

	playAchievementUnlock() {
		this.tone(587.33, 0.06, 0, 0.045);
		this.tone(880, 0.06, 0.06, 0.05);
		this.tone(1174.66, 0.14, 0.12, 0.055);
	}

	playArcadeTick() {
		this.tone(740, 0.03, 0, 0.03);
	}

	playArcadeConfirm() {
		this.tone(523.25, 0.05, 0, 0.045);
		this.tone(659.25, 0.05, 0.055, 0.045);
		this.tone(783.99, 0.06, 0.11, 0.05);
		this.tone(1046.5, 0.14, 0.17, 0.055);
	}

	playGlobalTop10Fanfare() {
		this.tone(523.25, 0.07, 0, 0.05);
		this.tone(659.25, 0.07, 0.07, 0.05);
		this.tone(783.99, 0.07, 0.14, 0.05);
		this.tone(1046.5, 0.09, 0.21, 0.055);
		this.tone(783.99, 0.06, 0.31, 0.045);
		this.tone(1046.5, 0.24, 0.38, 0.06);
	}
}

export const raceSfx = new RaceSfxEngine();
