import { self } from '$app/service-worker';
import { assets, immutable, prerendered } from '$app/manifest';
import { version } from '$app/env';

const CACHE_NAME = `keen-race-${version}`;
const FONTS_CACHE_NAME = 'keen-race-fonts-v1';

// Exclude social share banners from mandatory precache so offline install stays lean
const PRECACHE_EXCLUDED = new Set(['/og-ep1.png', '/og-ep2.png', '/og-ep3.png', '/robots.txt']);

function toAbsolutePath(path: string): string {
	const trimmed = path.replace(/^\/+/, '');
	return trimmed.length === 0 ? '/' : `/${trimmed}`;
}

const IMMUTABLE_PATHS = immutable.map((entry) => toAbsolutePath(entry.path));
const ASSET_PATHS = assets
	.map((entry) => toAbsolutePath(entry.path))
	.filter((path) => !PRECACHE_EXCLUDED.has(path));
const PRERENDERED_PATHS = prerendered.map((entry) => toAbsolutePath(entry.path));

const PRECACHE_URLS = Array.from(
	new Set([...IMMUTABLE_PATHS, ...ASSET_PATHS, ...PRERENDERED_PATHS])
);
const PRECACHE_PATH_SET = new Set<string>(PRECACHE_URLS);
const OFFLINE_CAPABLE_NAV_PATHS = new Set<string>(['/', '/practice', '/offline']);

function normalizePathname(pathname: string): string {
	if (pathname.length > 1 && pathname.endsWith('/')) {
		return pathname.slice(0, -1);
	}
	return pathname;
}

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE_NAME);
			// Precache all immutable chunks, static assets (WASM, keen1.zip, icons, manifest), and prerendered routes
			await Promise.all(
				PRECACHE_URLS.map(async (url) => {
					try {
						await cache.add(url);
					} catch {
						// Ignore individual non-critical precache misses (e.g. during dev)
					}
				})
			);
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys
					.filter((key) => key.startsWith('keen-race-') && key !== CACHE_NAME && key !== FONTS_CACHE_NAME)
					.map((key) => caches.delete(key))
			);
			await self.clients.claim();
		})()
	);
});

self.addEventListener('message', (event) => {
	const data = event.data as { type?: string } | null;
	if (data?.type === 'SKIP_WAITING') {
		void self.skipWaiting();
	}
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

	// 1. Runtime cache for Google Fonts so installed PWAs retain retro VGA/DOS typography offline
	if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(FONTS_CACHE_NAME);
				const cached = await cache.match(request);
				const fetchPromise = fetch(request)
					.then((response) => {
						if (response.ok) {
							void cache.put(request, response.clone());
						}
						return response;
					})
					.catch(() => null);

				if (cached) {
					return cached;
				}
				const networkResponse = await fetchPromise;
				return networkResponse ?? new Response('', { status: 504, statusText: 'Offline' });
			})()
		);
		return;
	}

	// Only handle same-origin requests below
	if (url.origin !== self.location.origin) return;

	const pathname = normalizePathname(url.pathname);

	// 2. Live server APIs and health probes MUST always require network
	if (pathname === '/health' || pathname === '/api' || pathname.startsWith('/api/')) {
		return;
	}

	// 3. HTML Page Navigations (Network-first with offline-aware fallback)
	if (request.mode === 'navigate') {
		event.respondWith(
			(async () => {
				const cache = await caches.open(CACHE_NAME);
				try {
					const networkResponse = await fetch(request);
					// Refresh cached copy of offline-capable shells when online
					if (networkResponse.ok && OFFLINE_CAPABLE_NAV_PATHS.has(pathname)) {
						void cache.put(pathname, networkResponse.clone());
					}
					return networkResponse;
				} catch {
					// Offline: serve cached HTML for offline-capable routes (/ and /practice)
					if (OFFLINE_CAPABLE_NAV_PATHS.has(pathname)) {
						const cachedPage =
							(await cache.match(pathname)) ??
							(await cache.match(request, { ignoreSearch: true }));
						if (cachedPage) return cachedPage;
					}

					// Online-only routes (/race/*, etc.) fall back to the cached DOS /offline page
					const offlinePage = await cache.match('/offline');
					if (offlinePage) return offlinePage;

					const homeFallback = await cache.match('/');
					if (homeFallback) return homeFallback;

					return new Response(
						'<h1>Offline</h1><p>Online play requires an internet connection. Open Solo Practice to play offline.</p>',
						{
							status: 503,
							headers: { 'Content-Type': 'text/html; charset=utf-8' }
						}
					);
				}
			})()
		);
		return;
	}

	// 4. WASM engine artifacts (/wasm/cgenius.js and /wasm/cgenius.wasm):
	// Always prefer exact ?v=<hash> match (or network when online) so a newly deployed HTML/JS bundle
	// never runs against a stale cached WASM binary while an older service worker is still active.
	if (pathname.startsWith('/wasm/')) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(CACHE_NAME);
				// Exact URL match (includes ?v=<build-hash>) is always safe to serve from cache
				if (url.search) {
					const exactCached = await cache.match(request);
					if (exactCached) {
						return exactCached;
					}
				}
				try {
					const networkResponse = await fetch(request);
					if (networkResponse.ok) {
						void cache.put(request, networkResponse.clone());
						void cache.put(pathname, networkResponse.clone());
					}
					return networkResponse;
				} catch {
					// Offline fallback: serve precached WASM by pathname
					const cached =
						(await cache.match(request)) ??
						(await cache.match(pathname)) ??
						(await cache.match(request, { ignoreSearch: true }));
					if (cached) return cached;
					return new Response('', { status: 503, statusText: 'Offline' });
				}
			})()
		);
		return;
	}

	// 5. Precached static & build assets (Cache-first for immutable chunks & static files)
	if (PRECACHE_PATH_SET.has(pathname)) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(CACHE_NAME);
				const cached = url.search
					? await cache.match(request)
					: ((await cache.match(pathname)) ?? (await cache.match(request, { ignoreSearch: true })));
				if (cached) {
					return cached;
				}
				try {
					const networkResponse = await fetch(request);
					if (networkResponse.ok) {
						void cache.put(url.search ? request : pathname, networkResponse.clone());
					}
					return networkResponse;
				} catch {
					const fallback =
						(await cache.match(pathname)) ?? (await cache.match(request, { ignoreSearch: true }));
					if (fallback) return fallback;
					return new Response('', { status: 503, statusText: 'Offline' });
				}
			})()
		);
		return;
	}

	// 5. Other same-origin GET assets (SvelteKit data/chunks): Network-first with cache fallback
	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE_NAME);
			try {
				const networkResponse = await fetch(request);
				if (networkResponse.ok && networkResponse.type === 'basic') {
					void cache.put(request, networkResponse.clone());
				}
				return networkResponse;
			} catch {
				const cached = await cache.match(request);
				if (cached) return cached;
				return new Response('', { status: 503, statusText: 'Offline' });
			}
		})()
	);
});
