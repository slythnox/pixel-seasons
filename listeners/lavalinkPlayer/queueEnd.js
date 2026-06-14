/**
 * @file queueEnd.js
 * @description Lavalink queueEnd event for Napster Music.
 *
 * Handles:
 *  - Autoplay (Last.fm similar-track lookup)
 *  - 24/7 mode awareness
 *  - Auto-disconnect after 60 s idle
 *  - Session stats logging
 */

import { logger }        from '#helpers/ConsoleLogger';
import { db }            from '#store/StoreManager';
import { config }        from '#config/config';
import { PlaybackController } from '#controllers/PlaybackController';
import { ListenerUtils }    from '#helpers/ListenerUtils';
import { buildCard, buildSuccessCard, NAPSTER_CYAN } from '#helpers/ConsoleUI';
import { MessageFlags }  from 'discord.js';

const LASTFM_API_KEY  = config.lastfm.apiKey;
const LASTFM_BASE_URL = 'http://ws.audioscrobbler.com/2.0/';

export default {
	name: 'queueEnd',
	once: false,

	async execute(player, track, payload, musicManager, client) {
		try {
			logger.info('QueueEnd', `Queue ended in guild ${player.guildId}`);

			const messageId = player.get('nowPlayingMessageId');
			const channelId = player.get('nowPlayingChannelId');
			ListenerUtils.clearPlayerTimeout(player, 'stuckTimeoutId');

			// ── Dismiss old Now Playing card ───────────────────────────────────
			if (messageId && channelId) {
				try {
					const channel = client.channels.cache.get(channelId);
					const msg     = await channel?.messages.fetch(messageId).catch(() => null);
					if (msg) setTimeout(() => msg.delete().catch(() => {}), 5_000);
				} catch (e) {
					logger.debug('QueueEnd', 'Error handling NP message cleanup:', e);
				}
			}

			const autoplayEnabled = player.get('autoplayEnabled') || false;
			const lastTrack       = player.get('lastPlayedTrack') || track;

			// ── Autoplay branch ────────────────────────────────────────────────
			if (autoplayEnabled && lastTrack) {
				logger.info('QueueEnd', `Autoplay active — finding similar tracks for guild ${player.guildId}`);
				try {
					await handleAutoplay(player, lastTrack, client);
					return;
				} catch (autoplayError) {
					logger.error('QueueEnd', 'Autoplay failed:', autoplayError);
					await ListenerUtils.sendPlayerMessage(client, player, {
						components: [buildCard({
							header: `❌ Autoplay failed — no similar tracks found.`,
						})],
					});
				}
			}

			// ── 24/7 / disconnect settings ─────────────────────────────────────
			let shouldDisconnect = true;
			let is247Mode        = false;

			try {
				const guild247 = db.guild.get247Settings(player.guildId);
				is247Mode        = guild247.enabled;
				shouldDisconnect = !is247Mode && guild247.autoDisconnect;
			} catch (dbError) {
				logger.debug('QueueEnd', 'Could not check guild disconnect settings:', dbError);
			}

			// ── Queue Complete notice ──────────────────────────────────────────
			const completionHeader = is247Mode
				? `✅ Queue complete — 24/7 mode is keeping me connected.`
				: shouldDisconnect
					? `✅ Queue complete — disconnecting in 60 seconds.`
					: `✅ Queue complete.`;

			const completionMessage = await ListenerUtils.sendPlayerMessage(client, player, {
				components: [buildCard({ header: completionHeader })],
				flags: MessageFlags.IsComponentsV2,
			});

			if (completionMessage?.id) player.set('queueEndMessageId', completionMessage.id);

			clearStoredMessageIds(player);

			// ── Auto-disconnect ────────────────────────────────────────────────
			if (shouldDisconnect && !is247Mode) {
				const disconnectTimeoutId = setTimeout(async () => {
					try {
						if (player && player.queue.tracks.length === 0 && !player.queue.current) {
							const current247 = db.guild.get247Settings(player.guildId);
							if (!current247.enabled) {
								logger.info('QueueEnd', `Auto-disconnecting from guild ${player.guildId}`);
								await ListenerUtils.sendPlayerMessage(client, player, {
									components: [buildCard({ header: `🚫 Disconnected — thanks for listening.` })],
									flags: MessageFlags.IsComponentsV2,
								});
								await player.destroy();
							} else {
								logger.info('QueueEnd', `24/7 mode enabled — cancelling auto-disconnect for guild ${player.guildId}`);
							}
						}
					} catch (disconnectError) {
						logger.error('QueueEnd', 'Error during auto-disconnect:', disconnectError);
					}
				}, 60_000);

				player.set('disconnectTimeoutId', disconnectTimeoutId);
				// FIX (Fix 7): scheduleIdleDestroy() was also called here, creating TWO
				// independent destroy timers for the same player (60s + 5min). If both fired,
				// player.destroy() would be called twice — the second throws because the player
				// is already gone. When shouldDisconnect=true, the 60s timer owns teardown.
				// scheduleIdleDestroy() is only appropriate for the stay-connected (non-disconnect) path.

			} else if (is247Mode) {
				logger.info('QueueEnd', `24/7 mode active — keeping connection for guild ${player.guildId}`);
				player.set('247Mode', true);
				ListenerUtils.clearPlayerTimeout(player, 'disconnectTimeoutId');
			}

			logSessionStats(player);

		} catch (error) {
			logger.error('QueueEnd', 'Error in queueEnd event:', error);
			try {
				await ListenerUtils.sendPlayerMessage(client, player, {
					components: [buildCard({ header: `✅ Queue finished.` })],
				});
			} catch (fallbackError) {
				logger.error('QueueEnd', 'Even fallback message failed:', fallbackError);
			}
		}
	},
};

