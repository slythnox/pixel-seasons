/**
 * @file Guild.js
 * @description Guild repository for Napster Music.
 *
 * Architecture Improvements
 * ─────────────────────────
 * - Removed prefix-era columns: `prefixes`.
 * - Removed: getPrefixes(), setPrefixes().
 * - Optimized for slash-command delivery.
 * - All 24/7, volume, blacklist, and auto-disconnect features preserved.
 */

import { SqliteStore } from '#store/SqliteStore';
import { config }   from '#config/config';
import { logger }   from '#helpers/ConsoleLogger';

export class Guild extends SqliteStore {
	constructor() {
		super(config.database.guild);
		this.initTable();
	}

	initTable() {
		this.exec(`
      CREATE TABLE IF NOT EXISTS guilds (
        id                      TEXT PRIMARY KEY,
        default_volume          INTEGER   DEFAULT 100,
        blacklisted             BOOLEAN   DEFAULT FALSE,
        blacklist_reason        TEXT      DEFAULT NULL,
        auto_disconnect         BOOLEAN   DEFAULT TRUE,
        stay_247                BOOLEAN   DEFAULT FALSE,
        stay_247_voice_channel  TEXT      DEFAULT NULL,
        stay_247_text_channel   TEXT      DEFAULT NULL,
        created_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at              TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
	}

	// ─── Core ───────────────────────────────────────────────────────────────

	getGuild(guildId) {
		if (!guildId) return null;
		return this.get('SELECT * FROM guilds WHERE id = ?', [guildId]);
	}

	ensureGuild(guildId) {
		if (!guildId) throw new Error(`ensureGuild requires a valid guildId. Got: ${guildId}`);

		const guild = this.getGuild(guildId);
		if (guild) return guild;

		this.exec(
			'INSERT INTO guilds (id, default_volume, auto_disconnect, stay_247) VALUES (?, ?, ?, ?)',
			[guildId, 100, 1, 0],
		);
		return this.getGuild(guildId);
	}

	// ─── Volume ─────────────────────────────────────────────────────────────

	getDefaultVolume(guildId) {
		const guild = this.ensureGuild(guildId);
		return guild.default_volume ?? 100;
	}

	setDefaultVolume(guildId, volume) {
		this.ensureGuild(guildId);
		if (volume < 1 || volume > 100) throw new Error('Volume must be between 1 and 100');
		return this.exec(
			'UPDATE guilds SET default_volume = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[volume, guildId],
		);
	}

	// ─── Settings ───────────────────────────────────────────────────────────

	getAllGuilds() {
		return this.all('SELECT * FROM guilds');
	}

	updateSettings(guildId, settings) {
		this.ensureGuild(guildId);
		const allowedKeys = ['default_volume', 'auto_disconnect', 'stay_247', 'stay_247_voice_channel', 'stay_247_text_channel'];
		const keys        = Object.keys(settings).filter(k => allowedKeys.includes(k));
		if (!keys.length) return null;

		const setClause = keys.map(k => `${k} = ?`).join(', ');
		const values    = [...keys.map(k => settings[k]), guildId];
		return this.exec(`UPDATE guilds SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, values);
	}

	// ─── Blacklist ──────────────────────────────────────────────────────────

	blacklistGuild(guildId, reason = 'No reason provided') {
		this.ensureGuild(guildId);
		return this.exec(
			'UPDATE guilds SET blacklisted = 1, blacklist_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[reason, guildId],
		);
	}

	unblacklistGuild(guildId) {
		this.ensureGuild(guildId);
		return this.exec(
			'UPDATE guilds SET blacklisted = 0, blacklist_reason = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[guildId],
		);
	}

	isBlacklisted(guildId) {
		const guild = this.getGuild(guildId);
		if (!guild?.blacklisted) return false;
		return { blacklisted: true, reason: guild.blacklist_reason || 'No reason provided' };
	}

	getAllBlacklistedGuilds() {
		return this.all('SELECT * FROM guilds WHERE blacklisted = 1');
	}

	// ─── 24/7 Mode ──────────────────────────────────────────────────────────

	get247Settings(guildId) {
		const guild = this.ensureGuild(guildId);
		return {
			enabled:        guild.stay_247 === 1 || guild.stay_247 === true,
			voiceChannel:   guild.stay_247_voice_channel,
			textChannel:    guild.stay_247_text_channel,
			autoDisconnect: guild.auto_disconnect !== 0 && guild.auto_disconnect !== false,
		};
	}

	set247Mode(guildId, enabled, voiceChannelId = null, textChannelId = null) {
		this.ensureGuild(guildId);
		return this.exec(
			'UPDATE guilds SET stay_247 = ?, stay_247_voice_channel = ?, stay_247_text_channel = ?, auto_disconnect = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[enabled ? 1 : 0, enabled ? voiceChannelId : null, enabled ? textChannelId : null, enabled ? 0 : 1, guildId],
		);
	}

	getValid247Guilds() {
		return this.all(`
      SELECT * FROM guilds
      WHERE stay_247 = 1
        AND stay_247_voice_channel IS NOT NULL
        AND stay_247_voice_channel != ''
    `).filter(g => g.stay_247_voice_channel?.length > 0);
	}

	setAutoDisconnect(guildId, enabled) {
		this.ensureGuild(guildId);
		return this.exec(
			'UPDATE guilds SET auto_disconnect = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
			[enabled ? 1 : 0, guildId],
		);
	}
}
