export function buildApiBaseUrl(): string {
	const wsBase =
		typeof window !== 'undefined' ? (import.meta.env.VITE_WS_URL as string | undefined) : undefined;
	if (wsBase && wsBase.trim().length > 0) {
		const trimmed = wsBase.trim().replace(/\/+$/, '');
		if (trimmed.startsWith('wss://')) return `https://${trimmed.slice(6)}`;
		if (trimmed.startsWith('ws://')) return `http://${trimmed.slice(5)}`;
		if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) return trimmed;
		const proto = typeof window !== 'undefined' ? window.location.protocol : 'http:';
		return `${proto}//${trimmed}`;
	}
	if (typeof window !== 'undefined') {
		if (!import.meta.env.DEV || window.location.protocol === 'https:') {
			return '';
		}
		return `${window.location.protocol}//${window.location.hostname}:1999`;
	}
	return 'http://localhost:1999';
}
