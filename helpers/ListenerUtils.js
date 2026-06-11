import { logger } from '#helpers/ConsoleLogger';

export class ListenerUtils {
	static async sendPlayerMessage(client, player, messageData) {
		try {
			let channel = client.channels.cache.get(player.textChannelId);

			// Fetch fallback: channel may have been evicted from cache after
			// a shard restart or cache limit being reached.
			if (!channel) {
				try {
					channel = await client.channels.fetch(player.textChannelId);
				} catch {
					logger.warn(
						'ListenerUtils',
						`⚠️ Could not fetch text channel | guild=${player.guildId} channel=${player.textChannelId}`
					);
					return null;
				}
			}

			if (!channel) {
				logger.warn(
					'ListenerUtils',
					`⚠️ Text channel not found after fetch | guild=${player.guildId} channel=${player.textChannelId}`
				);
				return null;
			}

			// Verify the bot can send messages in this channel.
			const me = channel.guild?.members?.me;
			if (me && !channel.permissionsFor?.(me)?.has('SendMessages')) {
				logger.warn('ListenerUtils', `⚠️ Missing SendMessages permission in channel ${player.textChannelId}`);
				return null;
			}

			return await channel.send(messageData);
		} catch (error) {
			logger.error('ListenerUtils', 'Failed to send player message:', error);
			return null;
		}
	}

	static async editMessage(client, channelId, messageId, editData) {
		try {
			const channel = client.channels.cache.get(channelId);
			if (!channel) return null;

			const message = await channel.messages
				.fetch(messageId)
				.catch(() => null);
			if (!message) return null;

			return await message.edit(editData);
		} catch (error) {
			logger.debug('ListenerUtils', 'Failed to edit message:', error);
			return null;
		}
	}

	static async deleteMessage(client, channelId, messageId) {
		try {
			const channel = client.channels.cache.get(channelId);
			if (!channel) return false;

			const message = await channel.messages
				.fetch(messageId)
				.catch(() => null);
			if (!message) return false;

			await message.delete();
			return true;
		} catch (error) {
			logger.debug('ListenerUtils', 'Failed to delete message:', error);
			return false;
		}
	}

	static clearPlayerTimeout(player, timeoutKey) {
		const timeoutId = player.get(timeoutKey);
		if (timeoutId) {
			clearTimeout(timeoutId);
			player.set(timeoutKey, null);
		}
	}

	static formatTrackInfo(track) {
		if (!track?.info) return 'Unknown Track';
		return `**${track.info.title || 'Unknown'}** by **${
			track.info.author || 'Unknown'
		}**`;
	}
}
