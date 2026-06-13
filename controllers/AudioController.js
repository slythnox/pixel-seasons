/**
 * @file AudioController.js
 * @description LavalinkManager wrapper for Napster Music.
 *
 * Responsibilities
 * ----------------
 * - Create and initialise the LavalinkManager.
 * - Create, connect, and return Lavalink players.
 * - Idle player cleanup (auto-destroy after configurable inactivity timeout).
 * - Node reconnect recovery (resume players after a node comes back online).
 * - Spotify/Lavalink search proxy.
 *
 * Architecture note: AudioController lives on `client.music`.  Commands access it
 * through their PlaybackController, which wraps a single player for one guild.
 */

import { LavalinkManager } from 'lavalink-client';
import { logger }          from '#helpers/ConsoleLogger';
import { config }          from '#config/config';
import { db }              from '#store/StoreManager';
import { metrics }         from '#helpers/Metrics';
import {
	startNodeHealthWatchdog,
	schedulePlayTimeout,
	cancelPlayTimeout,
} from './PlaybackWatchdog.js';


/** Default idle timeout before a player is auto-destroyed (ms). */
const DEFAULT_IDLE_TIMEOUT_MS = config.player?.idleTimeout ?? 300_000; // 5 minutes

export class AudioController {
	/**
	 * @param {import('discord.js').Client} client
	 */
	constructor(client) {
		this.client      = client;
		this.initialized = false;

		this.initialized = false;

		this._init();
	}

	// ─── Initialisation ───────────────────────────────────────────────────────

	_init() {
		try {
			this.lavalink = new LavalinkManager({
				nodes: config.nodes,

				sendToShard: (guildId, payload) => {
					if (this.client.cluster) {
						// Sharded: broadcast to the shard that owns this guild.
						return this.client.cluster.broadcastEval(
							(c, ctx) => {
								const guild = c.guilds.cache.get(ctx.guildId);
								if (guild) { guild.shard.send(ctx.payload); return true; }
								return false;
							},
							{ context: { guildId, payload } },
						);
					}
					// Unsharded: send directly.
					return this.client.guilds.cache.get(guildId)?.shard?.send(payload);
				},

				autoSkip:               true,
				autoSkipOnResolveError: true,
				emitNewSongsOnly:       false,

				client: {
					id:       config.clientId || this.client.user?.id,
					username: this.client.user?.username || 'Napster Music',
				},

				playerOptions: {
					maxErrorsPerTime: { threshold: 10_000, maxAmount: 3 },
					minAutoPlayMs:    10_000,
					applyVolumeAsFilter: false,
					clientBasedPositionUpdateInterval: 50,
					defaultSearchPlatform: 'spsearch',
					onDisconnect: {
						autoReconnect:  true,
						destroyPlayer:  false, // keep player alive on voice disconnect
					},
					useUnresolvedData: true,
				},

				queueOptions: {
					maxPreviousTracks: 10,
				},

				linksAllowed:    true,
				linksBlacklist:  [],
				linksWhitelist:  [],
			});

			// ── Mirror Discord ready → Lavalink init ──────────────────────────
			this.client.once('clientReady', async () => {
				logger.success('AudioController', `🎵 ${this.client.user.tag} — music system ready`);
				this.lavalink.init(this.client.user);
				this.initialized = true;
				logger.success('AudioController', 'Lavalink initialised successfully');

				// Start the background health watchdog 5 s after init,
				// giving Lavalink nodes time to report their first stats packet.
				// Store handle so cleanup() can clear it.
				setTimeout(() => {
					this._watchdogTimer = startNodeHealthWatchdog(this.lavalink, logger);
					if (this.client._intervals) this.client._intervals.push(this._watchdogTimer);
				}, 5_000);
			});


			// ── Node events ───────────────────────────────────────────────────
			this._registerNodeEvents();

		} catch (error) {
			logger.error('AudioController', '❌ FATAL: Failed to initialise music system', error);
			this.initialized = false;
		}
	}

