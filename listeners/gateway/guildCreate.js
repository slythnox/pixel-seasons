import { config, brand } from '#config/config';
import { logger } from '#helpers/ConsoleLogger';

export default {
	name: 'guildCreate',
	once: false,

	async execute(guild, client) {
		const guildName = guild.name;
		const guildId = guild.id;
		const memberCount = guild.memberCount;
		const totalGuilds = client.guilds.cache.size;

		logger.success('GuildJoin', `📥 Joined new server: ${guildName} (${guildId}) | Members: ${memberCount} | Total Servers: ${totalGuilds}`);

		// Webhook notification
		if (!config.webhook?.enabled || !config.webhook?.url) return;

		try {
			const owner = await guild.fetchOwner().catch(() => null);
			const ownerTag = owner ? `${owner.user.username}` : 'Unknown';
			const ownerId = guild.ownerId || 'Unknown';

			const embed = {
				title: '📥 Joined New Server!',
				color: 0x1ED760, // Premium green
				thumbnail: {
					url: guild.iconURL({ size: 512 }) || config.assets?.defaultThumbnail || '',
				},
				fields: [
					{ name: 'Server Name', value: `${guildName}`, inline: true },
					{ name: 'Server ID', value: `\`${guildId}\``, inline: true },
					{ name: 'Members', value: `${memberCount}`, inline: true },
					{ name: 'Owner', value: `${ownerTag} (\`${ownerId}\`)`, inline: true },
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
			logger.error('GuildJoin', 'Failed to send join webhook notification', error);
		}
	},
};
