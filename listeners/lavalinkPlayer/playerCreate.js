import { logger } from '#helpers/ConsoleLogger';

export default {
	name: 'playerCreate',
	once: false,

	async execute(player, _musicManager, client) {
		try {
			// Resolve voice channel name for readable logs (cache-only, no API call).
			const voiceChannel = client?.channels?.cache?.get(player.voiceChannelId);
			const textChannel  = client?.channels?.cache?.get(player.textChannelId);
			const node         = player.node?.id ?? 'unknown';

			logger.info(
				'PlayerCreate',
				`Player created | guild=${player.guildId} ` +
				`voice=${voiceChannel?.name ?? player.voiceChannelId ?? 'unknown'} ` +
				`text=${textChannel?.name  ?? player.textChannelId  ?? 'unknown'} ` +
				`node=${node}`,
			);

			// Stamp creation time for later session duration calculation.
			player.set('sessionStartTime',   Date.now());
			player.set('totalTracksPlayed',  0);

		} catch (error) {
			logger.error('PlayerCreate', 'Error in playerCreate event:', error);
		}
	},
};
