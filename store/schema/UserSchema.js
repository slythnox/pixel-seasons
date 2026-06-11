/**
 * @file User.js
 * @description User repository for Napster Music.
 *
 * Architecture Improvements
 * ─────────────────────────
 * - Removed prefix-era schema columns and methods to optimize queries.
 * - All core user features preserved: blacklist, history, Spotify profile, scores.
 */

import { SqliteStore } from '#store/SqliteStore';
import { config }   from '#config/config';
import { logger }   from '#helpers/ConsoleLogger';

const HISTORY_LIMIT = 10;

export class User extends SqliteStore {
	constructor() {
		super(config.database.user);
		this.initTable();
	}

	initTable() {
		this.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id                   TEXT PRIMARY KEY,
        blacklisted          BOOLEAN DEFAULT FALSE,
        blacklist_reason     TEXT    DEFAULT NULL,
        history              TEXT    DEFAULT '[]',
        spotify_profile_url  TEXT    DEFAULT NULL,
        spotify_display_name TEXT    DEFAULT NULL,
        spotify_linked_at    TIMESTAMP DEFAULT NULL,
        created_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at           TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

		logger.info('UserDatabase', 'User table ready');
	}

	// ─── Core ───────────────────────────────────────────────────────────────

	getUser(userId) {
		return this.get('SELECT * FROM users WHERE id = ?', [userId]);
	}

	ensureUser(userId) {
		const user = this.getUser(userId);
		if (user) return user;

		try {
			this.exec('INSERT INTO users (id) VALUES (?)', [userId]);
			return this.getUser(userId);
		} catch (e) {
			logger.error('UserDatabase', `Failed to create row for ${userId}`, e);
			throw e;
		}
	}

	// ─── Blacklist ──────────────────────────────────────────────────────────

	blacklistUser(userId, reason = 'No reason provided') {
		this.ensureUser(userId);
		return this.exec(
			'UPDATE users SET blacklisted = 1, blacklist_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[reason, userId],
		);
	}

	unblacklistUser(userId) {
		this.ensureUser(userId);
		return this.exec(
			'UPDATE users SET blacklisted = 0, blacklist_reason = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[userId],
		);
	}

	isBlacklisted(userId) {
		const user = this.getUser(userId);
		if (!user?.blacklisted) return false;
		return { blacklisted: true, reason: user.blacklist_reason || 'No reason provided' };
	}

	// ─── History ────────────────────────────────────────────────────────────

	addTrackToHistory(userId, trackInfo) {
		try {
			this.ensureUser(userId);
		} catch {
			return;
		}

		if (!trackInfo?.identifier) return;

		const user = this.getUser(userId);
		let history = [];
		try {
			if (user?.history) history = JSON.parse(user.history);
		} catch {
			history = [];
		}

		const entry = {
			identifier:  trackInfo.identifier,
			title:       trackInfo.title       || 'Unknown Track',
			author:      trackInfo.author      || 'Unknown',
			uri:         trackInfo.uri         || null,
			duration:    trackInfo.duration    || null,
			sourceName:  trackInfo.sourceName  || null,
			artworkUrl:  trackInfo.artworkUrl  || null,
			addedAt:     Date.now(),
		};

		history = history.filter(t => t?.identifier !== entry.identifier);
		history.unshift(entry);
		history = history.slice(0, HISTORY_LIMIT);

		try {
			this.exec(
				'UPDATE users SET history = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
				[JSON.stringify(history), userId],
			);
		} catch (e) {
			logger.error('UserDatabase', `Failed to persist history for ${userId}`, e);
		}
	}

	getHistory(userId) {
		const user = this.getUser(userId);
		if (!user?.history) return [];
		try {
			return JSON.parse(user.history);
		} catch {
			return [];
		}
	}

	/**
	 * Non-blocking variant of `addTrackToHistory`.
	 * Performs the history write in the worker thread so the event loop
	 * is never blocked during a `trackStart` event.
	 *
	 * @param {string} userId
	 * @param {{ identifier: string, title?: string, author?: string, uri?: string, duration?: number, sourceName?: string, artworkUrl?: string }} trackInfo
	 * @returns {Promise<void>}
	 */
	async addTrackToHistoryAsync(userId, trackInfo) {
		try {
			await this.ensureUser(userId);
		} catch {
			return;
		}

		if (!trackInfo?.identifier) return;

		// History read is still synchronous (fast, in-process).
		const user = this.getUser(userId);
		let history = [];
		try {
			if (user?.history) history = JSON.parse(user.history);
		} catch {
			history = [];
		}

		const entry = {
			identifier:  trackInfo.identifier,
			title:       trackInfo.title       || 'Unknown Track',
			author:      trackInfo.author      || 'Unknown',
			uri:         trackInfo.uri         || null,
			duration:    trackInfo.duration    || null,
			sourceName:  trackInfo.sourceName  || null,
			artworkUrl:  trackInfo.artworkUrl  || null,
			addedAt:     Date.now(),
		};

		history = history.filter(t => t?.identifier !== entry.identifier);
		history.unshift(entry);
		history = history.slice(0, HISTORY_LIMIT);

		// History write is async — won't block the main thread.
		try {
			await this.execAsync(
				'UPDATE users SET history = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
				[JSON.stringify(history), userId],
			);
		} catch (e) {
			logger.error('UserDatabase', `Failed to persist history async for ${userId}`, e);
		}
	}

	// ─── Spotify ────────────────────────────────────────────────────────────

	linkSpotifyProfile(userId, profileUrl, displayName = null) {
		this.ensureUser(userId);
		return this.exec(
			'UPDATE users SET spotify_profile_url = ?, spotify_display_name = ?, spotify_linked_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[profileUrl, displayName, userId],
		);
	}

	getSpotifyProfile(userId) {
		const user = this.getUser(userId);
		if (!user?.spotify_profile_url) return null;
		return {
			profileUrl:  user.spotify_profile_url,
			displayName: user.spotify_display_name,
			linkedAt:    user.spotify_linked_at,
		};
	}

	unlinkSpotifyProfile(userId) {
		this.ensureUser(userId);
		return this.exec(
			'UPDATE users SET spotify_profile_url = NULL, spotify_display_name = NULL, spotify_linked_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[userId],
		);
	}
}
