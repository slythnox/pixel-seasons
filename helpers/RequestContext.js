/**
 * @file RequestContext.js
 * @description Unified execution context passed to every command's `execute()`.
 *
 * Napster Music is slash-command-only, so this context always wraps a
 * `ChatInputCommandInteraction`. The `message` / `args` / `isMessage` fields
 * from the old dual-mode system have been removed.
 *
 * @example In a command file
 * async execute(ctx) {
 *   await ctx.reply({ content: 'Hello!' });
 *   const isPremium = await ctx.db.hasAnyPremium(ctx.userId, ctx.guildId);
 * }
 */

import { MessageFlags } from 'discord.js';

export class RequestContext {

	/** @type {import('discord.js').ChatInputCommandInteraction} */
	interaction;

	/** @type {import('discord.js').Client & { db: any, music: any, config: any, logger: any }} */
	client;

	/** @type {import('discord.js').Guild} */
	guild;

	/** @type {import('discord.js').User} */
	user;

	/** @type {import('discord.js').GuildMember} */
	member;

	/** @type {import('discord.js').TextChannel} */
	channel;

	/** @type {import('#controllers/PlaybackController').PlaybackController|null} */
	playerManager;

	/** @type {any} StoreManager singleton */
	db;

	/** @type {import('#controllers/AudioController').AudioController} */
	music;

	/** @type {object} Bot config */
	config;

	/** @type {object} Logger */
	logger;

	/**
	 * @param {object} opts
	 * @param {import('discord.js').ChatInputCommandInteraction}     opts.interaction
	 * @param {import('discord.js').Client}                          opts.client
	 * @param {import('#controllers/PlaybackController').PlaybackController|null} [opts.playerManager]
	 */
	constructor({ interaction, client, playerManager }) {
		this.interaction   = interaction;
		this.client        = client;
		this.guild         = interaction.guild;
		this.user          = interaction.user;
		this.member        = interaction.member;
		this.channel       = interaction.channel;
		this.playerManager = playerManager ?? null;

		// Convenience shortcuts
		this.db     = client.db;
		this.music  = client.music;
		this.config = client.config;
		this.logger = client.logger;
	}

	// ─── Identity shortcuts ────────────────────────────────────────────────

	/** @returns {string} */
	get guildId() { return this.guild?.id; }

	/** @returns {string} */
	get userId() { return this.user?.id; }

	/** @returns {import('discord.js').VoiceChannel|null} */
	get voiceChannel() { return this.member?.voice?.channel ?? null; }

	/** @returns {string|null} */
	get voiceChannelId() { return this.voiceChannel?.id ?? null; }

	// ─── Backward-compat alias ─────────────────────────────────────────────
	// Commands that destructure `{ pm }` still work.
	/** @returns {import('#controllers/PlaybackController').PlaybackController|null} */
	get pm() { return this.playerManager; }

	// ─── Reply helpers ─────────────────────────────────────────────────────

	/**
	 * Sends or follows-up the interaction reply.
	 * Handles already-replied / deferred states automatically.
	 *
	 * @param {import('discord.js').InteractionReplyOptions} payload
	 */
	async reply(payload) {
		if (this.interaction.replied || this.interaction.deferred) {
			return this.interaction.followUp(payload);
		}
		return this.interaction.reply(payload);
	}

	/**
	 * Defers the reply (shows "Bot is thinking…").
	 *
	 * @param {boolean} [ephemeral=false]
	 */
	async defer(ephemeral = false) {
		if (!this.interaction.replied && !this.interaction.deferred) {
			return this.interaction.deferReply({ ephemeral });
		}
	}

	/**
	 * Edits the original reply.
	 *
	 * @param {import('discord.js').InteractionEditReplyOptions} payload
	 */
	async edit(payload) {
		if (this.interaction.replied || this.interaction.deferred) {
			return this.interaction.editReply(payload);
		}
		return this.interaction.reply(payload);
	}

	/**
	 * Sends an ephemeral ComponentsV2 reply.
	 *
	 * @param {import('discord.js').ContainerBuilder} container
	 */
	async replyEphemeral(container) {
		return this.reply({
			components: [container],
			flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
		});
	}
}
