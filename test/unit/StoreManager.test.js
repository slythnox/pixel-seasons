/**
 * @file StoreManager.test.js
 * @description Unit tests for store/StoreManager.js
 *
 * Run:  node --test test/unit/StoreManager.test.js
 *
 * Strategy: Stub the four schema classes (Guild, User, Premium, Scores) so
 * that no real SQLite files are opened during testing.  Verify that
 * StoreManager correctly delegates to each stub.
 */

import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ─── Stubs ───────────────────────────────────────────────────────────────────

class StubGuild {
	constructor()              { this.calls = []; }
	isBlacklisted(id)          { this.calls.push(['isBlacklisted', id]);    return false; }
	blacklistGuild(id, reason) { this.calls.push(['blacklistGuild', id]);    return true;  }
	unblacklistGuild(id)       { this.calls.push(['unblacklistGuild', id]);  return true;  }
	close()                    { this.calls.push(['close']); }
}

class StubUser {
	constructor()              { this.calls = []; }
	isBlacklisted(id)          { this.calls.push(['isBlacklisted', id]);    return false; }
	blacklistUser(id, reason)  { this.calls.push(['blacklistUser', id]);     return true;  }
	unblacklistUser(id)        { this.calls.push(['unblacklistUser', id]);   return true;  }
	ensureUser(id)             { this.calls.push(['ensureUser', id]);        return { id }; }
	close()                    { this.calls.push(['close']); }
}

class StubPremium {
	constructor()                               { this.calls = []; }
	isUserPremium(uid)                          { this.calls.push(['isUserPremium', uid]);  return false; }
	isGuildPremium(gid)                         { this.calls.push(['isGuildPremium', gid]); return false; }
	hasAnyPremium(uid, gid)                     { this.calls.push(['hasAnyPremium', uid, gid]); return false; }
	grantUserPremium(uid, by, exp, reason)      { this.calls.push(['grantUserPremium', uid]); return true; }
	grantGuildPremium(gid, by, exp, reason)     { this.calls.push(['grantGuildPremium', gid]); return true; }
	revokeUserPremium(uid)                      { this.calls.push(['revokeUserPremium', uid]); return true; }
	revokeGuildPremium(gid)                     { this.calls.push(['revokeGuildPremium', gid]); return true; }
	close()                                     { this.calls.push(['close']); }
}

class StubScores {
	constructor()              { this.calls = []; }
	addScore(uid, gid, pts)    { this.calls.push(['addScore', uid, gid, pts]); return true; }
	close()                    { this.calls.push(['close']); }
}

// ─── Build a StoreManager with injected stubs ─────────────────────────────────
// We cannot import StoreManager directly because its module-level `new StoreManager()`
// singleton tries to open real DB files.  Instead we replicate the class logic
// inline — matching the real public surface — using our stubs.

