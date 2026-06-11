/**
 * @file Scores.js
 * @description SQLite repository for the Napster Music user scoring system.
 *
 * Schema
 * ------
 * Table: `scores`
 *   user_id        TEXT  — Discord user snowflake
 *   guild_id       TEXT  — Discord guild snowflake
 *   score          INTEGER — accumulated points (10 pts per track played)
 *   tracks_played  INTEGER — total number of tracks started
 *   last_played_at INTEGER — Unix ms timestamp of the last track
 *   created_at     TIMESTAMP
 *   updated_at     TIMESTAMP
 *   PRIMARY KEY (user_id, guild_id)
 *
 * Point system
 * ------------
 * Every track start = +10 points (easy to tune later without DB migration).
 *
 * Public API
 * ----------
 *  addScore(userId, guildId, points?)    — add points + increment tracks_played
 *  getUserScore(userId, guildId)         — row for one user in one guild
 *  getUserGlobalScore(userId)            — SUM across all guilds
 *  getGuildLeaderboard(guildId, limit?)  — top N rows for a guild
 *  getGlobalLeaderboard(limit?)          — top N users summed across guilds
 *  getUserGuildRank(userId, guildId)     — 1-based position in guild
 *  getUserGlobalRank(userId)             — 1-based global position
 */

import { SqliteStore } from '#store/SqliteStore';
import { config }   from '#config/config';
import { logger }   from '#helpers/ConsoleLogger';

/** Default points awarded per track start. */
const POINTS_PER_TRACK = 10;

export class Scores extends SqliteStore {
	constructor() {
		super(config.database.scores);
		this.initTable();
	}

	// ─── Schema ───────────────────────────────────────────────────────────────

	initTable() {
		this.exec(`
			CREATE TABLE IF NOT EXISTS scores (
				user_id        TEXT    NOT NULL,
				guild_id       TEXT    NOT NULL,
				score          INTEGER NOT NULL DEFAULT 0,
				tracks_played  INTEGER NOT NULL DEFAULT 0,
				last_played_at INTEGER DEFAULT NULL,
				created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
				updated_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
				PRIMARY KEY (user_id, guild_id)
			)
		`);

		// Index speeds up guild-scoped ORDER BY score DESC queries (leaderboard).
		this.exec(`
			CREATE INDEX IF NOT EXISTS idx_scores_guild_score
			ON scores (guild_id, score DESC)
		`);

		// Index speeds up global SUM + ORDER BY user_id GROUP.
		this.exec(`
			CREATE INDEX IF NOT EXISTS idx_scores_user
			ON scores (user_id)
		`);

		logger.info('ScoresDatabase', 'Scores table and indexes initialized');
	}

	// ─── Internal helpers ─────────────────────────────────────────────────────

	/**
	 * Upserts a zeroed row for `userId`+`guildId` if one does not exist.
	 * All write methods call this first so callers never have to.
	 *
	 * @param {string} userId
	 * @param {string} guildId
	 */
	_ensureEntry(userId, guildId) {
		this.exec(
			`INSERT OR IGNORE INTO scores (user_id, guild_id, score, tracks_played)
			 VALUES (?, ?, 0, 0)`,
			[userId, guildId],
		);
	}

	// ─── Writes ───────────────────────────────────────────────────────────────

	/**
	 * Awards `points` to a user in a guild and increments their track counter.
	 * Safe to call from the `trackStart` event on every track play.
	 *
	 * @param {string} userId
	 * @param {string} guildId
	 * @param {number} [points=POINTS_PER_TRACK]
	 */
	addScore(userId, guildId, points = POINTS_PER_TRACK) {
		if (!userId || !guildId) return;
		try {
			this._ensureEntry(userId, guildId);
			this.exec(
				`UPDATE scores
				 SET    score          = score + ?,
				        tracks_played  = tracks_played + 1,
				        last_played_at = ?,
				        updated_at     = CURRENT_TIMESTAMP
				 WHERE  user_id = ? AND guild_id = ?`,
				[points, Date.now(), userId, guildId],
			);
		} catch (error) {
			logger.error('ScoresDB', `Failed to add score for ${userId} in ${guildId}`, error);
		}
	}

