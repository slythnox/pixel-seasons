/**
 * @file score.js
 * @description /score — shows a user's music score in the current guild.
 *
 * Displays: guild score, global score, tracks played, guild rank, global rank,
 * and last played timestamp.  Results are cached for 30 seconds to avoid
 * repeated DB reads when multiple users check their score at once.
 */

import { Command } from '#engine/BaseCommand';
import {
	ContainerBuilder,
	MessageFlags,
	SectionBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
	TextDisplayBuilder,
	ThumbnailBuilder,
} from 'discord.js';

import { brand, config } from '#config/config';
import { db }            from '#store/StoreManager';
import { Cache }         from '#helpers/InMemoryCache';
import { logger }        from '#helpers/ConsoleLogger';

/** Cache individual score lookups for 30 seconds. */
const scoreCache = new Cache(30_000);

// ─── Medal helpers ────────────────────────────────────────────────────────────

const RANK_MEDALS = ['🥇', '🥈', '🥉'];

function rankLabel(rank) {
	if (!rank) return '—';
	return rank <= 3 ? `${RANK_MEDALS[rank - 1]} #${rank}` : `#${rank}`;
}

function relativeTime(timestampMs) {
	if (!timestampMs) return 'Never';
	const seconds = Math.floor((Date.now() - timestampMs) / 1000);
	if (seconds < 60)             return 'Just now';
	if (seconds < 3600)           return `${Math.floor(seconds / 60)}m ago`;
	if (seconds < 86400)          return `${Math.floor(seconds / 3600)}h ago`;
	return `${Math.floor(seconds / 86400)}d ago`;
}

// ─── Command ──────────────────────────────────────────────────────────────────

class ScoreCommand extends Command {
	constructor() {
		super({
			name:         'score',
			description:  'Show your music score in this server.',
			usage:        'score',
			aliases:      ['myscore', 'points', 'xp'],
			category:     'info',
			examples:     ['score'],
			cooldown:     5,
			enabledSlash: true,
			slashData: {
				name:        'score',
				description: 'Show your music score in this server.',
			},
		});
	}

	// ─── Prefix ───────────────────────────────────────────────────────────────



	// ─── Slash ────────────────────────────────────────────────────────────────

	async execute(ctx) {
		try {
			const { client, interaction } = ctx;
			const user    = interaction.user;
			const guildId = interaction.guild?.id;
			if (!guildId) return interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });

			await interaction.reply({
				components: [this._buildContainer(client, user, guildId)],
				flags:       MessageFlags.IsComponentsV2,
			});
		} catch (error) {
			logger.error('ScoreCommand', 'Error in slash command', error);
		}
	}

	// ─── Builder ──────────────────────────────────────────────────────────────

	_buildContainer(client, user, guildId) {
		const cacheKey    = `score:${user.id}:${guildId}`;
		const guild       = client.guilds.cache.get(guildId);
		const guildName   = guild?.name ?? 'this server';

		// Fetch data (cache-backed for 30 s)
		const guildScore  = scoreCache.getOrSet
			? (() => {
				const cached = scoreCache.get(cacheKey + ':guild');
				if (cached !== undefined) return cached;
				const result = db.scores.getUserScore(user.id, guildId) ?? { score: 0, tracks_played: 0, last_played_at: null };
				scoreCache.set(cacheKey + ':guild', result);
				return result;
			})()
			: (db.scores.getUserScore(user.id, guildId) ?? { score: 0, tracks_played: 0, last_played_at: null });

		const globalScore = (() => {
			const cached = scoreCache.get(cacheKey + ':global');
			if (cached !== undefined) return cached;
			const result = db.scores.getUserGlobalScore(user.id) ?? { total_score: 0, total_tracks: 0 };
			scoreCache.set(cacheKey + ':global', result);
			return result;
		})();

		const guildRank  = db.scores.getUserGuildRank(user.id, guildId);
		const globalRank = db.scores.getUserGlobalRank(user.id);

		const pts         = guildScore.score ?? 0;
		const tracksLocal = guildScore.tracks_played ?? 0;
		const ptsGlobal   = globalScore.total_score ?? 0;
		const tracksGlobal = globalScore.total_tracks ?? 0;
		const lastPlayed  = relativeTime(guildScore.last_played_at);

		const body =
			`**🎵 Score — ${guildName}**\n\n` +
			`**Server Score**\n` +
			`├─ 🏆 **Points:** ${pts.toLocaleString()}\n` +
			`├─ 🎵 **Tracks Played:** ${tracksLocal.toLocaleString()}\n` +
			`├─ 📊 **Server Rank:** ${rankLabel(guildRank)}\n` +
			`└─ 🕐 **Last Played:** ${lastPlayed}\n\n` +
			`**Global Score**\n` +
			`├─ 🌐 **Total Points:** ${ptsGlobal.toLocaleString()}\n` +
			`├─ 🎵 **Total Tracks:** ${tracksGlobal.toLocaleString()}\n` +
			`└─ 📊 **Global Rank:** ${rankLabel(globalRank)}\n\n` +
			`*+10 points per track played • ${brand.premiumTier} coming soon*`;

		const section = new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(body))
			.setThumbnailAccessory(
				new ThumbnailBuilder().setURL(
					user.displayAvatarURL({ size: 128 }) ??
					config.assets?.defaultThumbnail,
				),
			);

		return new ContainerBuilder()
			.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					`ℹ️ **${user.displayName ?? user.username}'s Score**`,
				),
			)
			.addSeparatorComponents(
				new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
			)
			.addSectionComponents(section)
			.addSeparatorComponents(
				new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
			);
	}
}

export default new ScoreCommand();
