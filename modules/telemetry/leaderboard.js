/**
 * @file leaderboard.js
 * @description /leaderboard — top 10 music listeners in the current server.
 *
 * Results are cached per guild for 60 seconds so rapid calls from multiple
 * users don't hammer the DB.  User display names are resolved from the guild
 * member cache with a graceful fallback to the raw user ID.
 */

import { Command } from '#engine/BaseCommand';
import { MessageFlags } from 'discord.js';

import { brand, config } from '#config/config';
import { db }            from '#store/StoreManager';
import { Cache }         from '#helpers/InMemoryCache';
import { logger }        from '#helpers/ConsoleLogger';
import { buildCard }     from '#helpers/ConsoleUI';

/** Guild leaderboard cache — 60-second TTL. */
const lbCache = new Cache(60_000);

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Resolves a display name for a Discord user ID.
 * Tries guild member cache → global user cache → truncated ID.
 */
async function resolveUsername(client, userId, guild) {
	try {
		const member = guild?.members.cache.get(userId);
		if (member) return member.displayName;
		const user = client.users.cache.get(userId) ?? await client.users.fetch(userId).catch(() => null);
		return user ? (user.globalName ?? user.username) : `User ${userId.slice(-4)}`;
	} catch {
		return `User ${userId.slice(-4)}`;
	}
}

// ─── Command ──────────────────────────────────────────────────────────────────

class LeaderboardCommand extends Command {
	constructor() {
		super({
			name:         'leaderboard',
			description:  'Top 10 music listeners in this server.',
			usage:        'leaderboard',
			aliases:      ['lb', 'top', 'rankings'],
			category:     'info',
			examples:     ['leaderboard', 'lb'],
			cooldown:     10,
			enabledSlash: true,
			slashData: {
				name:        'leaderboard',
				description: 'View the top 10 music listeners in this server.',
			},
		});
	}

	async execute(ctx) {
		try {
			const { client, interaction } = ctx;
			const guildId = interaction.guild?.id;
			if (!guildId) return interaction.reply({ content: 'This command can only be used in a server.', ephemeral: true });

			await interaction.deferReply();
			const container = await this._buildContainer(client, guildId);
			await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
		} catch (error) {
			logger.error('LeaderboardCommand', 'Error in slash command', error);
		}
	}

	// ─── Builder ──────────────────────────────────────────────────────────────

	async _buildContainer(client, guildId) {
		const guild    = client.guilds.cache.get(guildId);
		const guildName = guild?.name ?? 'Server';

		// Serve from cache if fresh
		const cacheKey = `lb:guild:${guildId}`;
		let rows       = lbCache.get(cacheKey);

		if (rows === undefined) {
			rows = db.scores.getGuildLeaderboard(guildId, 10);
			lbCache.set(cacheKey, rows);
		}

		// ── Build text ─────────────────────────────────────────────────────
		let body;

		if (!rows || rows.length === 0) {
			body = `No playback history found on this server.\n` +
				`Use /play to listen to music and earn points.`;
		} else {
			// Resolve all usernames in parallel
			const names = await Promise.all(
				rows.map(row => resolveUsername(client, row.user_id, guild)),
			);

			const lines = rows.map((row, i) => {
				const medal = (i + 1).toString().padStart(2, '0');
				const name  = names[i].slice(0, 20).padEnd(20, ' ');
				const pts   = row.score.toLocaleString().padStart(6, ' ');
				const trk   = row.tracks_played.toLocaleString().padStart(4, ' ');
				return `├─ [${medal}] ${name} :: ${pts} Points (${trk} Songs)`;
			});

			body = `\`\`\`\n` +
				`Rankings:\n` +
				lines.join('\n') + `\n` +
				`└─ Earn 10 points per song played\n` +
				`--------------------------------------------------\n` +
				`\`\`\``;
		}

		return buildCard({
			header: `[📊] Server Leaderboard // ${guildName.toUpperCase()}`,
			body,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});
	}
}

export default new LeaderboardCommand();
