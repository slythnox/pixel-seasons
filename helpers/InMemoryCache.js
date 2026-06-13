/**
 * @file Cache.js
 * @description Generic in-memory TTL cache with automatic expiry sweeping.
 *
 * Used by RequestGuards (premium/blacklist/guild-settings) and SpotifyClient
 * to avoid hammering SQLite and external APIs on every command.
 *
 * @example
 * const premiumCache = new Cache(60_000); // 60-second TTL
 * premiumCache.set('userId:guildId', premiumObject);
 * const hit = premiumCache.get('userId:guildId'); // undefined after TTL expires
 *
 * @example Lazy-computation helper
 * const result = await premiumCache.getOrSet(
 *   `prem:${userId}`,
 *   () => db.hasAnyPremium(userId, guildId),
 * );
 */

export class InMemoryCache {
	/** @type {Map<string, { value: unknown, expiresAt: number }>} */
	#store = new Map();

	/** @type {number} Default TTL in milliseconds. */
	#defaultTtl;

	/** @type {ReturnType<typeof setInterval>|null} */
	#sweepTimer = null;

	/**
	 * @param {number} [defaultTtl=60_000]     - Default entry lifetime in ms.
	 * @param {number} [sweepInterval=30_000]  - How often to evict expired entries.
	 *                                           Set to 0 to disable automatic sweeping.
	 */
	constructor(defaultTtl = 60_000, sweepInterval = 30_000) {
		this.#defaultTtl = defaultTtl;

		if (sweepInterval > 0) {
			this.#sweepTimer = setInterval(() => this.sweep(), sweepInterval);
			// Allow process to exit even if this timer is still running.
			this.#sweepTimer.unref?.();
		}
	}

	// ─── Write ─────────────────────────────────────────────────────────────────

	/**
	 * Stores a value under `key`, expiring after `ttl` milliseconds.
	 *
	 * @param {string}  key
	 * @param {unknown} value
	 * @param {number}  [ttl] - Per-entry TTL override; defaults to constructor TTL.
	 * @returns {this}
	 */
	set(key, value, ttl = this.#defaultTtl) {
		this.#store.set(key, { value, expiresAt: Date.now() + ttl });
		return this;
	}

	// ─── Read ──────────────────────────────────────────────────────────────────

	/**
	 * Returns the cached value for `key`, or `undefined` if missing / expired.
	 *
	 * @param {string} key
	 * @returns {unknown|undefined}
	 */
	get(key) {
		const entry = this.#store.get(key);
		if (!entry) return undefined;

		if (Date.now() > entry.expiresAt) {
			this.#store.delete(key);
			return undefined;
		}

		return entry.value;
	}

	/**
	 * Returns `true` if `key` exists in the cache and has not expired.
	 *
	 * @param {string} key
	 * @returns {boolean}
	 */
	has(key) {
		return this.get(key) !== undefined;
	}

	// ─── Lazy-compute helper ───────────────────────────────────────────────────

	/**
	 * Returns the cached value for `key`.  If no valid entry exists, calls `fn`
	 * to produce the value, caches it (skipping `null` / `undefined`), and
	 * returns it.
	 *
	 * This is the primary read path for guards and managers — it combines a
	 * cache lookup and a DB (or API) call into a single awaitable expression.
	 *
	 * @template T
	 * @param {string}      key
	 * @param {() => Promise<T>|T} fn  - Produces the value on cache miss.
	 * @param {number}      [ttl]      - Per-entry TTL override.
	 * @returns {Promise<T|undefined>}
	 */
	async getOrSet(key, fn, ttl = this.#defaultTtl) {
		const cached = this.get(key);
		if (cached !== undefined) return cached;

		const value = await fn();

		// Cache `false` (no premium), but not null/undefined (failed lookup).
		if (value !== null && value !== undefined) {
			this.set(key, value, ttl);
		}

		return value;
	}

	// ─── Delete ────────────────────────────────────────────────────────────────

	/**
	 * Removes a specific entry immediately.
	 *
	 * @param {string} key
	 * @returns {boolean} `true` if the entry existed.
	 */
	delete(key) {
		return this.#store.delete(key);
	}

	/**
	 * Removes all entries whose keys begin with `prefix`.
	 * Useful for invalidating all cached data for a single user or guild.
	 *
	 * @param {string} prefix
	 * @returns {number} Number of entries removed.
	 */
	deleteByPrefix(prefix) {
		let count = 0;
		for (const key of this.#store.keys()) {
			if (key.startsWith(prefix)) {
				this.#store.delete(key);
				count++;
			}
		}
		return count;
	}

	/**
	 * Removes all entries whose keys end with `suffix`.
	 * Useful for invalidating all cached data for a guild (key format: `userId:guildId`).
	 *
	 * @param {string} suffix
	 * @returns {number} Number of entries removed.
	 */
	deleteBySuffix(suffix) {
		let count = 0;
		for (const key of this.#store.keys()) {
			if (key.endsWith(suffix)) {
				this.#store.delete(key);
				count++;
			}
		}
		return count;
	}

	/**
	 * Removes all entries matching a custom predicate function.
	 *
	 * @param {(key: string, value: unknown) => boolean} predicate
	 * @returns {number} Number of entries removed.
	 */
	deleteByPredicate(predicate) {
		let count = 0;
		for (const [key, entry] of this.#store) {
			if (predicate(key, entry.value)) {
				this.#store.delete(key);
				count++;
			}
		}
		return count;
	}

	/** Removes all entries from the cache. */
	clear() {
		this.#store.clear();
		return this;
	}

	// ─── Maintenance ───────────────────────────────────────────────────────────

	/**
	 * Evicts all entries that have passed their TTL.
	 * Called automatically by the sweep timer; can also be invoked manually.
	 *
	 * @returns {number} Number of entries removed.
	 */
	sweep() {
		const now = Date.now();
		let removed = 0;
		for (const [key, entry] of this.#store) {
			if (now > entry.expiresAt) {
				this.#store.delete(key);
				removed++;
			}
		}
		return removed;
	}

	/**
	 * Stops the internal sweep timer and clears all entries.
	 * Call when the cache is no longer needed to prevent memory leaks.
	 */
	destroy() {
		if (this.#sweepTimer) {
			clearInterval(this.#sweepTimer);
			this.#sweepTimer = null;
		}
		this.#store.clear();
	}

	/** @returns {number} Current number of stored entries (including expired ones not yet swept). */
	get size() {
		return this.#store.size;
	}
}

export { InMemoryCache as Cache };
