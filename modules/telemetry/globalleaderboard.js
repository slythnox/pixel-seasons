/**
 * @file globalleaderboard.js
 * @description /globalleaderboard — top 10 users across ALL guilds.
 *
 * Scores are summed across every guild a user has played in, so a user active
 * in many servers accumulates more points than one in a single guild.
 *
 * Cached for 120 seconds — global results change slowly and the query is
 * more expensive than a guild-scoped one.
 */

import { Command } from '#engine/BaseCommand';
import {
	ContainerBuilder,
	MessageFlags,
	SeparatorBuilder,
	SeparatorSpacingSize,
	TextDisplayBuilder,
} from 'discord.js';

import { brand, config } from '#config/config';
import { db }            from '#store/StoreManager';
import { Cache }         from '#helpers/InMemoryCache';
import { logger }        from '#helpers/ConsoleLogger';

/** Global leaderboard cache — 120-second TTL (result is cross-shard expensive). */
const globalLbCache = new Cache(120_000);

const GLOBAL_CACHE_KEY = 'lb:global';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const MEDALS     = ['🥇', '🥈', '🥉'];
const RANK_EMOJI = (i) => i < 3 ? MEDALS[i] : `**${i + 1}.**`;

/**
 * Best-effort username resolution across all caches and a fallback fetch.
 * Does NOT require a specific guild — uses global user cache.
 *
 * @param {import('discord.js').Client} client
 * @param {string} userId
 * @returns {Promise<string>}
 */
async function resolveGlobalUsername(client, userId) {
	try {
		const cached = client.users.cache.get(userId);
		if (cached) return cached.globalName ?? cached.username;
		const fetched = await client.users.fetch(userId).catch(() => null);
		return fetched ? (fetched.globalName ?? fetched.username) : `User …${userId.slice(-4)}`;
	} catch {
		return `User …${userId.slice(-4)}`;
	}
}

// ─── Command ──────────────────────────────────────────────────────────────────

class GlobalLeaderboardCommand extends Command {
	constructor() {
		super({
			name:         'globalleaderboard',
			description:  'Top 10 music listeners across all servers.',
			usage:        'globalleaderboard',
			aliases:      ['glb', 'global', 'globaltop', 'worldtop'],
			category:     'info',
			examples:     ['globalleaderboard', 'glb'],
			cooldown:     15,
			enabledSlash: true,
			slashData: {
				name:        'globalleaderboard',
				description: `Top 10 ${brand.name} listeners across every server.`,
			},
		});
	}

	// ─── Prefix ───────────────────────────────────────────────────────────────



	// ─── Slash ────────────────────────────────────────────────────────────────

	async execute(ctx) {
		try {
			const { client, interaction } = ctx;

			// Defer first — username resolution can take a moment
			await interaction.deferReply();
			const container = await this._buildContainer(client);
			await interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
		} catch (error) {
			logger.error('GlobalLeaderboardCommand', 'Error in slash command', error);
		}
	}

	// ─── Builder ──────────────────────────────────────────────────────────────

	async _buildContainer(client) {
		// Serve from cache if fresh (120 s window)
		let rows = globalLbCache.get(GLOBAL_CACHE_KEY);

		if (rows === undefined) {
			rows = db.scores.getGlobalLeaderboard(10);
			globalLbCache.set(GLOBAL_CACHE_KEY, rows);
		}

		// ── Build text ─────────────────────────────────────────────────────
		let body;

		if (!rows || rows.length === 0) {
			body =
				`No one has earned points yet!\n\n` +
				`Play music with \`/play\` across any server to start climbing the rankings.`;
		} else {
			// Resolve usernames in parallel (bounded by the 10-result LIMIT)
			const names = await Promise.all(
				rows.map(row => resolveGlobalUsername(client, row.user_id)),
			);

			const lines = rows.map((row, i) => {
				const medal  = RANK_EMOJI(i);
				const name   = names[i];
				const pts    = row.score.toLocaleString();
				const tracks = row.tracks_played.toLocaleString();
				return `${medal} **${name}** — ${pts} pts *(${tracks} tracks)*`;
			});

			body = lines.join('\n');
		}

		const totalUsers   = (() => {
			try { return db.scores.all('SELECT COUNT(DISTINCT user_id) AS c FROM scores', [])[0]?.c ?? 0; }
			catch { return '?'; }
		})();

		const totalPlays   = (() => {
			try { return db.scores.all('SELECT SUM(tracks_played) AS t FROM scores', [])[0]?.t ?? 0; }
			catch { return '?'; }
		})();

		const content =
			`**🌐 ${brand.name} — Global Leaderboard**\n` +
			`*Scores summed across every server • ${Number(totalUsers).toLocaleString()} players • ${Number(totalPlays).toLocaleString()} total tracks*\n\n` +
			body +
			`\n\n*+10 pts per track • Updates every 2 minutes*`;

		return new ContainerBuilder()
			.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(
					`ℹ️ **Global Music Leaderboard**`,
				),
			)
			.addSeparatorComponents(
				new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
			)
			.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(content),
			)
			.addSeparatorComponents(
				new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
			);
	}
}

export default new GlobalLeaderboardCommand();
