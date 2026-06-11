/**
 * @file NapsterClient.js
 * @description Main Discord client class for Napster Music.
 *
 * Extends discord.js `Client` with:
 * - Cluster-aware sharding (discord-hybrid-sharding)
 * - Lavalink music system (AudioController)
 * - Slash command loader (CommandRegistry)
 * - Event loader (ListenerLoader)
 * - Centralised database access (StoreManager)
 * - Graceful startup (`init`) and shutdown (`cleanup`)
 */

import { REST }                    from '@discordjs/rest';
import { ClusterClient, getInfo }  from 'discord-hybrid-sharding';
import {
	Client,
	GatewayIntentBits,
	Collection,
	Partials,
	Options,
} from 'discord.js';

import { config }          from '#config/config';
import { db }              from '#store/StoreManager';
import { CommandRegistry }  from '#controllers/CommandRegistry';
import { ListenerLoader }     from '#listeners/ListenerLoader';
import { AudioController }    from '#controllers/AudioController';
import { logger }          from '#helpers/ConsoleLogger';

// ─── Shard detection ──────────────────────────────────────────────────────────

let shardInfo = null;
try {
	shardInfo = getInfo();
} catch {
	// Running outside ClusterManager (e.g. direct `node index.js`).
}

// ─── NapsterClient ────────────────────────────────────────────────────────────

export class NapsterClient extends Client {
	/**
	 * @param {import('discord.js').ClientOptions} [extraOptions]
	 */
	constructor(extraOptions = {}) {
		const baseOptions = {
			intents: [
				GatewayIntentBits.Guilds,
				GatewayIntentBits.GuildMembers,
				GatewayIntentBits.GuildVoiceStates,
				GatewayIntentBits.GuildMessageReactions,
				GatewayIntentBits.GuildMessages,
				// MessageContent is NOT needed for direct mentions.
			],
			partials: [
				Partials.Channel,
				Partials.GuildMember,
				Partials.User,
			],
			// Minimal cache — critical for 100k+ guilds.
			makeCache: Options.cacheWithLimits({
				MessageManager:  50,  // NP messages only; small is fine
				PresenceManager:  0,  // Presence data is useless for a music bot
				UserManager:    100,
			}),
			failIfNotExists:  false,
			allowedMentions:  { parse: ['users', 'roles'], repliedUser: false },
			...extraOptions,
		};

		if (shardInfo) {
			baseOptions.shards     = shardInfo.SHARD_LIST;
			baseOptions.shardCount = shardInfo.TOTAL_SHARDS;
		}

		super(baseOptions);

		/** @type {import('discord-hybrid-sharding').ClusterClient|null} */
		this.cluster = shardInfo ? new ClusterClient(this) : null;

		/** @type {Collection<string, any>} */
		this.commands = new Collection();

		// ── Services ───────────────────────────────────────────────────────
		this.logger = logger;
		this.config = config;
		this.db     = db;

		/** @type {AudioController} */
		this.music    = new AudioController(this);
		this.lavalink = this.music.lavalink;

		/** @type {CommandRegistry} */
		this.commandHandler = new CommandRegistry(this);

		/** @type {ListenerLoader} */
		this.eventHandler = new ListenerLoader(this);

		// REST client for slash command deployment.
		this.rest = new REST({ version: '10' }).setToken(config.token);

		// Uptime tracking.
		this.startTime = Date.now();

		/**
		 * Registry of all background interval handles started during the bot's
		 * lifecycle (ready event, services, watchdogs). Cleared on cleanup().
		 * @type {ReturnType<typeof setInterval>[]}
		 */
		this._intervals = [];
	}

	// ─── Lifecycle ────────────────────────────────────────────────────────────

	async init() {
		logger.info('Napster', '🎵 Napster Music starting…');

		try {
			await this.eventHandler.loadAllEvents();
			await this.commandHandler.loadCommands();
			await this.login(config.token);
			logger.success('Napster', '🎵 Napster Music is online and ready!');
		} catch (error) {
			logger.error('Napster', '🎵 Fatal initialisation error', error);
			throw error;
		}
	}

	async cleanup() {
		logger.warn('Napster', '🎵 Starting graceful shutdown…');
		try {
			// Clear all background interval timers to prevent duplicate sweeps
			// and stale references when a cluster is respawned.
			for (const timer of this._intervals) {
				try { clearInterval(timer); } catch {}
			}
			this._intervals = [];

			// Clear all idle-destroy timers in AudioController.
			if (this.music?._idleTimers) {
				for (const timer of this.music._idleTimers.values()) {
					try { clearTimeout(timer); } catch {}
				}
				this.music._idleTimers.clear();
			}

			await this.db.closeAll();
			this.destroy();
			logger.success('Napster', '🎵 Shutdown complete.');
		} catch (error) {
			logger.error('Napster', '🎵 Error during shutdown', error);
		}
	}

	// ─── Getters ──────────────────────────────────────────────────────────────

	/** @returns {number} Milliseconds since the process started. */
	get uptime() {
		return Date.now() - this.startTime;
	}
}
