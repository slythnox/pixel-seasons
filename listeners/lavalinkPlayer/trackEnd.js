/**
 * @file trackEnd.js
 * @description Handles Lavalink trackEnd events.
 *
 * Cleans up the Now Playing card, stuck warning messages, and error messages
 * that may be lingering in the text channel.
 */

import { logger }     from '#helpers/ConsoleLogger';
import { ListenerUtils } from '#helpers/ListenerUtils';

export default {
	name: 'trackEnd',
	once: false,

	async execute(player, track, payload, musicManager, client) {
		try {
			const endReason = payload.reason || 'FINISHED';

			logger.debug('TrackEnd', `Track ended in guild ${player.guildId}:`, {
				track:   track?.info?.title || 'Unknown',
				reason:  endReason,
				guildId: player.guildId,
			});

			const messageId      = player.get('nowPlayingMessageId');
			const channelId      = player.get('nowPlayingChannelId');
			const stuckWarningId = player.get('stuckWarningMessageId');
			const errorMessageId = player.get('errorMessageId');

			ListenerUtils.clearPlayerTimeout(player, 'stuckTimeoutId');

			// ── Clean up NP card ───────────────────────────────────────────────
			if (messageId && channelId) {
				try {
					const channel = client.channels.cache.get(channelId);
					const message = await channel?.messages.fetch(messageId).catch(() => null);

					if (message) {
						if (endReason === 'FINISHED') {
							// Short delay before deletion so users see the card briefly
							setTimeout(() => message.delete().catch(() => {}), 3_000);
						} else {
							// REPLACED / STOPPED / CLEANUP — immediate removal
							await message.delete().catch(() => {});
						}
					}
				} catch (e) {
					logger.debug('TrackEnd', 'Error handling NP message cleanup:', e);
				}
			}

			// ── Clean up stuck warning message ─────────────────────────────────
			if (stuckWarningId && channelId) {
				try {
					const channel = client.channels.cache.get(channelId);
					const msg     = await channel?.messages.fetch(stuckWarningId).catch(() => null);
					if (msg) await msg.delete().catch(() => {});
				} catch (e) {
					logger.debug('TrackEnd', 'Error cleaning up stuck warning message:', e);
				}
			}

			// ── Clean up error message ─────────────────────────────────────────
			if (errorMessageId && channelId) {
				try {
					const channel = client.channels.cache.get(channelId);
					const msg     = await channel?.messages.fetch(errorMessageId).catch(() => null);
					if (msg) await msg.delete().catch(() => {});
				} catch (e) {
					logger.debug('TrackEnd', 'Error cleaning up error message:', e);
				}
			}

			// ── Reset player message state ─────────────────────────────────────
			player.set('nowPlayingMessageId',   null);
			player.set('nowPlayingChannelId',   null);
			player.set('stuckWarningMessageId', null);
			player.set('errorMessageId',        null);
			player.set('stuckTimeoutId',        null);

			if (endReason === 'LOAD_FAILED') {
				logger.warn(
					'TrackEnd',
					`⚠️ Track load failed! guild=${player.guildId} ` +
					`title="${track?.info?.title ?? 'Unknown'}" ` +
					`uri=${track?.info?.uri ?? 'unknown'}`
				);
			} else if (endReason === 'FINISHED') {
				logger.info(
					'TrackEnd',
					`Track completed | guild=${player.guildId} ` +
					`title="${track?.info?.title ?? 'Unknown'}"`
				);
			} else {
				logger.info(
					'TrackEnd',
					`Track ended | guild=${player.guildId} ` +
					`reason=${endReason} ` +
					`title="${track?.info?.title ?? 'Unknown'}"`
				);
			}

		} catch (error) {
			logger.error('TrackEnd', 'Error in trackEnd event:', error);
		}
	},
};