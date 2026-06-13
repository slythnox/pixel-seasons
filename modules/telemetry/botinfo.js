import { Command } from '#engine/BaseCommand';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} from 'discord.js';
import { brand, config } from '#config/config';
import { buildCard, buildErrorCard, NAPSTER_CYAN } from '#helpers/ConsoleUI';
import { logger } from '#helpers/ConsoleLogger';

class BotInfoCommand extends Command {
	constructor() {
		super({
			name:        'botinfo',
			description: 'Shows information about the bot.',
			usage:       'botinfo',
			aliases:     ['bot', 'info', 'about', 'stats'],
			category:    'info',
			examples:    ['botinfo', 'bot'],
			cooldown:    5,
			enabledSlash: true,
			slashData: {
				name:        'botinfo',
				description: 'Get information about the bot.',
			},
		});
	}

	async execute({ client, interaction }) {
		try {
			const msg = await interaction.reply({
				components: [this._buildInfoCard(client)],
				flags:      MessageFlags.IsComponentsV2,
				fetchReply: true,
			});
			this._setupCollector(msg, interaction.user.id, client);
		} catch (error) {
			logger.error('BotInfoCommand', `Error in slash command: ${error.message}`, error);
			const payload = {
				components: [buildErrorCard('Failed to load bot information.')],
				flags:      MessageFlags.IsComponentsV2,
				ephemeral:  true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(payload).catch(() => {});
			} else {
				await interaction.reply(payload).catch(() => {});
			}
		}
	}

	// ── Card builders ──────────────────────────────────────────────────────────

	_buildInfoCard(client) {
		const uptime = this._formatUptime(client.uptime);
		const mem    = (process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1);

		const body = `\`\`\`\n` +
			`Bot Name : ${brand.name}\n` +
			`Version  : ${brand.version}\n` +
			`Uptime   : ${uptime}\n` +
			`Servers  : ${client.guilds.cache.size}\n` +
			`Users    : ${client.users.cache.size}\n` +
			`Memory   : ${mem} MB\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header:    `[⭐] Bot Information`,
			body,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent:    true,
		});

		container.addActionRowComponents(this._buildButtons());
		return container;
	}

	_buildTeamCard() {
		const body = `\`\`\`\n` +
			`Lead Dev : slythnox\n` +
			`Role     : Creator & Lead Developer\n` +
			`Status   : Active Development\n` +
			`--------------------------------------------------\n` +
			`Working on improvements and music features.\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header:    `[💎] Development Team`,
			body,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
		});

		container.addActionRowComponents(
			new ActionRowBuilder().addComponents(
				new ButtonBuilder()
					.setCustomId('botinfo_back')
					.setLabel('[ BACK ]')
					.setStyle(ButtonStyle.Secondary),
				new ButtonBuilder()
					.setLabel('GitHub')
					.setURL(brand.github)
					.setStyle(ButtonStyle.Link),
			),
		);

		return container;
	}

	_buildButtons() {
		return new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setCustomId('botinfo_team')
				.setLabel('Team')
				.setStyle(ButtonStyle.Secondary),
			new ButtonBuilder()
				.setLabel('GitHub')
				.setURL(brand.github)
				.setStyle(ButtonStyle.Link),
		);
	}

	// ── Collector ──────────────────────────────────────────────────────────────

	_setupCollector(message, userId, client) {
		const collector = message.createMessageComponentCollector({
			filter: i => i.user.id === userId,
			time:   300_000,
		});

		collector.on('collect', async interaction => {
			try {
				await interaction.deferUpdate();
				if (interaction.customId === 'botinfo_team') {
					await interaction.editReply({ components: [this._buildTeamCard()], flags: MessageFlags.IsComponentsV2 });
				} else if (interaction.customId === 'botinfo_back') {
					await interaction.editReply({ components: [this._buildInfoCard(client)], flags: MessageFlags.IsComponentsV2 });
				}
			} catch (error) {
				logger.error('BotInfoCommand', `Collector error: ${error.message}`, error);
			}
		});

		collector.on('end', async (_, reason) => {
			if (reason === 'messageDelete') return;
			try {
				const msg = message.fetch ? await message.fetch().catch(() => null) : message;
				if (!msg?.components?.length) return;
				// Remove buttons on expiry
				const withoutButtons = buildCard({
					header:    `[✘] Interaction Expired`,
					body:      `\`\`\`\nThis session has expired.\nRun /botinfo to open a new one.\n\`\`\``,
					thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
				});
				await msg.edit({ components: [withoutButtons], flags: MessageFlags.IsComponentsV2 }).catch(() => {});
			} catch (error) {
				if (error.code !== 10008) {
					logger.error('BotInfoCommand', `Error on collector end: ${error.message}`, error);
				}
			}
		});
	}

	// ── Helpers ────────────────────────────────────────────────────────────────

	_formatUptime(ms) {
		const s = Math.floor((ms / 1000) % 60);
		const m = Math.floor((ms / 60_000) % 60);
		const h = Math.floor((ms / 3_600_000) % 24);
		const d = Math.floor(ms / 86_400_000);
		if (d > 0) return `${d}d ${h}h ${m}m`;
		if (h > 0) return `${h}h ${m}m ${s}s`;
		if (m > 0) return `${m}m ${s}s`;
		return `${s}s`;
	}
}

export default new BotInfoCommand();
