import { logger } from "#helpers/ConsoleLogger";
import { db } from "#store/StoreManager";

export default {
	name: "playerMove",
	once: false,
	async execute(player, oldChannelId, newChannelId, _musicManager, client) {
		try {
			const guildId = player.guildId;
			const oldChannel = client?.channels?.cache?.get(oldChannelId);
			const newChannel = client?.channels?.cache?.get(newChannelId);

			logger.info(
				"PlayerMove",
				`Player moved | guild=${guildId} ` +
				`old=${oldChannel?.name ?? oldChannelId ?? 'unknown'} ` +
				`new=${newChannel?.name ?? newChannelId ?? 'unknown'}`
			);

			// Check for unusual 24/7 state: if 24/7 is enabled for a different channel
			const settings = db.guild.get247Settings(guildId);
			if (settings?.enabled && settings?.voiceChannel && settings.voiceChannel !== newChannelId) {
				const expectedChannel = client?.channels?.cache?.get(settings.voiceChannel);
				logger.warn(
					"PlayerMove",
					`⚠️ Player moved outside of its configured 24/7 channel for guild ${guildId}! ` +
					`Expected: ${expectedChannel?.name ?? settings.voiceChannel}, Got: ${newChannel?.name ?? newChannelId}`
				);
			}
		} catch (error) {
			logger.error("PlayerMove", "Error in playerMove event:", error);
		}
	},
};
