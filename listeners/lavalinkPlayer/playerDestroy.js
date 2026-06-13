import { logger } from "#helpers/ConsoleLogger";
import { clearVoiceStateCache } from "#listeners/gateway/music/voiceStateRouter";

export default {
	name: "playerDestroy",
	once: false,
	async execute(player, reason, _musicManager, client) {
		try {
			// Clear voice state tracking cache for this guild to prevent memory leaks
			clearVoiceStateCache(player.guildId);

			const start = player.get('sessionStartTime');
			const tracks = player.get('totalTracksPlayed') || 0;
			const duration = start ? `${((Date.now() - start) / 1000).toFixed(1)}s` : 'unknown';

			const voiceChannel = client?.channels?.cache?.get(player.voiceChannelId);
			const textChannel  = client?.channels?.cache?.get(player.textChannelId);
			const node         = player.node?.id ?? 'unknown';

			logger.info(
				"PlayerDestroy",
				`Player destroyed | guild=${player.guildId} ` +
				`voice=${voiceChannel?.name ?? player.voiceChannelId ?? 'unknown'} ` +
				`text=${textChannel?.name ?? player.textChannelId ?? 'unknown'} ` +
				`node=${node} reason=${reason ?? 'unknown'} ` +
				`sessionDuration=${duration} totalTracksPlayed=${tracks}`,
			);
		} catch (error) {
			logger.error("PlayerDestroy", "Error in playerDestroy event:", error);
		}
	},
};
