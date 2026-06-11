import ms from 'ms';
import { logger } from '#helpers/ConsoleLogger';

export function formatDuration(milliseconds) {
	if (!milliseconds || isNaN(milliseconds) || milliseconds < 0)
		return '00:00';

	const totalSeconds = Math.floor(milliseconds / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;

	if (hours > 0) {
		return `${hours.toString().padStart(2, '0')}:${minutes
			.toString()
			.padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
	}

	return `${minutes.toString().padStart(2, '0')}:${seconds
		.toString()
		.padStart(2, '0')}`;
}

export function createProgressBar(current, total, size = 15) {
	if (!current || !total || isNaN(current) || isNaN(total)) {
		return '▬'.repeat(size);
	}

	const percentage = Math.min(Math.max(current / total, 0), 1);
	const progress = Math.round(size * percentage);
	const emptyProgress = size - progress;

	const progressText = '▬'.repeat(progress);
	const emptyProgressText = '▬'.repeat(emptyProgress);
	const percentageText = Math.round(percentage * 100);

	return `${progressText}🔘${emptyProgressText} (${percentageText}%)`;
}

export function parseTimeString(time) {
	if (!time) return 0;

	try {
		return ms(time);
	} catch (error) {
		logger.error(`Error parsing time string:, ${error}`);
		return 0;
	}
}

export function formatNumber(number) {
	return number.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ', ');
}

export function truncate(string = '', length = 100) {
	if (!string) return '';

	if (string.length <= length) return string;

	return string.substring(0, length - 3) + '...';
}

export function formatList(array) {
	if (!array || !array.length) return '';

	if (array.length === 1) return array[0];

	if (array.length === 2) return `${array[0]} and ${array[1]}`;

	return array.slice(0, -1).join(', ') + ', and ' + array.slice(-1);
}

export function toTitleCase(string) {
	if (!string) return '';

	return string
		.toLowerCase()
		.split(' ')
		.map(word => word.charAt(0).toUpperCase() + word.slice(1))
		.join(' ');
}

// ─── Track / player utilities (moved from PlaybackController) ─────────────────────
// Previously defined as instance methods on PlaybackController, making them
// unreachable by any module that doesn't hold a PlaybackController instance.
// Now they are proper standalone exports usable anywhere.

/**
 * Formats a track duration in milliseconds as HH:MM:SS or MM:SS.
 * Returns "Live" for streams (ms = 0 or negative).
 *
 * Differs from `formatDuration` in that it handles the live-stream edge case
 * and omits leading-zero padding on the hours segment.
 *
 * @param {number} milliseconds
 * @returns {string}
 */
export function formatTrackDuration(milliseconds) {
	if (!milliseconds || milliseconds < 0) return 'Live';

	const seconds = Math.floor((milliseconds / 1000) % 60)
		.toString()
		.padStart(2, '0');
	const minutes = Math.floor((milliseconds / 60_000) % 60)
		.toString()
		.padStart(2, '0');
	const hours = Math.floor(milliseconds / 3_600_000);

	return hours > 0 ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
}

/**
 * Converts a Discord requester object (or any object with an `id` field) into
 * a user mention string.
 *
 * @param {{ id: string }|unknown} requester
 * @returns {string} `<@userId>` or `'Unknown'`.
 */
export function getRequesterMention(requester) {
	if (requester && typeof requester === 'object' && 'id' in requester) {
		return `<@${requester.id}>`;
	}
	return 'Unknown';
}

/**
 * Returns `true` when the track's source is YouTube (by URI or source name).
 *
 * @param {{ info: { uri?: string, sourceName?: string } }} track
 * @returns {boolean}
 */
export function isYouTubeTrack(track) {
	const uri        = track.info.uri?.toLowerCase()        ?? '';
	const sourceName = track.info.sourceName?.toLowerCase() ?? '';

	return (
		uri.includes('youtube.com') ||
		uri.includes('youtu.be')    ||
		sourceName.includes('youtube') ||
		sourceName.includes('yt')
	);
}

/**
 * Selects the best available artwork URL from a Last.fm-style image array.
 * Falls back to `fallbackUrl` (or empty string) when no image is usable.
 *
 * @param {Array<{ size: string, '#text': string }>|null} images
 * @param {string} [fallbackUrl]
 * @returns {string}
 */
export function getBestImage(images, fallbackUrl = '') {
	if (!images || !Array.isArray(images)) return fallbackUrl;

	const preferredSizes = ['extralarge', 'large', 'medium', 'small'];

	for (const size of preferredSizes) {
		const image = images.find(img => img.size === size && img['#text']);
		if (image) return image['#text'];
	}

	return images.find(img => img['#text'])?.['#text'] ?? fallbackUrl;
}

/**
 * Parses a human-written time string into milliseconds.
 *
 * Accepted formats:
 *  - Colon-separated: `"1:30"` → 90 000 ms, `"1:30:00"` → 5 400 000 ms
 *  - Natural language: `"1h30m"`, `"90 seconds"`, `"2 hours 15 minutes"`
 *  - Plain integer: `"90"` → 90 000 ms (treated as seconds)
 *
 * Returns `null` when the string cannot be parsed.
 *
 * @param {string} timeString
 * @returns {number|null} Milliseconds, or `null` on parse failure.
 */
export function parseTimeToMs(timeString) {
	if (!timeString) return null;

	try {
		// Colon-separated: MM:SS or HH:MM:SS
		if (timeString.includes(':')) {
			const parts = timeString.split(':').map(p => parseInt(p, 10));
			if (parts.some(Number.isNaN)) return null;

			if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1_000;
			if (parts.length === 3) return (parts[0] * 3_600 + parts[1] * 60 + parts[2]) * 1_000;
			return null;
		}

		// Natural-language units (e.g. "1h30m", "90 seconds")
		const unitPattern = /(\d+)\s*(h|hr|hour|hours|m|min|minute|minutes|s|sec|second|seconds)/gi;
		let totalMs  = 0;
		let hasMatch = false;
		let match;

		while ((match = unitPattern.exec(timeString)) !== null) {
			hasMatch = true;
			const value = parseInt(match[1], 10);
			const unit  = match[2][0].toLowerCase();

			if (unit === 'h') totalMs += value * 3_600_000;
			else if (unit === 'm') totalMs += value * 60_000;
			else if (unit === 's') totalMs += value * 1_000;
		}

		if (hasMatch) return totalMs;

		// Bare integer → treat as seconds
		const bare = parseInt(timeString, 10);
		return Number.isNaN(bare) ? null : bare * 1_000;
	} catch (error) {
		logger.error('formatters', `parseTimeToMs: failed to parse "${timeString}"`, error);
		return null;
	}
}

/**
 * Solid block-style progress bar (uses █ / ░).
 * Distinct from `createProgressBar` which uses the ▬🔘 Discord emoji style.
 * Use this for compact text-only contexts.
 *
 * @param {number} current  - Current position.
 * @param {number} total    - Total duration / max value.
 * @param {number} [length=15] - Number of characters in the bar.
 * @returns {string}
 */
export function createSolidProgressBar(current, total, length = 15) {
	if (!total || total <= 0) return '░'.repeat(length);
	const ratio       = Math.max(0, Math.min(1, current / total));
	const filledCount = Math.round(ratio * length);
	return '█'.repeat(filledCount) + '░'.repeat(length - filledCount);
}
