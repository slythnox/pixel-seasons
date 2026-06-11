/**
 * @file RequestGuards.js
 * @description Unified pre-execution guard pipeline for Napster Music.
 *
 * Architecture Improvements
 * ─────────────────────────
 * 1. Optimized guard pipelines to run on in-memory ThrottleManager.
 * 2. Removed prefix compatibility code.
 * 3. Structured caching of premium data to prevent database overload.
 *
 * Usage in event handlers:
 *   const ctx = await runGuards(interaction, command, { client });
 *   if (!ctx) return;   // blocked — reply already sent
 *   await command.execute(ctx);
 */

import { PermissionsBitField } from 'discord.js';

import { config }            from '#config/config';
import { db }                from '#store/StoreManager';
import { Cache }             from '#helpers/InMemoryCache';
import { RequestContext }     from '#helpers/RequestContext';
import { cooldownManager }   from '#helpers/ThrottleManager';
import { PlaybackController }     from '#controllers/PlaybackController';
import {
	canUseCommand,
	getMissingBotPermissions,
	hasPremiumAccess,
	inSameVoiceChannel,
} from '#helpers/PermissionChecker';
import {
	sendCooldownError,
	sendError,
	sendPremiumError,
} from '#helpers/ResponseHandler';
import { logger } from '#helpers/ConsoleLogger';

// ─── Module-level caches ──────────────────────────────────────────────────────

/** Premium status cache — `"userId:guildId"` → premium object | `false` */
const premiumCache   = new Cache(60_000);   // 60 s

/** Blacklist cache — `"user:userId"` | `"guild:guildId"` → boolean */
const blacklistCache = new Cache(120_000);  // 2 min

// ─── Cache invalidation helpers ───────────────────────────────────────────────

/**
 * Call immediately after granting or revoking premium so the cache doesn't
 * serve stale data for up to 60 s.
 *
 * @param {string} userId
 * @param {string} [guildId]
 */
export function invalidatePremiumCache(userId, guildId) {
	if (userId) premiumCache.deleteByPrefix(`${userId}:`);
	// Keys are formatted as 'userId:guildId' — guild invalidation requires suffix match.
	if (guildId) premiumCache.deleteBySuffix(`:${guildId}`);
}

/**
 * @param {'user'|'guild'} type
 * @param {string} id
 */
export function invalidateBlacklistCache(type, id) {
	blacklistCache.delete(`${type}:${id}`);
}

// ─── Context extraction ───────────────────────────────────────────────────────

function resolveRawContext(interaction) {
	return {
		userId:  interaction.user?.id,
		guildId: interaction.guild?.id,
		member:  interaction.member,
		channel: interaction.channel,
	};
}

// ─── Individual guards ────────────────────────────────────────────────────────
// Return true = BLOCKED (reply already sent).  Return false = OK.

async function guardBlacklist(interaction, ctx) {
	const userKey  = `user:${ctx.userId}`;
	const guildKey = `guild:${ctx.guildId}`;

	let userBl = blacklistCache.get(userKey);
	if (userBl === undefined) {
		userBl = Boolean(db.isUserBlacklisted(ctx.userId));
		blacklistCache.set(userKey, userBl);
	}

	let guildBl = blacklistCache.get(guildKey);
	if (guildBl === undefined) {
		guildBl = Boolean(db.isGuildBlacklisted(ctx.guildId));
		blacklistCache.set(guildKey, guildBl);
	}

	if (userBl || guildBl) {
		await sendError(interaction, 'Access Denied', 'You are not permitted to use this bot.');
		return true;
	}
	return false;
}

async function guardMaintenance(interaction, command, ctx) {
	if (command.maintenance && !config.ownerIds?.includes(ctx.userId)) {
		await sendError(interaction, 'Under Maintenance', 'This command is temporarily unavailable.');
		return true;
	}
	return false;
}

async function guardOwnerOnly(interaction, command, ctx) {
	if (command.ownerOnly && !config.ownerIds?.includes(ctx.userId)) {
		return true; // Silent block
	}
	return false;
}

async function guardBotFarm(interaction, command, ctx) {
	const farmCfg = config.features?.botFarmProtection;
	if (!farmCfg?.enabled) return false;
	if (config.ownerIds?.includes(ctx.userId)) return false;

	if (ctx.guildId) {
		const guild      = interaction.client.guilds.cache.get(ctx.guildId);
		const minMembers = farmCfg.minMembers ?? 5;
		if (guild && guild.memberCount < minMembers) return true;
	}
	return false;
}

async function guardUserPermissions(interaction, command, ctx) {
	if (!canUseCommand(ctx.member, command)) {
		const names = new PermissionsBitField(command.userPermissions).toArray().join(', ');
		await sendError(interaction, 'Insufficient Permissions', `You need: \`${names}\``);
		return true;
	}
	return false;
}

async function guardBotPermissions(interaction, command, ctx) {
	if (!command.permissions?.length) return false;
	const missing = getMissingBotPermissions(ctx.channel, command.permissions);
	if (missing.length > 0) {
		await sendError(interaction, 'Missing Bot Permissions', `I need: \`${missing.join(', ')}\``);
		return true;
	}
	return false;
}

