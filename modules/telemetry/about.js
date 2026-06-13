/**
 * @file about.js
 * @description /about command — public-facing bot introduction card for Napster Music.
 *
 * Shows: bot identity, live server count, current shard, node latency, and a
 * premium upsell with feature list.  Designed to help with bot discovery on
 * top.gg and other listing sites.
 */

import { Command } from '#engine/BaseCommand';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} from 'discord.js';

import { brand, config } from '#config/config';
import { logger } from '#helpers/ConsoleLogger';
import { buildCard } from '#helpers/ConsoleUI';

class AboutCommand extends Command {
	constructor() {
		super({
			name:         'about',
			description:  `Learn about ${brand.name} — the high-performance Discord music bot.`,
			usage:        'about',
			aliases:      [],
			category:     'info',
			examples:     ['about'],
			cooldown:     10,
			enabledSlash: true,
			slashData: {
				name:        'about',
				description: `Learn about ${brand.name}.`,
			},
		});
	}

	// ─── Prefix command ────────────────────────────────────────────────────────



	// ─── Slash command ─────────────────────────────────────────────────────────

	async execute(ctx) {
		try {
			await ctx.reply({
				components: [this._buildAboutContainer(ctx.client)],
				flags:       MessageFlags.IsComponentsV2,
			});
		} catch (error) {
			logger.error('AboutCommand', 'Error in slash command', error);
		}
	}

	// ─── Builder ───────────────────────────────────────────────────────────────

	/**
	 * @param {import('#engine/NapsterClient').NapsterClient} client
	 * @returns {import('discord.js').ContainerBuilder}
	 */
	_buildAboutContainer(client) {
		// ── Live stats ─────────────────────────────────────────────────────────
		const guildCount   = client.guilds.cache.size;
		const latencyMs    = client.ws.ping;
		const shardId      = client.shard?.ids?.[0] ?? 0;
		const uptimeMs     = client.uptime ?? 0;
		const uptimeStr    = this._formatUptime(uptimeMs);
		const memUsageMB   = (process.memoryUsage().heapUsed / 1_048_576).toFixed(1);
		const lavalinkNode = client.music?.lavalink?.nodeManager?.nodes?.values().next().value;
		const nodeMs       = lavalinkNode?.stats?.lastMessage != null
			? `${Date.now() - lavalinkNode.stats.lastMessage}ms`
			: '—';

		const content = `\`\`\`\n` +
			`Bot Name    : ${brand.name}\n` +
			`Version     : ${brand.version}\n` +
			`Core Engine : Lavalink Active\n` +
			`--------------------------------------------------\n` +
			`Live Statistics:\n` +
			`├─ Servers: ${guildCount.toLocaleString()}\n` +
			`├─ Shard: #${shardId}\n` +
			`├─ API Latency: ${latencyMs}ms\n` +
			`├─ Node Latency: ${nodeMs}\n` +
			`├─ Uptime: ${uptimeStr}\n` +
			`└─ Memory: ${memUsageMB} MB\n` +
			`--------------------------------------------------\n` +
			`Features:\n` +
			`├─ Spotify, YouTube & SoundCloud parsing\n` +
			`├─ Low-latency music streaming\n` +
			`├─ Advanced queue & playlist controls\n` +
			`└─ Equalizer presets & audio filters\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header: `[⭐] About ${brand.name}`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});

		// ── Buttons ────────────────────────────────────────────────────────────
		const buttons = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setLabel(`Invite ${brand.name}`)
				.setStyle(ButtonStyle.Link)
				.setURL(config.links?.inviteUrl ?? 'https://discord.com/api/oauth2/authorize')
				.setEmoji('🎧'),
			new ButtonBuilder()
				.setLabel('Support Server')
				.setStyle(ButtonStyle.Link)
				.setURL(brand.supportServer)
				.setEmoji('💬'),
			new ButtonBuilder()
				.setLabel(`${brand.premiumTier}`)
				.setStyle(ButtonStyle.Link)
				.setURL(brand.supportServer)
				.setEmoji('✨'),
		);

		container.addActionRowComponents(buttons);
		return container;
	}

	/** @param {number} ms */
	_formatUptime(ms) {
		const s  = Math.floor(ms / 1000);
		const m  = Math.floor(s / 60);
		const h  = Math.floor(m / 60);
		const d  = Math.floor(h / 24);
		if (d > 0)  return `${d}d ${h % 24}h ${m % 60}m`;
		if (h > 0)  return `${h}h ${m % 60}m`;
		if (m > 0)  return `${m}m ${s % 60}s`;
		return `${s}s`;
	}
}

export default new AboutCommand();
