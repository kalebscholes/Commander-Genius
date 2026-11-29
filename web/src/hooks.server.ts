import type { Handle } from '@sveltejs/kit/hooks';

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	const lowerPath = event.url.pathname.toLowerCase();

	if (lowerPath === '/race' || lowerPath.startsWith('/race/')) {
		response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
	}

	return response;
};