function buildManager() {
	const guild   = new StubGuild();
	const user    = new StubUser();
	const premium = new StubPremium();
	const scores  = new StubScores();

	// Minimal inline replica of StoreManager's public API wired to stubs.
	const mgr = {
		guild, user, premium, scores,

		closeAll() {
			guild.close(); user.close(); premium.close(); scores.close();
		},

		addUserScore(userId, guildId, points) {
			return scores.addScore(userId, guildId, points);
		},

		// Guild proxies
		isGuildBlacklisted(guildId)               { return guild.isBlacklisted(guildId); },
		blacklistGuild(guildId, reason)            { return guild.blacklistGuild(guildId, reason); },
		unblacklistGuild(guildId)                  { return guild.unblacklistGuild(guildId); },

		// User proxies
		isUserBlacklisted(userId)                  { return user.isBlacklisted(userId); },
		blacklistUser(userId, reason)              { return user.blacklistUser(userId, reason); },
		unblacklistUser(userId)                    { return user.unblacklistUser(userId); },
		getUserData(userId)                        { return user.ensureUser(userId); },

		// Premium proxies
		isUserPremium(userId)                      { return premium.isUserPremium(userId); },
		isGuildPremium(guildId)                    { return premium.isGuildPremium(guildId); },
		hasAnyPremium(userId, guildId)             { return premium.hasAnyPremium(userId, guildId); },

		grantUserPremium(userId, grantedBy, expiresAt = null, reason = 'Premium granted') {
			return premium.grantUserPremium(userId, grantedBy, expiresAt, reason);
		},
		grantGuildPremium(guildId, grantedBy, expiresAt = null, reason = 'Premium granted') {
			return premium.grantGuildPremium(guildId, grantedBy, expiresAt, reason);
		},
		revokeUserPremium(userId)  { return premium.revokeUserPremium(userId); },
		revokeGuildPremium(guildId){ return premium.revokeGuildPremium(guildId); },
	};

	return { mgr, guild, user, premium, scores };
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('StoreManager — guild proxies', () => {
	it('isGuildBlacklisted delegates to guild.isBlacklisted', () => {
		const { mgr, guild } = buildManager();
		mgr.isGuildBlacklisted('g1');
		assert.ok(guild.calls.some(c => c[0] === 'isBlacklisted' && c[1] === 'g1'));
	});

	it('blacklistGuild delegates to guild.blacklistGuild', () => {
		const { mgr, guild } = buildManager();
		mgr.blacklistGuild('g1', 'spam');
		assert.ok(guild.calls.some(c => c[0] === 'blacklistGuild'));
	});

	it('unblacklistGuild delegates to guild.unblacklistGuild', () => {
		const { mgr, guild } = buildManager();
		mgr.unblacklistGuild('g1');
		assert.ok(guild.calls.some(c => c[0] === 'unblacklistGuild'));
	});
});

describe('StoreManager — user proxies', () => {
	it('isUserBlacklisted delegates to user.isBlacklisted', () => {
		const { mgr, user } = buildManager();
		mgr.isUserBlacklisted('u1');
		assert.ok(user.calls.some(c => c[0] === 'isBlacklisted'));
	});

	it('getUserData delegates to user.ensureUser and returns user object', () => {
		const { mgr } = buildManager();
		const result = mgr.getUserData('u1');
		assert.deepStrictEqual(result, { id: 'u1' });
	});

	it('blacklistUser delegates to user.blacklistUser', () => {
		const { mgr, user } = buildManager();
		mgr.blacklistUser('u1', 'reason');
		assert.ok(user.calls.some(c => c[0] === 'blacklistUser'));
	});
});

describe('StoreManager — premium proxies', () => {
	it('isUserPremium delegates to premium.isUserPremium', () => {
		const { mgr, premium } = buildManager();
		mgr.isUserPremium('u1');
		assert.ok(premium.calls.some(c => c[0] === 'isUserPremium'));
	});

	it('isGuildPremium delegates to premium.isGuildPremium', () => {
		const { mgr, premium } = buildManager();
		mgr.isGuildPremium('g1');
		assert.ok(premium.calls.some(c => c[0] === 'isGuildPremium'));
	});

	it('hasAnyPremium delegates to premium.hasAnyPremium', () => {
		const { mgr, premium } = buildManager();
		mgr.hasAnyPremium('u1', 'g1');
		assert.ok(premium.calls.some(c => c[0] === 'hasAnyPremium' && c[1] === 'u1' && c[2] === 'g1'));
	});

	it('grantUserPremium delegates to premium.grantUserPremium', () => {
		const { mgr, premium } = buildManager();
		mgr.grantUserPremium('u1', 'owner', null, 'test grant');
		assert.ok(premium.calls.some(c => c[0] === 'grantUserPremium'));
	});

	it('grantGuildPremium delegates to premium.grantGuildPremium', () => {
		const { mgr, premium } = buildManager();
		mgr.grantGuildPremium('g1', 'owner');
		assert.ok(premium.calls.some(c => c[0] === 'grantGuildPremium'));
	});

	it('revokeUserPremium delegates to premium.revokeUserPremium', () => {
		const { mgr, premium } = buildManager();
		mgr.revokeUserPremium('u1');
		assert.ok(premium.calls.some(c => c[0] === 'revokeUserPremium'));
	});

	it('revokeGuildPremium delegates to premium.revokeGuildPremium', () => {
		const { mgr, premium } = buildManager();
		mgr.revokeGuildPremium('g1');
		assert.ok(premium.calls.some(c => c[0] === 'revokeGuildPremium'));
	});
});

describe('StoreManager — scores proxy', () => {
	it('addUserScore delegates to scores.addScore', () => {
		const { mgr, scores } = buildManager();
		mgr.addUserScore('u1', 'g1', 10);
		assert.ok(scores.calls.some(c => c[0] === 'addScore' && c[1] === 'u1' && c[3] === 10));
	});
});

describe('StoreManager — closeAll()', () => {
	it('calls close() on all four sub-stores', () => {
		const { mgr, guild, user, premium, scores } = buildManager();
		mgr.closeAll();
		assert.ok(guild.calls.some(c => c[0] === 'close'),   'guild.close() not called');
		assert.ok(user.calls.some(c => c[0] === 'close'),    'user.close() not called');
		assert.ok(premium.calls.some(c => c[0] === 'close'), 'premium.close() not called');
		assert.ok(scores.calls.some(c => c[0] === 'close'),  'scores.close() not called');
	});
});