	_registerNodeEvents() {
		this.lavalink.nodeManager.on('connect', node => {
			logger.success('LavalinkNode', `✅ Node "${node.id}" connected (${node.options.host}:${node.options.port})`);
		});

		this.lavalink.nodeManager.on('disconnect', (node, reason) => {
			logger.warn('LavalinkNode', `⚠️  Node "${node.id}" disconnected — reason: ${reason?.code ?? 'unknown'}`);
			this._migratePlayersFromNode(node);
		});

		this.lavalink.nodeManager.on('reconnecting', node => {
			logger.warn('LavalinkNode', `🔄 Node "${node.id}" reconnecting…`);
		});

		this.lavalink.nodeManager.on('error', (node, error) => {
			logger.error('LavalinkNode', `❌ Node "${node.id}" error`, error);
			this._migratePlayersFromNode(node);
		});

		// ── Node Failover Migration ───────────────────────────────────────────
		// Moves players from a dead node to the healthiest alternative.

		// ── Player recovery after node reconnect ──────────────────────────────
		// When a Lavalink node comes back online after a disconnect, any players
		// that were using it need to be resumed on the reconnected node.
		this.lavalink.nodeManager.on('resumed', (node, payload, players) => {
			logger.success(
				'LavalinkNode',
				`✅ Node "${node.id}" resumed — recovering ${players.size} player(s)`,
			);

			for (const player of players.values()) {
				this._recoverPlayer(player, node).catch(err =>
					logger.error('AudioController', `Failed to recover player for guild ${player.guildId}`, err),
				);
			}
		});
	}

	/**
	 * Migrates players away from a crashed or disconnected node.
	 * @param {import('lavalink-client').LavalinkNode} deadNode
	 */
	async _migratePlayersFromNode(deadNode) {
		const players = [...this.lavalink.players.values()].filter(p => p.node?.id === deadNode.id);
		if (!players.length) return;

		// Find fallback node offering minimum load (most capacity).
		// Exclude the dead node itself in case it's still technically in the array.
		const fallbackNodes = this.lavalink.nodeManager.leastUsedNodes()
			.filter(n => n.id !== deadNode.id && n.connected);

		const fallbackNode = fallbackNodes[0];
		if (!fallbackNode) {
			logger.error('AudioController', `[Failover] No healthy fallback nodes available to migrate ${players.length} players from ${deadNode.id}`);
			return;
		}

		logger.info('AudioController', `[Failover] Migrating ${players.length} players from dead node "${deadNode.id}" to failover node "${fallbackNode.id}"`);

		for (const player of players) {
			try {
				// Handle both api variations (lavalink-client typically uses changeNode)
				const moveFn = player.changeNode || player.moveNode;
				if (moveFn) {
					await moveFn.call(player, fallbackNode);
				}
			} catch (err) {
				logger.error('AudioController', `[Failover] Failed to migrate guild ${player.guildId}`, err);
			}
		}
	}

	/**
	 * Attempts to resume a player after a Lavalink node reconnects.
	 *
	 * @param {import('lavalink-client').Player} player
	 * @param {import('lavalink-client').LavalinkNode} node
	 */
	async _recoverPlayer(player, node) {
		try {
			const guildId = player.guildId;

			if (!player.connected) {
				await player.connect();
				logger.info('AudioController', `Reconnected player voice for guild ${guildId}`);
			}

			// If there was a track playing, resume it from the last known position.
			if (player.queue.current && !player.playing) {
				const resumePosition = player.position ?? 0;
				await player.play({ clientTrack: player.queue.current, position: resumePosition });
				logger.info(
					'AudioController',
					`Resumed playback for guild ${guildId} after node reconnect | ` +
					`track="${player.queue.current.info.title}" ` +
					`position=${(resumePosition / 1000).toFixed(1)}s`
				);
			}
		} catch (error) {
			logger.error('AudioController', `Player recovery failed for guild ${player.guildId}`, error);
		}
	}



	/**
	 * Arms a 20-second play-start hard timeout via PlaybackWatchdog.
	 * If `trackStart` never fires the track is skipped automatically.
	 *
	 * @param {import('lavalink-client').Player} player
	 */
	schedulePlayTimeout(player) {
		schedulePlayTimeout(player, logger);
	}

