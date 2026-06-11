/**
 * @file ThrottleManager.js
 * @description Pure in-memory cooldown tracking for Napster Music.
 *
 * Replaces the old SQLite-backed AntiAbuse class. Cooldowns are intentionally
 * session-scoped (reset on restart) which matches the original DROP TABLE
 * behaviour. The only thing persisted to the database is the permanent
 * blacklist flag, which is written via StoreManager when a user hits the
 * auto-blacklist threshold.
 *
 * Architecture
 * ─────────────
 *  ThrottleManager (this)
 *    ├─ #cooldowns  Map<"userId:cmd", lastUsedMs>
 *    ├─ #violations Map<userId, recentTimestamps[]>   — auto-blacklist detection
 *    └─ #notifThrottle Map<"userId:cmd", lastNotifiedMs>  — spam guard
 *
 * Usage in RequestGuards.js:
 *   const secondsLeft = cooldownManager.check(userId, command);
 *   if (secondsLeft) { ... }         // blocked
 *   cooldownManager.set(userId, command);  // stamp after successful run
 */

import { db }     from '#store/StoreManager';
import { logger } from '#helpers/ConsoleLogger';
import { sendBlacklistNotification } from '#helpers/ResponseHandler';

// ─── Constants ───────────────────────────────────────────────────────────────

/** Rolling window for violation detection (ms). */
const VIOLATION_WINDOW_MS = 20_000;

/** Number of violations within the window before auto-blacklist. */
const MAX_VIOLATIONS = 3;

/** Minimum gap between cooldown notification messages per user+command (ms). */
const NOTIFICATION_THROTTLE_MS = 5_000;

/** How often to sweep expired cooldown entries from memory (ms). */
const SWEEP_INTERVAL_MS = 5 * 60_000; // 5 minutes

// ─── ThrottleManager ─────────────────────────────────────────────────────────

export class ThrottleManager {
	/** @type {Map<string, number>} "userId:commandName" → last-used timestamp */
	#cooldowns = new Map();

	/** @type {Map<string, number[]>} userId → array of recent violation timestamps */
	#violations = new Map();

	/** @type {Map<string, number>} "userId:commandName" → last notification timestamp */
	#notifThrottle = new Map();

	constructor() {
		// Periodically evict stale entries to prevent unbounded memory growth.
		const timer = setInterval(() => this.#sweep(), SWEEP_INTERVAL_MS);
		timer.unref?.();
	}

	// ─── Public API ──────────────────────────────────────────────────────────

	/**
	 * Checks whether `userId` is still on cooldown for `command`.
	 *
	 * @param {string} userId
	 * @param {{ name: string, cooldown?: number }} command
	 * @param {boolean} [hasPremium=false]  Premium users get 50 % reduction.
	 * @returns {number|null}  Seconds remaining (as float), or `null` if clear.
	 */
	check(userId, command, hasPremium = false) {
		const key         = `${userId}:${command.name}`;
		const baseCd      = (command.cooldown ?? 3) * 1_000;
		const effectiveCd = hasPremium ? baseCd * 0.5 : baseCd;
		const lastUsed    = this.#cooldowns.get(key);

		if (!lastUsed) return null;

		const timeLeft = lastUsed + effectiveCd - Date.now();
		return timeLeft > 0 ? parseFloat((timeLeft / 1000).toFixed(1)) : null;
	}

	/**
	 * Stamps the cooldown for `userId` + `command`.
	 * Call this AFTER all guards pass.
	 *
	 * @param {string} userId
	 * @param {{ name: string }} command
	 */
	set(userId, command) {
		this.#cooldowns.set(`${userId}:${command.name}`, Date.now());
	}

	/**
	 * Records a cooldown violation for `userId` and auto-blacklists if the
	 * threshold is exceeded within the rolling window.
	 *
	 * @param {string} userId
	 * @param {import('discord.js').Interaction} interaction
	 */
	recordViolation(userId, interaction) {
		const now  = Date.now();
		const prev = (this.#violations.get(userId) ?? [])
			.filter(t => now - t < VIOLATION_WINDOW_MS);

		prev.push(now);
		this.#violations.set(userId, prev);

		if (prev.length >= MAX_VIOLATIONS) {
			this.#autoBlacklist(userId, interaction);
		}
	}

	/**
	 * Returns `true` if a cooldown notification should be shown to the user.
	 * Throttled to once every 5 s per user+command to prevent reply spam.
	 *
	 * @param {string} userId
	 * @param {string} commandName
	 * @returns {boolean}
	 */
	shouldNotify(userId, commandName) {
		const key  = `${userId}:${commandName}`;
		const last = this.#notifThrottle.get(key) ?? 0;
		if (Date.now() - last >= NOTIFICATION_THROTTLE_MS) {
			this.#notifThrottle.set(key, Date.now());
			return true;
		}
		return false;
	}

	/**
	 * Manually resets the cooldown for `userId` + `commandName`.
	 * Useful for developer `/reload` or admin override commands.
	 *
	 * @param {string} userId
	 * @param {string} commandName
	 */
	reset(userId, commandName) {
		this.#cooldowns.delete(`${userId}:${commandName}`);
		this.#notifThrottle.delete(`${userId}:${commandName}`);
	}

	// ─── Private helpers ─────────────────────────────────────────────────────

	#autoBlacklist(userId, interaction) {
		try {
			db.blacklistUser(userId, 'Automated: Excessive cooldown violations (anti-abuse)');
			sendBlacklistNotification(interaction).catch(() => {});
			logger.warn('ThrottleManager', `Auto-blacklisted user ${userId} for excessive violations`);
		} catch (error) {
			logger.error('ThrottleManager', `Failed to auto-blacklist user ${userId}`, error);
		}
	}

	/** Removes stale entries from the three internal maps. */
	#sweep() {
		const now = Date.now();

		// Cooldowns older than 10 minutes are irrelevant.
		for (const [key, ts] of this.#cooldowns) {
			if (now - ts > 10 * 60_000) this.#cooldowns.delete(key);
		}

		// Violation windows older than the VIOLATION_WINDOW_MS are expired.
		for (const [uid, ts] of this.#violations) {
			const fresh = ts.filter(t => now - t < VIOLATION_WINDOW_MS);
			if (fresh.length === 0) this.#violations.delete(uid);
			else this.#violations.set(uid, fresh);
		}

		// Notification throttle entries older than 1 minute can go.
		for (const [key, ts] of this.#notifThrottle) {
			if (now - ts > 60_000) this.#notifThrottle.delete(key);
		}
	}
}

export const cooldownManager = new ThrottleManager();
