import { config, brand } from '#config/config';
import { logger } from '#helpers/ConsoleLogger';
import { fetchWithTimeout } from '#helpers/FetchWithTimeout';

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

		const sanitizeField = (value, maxLength = 1024) => {
			if (value === undefined || value === null) return 'Unknown';
			const str = String(value).trim();
			if (str.length === 0) return 'Unknown';
			const escaped = str.replace(/`/g, '\\`');
			if (escaped.length <= maxLength) return escaped;
			return escaped.slice(0, maxLength - 3) + '...';
		};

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
					{ name: 'Server Name', value: sanitizeField(guildName), inline: true },
					{ name: 'Server ID', value: `\`${sanitizeField(guildId)}\``, inline: true },
					{ name: 'Members', value: `${memberCount}`, inline: true },
					{ name: 'Owner', value: `${sanitizeField(ownerTag)} (\`${sanitizeField(ownerId)}\`)`, inline: true },
					{ name: 'Total Servers Now', value: `${totalGuilds}`, inline: true },
				],
				timestamp: new Date().toISOString(),
				footer: {
					text: `${brand.name} v${brand.version}`,
				},
			};

			fetchWithTimeout(config.webhook.url, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					embeds: [embed],
					username: config.webhook.username || `${brand.name} Diagnostics`,
				}),
				timeoutMs: 5_000,
				logger,
			}).catch(error => logger.warn('GuildJoin', `Join webhook delivery failed: ${error.message}`));
		} catch (error) {
			logger.error('GuildJoin', 'Failed to send join webhook notification', error);
		}
	},
};
