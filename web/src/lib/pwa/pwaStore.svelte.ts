interface BeforeInstallPromptEvent extends Event {
	prompt: () => Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

class PwaStore {
	isOnline = $state(true);
	isStandalone = $state(false);
	canInstall = $state(false);
	offlineReady = $state(false);
	updateAvailable = $state(false);

	private initialized = false;
	private deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
	private registration: ServiceWorkerRegistration | null = null;
	private reloadingForUpdate = false;

	init() {
		if (this.initialized || typeof window === 'undefined') return;
		this.initialized = true;

		this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
		this.isStandalone =
			window.matchMedia?.('(display-mode: standalone)').matches === true ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true;

		window.addEventListener('online', () => {
			this.isOnline = true;
		});
		window.addEventListener('offline', () => {
			this.isOnline = false;
		});

		window.addEventListener('beforeinstallprompt', (ev) => {
			ev.preventDefault();
			this.deferredInstallPrompt = ev as BeforeInstallPromptEvent;
			if (!this.isStandalone) {
				this.canInstall = true;
			}
		});

		window.addEventListener('appinstalled', () => {
			this.deferredInstallPrompt = null;
			this.canInstall = false;
			this.isStandalone = true;
		});

		const standaloneMq = window.matchMedia?.('(display-mode: standalone)');
		standaloneMq?.addEventListener?.('change', (ev) => {
			this.isStandalone = ev.matches;
			if (ev.matches) {
				this.canInstall = false;
			}
		});

		if ('serviceWorker' in navigator && !import.meta.env.DEV) {
			void this.registerServiceWorker();
		}
	}

	private async registerServiceWorker() {
		try {
			const reg = await navigator.serviceWorker.register('/service-worker.js', {
				scope: '/'
			});
			this.registration = reg;

			if (reg.active) {
				this.offlineReady = true;
			}
			if (reg.waiting) {
				this.updateAvailable = true;
			}

			reg.addEventListener('updatefound', () => {
				const installing = reg.installing;
				if (!installing) return;
				installing.addEventListener('statechange', () => {
					if (installing.state === 'installed') {
						if (navigator.serviceWorker.controller) {
							this.updateAvailable = true;
						} else {
							this.offlineReady = true;
						}
					} else if (installing.state === 'activated') {
						this.offlineReady = true;
					}
				});
			});

			navigator.serviceWorker.addEventListener('controllerchange', () => {
				if (this.reloadingForUpdate) {
					window.location.reload();
				}
			});
		} catch (err) {
			console.warn('[CG-PWA] Service worker registration skipped:', err);
		}
	}

	async promptInstall(): Promise<boolean> {
		if (!this.deferredInstallPrompt) return false;
		const promptEvent = this.deferredInstallPrompt;
		this.deferredInstallPrompt = null;
		this.canInstall = false;
		try {
			await promptEvent.prompt();
			const choice = await promptEvent.userChoice;
			return choice.outcome === 'accepted';
		} catch {
			return false;
		}
	}

	applyUpdate() {
		const waiting = this.registration?.waiting;
		if (waiting) {
			this.reloadingForUpdate = true;
			waiting.postMessage({ type: 'SKIP_WAITING' });
		} else if (typeof window !== 'undefined') {
			window.location.reload();
		}
	}

	dismissUpdate() {
		this.updateAvailable = false;
	}
}

export const pwaStore = new PwaStore();
