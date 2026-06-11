/**
 * @file PremiumExpiryJob.js
 * @description Background sweep that revokes expired premium subscriptions.
 *
 * WHY THIS EXISTS
 * ───────────────
 * The old architecture called db.isGuildPremium() and db.isUserPremium() on
 * every single Discord message just to clean up expired perks in real-time.
 * At 5,000+ guilds that meant hundreds of synchronous SQLite reads per second.
 *
 * This service replaces that with a periodic sweep that runs every 30 minutes,
 * completely off the hot message path.
 *
 * @param {import('#store/StoreManager').StoreManager} db
 * @param {import('#helpers/ConsoleLogger').Logger} logger
 */

const SWEEP_INTERVAL_MS = 30 * 60_000; // 30 minutes

/**
 * Starts the background premium-expiry sweep.
 * Call once from the `clientReady` event.
 *
 * @param {object} db  - StoreManager singleton
 * @param {object} log - Logger singleton
 * @returns {ReturnType<typeof setInterval>} Timer handle (unref'd).
 */
export function startPremiumExpiryService(db, log) {
	// Run immediately on startup to catch anything that expired during downtime.
	runSweep(db, log);

	const timer = setInterval(() => runSweep(db, log), SWEEP_INTERVAL_MS);
	// Don't block process exit when the bot shuts down cleanly.
	timer.unref?.();

	log.info('PremiumExpiry', `Premium expiry sweep started (every ${SWEEP_INTERVAL_MS / 60_000} min)`);
	return timer;
}

/**
 * Performs a single sweep: marks all expired premium records as inactive.
 *
 * @param {object} db
 * @param {object} log
 */
async function runSweep(db, log) {
	try {
		// Use the non-blocking async variant so this interval callback
		// never stalls the Node.js event loop.
		const result = await db.premium.cleanupExpiredAsync();
		if (result.total > 0) {
			log.info(
				'PremiumExpiry',
				`Sweep complete — revoked ${result.usersRevoked} user(s) and ${result.guildsRevoked} guild(s).`,
			);
		} else {
			log.debug('PremiumExpiry', 'Sweep complete — no expired subscriptions found.');
		}
	} catch (error) {
		log.error('PremiumExpiry', 'Sweep failed', error);
	}
}

