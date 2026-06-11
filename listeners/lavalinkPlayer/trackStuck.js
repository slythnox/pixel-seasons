/**
 * @file trackStuck.js
 * @description Handles Lavalink trackStuck events — notifies the channel and
 * auto-skips if the track remains stuck after 10 seconds.
 */

import { logger }     from '#helpers/ConsoleLogger';
import { ListenerUtils } from '#helpers/ListenerUtils';
import { buildCard }  from '#helpers/ConsoleUI';

export default {
	name: 'trackStuck',
	once: false,

	async execute(player, track, payload, musicManager, client) {
		try {
			const node = player.node?.id ?? 'unknown';
			const ping = player.node?.ping ?? 'unknown';
			const position = player.position ?? 'unknown';

			logger.warn(
				'TrackStuck',
				`⚠️ Track stuck! guild=${player.guildId} ` +
				`title="${track?.info?.title ?? 'Unknown'}" ` +
				`threshold=${payload.thresholdMs}ms ` +
				`node=${node} ` +
				`ping=${ping}ms ` +
				`position=${position}ms`
			);

			// ── Dismiss old NP card ──────────────────────────────────────────
			const messageId = player.get('nowPlayingMessageId');
			const channelId = player.get('nowPlayingChannelId');

			if (messageId && channelId) {
				try {
					const channel = client.channels.cache.get(channelId);
					const message = await channel?.messages.fetch(messageId).catch(() => null);
					if (message) await message.delete().catch(() => {});
				} catch (e) {
					logger.warn('TrackStuck', 'Could not remove NP message:', e);
				}
			}

			// ── Notify channel ───────────────────────────────────────────────
			const warningMessage = await ListenerUtils.sendPlayerMessage(client, player, {
				components: [buildCard({
					header: `⏳ Playback issue — attempting to recover…`,
				})],
			});

			if (warningMessage?.id) player.set('stuckWarningMessageId', warningMessage.id);

			// ── Auto-skip if still stuck after 10s ──────────────────────────
			const stuckTimeoutId = setTimeout(async () => {
				try {
					if (player.queue.current?.info?.identifier === track?.info?.identifier) {
						logger.info('TrackStuck', `Auto-skipping stuck track: ${track?.info?.title}`);

						// Clean up warning message
						const warningMsgId = player.get('stuckWarningMessageId');
						if (warningMsgId) {
							try {
								const channel = client.channels.cache.get(player.textChannelId);
								const msg     = await channel?.messages.fetch(warningMsgId).catch(() => null);
								if (msg) await msg.delete().catch(() => {});
								player.set('stuckWarningMessageId', null);
							} catch (e) {
								logger.debug('TrackStuck', 'Failed to clean up warning message:', e);
							}
						}

						await player.skip();
					}
				} catch (skipError) {
					logger.error('TrackStuck', 'Failed to auto-skip stuck track:', skipError);
				}
			}, 10_000);

			player.set('stuckTimeoutId', stuckTimeoutId);

		} catch (error) {
			logger.error('TrackStuck', 'Error in trackStuck event:', error);
		}
	},
};