async function guardPremium(interaction, command, ctx) {
	const cacheKey = `${ctx.userId}:${ctx.guildId}`;
	const premiumStatus = await premiumCache.getOrSet(
		cacheKey,
		() => db.hasAnyPremium(ctx.userId, ctx.guildId),
	);

	if (command.userPrem  && !hasPremiumAccess(ctx.userId, ctx.guildId, 'user',  premiumStatus)) {
		await sendPremiumError(interaction, 'user');
		return true;
	}
	if (command.guildPrem && !hasPremiumAccess(ctx.userId, ctx.guildId, 'guild', premiumStatus)) {
		await sendPremiumError(interaction, 'guild');
		return true;
	}
	if (command.anyPrem   && !hasPremiumAccess(ctx.userId, ctx.guildId, 'any',   premiumStatus)) {
		await sendPremiumError(interaction, 'user');
		return true;
	}
	return false;
}

async function guardVoiceChannel(interaction, command, ctx) {
	if (command.voiceRequired && !ctx.member?.voice?.channel) {
		await sendError(interaction, 'Voice Channel Required', 'You must be in a voice channel to use this command.');
		return true;
	}
	return false;
}

async function guardSameVoiceChannel(interaction, command, ctx) {
	if (!command.sameVoiceRequired) return false;
	const botMember = ctx.member?.guild?.members?.me;
	if (botMember?.voice?.channel && !inSameVoiceChannel(ctx.member, botMember)) {
		await sendError(
			interaction,
			'Wrong Voice Channel',
			`You must be in the same voice channel as me: **${botMember.voice.channel.name}**.`,
		);
		return true;
	}
	return false;
}

async function guardPlayerRequired(interaction, command, ctx, music) {
	if (!command.playerRequired) return false;
	if (!music.getPlayer(ctx.guildId)) {
		await sendError(interaction, 'No Player Active', 'There is no music player in this server. Use `/play` to start one.');
		return true;
	}
	return false;
}

async function guardPlayingRequired(interaction, command, ctx, music) {
	if (!command.playingRequired) return false;
	const player = music.getPlayer(ctx.guildId);
	if (!player?.queue?.current) {
		await sendError(interaction, 'Nothing Playing', 'There is no track currently playing. Use `/play` to start one.');
		return true;
	}
	return false;
}

async function guardCooldown(interaction, command, ctx) {
	// Get cached premium status (may be undefined on first call — that's fine,
	// we fall back to a DB read only when the cache is cold).
	const cached     = premiumCache.get(`${ctx.userId}:${ctx.guildId}`);
	const hasPremium = cached !== undefined ? Boolean(cached) : Boolean(db.hasAnyPremium(ctx.userId, ctx.guildId));

	const secondsLeft = cooldownManager.check(ctx.userId, command, hasPremium);
	if (!secondsLeft) return false;

	// Record violation and conditionally show notification.
	cooldownManager.recordViolation(ctx.userId, interaction);

	if (cooldownManager.shouldNotify(ctx.userId, command.name)) {
		await sendCooldownError(interaction, secondsLeft, hasPremium);
	}
	return true;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Runs every pre-execution guard in order.
 *
 * Returns a `RequestContext` when all guards pass, or `null` if blocked
 * (the error reply has already been sent to the user).
 *
 * @param {import('discord.js').ChatInputCommandInteraction} interaction
 * @param {import('#engine/BaseCommand').Command} command
 * @param {{ client: any }} options
 * @returns {Promise<RequestContext|null>}
 */
export async function runGuards(interaction, command, { client }) {
	const raw   = resolveRawContext(interaction);
	const music = client.music;

	// Cheapest / most common guards first.
	if (await guardCooldown(interaction, command, raw))                return null;
	if (await guardBotFarm(interaction, command, raw))                 return null;
	if (await guardBlacklist(interaction, raw))                        return null;
	if (await guardMaintenance(interaction, command, raw))             return null;
	if (await guardOwnerOnly(interaction, command, raw))               return null;
	if (await guardUserPermissions(interaction, command, raw))         return null;
	if (await guardBotPermissions(interaction, command, raw))          return null;
	if (await guardPremium(interaction, command, raw))                 return null;
	if (await guardVoiceChannel(interaction, command, raw))            return null;
	if (await guardSameVoiceChannel(interaction, command, raw))        return null;
	if (await guardPlayerRequired(interaction, command, raw, music))   return null;
	if (await guardPlayingRequired(interaction, command, raw, music))  return null;

	// All guards passed — stamp cooldown.
	cooldownManager.set(raw.userId, command);

	// Build PlaybackController if the command needs direct player access.
	let playerManager = null;
	if (command.playerRequired || command.playingRequired) {
		const rawPlayer = music.getPlayer(raw.guildId);
		if (rawPlayer) playerManager = new PlaybackController(rawPlayer);
	}

	// FIX (Fix 19): client.logger.info() throws if client.logger is undefined.
	// Use the module-level imported logger which is always available.
	logger.info(
		'CommandUsage',
		`[guild:${raw.guildId}] [user:${raw.userId}] → /${command.name}`,
	);

	return new RequestContext({ interaction, client, playerManager });
}
