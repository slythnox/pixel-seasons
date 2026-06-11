/**
 * @file trackStart.js
 * @description Lavalink trackStart event for Napster Music.
 *
 * On every new track start:
 * 1. Cancels idle-destroy and stuck-track timers
 * 2. Awards a score point to the requester
 * 3. Adds the track to user history
 * 4. Sends the "Now Playing" card with Napster branding
 * 5. Updates the voice channel status (Discord voice activity API)
 */

import { MessageFlags } from 'discord.js';

import { ListenerUtils }                from '#helpers/ListenerUtils';
import { db }                        from '#store/StoreManager';
import { logger }                    from '#helpers/ConsoleLogger';
import { config }                    from '#config/config';
import { buildNowPlayingCard }       from '#helpers/ConsoleUI';

export default {
	name:  'trackStart',
	once:  false,

	async execute(player, track, _payload, _musicManager, client) {
		const startTime = Date.now();
		try {
			if (!track?.info) {
				logger.error('TrackStart', 'Invalid track data received');
				return;
			}

			// ── Cancel pending timers ──────────────────────────────────────────

			client.music?.cancelPlayTimeout(player.guildId);
			ListenerUtils.clearPlayerTimeout(player, 'disconnectTimeoutId');

			// ── Score tracking ─────────────────────────────────────────────────
			const requesterId = track.requester?.id;
			if (requesterId && player.guildId) {
				try {
					client.db.addUserScore(requesterId, player.guildId);
				} catch (e) {
					logger.error('TrackStart', 'Score update failed', e);
				}
			}

			// ── Session metadata ───────────────────────────────────────────────
			player.set('lastPlayedTrack', track);
			if (!player.get('sessionStartTime')) {
				player.set('sessionStartTime', Date.now());
				player.set('totalTracksPlayed', 0);
			}
			player.set('totalTracksPlayed', (player.get('totalTracksPlayed') || 0) + 1);

			// ── Track history ──────────────────────────────────────────────────
			if (requesterId && track.info.identifier) {
				// Fire-and-forget: async write to history worker thread.
				// We intentionally do NOT await — history logging must never
				// delay the Now Playing card or any other event processing.
				db.user.addTrackToHistoryAsync(requesterId, track.info).catch(e =>
					logger.error('TrackStart', 'History update failed', e)
				);
			}

			// ── Resolve artwork (with fallback) ────────────────────────────────
			const artworkUrl = track.info.artworkUrl
				|| config.assets?.defaultTrackArtwork
				|| 'https://cdn.discordapp.com/embed/avatars/0.png';

			// Build card with resolved artwork even if original is missing
			const trackWithArtwork = {
				...track,
				info: { ...track.info, artworkUrl },
			};

			// ── Send Now Playing card ──────────────────────────────────────────
			const container = buildNowPlayingCard(trackWithArtwork, track.requester);

			const message = await ListenerUtils.sendPlayerMessage(client, player, {
				components: [container],
				flags:      MessageFlags.IsComponentsV2,
			});

			if (message?.id) {
				player.set('nowPlayingMessageId',  message.id);
				player.set('nowPlayingChannelId',  player.textChannelId);
			}

			// ── Voice channel status ───────────────────────────────────────────
			_setVoiceStatus(player, track).catch(() => {});

			logger.info(
				'TrackStart',
				`Track started | guild=${player.guildId} ` +
				`title="${track.info.title}" ` +
				`duration=${track.info.duration ? (track.info.duration / 1000).toFixed(1) + 's' : 'unknown'} ` +
				`source=${track.info.sourceName ?? 'unknown'} ` +
				`requester=${track.requester?.tag ?? track.requester?.username ?? 'unknown'} ` +
				`queueDepth=${player?.queue?.tracks?.length ?? 0} ` +
				`autoplay=${player.get('autoplayEnabled') ? 'ON' : 'OFF'}`
			);

			logger.timing('TrackStart', `Processed trackStart for "${track.info.title.substring(0, 30)}"`, startTime);

		} catch (error) {
			logger.error('TrackStart', 'Error in trackStart handler', error);
			_sendFallbackCard(client, player, track).catch(() => {});
		}
	},
};

// ─── Voice status ──────────────────────────────────────────────────────────────

async function _setVoiceStatus(player, track) {
	if (!player.voiceChannelId || !process.env.DISCORD_TOKEN) return;
	await fetch(
		`https://discord.com/api/v10/channels/${player.voiceChannelId}/voice-status`,
		{
			method:  'PUT',
			headers: {
				Authorization:  `Bot ${process.env.DISCORD_TOKEN}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({ status: `🎵 ${track.info.title}` }),
		},
	);
}

// ─── Fallback card ─────────────────────────────────────────────────────────────

async function _sendFallbackCard(client, player, track) {
	const fallbackTrack = {
		info: {
			title:      track?.info?.title  || 'Unknown Track',
			author:     track?.info?.author || 'Unknown Artist',
			uri:        track?.info?.uri    || 'https://discord.com',
			artworkUrl: config.assets?.defaultTrackArtwork || 'https://cdn.discordapp.com/embed/avatars/0.png',
		},
	};

	const container = buildNowPlayingCard(fallbackTrack, track?.requester ?? null);

	const message = await ListenerUtils.sendPlayerMessage(client, player, {
		components: [container],
		flags:      MessageFlags.IsComponentsV2,
	});

	if (message?.id) {
		player.set('nowPlayingMessageId', message.id);
		player.set('nowPlayingChannelId', player.textChannelId);
	}
}