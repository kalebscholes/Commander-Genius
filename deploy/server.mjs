import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const HOST = process.env.HOST ?? '0.0.0.0';
const PORT = Number(process.env.PORT ?? 8080);
const BACKEND_HOST = process.env.BACKEND_HOST ?? '127.0.0.1';
const BACKEND_PORT = Number(process.env.BACKEND_PORT ?? 1999);

const SERVER_ENTRY = path.resolve(ROOT_DIR, 'server/dist/index.js');
const WEB_HANDLER_URL = pathToFileURL(path.resolve(ROOT_DIR, 'web/build/handler.js')).href;

let shuttingDown = false;

// Ensure SSR PageServerLoad in SvelteKit can reach the internal backend
if (!process.env.RACE_SERVER_HTTP_URL) {
	process.env.RACE_SERVER_HTTP_URL = `http://${BACKEND_HOST}:${BACKEND_PORT}`;
}

// 1. Start the internal Ghost Race backend (WebSocket + API server)
const backend = spawn(process.execPath, [SERVER_ENTRY], {
	env: {
		...process.env,
		HOST: BACKEND_HOST,
		PORT: String(BACKEND_PORT)
	},
	stdio: 'inherit'
});

backend.on('exit', (code, signal) => {
	if (!shuttingDown) {
		console.error(
			`[main-proxy] Backend exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'null'})`
		);
		process.exit(code && code !== 0 ? code : 1);
	}
});

// 2. Load SvelteKit adapter-node handler
const { handler } = await import(WEB_HANDLER_URL);

function shouldProxyHttp(pathname) {
	return pathname === '/health' || pathname === '/api' || pathname.startsWith('/api/');
}

function proxyHttpRequest(req, res) {
	const proxyReq = http.request(
		{
			hostname: BACKEND_HOST,
			port: BACKEND_PORT,
			path: req.url,
			method: req.method,
			headers: {
				...req.headers,
				'x-forwarded-host': req.headers.host ?? ''
			}
		},
		(proxyRes) => {
			res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
			proxyRes.pipe(res);
		}
	);

	proxyReq.on('error', (err) => {
		console.error('[main-proxy] HTTP proxy error:', err.message);
		if (!res.headersSent) {
			res.writeHead(502, { 'Content-Type': 'application/json' });
			res.end(JSON.stringify({ error: 'BACKEND_UNAVAILABLE' }));
		} else {
			res.destroy();
		}
	});

	req.pipe(proxyReq);
}

// 3. Create unified main HTTP + WebSocket proxy server
const server = http.createServer((req, res) => {
	const pathname = (req.url ?? '/').split('?')[0];
	if (shouldProxyHttp(pathname)) {
		proxyHttpRequest(req, res);
		return;
	}
	handler(req, res);
});

server.on('upgrade', (req, clientSocket, head) => {
	const upstream = net.connect(BACKEND_PORT, BACKEND_HOST, () => {
		const lines = [`${req.method ?? 'GET'} ${req.url ?? '/'} HTTP/${req.httpVersion ?? '1.1'}`];
		for (let i = 0; i < req.rawHeaders.length; i += 2) {
			lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
		}
		lines.push('', '');
		upstream.write(lines.join('\r\n'));
		if (head && head.length > 0) {
			upstream.write(head);
		}
		clientSocket.pipe(upstream);
		upstream.pipe(clientSocket);
	});

	const teardown = () => {
		if (!clientSocket.destroyed) clientSocket.destroy();
		if (!upstream.destroyed) upstream.destroy();
	};

	upstream.on('error', (err) => {
		console.error('[main-proxy] WebSocket proxy error:', err.message);
		if (!clientSocket.destroyed) {
			clientSocket.write('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
		}
		teardown();
	});

	clientSocket.on('error', teardown);
	clientSocket.on('close', teardown);
	upstream.on('close', teardown);
});

function shutdown(signal) {
	if (shuttingDown) return;
	shuttingDown = true;
	console.log(`[main-proxy] Received ${signal}, shutting down...`);
	backend.kill(signal);
	server.close(() => {
		process.exit(0);
	});
	setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.listen(PORT, HOST, () => {
	console.log(
		`[main-proxy] Listening on http://${HOST}:${PORT} (proxying WS + /api/* + /health -> ${BACKEND_HOST}:${BACKEND_PORT})`
	);
});
