export function truncate(str, max) {
	if (!str) return 'Unknown';
	return str.length > max ? `${str.slice(0, max - 3)}...` : str;
}

export function isUrl(string) {
	try {
		new URL(string);
		return true;
	} catch {
		return false;
	}
}

export function normalizeSource(source) {
	const map = {
		yt: 'ytsearch',
		youtube: 'ytsearch',
		sp: 'spsearch',
		spotify: 'spsearch',
		am: 'amsearch',
		apple: 'amsearch',
		sc: 'scsearch',
		soundcloud: 'scsearch',
		dz: 'dzsearch',
		deezer: 'dzsearch',
		js: 'jssearch',
		jiosaavn: 'jssearch',
		saavn: 'jssearch',
	};

	return map[source?.toLowerCase()] || 'ytsearch';
}
