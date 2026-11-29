export const reroute = ({ url }: { url: URL }): string | void => {
	const lower = url.pathname.toLowerCase();
	if (lower === '/practice' || lower === '/practice/') {
		return '/practice';
	}
	const raceMatch = url.pathname.match(/^\/race\/([^/]+)\/?$/i);
	if (raceMatch) {
		return `/race/${raceMatch[1].toUpperCase()}`;
	}
};