	/**
	 * Cancels a play-start hard timeout for `guildId`.
	 * *Must be called in the `trackStart` event.*
	 *
	 * @param {string} guildId
	 */
	cancelPlayTimeout(guildId) {
		cancelPlayTimeout(guildId);
	}

	// ─── Player factory ───────────────────────────────────────────────────────

	/**
	 * Creates (or returns the existing) Lavalink player for a guild.
	 *
	 * @param {{ guildId: string, textChannelId?: string, voiceChannelId?: string,
	 *            textChannel?: import('discord.js').TextChannel,
	 *            voiceChannel?: import('discord.js').VoiceChannel }} options
	 * @returns {Promise<import('lavalink-client').Player|null>}
	 */
	async createPlayer(options) {
		if (!this.initialized) {
			logger.error('AudioController', 'Cannot create player — not initialised');
			return null;
		}

		try {
			const { guildId, textId, voiceId } = this._parsePlayerOptions(options);

			if (!guildId || !textId || !voiceId) {
				logger.error('AudioController', 'Missing guild/text/voice IDs for player creation', { guildId, textId, voiceId });
				return null;
			}

			// FIX (Fix 6): Return existing player, but update channel references if the
			// caller provides new valid channel IDs. Without this, a player created in
			// channel A could remain pinned to channel A even after the user moves to
			// channel B — causing bot messages to go to the wrong channel or fail.
			const existing = this.lavalink.getPlayer(guildId);
			if (existing) {
				logger.debug('AudioController', `Returning existing player for guild ${guildId}`);
				if (textId && textId !== existing.textChannelId) {
					existing.textChannelId = textId;
					logger.debug('AudioController', `Updated textChannelId for guild ${guildId} → ${textId}`);
				}
				if (voiceId && voiceId !== existing.voiceChannelId) {
					existing.voiceChannelId = voiceId;
					logger.debug('AudioController', `Updated voiceChannelId for guild ${guildId} → ${voiceId}`);
				}
				return existing;
			}

			// Fetch guild default volume from database.
			let playerVolume = 100;
			try {
				playerVolume = db.guild.getDefaultVolume(guildId);
				if (isNaN(playerVolume) || playerVolume < 1 || playerVolume > 100) playerVolume = 100;
			} catch {
				logger.warn('AudioController', `Could not read default volume for guild ${guildId}, defaulting to 100`);
			}

			logger.info('AudioController', `Creating player for guild ${guildId} at volume ${playerVolume}`);

			const player = await this.lavalink.createPlayer({
				guildId,
				voiceChannelId:      voiceId,
				textChannelId:       textId,
				selfDeaf:            true,
				selfMute:            false,
				volume:              playerVolume,
				instaUpdateFiltersFix: true,
				applyVolumeAsFilter: false,
			});

			if (!player) {
				logger.error('AudioController', `Lavalink returned null player for guild ${guildId}`);
				return null;
			}

			if (!player.connected) await player.connect();

			logger.success('AudioController', `Player ready for guild ${guildId}`);
			return player;
		} catch (error) {
			logger.error('AudioController', `Error creating player for guild ${options?.guildId ?? 'unknown'}`, error);
			return null;
		}
	}

	// ─── Search ───────────────────────────────────────────────────────────────

