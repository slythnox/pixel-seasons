import { config, brand } from '#config/config';
import { logger } from '#helpers/ConsoleLogger';

export default {
	name: 'guildDelete',
	once: false,

	async execute(guild, client) {
		const guildName = guild.name;
		const guildId = guild.id;
		const memberCount = guild.memberCount;
		const totalGuilds = client.guilds.cache.size;

		logger.warn('GuildLeave', `📤 Left server: ${guildName} (${guildId}) | Members: ${memberCount} | Total Servers: ${totalGuilds}`);

		// Webhook notification
		if (!config.webhook?.enabled || !config.webhook?.url) return;

		try {
			const embed = {
				title: '📤 Left Server',
				color: 0xE84545, // Error red
				thumbnail: {
					url: guild.iconURL({ size: 512 }) || config.assets?.defaultThumbnail || '',
				},
				fields: [
					{ name: 'Server Name', value: `${guildName}`, inline: true },
					{ name: 'Server ID', value: `\`${guildId}\``, inline: true },
					{ name: 'Members', value: `${memberCount}`, inline: true },
					{ name: 'Total Servers Now', value: `${totalGuilds}`, inline: true },
				],
				timestamp: new Date().toISOString(),
				footer: {
					text: `${brand.name} v${brand.version}`,
				},
			};

			fetch(config.webhook.url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					embeds: [embed],
					username: config.webhook.username || `${brand.name} Diagnostics`,
				}),
			}).catch(() => {});
		} catch (error) {
			logger.error('GuildLeave', 'Failed to send leave webhook notification', error);
		}
	},
};
