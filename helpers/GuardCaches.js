import { Cache } from '#helpers/InMemoryCache';

/** Premium status cache: "userId:guildId" -> premium object | false. */
export const premiumCache = new Cache(60_000);

/** Blacklist cache: "user:userId" | "guild:guildId" -> boolean. */
export const blacklistCache = new Cache(120_000);

/**
 * Call immediately after granting or revoking premium so the cache does not
 * serve stale data for up to 60 seconds.
 *
 * @param {string|null} userId
 * @param {string|null} [guildId]
 */
export function invalidatePremiumCache(userId, guildId) {
	if (userId) premiumCache.deleteByPrefix(`${userId}:`);
	if (guildId) premiumCache.deleteBySuffix(`:${guildId}`);
}

/**
 * @param {'user'|'guild'} type
 * @param {string} id
 */
export function invalidateBlacklistCache(type, id) {
	blacklistCache.delete(`${type}:${id}`);
}
