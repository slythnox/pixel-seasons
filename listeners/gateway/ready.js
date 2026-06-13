/**
 * @file ready.js
 * @description clientReady event for Napster Music.
 *
 * On startup:
 * 1. Deploys slash commands (hash-gated, cluster-0 only)
 * 2. Starts background premium expiry service
 * 3. Initialises 24/7 voice reconnection (if enabled)
 * 4. Sets rotating presence
 */

import { ActivityType }             from 'discord.js';
import { logger }                   from '#helpers/ConsoleLogger';
import { brand, config }            from '#config/config';
import { db }                       from '#store/StoreManager';
import { deploySlashCommands }      from '#helpers/CommandDeployer';
import { startPremiumExpiryService } from '#jobs/PremiumExpiryJob';

export default {
	name: 'clientReady',
	once: true,
	async execute(client) {
		const { user, guilds } = client;

		logger.success('Napster', `🎵 Logged in as ${user.tag}`);
		logger.info('Napster', `🎵 Serving ${guilds.cache.size} guild(s) — ${brand.name} v${brand.version}`);

		// ── Interval registry for lifecycle cleanup ────────────────────────
		// All long-lived timers are registered here so cleanup() can clear them.
		if (!client._intervals) client._intervals = [];

		// ── Slash command deployment (hash-gated) ─────────────────────────
		await deploySlashCommands(client);

		// ── Background premium expiry sweep ───────────────────────────────
		// Replaces the old per-message DB check — now runs every 30 minutes.
		const premiumTimer = startPremiumExpiryService(db, logger);
		if (premiumTimer) client._intervals.push(premiumTimer);

		// ── 24/7 voice reconnection ───────────────────────────────────────
		if (config.features.stay247) {
			logger.info('247Mode', 'Waiting 10s for Lavalink before initialising 24/7 mode…');
			const startup247Timer = setTimeout(async () => {
				await initialize247Mode(client);
				const checkTimer = setInterval(() => check247Connections(client), config.player.stay247.checkInterval);
				checkTimer.unref?.();
				client._intervals.push(checkTimer);
			}, 10_000);
			startup247Timer.unref?.();
			client._intervals.push(startup247Timer);
		}

		// ── Rotating presence ─────────────────────────────────────────────
		const activities = [
			{ name: `🎵 ${brand.name}`,          type: ActivityType.Custom },
			{ name: `🎧 /play music`,             type: ActivityType.Listening },
			{ name: `🔊 ${guilds.cache.size} servers`, type: ActivityType.Custom },
			{ name: `✨ ${brand.premiumTier}`,    type: ActivityType.Custom },
		];

		let idx = 0;
		const rotate = () => {
			const act = activities[idx++ % activities.length];
			user.setActivity(act.name, { type: act.type });
		};
		rotate();
		const presenceTimer = setInterval(rotate, 10 * 60_000); // Every 10 min
		presenceTimer.unref?.();
		client._intervals.push(presenceTimer);

		user.setStatus(config.status?.onlineStatus || 'online');
	},
};


// ─── 24/7 Helpers ────────────────────────────────────────────────────────────

/**
 * Returns the Discord shard ID for a given guild snowflake.
 * Standard Discord snowflake bit math: (guildId >> 22) % totalShards
 *
 * @param {string} guildId     - Discord guild ID (snowflake string).
 * @param {number} totalShards - Total number of shards spawned by the manager.
 * @returns {number} Zero-based shard index.
 */
function getShardForGuild(guildId, totalShards) {
	return Number((BigInt(guildId) >> 22n) % BigInt(totalShards));
}

/**
 * Returns `true` only if the given guild belongs to one of the shards managed
 * by the current cluster process.
 *
 * When `client.cluster` is absent (no sharding / local dev), every guild is
 * considered local so the 24/7 boot sequence still works.
 *
 * @param {import('discord.js').Client} client
 * @param {string} guildId
 * @returns {boolean}
 */
function isGuildOnCurrentCluster(client, guildId) {
	if (!client.cluster) return true; // No sharding — all guilds are local.

	const totalShards = client.cluster.info?.TOTAL_SHARDS ?? client.options.shardCount;
	if (!totalShards) return true; // Can't determine — safe fallback.

	const shardId   = getShardForGuild(guildId, totalShards);
	const shardList = client.cluster.info?.SHARD_LIST ?? [];
	return shardList.includes(shardId);
}

async function initialize247Mode(client) {
	try {
		const guilds247 = db.guild.getValid247Guilds();
		logger.info('247Mode', `Found ${guilds247.length} guild(s) with 24/7 enabled`);
		if (!guilds247.length) return;

		// Only process guilds owned by THIS cluster to prevent cross-cluster DB wipes.
		const ownedGuilds = guilds247.filter(g => isGuildOnCurrentCluster(client, g.id));
		logger.info('247Mode', `This cluster owns ${ownedGuilds.length}/${guilds247.length} 24/7 guild(s)`);
		if (!ownedGuilds.length) return;

		// Stagger reconnects by 2 s each to avoid flooding Lavalink.
		for (let i = 0; i < ownedGuilds.length; i++) {
			const reconnectTimer = setTimeout(() => connect247Guild(client, ownedGuilds[i]).catch(err =>
				logger.error('247Mode', `Failed to connect guild ${ownedGuilds[i].id}`, err)
			), i * 2_000);
			reconnectTimer.unref?.();
			client._intervals?.push(reconnectTimer);
		}

		logger.success('247Mode', '24/7 mode initialisation scheduled');
	} catch (error) {
		logger.error('247Mode', 'Failed to initialise 24/7 mode', error);
	}
}

