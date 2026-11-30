import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

function computeWasmBuildHash(): string {
	const hash = createHash('sha256');
	let hashedAny = false;
	for (const file of ['static/wasm/cgenius.js', 'static/wasm/cgenius.wasm']) {
		const fullPath = resolve(process.cwd(), file);
		if (existsSync(fullPath)) {
			hash.update(readFileSync(fullPath));
			hashedAny = true;
		}
	}
	return hashedAny ? hash.digest('hex').slice(0, 12) : Date.now().toString(36);
}

export default defineConfig({
	define: {
		__WASM_BUILD_HASH__: JSON.stringify(computeWasmBuildHash())
	},
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
			// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
			// See https://svelte.dev/docs/kit/adapters for more information about adapters.
			adapter: adapter(),
			serviceWorker: {
				register: false
			}
		})
	]
});