	/**
	 * Searches Lavalink for tracks matching `query`.
	 *
	 * @param {string} query
	 * @param {{ source?: string, requester?: import('discord.js').User|object, limit?: number }} [options]
	 * @returns {Promise<import('lavalink-client').SearchResult|null>}
	 */
	async search(query, options = {}) {
		if (!this.initialized) {
			logger.error('AudioController', 'Cannot search — not initialised');
			return null;
		}

		const start = Date.now();
		const { source = 'spsearch', requester } = options;
		try {
			const nodes = this.lavalink.nodeManager.leastUsedNodes('memory');

			if (!nodes.length) {
				logger.error('AudioController', 'No Lavalink node available for search');
				metrics.increment('lavalink_search_error_total', { source, reason: 'no_nodes' });
				return null;
			}

			// Try nodes one by one with a fast 5s timeout to prevent hanging the user
			for (const node of nodes) {
				try {
					let searchTimeoutId;
					const timeoutPromise = new Promise((_, reject) => {
						searchTimeoutId = setTimeout(() => reject(new Error('SEARCH_TIMEOUT')), 5000);
					});

					const result = await Promise.race([
						node.search({ query, source }, requester),
						timeoutPromise
					]).finally(() => clearTimeout(searchTimeoutId));

					const duration = Date.now() - start;
					if (result?.tracks?.length) {
						metrics.increment('lavalink_search_success_total', { source });
						metrics.recordLatency('lavalink_search_duration_ms', duration, { source });
						return result;
					}
					
					// Return null if search succeeded but found nothing (don't failover for valid empty results)
					metrics.increment('lavalink_search_empty_total', { source });
					metrics.recordLatency('lavalink_search_duration_ms', duration, { source });
					return null;
				} catch (err) {
					logger.warn('AudioController', `Node ${node.id} failed search for "${query}", trying next node...`);
					continue; // Try the next least-used node
				}
			}

			const duration = Date.now() - start;
			metrics.increment('lavalink_search_error_total', { source, reason: 'all_nodes_failed' });
			metrics.recordLatency('lavalink_search_duration_ms', duration, { source });
			logger.error('AudioController', `All nodes failed search for query "${query}"`);
			return null;
		} catch (error) {
			const duration = Date.now() - start;
			metrics.increment('lavalink_search_error_total', { source, reason: 'fatal_error' });
			metrics.recordLatency('lavalink_search_duration_ms', duration, { source });
			logger.error('AudioController', `Search error for query "${query}"`, error);
			return null;
		}
	}

	// ─── Getters ──────────────────────────────────────────────────────────────

	/**
	 * Returns the active Lavalink player for a guild, or `undefined`.
	 *
	 * @param {string} guildId
	 * @returns {import('lavalink-client').Player|undefined}
	 */
	getPlayer(guildId) {
		if (!this.initialized) return undefined;
		return this.lavalink.getPlayer(guildId);
	}

	// ─── 24/7 mode ────────────────────────────────────────────────────────────

	/**
	 * @param {string} guildId
	 * @returns {boolean}
	 */
	async is247ModeEnabled(guildId) {
		const settings = db.guild.get247Settings(guildId);
		return settings.enabled === true;
	}

	// ─── Utility ──────────────────────────────────────────────────────────────

	/** @deprecated Use `formatTrackDuration` from `utils/formatters.js` instead. */
	formatMS_HHMMSS(ms) {
		if (!ms || ms === 0) return '0:00';
		const s = Math.floor(ms / 1000);
		const h = Math.floor(s / 3600);
		const m = Math.floor((s % 3600) / 60);
		const r = s % 60;
		return h > 0
			? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
			: `${m}:${String(r).padStart(2, '0')}`;
	}

	/**
	 * @param {string} guildId
	 * @returns {number}
	 */
	getDefaultVolume(guildId) {
		try {
			return db.guild.getDefaultVolume(guildId);
		} catch {
			return 100;
		}
	}

	/**
	 * @param {string} guildId
	 * @param {number} volume
	 * @returns {boolean}
	 */
	setDefaultVolume(guildId, volume) {
		try {
			db.guild.setDefaultVolume(guildId, volume);
			logger.success('AudioController', `Default volume → ${volume} for guild ${guildId}`);
			return true;
		} catch (error) {
			logger.error('AudioController', `Failed to set default volume for guild ${guildId}`, error);
			return false;
		}
	}

	// ─── Private helpers ──────────────────────────────────────────────────────

	_parsePlayerOptions(options) {
		if (options.guildId && options.textChannelId && options.voiceChannelId) {
			return { guildId: options.guildId, textId: options.textChannelId, voiceId: options.voiceChannelId };
		}
		if (options.guildId && options.textChannel && options.voiceChannel) {
			return { guildId: options.guildId, textId: options.textChannel.id, voiceId: options.voiceChannel.id };
		}
		logger.error('AudioController', 'Invalid player options', options);
		return {};
	}
}