async function connect247Guild(client, guildData) {
	// Guard: only act on guilds that belong to this cluster's shard range.
	// If a guild is not in this cluster's cache, it belongs to another cluster.
	// Disabling its 24/7 mode here would corrupt the database for that cluster.
	if (!isGuildOnCurrentCluster(client, guildData.id)) {
		logger.debug('247Mode', `Guild ${guildData.id} belongs to another cluster — skipping`);
		return;
	}

	const guild = client.guilds.cache.get(guildData.id);
	if (!guild) {
		logger.warn('247Mode', `Guild ${guildData.id} not in cache for this cluster — skipping (not disabling)`);
		return;
	}

	const voiceChannel = guild.channels.cache.get(guildData.stay_247_voice_channel);
	if (!voiceChannel || voiceChannel.type !== 2) {
		logger.warn('247Mode', `Invalid voice channel for ${guild.name} — disabling 24/7`);
		db.guild.set247Mode(guild.id, false);
		return;
	}

	const textChannel = guild.channels.cache.get(guildData.stay_247_text_channel) ?? voiceChannel;

	// If player already exists and is in the right channel, just tag it.
	const existing = client.music?.getPlayer(guild.id);
	if (existing?.voiceChannelId) {
		existing.set('247Mode', true);
		existing.set('247VoiceChannel', voiceChannel.id);
		return;
	}

	const botMember = guild.members.cache.get(client.user.id);
	if (!voiceChannel.permissionsFor(botMember).has(['Connect', 'Speak'])) {
		logger.warn('247Mode', `Missing Connect/Speak in ${voiceChannel.name} (${guild.name})`);
		return;
	}

	// FIX (Fix 2): createPlayer() is async — must await or player is a Promise,
	// causing "player.set is not a function" crashes on 24/7 reconnect.
	const player = await client.music.createPlayer({
		guildId:        guild.id,
		textChannelId:  textChannel.id,
		voiceChannelId: voiceChannel.id,
		selfMute:       false,
		selfDeaf:       true,
		volume:         db.guild.getDefaultVolume(guild.id),
	});

	if (!player) {
		logger.warn('247Mode', `createPlayer returned null for ${guild.name} — skipping`);
		return;
	}

	player.set('247Mode', true);
	player.set('247VoiceChannel', voiceChannel.id);
	player.set('247TextChannel', textChannel.id);

	logger.success('247Mode', `Connected to ${voiceChannel.name} in ${guild.name}`);
}

async function check247Connections(client) {
	try {
		const guilds247 = db.guild.getValid247Guilds();
		for (const guildData of guilds247) {
			try {
				await checkSingle247(client, guildData);
			} catch (err) {
				logger.error('247Mode', `Error checking guild ${guildData.id}`, err);
			}
		}
	} catch (error) {
		logger.error('247Mode', 'Error in 24/7 connection check', error);
	}
}

async function checkSingle247(client, guildData) {
	// Guard: only check guilds that belong to this cluster's shard range.
	// Without this guard, every cluster's periodic sweep would wipe 24/7
	// settings for guilds managed by other clusters (they return undefined
	// from the local cache).
	if (!isGuildOnCurrentCluster(client, guildData.id)) return;

	const guild = client.guilds.cache.get(guildData.id);
	// Guild missing from LOCAL cache for THIS cluster — another cluster may have it.
	// Never disable 24/7 in this case; log and skip silently.
	if (!guild) {
		logger.debug('247Mode', `Guild ${guildData.id} not in local cache — skipping check`);
		return;
	}

	const voiceChannel = guild.channels.cache.get(guildData.stay_247_voice_channel);
	if (!voiceChannel || voiceChannel.type !== 2) {
		// Voice channel is genuinely gone — safe to disable.
		db.guild.set247Mode(guild.id, false);
		return;
	}

	const player = client.music?.getPlayer(guild.id);
	if (player?.voiceChannelId === voiceChannel.id) {
		player.set('247Mode', true);
		return;
	}

	// Player missing or in wrong channel — reconnect.
	logger.info('247Mode', `Reconnecting ${voiceChannel.name} in ${guild.name}`);
	try {
		if (player && player.voiceChannelId !== voiceChannel.id) {
			await player.destroy();
		}

		const textChannel = guild.channels.cache.get(guildData.stay_247_text_channel) ?? voiceChannel;
		// FIX (Fix 2): await createPlayer — without this, newPlayer is a Promise,
		// and newPlayer.connected / newPlayer.set() throw immediately.
		const newPlayer = await client.music.createPlayer({
			guildId:        guild.id,
			textChannelId:  textChannel.id,
			voiceChannelId: voiceChannel.id,
			selfMute:       false,
			selfDeaf:       true,
			volume:         db.guild.getDefaultVolume(guild.id),
		});
		if (!newPlayer) {
			logger.warn('247Mode', `createPlayer returned null during reconnect for ${guild.name} — aborting`);
			return;
		}
		if (!newPlayer.connected) await newPlayer.connect();
		newPlayer.set('247Mode', true);
		newPlayer.set('247VoiceChannel', voiceChannel.id);

		logger.success('247Mode', `Reconnected to ${voiceChannel.name} in ${guild.name}`);
	} catch (err) {
		logger.error('247Mode', `Reconnect failed for ${guild.name}`, err);
	}
}