	// ─── Reads ────────────────────────────────────────────────────────────────

	/**
	 * Returns the full score row for a user in a specific guild.
	 *
	 * @param {string} userId
	 * @param {string} guildId
	 * @returns {{ user_id: string, guild_id: string, score: number,
	 *             tracks_played: number, last_played_at: number|null }|undefined}
	 */
	getUserScore(userId, guildId) {
		return this.get(
			`SELECT user_id, guild_id, score, tracks_played, last_played_at
			 FROM   scores
			 WHERE  user_id = ? AND guild_id = ?`,
			[userId, guildId],
		);
	}

	/**
	 * Returns the accumulated score and track count for a user across ALL guilds.
	 *
	 * @param {string} userId
	 * @returns {{ user_id: string, total_score: number, total_tracks: number }|undefined}
	 */
	getUserGlobalScore(userId) {
		return this.get(
			`SELECT user_id,
			        SUM(score)         AS total_score,
			        SUM(tracks_played) AS total_tracks
			 FROM   scores
			 WHERE  user_id = ?
			 GROUP  BY user_id`,
			[userId],
		);
	}

	/**
	 * Returns the top `limit` users in a guild by score, descending.
	 *
	 * @param {string} guildId
	 * @param {number} [limit=10]
	 * @returns {Array<{ user_id: string, score: number, tracks_played: number, last_played_at: number|null }>}
	 */
	getGuildLeaderboard(guildId, limit = 10) {
		return this.all(
			`SELECT user_id, score, tracks_played, last_played_at
			 FROM   scores
			 WHERE  guild_id = ?
			 ORDER  BY score DESC
			 LIMIT  ?`,
			[guildId, limit],
		);
	}

	/**
	 * Returns the top `limit` users globally.
	 * Scores are summed across every guild the user has played in.
	 *
	 * @param {number} [limit=10]
	 * @returns {Array<{ user_id: string, score: number, tracks_played: number }>}
	 */
	getGlobalLeaderboard(limit = 10) {
		return this.all(
			`SELECT user_id,
			        SUM(score)         AS score,
			        SUM(tracks_played) AS tracks_played
			 FROM   scores
			 GROUP  BY user_id
			 ORDER  BY score DESC
			 LIMIT  ?`,
			[limit],
		);
	}

	/**
	 * Returns the user's 1-based rank within a guild.
	 * Returns `null` if the user has no score entry.
	 *
	 * @param {string} userId
	 * @param {string} guildId
	 * @returns {number|null}
	 */
	getUserGuildRank(userId, guildId) {
		try {
			const row = this.get(
				`SELECT COUNT(*) + 1 AS rank
				 FROM   scores
				 WHERE  guild_id = ?
				   AND  score > COALESCE(
				           (SELECT score FROM scores WHERE user_id = ? AND guild_id = ?),
				           -1
				        )`,
				[guildId, userId, guildId],
			);
			return row?.rank ?? null;
		} catch {
			return null;
		}
	}

	/**
	 * Returns the user's 1-based global rank (by summed score).
	 * Returns `null` if the user has no scores at all.
	 *
	 * @param {string} userId
	 * @returns {number|null}
	 */
	getUserGlobalRank(userId) {
		try {
			const userRow = this.getUserGlobalScore(userId);
			if (!userRow || !userRow.total_score) return null;

			const row = this.get(
				`SELECT COUNT(*) + 1 AS rank
				 FROM (
				   SELECT user_id, SUM(score) AS total_score
				   FROM   scores
				   GROUP  BY user_id
				 )
				 WHERE total_score > ?`,
				[userRow.total_score],
			);
			return row?.rank ?? null;
		} catch {
			return null;
		}
	}
}
