/**
 * @file StoreManager.js
 * @description Central database aggregator for Napster Music.
 *
 * Architecture Improvements
 * ─────────────────────────
 * - Cleaned up database handlers and repositories.
 * - Removed prefix proxy methods (slash-command optimized).
 * - All core data proxy methods preserved.
 */

import { Guild }   from '#store/schema/GuildSchema';
import { User }    from '#store/schema/UserSchema';
import { Premium } from '#store/schema/PremiumSchema';
import { Scores }  from '#store/schema/ScoresSchema';
import { logger }  from '#helpers/ConsoleLogger';

export class StoreManager {
	constructor() {
		this.#initDatabases();
	}

	#initDatabases() {
		try {
			this.guild   = new Guild();
			this.user    = new User();
			this.premium = new Premium();
			this.scores  = new Scores();
			logger.success('StoreManager', 'All databases initialized');
		} catch (error) {
			logger.error('StoreManager', 'Failed to initialize databases', error);
			throw error;
		}
	}

	closeAll() {
		try {
			this.guild.close();
			this.user.close();
			this.premium.close();
			this.scores.close();
			logger.info('StoreManager', 'All database connections closed');
		} catch (error) {
			logger.error('StoreManager', 'Error closing database connections', error);
		}
	}

	// ─── Score proxy ─────────────────────────────────────────────────────────

	/**
	 * Awards points to a user in a guild. Called from the trackStart event.
	 * @param {string} userId
	 * @param {string} guildId
	 * @param {number} [points]
	 */
	addUserScore(userId, guildId, points) {
		return this.scores.addScore(userId, guildId, points);
	}

	// ─── Guild proxies ───────────────────────────────────────────────────────

	isGuildBlacklisted(guildId)                  { return this.guild.isBlacklisted(guildId); }
	blacklistGuild(guildId, reason)               { return this.guild.blacklistGuild(guildId, reason); }
	unblacklistGuild(guildId)                     { return this.guild.unblacklistGuild(guildId); }

	// ─── User proxies ────────────────────────────────────────────────────────

	isUserBlacklisted(userId)                    { return this.user.isBlacklisted(userId); }
	blacklistUser(userId, reason)                 { return this.user.blacklistUser(userId, reason); }
	unblacklistUser(userId)                       { return this.user.unblacklistUser(userId); }
	getUserData(userId)                           { return this.user.ensureUser(userId); }

	// ─── Premium proxies ─────────────────────────────────────────────────────

	isUserPremium(userId)                        { return this.premium.isUserPremium(userId); }
	isGuildPremium(guildId)                      { return this.premium.isGuildPremium(guildId); }
	hasAnyPremium(userId, guildId)               { return this.premium.hasAnyPremium(userId, guildId); }

	grantUserPremium(userId, grantedBy, expiresAt = null, reason = 'Premium granted') {
		const res = this.premium.grantUserPremium(userId, grantedBy, expiresAt, reason);
		import('#helpers/RequestGuards').then(m => m.invalidatePremiumCache(userId)).catch(() => {});
		return res;
	}

	grantGuildPremium(guildId, grantedBy, expiresAt = null, reason = 'Premium granted') {
		const res = this.premium.grantGuildPremium(guildId, grantedBy, expiresAt, reason);
		import('#helpers/RequestGuards').then(m => m.invalidatePremiumCache(null, guildId)).catch(() => {});
		return res;
	}

	revokeUserPremium(userId) {
		const res = this.premium.revokeUserPremium(userId);
		import('#helpers/RequestGuards').then(m => m.invalidatePremiumCache(userId)).catch(() => {});
		return res;
	}

	revokeGuildPremium(guildId) {
		const res = this.premium.revokeGuildPremium(guildId);
		import('#helpers/RequestGuards').then(m => m.invalidatePremiumCache(null, guildId)).catch(() => {});
		return res;
	}
}

export const db = new StoreManager();
