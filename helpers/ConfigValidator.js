/**
 * @file validateEnv.js
 * @description Startup environment variable validator for Napster Music.
 *
 * Checks for required config before the bot attempts to log in.
 * Prevents confusing runtime failures caused by missing .env entries.
 *
 * Usage (call at the very top of index.js, before any Discord.js imports):
 *   import { validateEnv } from '#helpers/ConfigValidator';
 *   validateEnv(); // throws and exits if anything critical is missing
 */

/**
 * Validates that all required environment variables are set.
 * Exits the process with a descriptive error if any are missing.
 */
export function validateEnv() {
	const errors = [];
	const warnings = [];

	// ── Critical: bot cannot start without these ──────────────────────────
	const required = [
		{ key: 'DISCORD_TOKEN', label: 'Discord bot token' },
		{ key: 'CLIENT_ID',     label: 'Discord application client ID' },
	];

	for (const { key, label } of required) {
		const val = process.env[key];
		if (!val || !val.trim()) {
			errors.push(`  ✗ ${key} (${label}) — missing or empty`);
		}
	}

	// ── Optional but needed for full feature set ──────────────────────────
	const optional = [
		{ key: 'OWNER_IDS',             label: 'Owner IDs — owner-only commands will not work' },
		{ key: 'LAVALINK_HOST',         label: 'Lavalink host — music will not work' },
		{ key: 'LAVALINK_PASSWORD',     label: 'Lavalink password — music will not work' },
		{ key: 'SPOTIFY_CLIENT_ID',     label: 'Spotify client ID — Spotify integration disabled' },
		{ key: 'SPOTIFY_CLIENT_SECRET', label: 'Spotify client secret — Spotify integration disabled' },
	];

	for (const { key, label } of optional) {
		const val = process.env[key];
		if (!val || !val.trim()) {
			warnings.push(`  ⚠  ${key} — ${label}`);
		}
	}

	// ── Report ─────────────────────────────────────────────────────────────
	if (warnings.length > 0) {
		console.warn('\n[Config] Optional environment variables not set:');
		for (const w of warnings) console.warn(w);
		console.warn('');
	}

	if (errors.length > 0) {
		console.error('\n[Config] ❌ FATAL: Required environment variables are missing:');
		for (const e of errors) console.error(e);
		console.error('\nCopy .env.example to .env and fill in the required values.\n');
		process.exit(1);
	}
}
