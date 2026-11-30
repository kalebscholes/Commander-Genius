import type { ClientMessage } from './protocol';

export interface RaceSocketOptions {
	roomId: string;
	baseUrl?: string;
	onOpen?: () => void;
	onMessage?: (raw: string) => void;
	onClose?: (ev: CloseEvent) => void;
	onError?: (url: string) => void;
}

const INITIAL_RETRY_MS = 500;
const MAX_RETRY_MS = 5000;

export function buildRaceSocketUrl(roomId: string, baseUrl?: string): string {
	const cleanedRoom = encodeURIComponent(roomId.trim().toUpperCase());

	if (baseUrl && baseUrl.trim().length > 0) {
		const trimmed = baseUrl.trim().replace(/\/+$/, '');
		if (trimmed.startsWith('ws://') || trimmed.startsWith('wss://')) {
			return `${trimmed}/race/${cleanedRoom}`;
		}
		const proto =
			typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:';
		return `${proto}//${trimmed}/race/${cleanedRoom}`;
	}

	if (typeof window !== 'undefined') {
		const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
		if (!import.meta.env.DEV || window.location.protocol === 'https:') {
			return `${proto}//${window.location.host}/race/${cleanedRoom}`;
		}
		return `${proto}//${window.location.hostname}:1999/race/${cleanedRoom}`;
	}

	return `ws://localhost:1999/race/${cleanedRoom}`;
}

/**
 * Zero-dependency reconnecting WebSocket client backed by the native browser WebSocket API.
 */
export class RaceSocket {
	readonly url: string;
	private ws: WebSocket | null = null;
	private closedByUser = false;
	private retryDelayMs = INITIAL_RETRY_MS;
	private retryTimer: ReturnType<typeof setTimeout> | null = null;
	private readonly opts: RaceSocketOptions;
	private readonly handleOnline = () => {
		if (this.closedByUser) return;
		this.retryDelayMs = INITIAL_RETRY_MS;
		if (this.retryTimer !== null) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
		if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
			this.open();
		}
	};
	private readonly handleOffline = () => {
		if (this.retryTimer !== null) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	};

	constructor(opts: RaceSocketOptions) {
		this.opts = opts;
		this.url = buildRaceSocketUrl(opts.roomId, opts.baseUrl);
		if (typeof window !== 'undefined') {
			window.addEventListener('online', this.handleOnline);
			window.addEventListener('offline', this.handleOffline);
		}
		this.open();
	}

	private isBrowserOffline(): boolean {
		return typeof navigator !== 'undefined' && navigator.onLine === false;
	}

	private open() {
		if (this.closedByUser || this.isBrowserOffline()) return;

		try {
			const ws = new WebSocket(this.url);
			this.ws = ws;

			ws.addEventListener('open', () => {
				this.retryDelayMs = INITIAL_RETRY_MS;
				this.opts.onOpen?.();
			});

			ws.addEventListener('message', (ev) => {
				if (typeof ev.data === 'string') {
					this.opts.onMessage?.(ev.data);
				}
			});

			ws.addEventListener('error', () => {
				if (!this.isBrowserOffline()) {
					this.opts.onError?.(this.url);
				}
			});

			ws.addEventListener('close', (ev) => {
				if (this.ws === ws) {
					this.ws = null;
				}
				this.opts.onClose?.(ev);
				if (!this.closedByUser && !this.isBrowserOffline()) {
					this.scheduleReconnect();
				}
			});
		} catch {
			if (!this.isBrowserOffline()) {
				this.opts.onError?.(this.url);
				this.scheduleReconnect();
			}
		}
	}

	private scheduleReconnect() {
		if (this.closedByUser || this.retryTimer !== null || this.isBrowserOffline()) return;
		const delay = this.retryDelayMs;
		this.retryDelayMs = Math.min(MAX_RETRY_MS, this.retryDelayMs * 2);
		this.retryTimer = setTimeout(() => {
			this.retryTimer = null;
			this.open();
		}, delay);
	}

	send(msg: ClientMessage): boolean {
		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			this.ws.send(JSON.stringify(msg));
			return true;
		}
		return false;
	}

	close() {
		this.closedByUser = true;
		if (typeof window !== 'undefined') {
			window.removeEventListener('online', this.handleOnline);
			window.removeEventListener('offline', this.handleOffline);
		}
		if (this.retryTimer !== null) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
		if (this.ws) {
			try {
				this.ws.close(1000, 'Client disconnected');
			} catch {
				// Ignore close errors
			}
			this.ws = null;
		}
	}
}