// ─── Autoplay ─────────────────────────────────────────────────────────────────

async function handleAutoplay(player, lastTrack, client) {
	if (!lastTrack?.info) throw new Error('No valid last track for autoplay');

	const loadingMsg = await ListenerUtils.sendPlayerMessage(client, player, {
		components: [buildCard({
			header: `⏳ Finding similar tracks to **${lastTrack.info.title}**…`,
		})],
	});

	let targetTrack = lastTrack;

	if (!isSpotifySource(lastTrack)) {
		try {
			const spotifyResult = await client.music.search(
				`${lastTrack.info.author} ${lastTrack.info.title}`,
				{ source: 'spsearch' },
			);
			if (spotifyResult?.tracks?.length > 0) {
				targetTrack = spotifyResult.tracks[0];
			}
		} catch (e) {
			logger.warn('QueueEnd', 'Could not find Spotify version for autoplay:', e);
		}
	}

	const autoplayUserId    = player.get('autoplaySetBy');
	const premiumStatus     = getPremiumStatus(player.guildId, autoplayUserId);
	const maxAutoplayTracks = premiumStatus.hasPremium ? 10 : 6;

	const recommendations = await fetchRecommendations(targetTrack, client, maxAutoplayTracks);
	if (!recommendations?.length) throw new Error('No recommendations found for autoplay');

	const pm       = new PlaybackController(player);
	let addedCount = 0;


	// fetchRecommendations already resolved Spotify metadata for each track
	// in parallel, so we only need to add the pre-resolved trackInfo here.
	// Tracks where Spotify resolution failed (trackInfo === null) are skipped.
	for (const rec of recommendations) {
		try {
			if (!rec.trackInfo) continue;
			await pm.addTracks(rec.trackInfo);
			addedCount++;
		} catch (trackError) {
			logger.warn('QueueEnd', `Failed to add autoplay track: ${rec.name}`, trackError);
		}
	}


	if (addedCount === 0) throw new Error('Failed to add any autoplay tracks');

	if (!pm.isPlaying && pm.queue.tracks.length > 0) await pm.play();

	if (loadingMsg) {
		try {
			await loadingMsg.edit({
				components: [buildCard({
					header: `✅ Autoplay — added ${addedCount} similar tracks.`,
				})],
			});
			setTimeout(() => loadingMsg.delete().catch(() => {}), 12_000);
		} catch (e) {
			logger.debug('QueueEnd', 'Could not edit autoplay message:', e);
		}
	}

	logger.info('QueueEnd', `Autoplay added ${addedCount} tracks to guild ${player.guildId}`);
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function isSpotifySource(track) {
	const uri    = track.info.uri?.toLowerCase()        || '';
	const source = track.info.sourceName?.toLowerCase() || '';
	return uri.includes('spotify.com') || source.includes('spotify') || source.includes('sp');
}

/**
 * Fetches similar tracks from Last.fm and resolves each one's Spotify
 * metadata **in parallel** using `Promise.all`.
 *
 * The original implementation awaited each `client.music.search` call
 * sequentially inside a for-loop, producing up to 6 serial network
 * roundtrips (≈ 300 ms each → up to 1.8 s just for recommendations).
 *
 * By running all searches concurrently we reduce worst-case latency to
 * roughly one roundtrip (~300 ms), regardless of how many tracks we fetch.
 *
 * @param {import('lavalink-client').Track} track
 * @param {import('discord.js').Client & { music: import('#controllers/AudioController').AudioController }} client
 * @param {number} [limit=6]  Max number of similar tracks to resolve.
 * @returns {Promise<Array<{ name: string, artist: string, url: string, match: number, trackInfo: import('lavalink-client').Track|null }>>}
 */
async function fetchRecommendations(track, client, limit = 6) {
	const artist = track.info.author || '';
	const title  = track.info.title  || '';
	if (!artist || !title) throw new Error('Missing artist or track info for autoplay');

	const params = new URLSearchParams({
		method:      'track.getsimilar',
		artist,
		track:       title,
		api_key:     LASTFM_API_KEY,
		format:      'json',
		autocorrect: '1',
		limit:       String(limit),
	});

	const response = await fetch(`${LASTFM_BASE_URL}?${params}`);
	if (!response.ok) throw new Error(`Last.fm API request failed: ${response.status}`);

	const data = await response.json();
	if (data.error) throw new Error(`Last.fm API error: ${data.message}`);

	const similarTracks = data.similartracks?.track;
	if (!similarTracks) return [];

	const tracks = Array.isArray(similarTracks) ? similarTracks : [similarTracks];
	const limited = tracks.slice(0, limit);

	// ── Parallel Spotify metadata resolution ──────────────────────────────
	// All search queries run concurrently; individual failures are suppressed
	// so that one bad track does not abort the entire recommendation set.
	const results = await Promise.all(
		limited.map(async (t) => {
			const name        = t.name;
			const artistName  = t.artist?.name || t.artist || '';
			const searchQuery = `${artistName} ${name}`;
			let trackInfo     = null;

			try {
				const result = await client.music.search(searchQuery, { source: 'spsearch' });
				if (result?.tracks?.length > 0) trackInfo = result.tracks[0];
			} catch (e) {
				logger.warn('QueueEnd', `Failed to search autoplay track: ${searchQuery}`, e);
			}

			return {
				name,
				artist:    artistName,
				url:       t.url,
				match:     parseFloat(t.match) || 0,
				trackInfo,
			};
		}),
	);

	return results;
}


function getPremiumStatus(guildId, userId) {
	if (!userId) return { hasPremium: false, maxSongs: config.queue.maxSongs.free };
	const status = db.hasAnyPremium(userId, guildId);
	return {
		hasPremium: !!status,
		type:       status ? status.type : 'free',
		maxSongs:   status ? config.queue.maxSongs.premium : config.queue.maxSongs.free,
	};
}

function clearStoredMessageIds(player) {
	player.set('nowPlayingMessageId',  null);
	player.set('nowPlayingChannelId',  null);
	player.set('stuckWarningMessageId', null);
	player.set('errorMessageId',        null);
	player.set('stuckTimeoutId',        null);
}

function logSessionStats(player) {
	try {
		const start = player.get('sessionStartTime');
		const totalTracks = player.get('totalTracksPlayed') || 0;
		const durationMs = start ? Date.now() - start : 0;
		const durationSec = (durationMs / 1000).toFixed(1);
		const autoplay = player.get('autoplayEnabled') || false;

		logger.info(
			'QueueEnd',
			`Session ended | guild=${player.guildId} ` +
			`totalTracksPlayed=${totalTracks} ` +
			`sessionDuration=${durationSec}s ` +
			`autoplay=${autoplay ? 'ON' : 'OFF'}`
		);

		logger.perf('QueueEnd', 'Session Performance', {
			guildId: player.guildId,
			totalTracksPlayed: totalTracks,
			durationMs: durationMs,
			autoplayEnabled: autoplay,
		});
	} catch (e) {
		logger.error('QueueEnd', 'Error logging session stats:', e);
	}
}