/**
 * @file ConsoleUI.js
 * @description Napster Music — telemetry-style control panel and UI card builder.
 *
 * Design philosophy: Spaceship subsystem, F1 telemetry, classified workstation HUD.
 * Uses monospaced frames, tactical brackets, high-contrast cyan, and clean layouts.
 */

import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ContainerBuilder,
	MessageFlags,
	SectionBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	ThumbnailBuilder,
} from 'discord.js';

import { brand } from '#config/config';

// ─── Brand Telemetry Accent ───────────────────────────────────────────────────
export const NAPSTER_CYAN = 0x00FFD2;

// Helper to translate traditional wording into telemetry terms
function telemetryHeader(header) {
	if (!header) return '';
	let h = header.toString();
	
	// Emojis mapping or stripping if we want clean tech look
	h = h.replace(/✅/g, '[✔]').replace(/❌/g, '[✘]').replace(/⏳/g, '[⏳]').replace(/💎/g, '[💎]');
	
	// Term translations
	h = h.replace(/Added to Queue/gi, 'TRACK_REGISTERED');
	h = h.replace(/Now Playing/gi, 'ACTIVE_AUDIO_STREAM');
	h = h.replace(/Playing Playlist/gi, 'ACTIVE_PLAYLIST_STREAM');
	h = h.replace(/Queued Playlist/gi, 'PLAYLIST_REGISTERED');
	h = h.replace(/Playing/gi, 'ACTIVE_AUDIO_STREAM');
	h = h.replace(/Queued/gi, 'TRACK_REGISTERED');
	h = h.replace(/Music Player/gi, 'AUDIO CONTROL SUBSYSTEM');
	h = h.replace(/Queue/gi, 'PLAYBACK_BUFFER');
	
	return h;
}

// ─── Base card builder ────────────────────────────────────────────────────────

/**
 * Build a minimal single-section container card with monospaced telemetry styling.
 *
 * @param {object} opts
 * @param {string}  opts.header      Header line (translated to telemetry).
 * @param {string}  [opts.body]      Optional body text.
 * @param {string}  [opts.thumbnail] Optional thumbnail URL.
 * @param {boolean} [opts.accent]    Apply the Napster cyan side-accent.
 * @returns {ContainerBuilder}
 */
export function buildCard({ header, body, thumbnail, accent = false }) {
	const container = new ContainerBuilder();
	if (accent) container.setAccentColor(NAPSTER_CYAN);

	container.addTextDisplayComponents(
		new TextDisplayBuilder().setContent(telemetryHeader(header)),
	);

	if (body || thumbnail) {
		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
		);

		const section = new SectionBuilder();
		if (body)      section.addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
		if (thumbnail) section.setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnail));

		container.addSectionComponents(section);
	}

	return container;
}

// ─── Standard response cards ──────────────────────────────────────────────────

/**
 * One-line success card.
 * @param {string} message
 * @returns {ContainerBuilder}
 */
export function buildSuccessCard(message) {
	return buildCard({ header: `[✔ STATUS_OK] ${message}` });
}

/**
 * One-line error card.
 * @param {string} message
 * @returns {ContainerBuilder}
 */
export function buildErrorCard(message) {
	return buildCard({ header: `[✘ SECURE_FAIL] ${message}` });
}

/**
 * One-line loading card.
 * @param {string} message
 * @returns {ContainerBuilder}
 */
export function buildLoadingCard(message) {
	return buildCard({ header: `[⏳ INITIALIZING] ${message}` });
}

/**
 * Napster Premium required card.
 * @param {string} [featureHint]  Short description of the locked feature.
 * @returns {ContainerBuilder}
 */
export function buildPremiumCard(featureHint) {
	const body = featureHint
		? `${featureHint}\n-# Upgrade to **${brand.premiumTier}** to unlock this telemetry module.`
		: `-# Upgrade to **${brand.premiumTier}** to unlock this telemetry module.`;

	return buildCard({
		header: `[💎 TIER_RESTRICTION] **${brand.premiumTier.toUpperCase()} REQUIRED**`,
		body,
		accent: true,
	});
}

// ─── Track card ───────────────────────────────────────────────────────────────

/**
 * Compact track card — used for queue confirmations, skip feedback, etc.
 *
 * @param {object} opts
 * @param {string}         opts.header    Card header text.
 * @param {object}         opts.track     Lavalink track object.
 * @param {string}         [opts.subtext] Small sub-line below artist.
 * @param {boolean}        [opts.accent]  Apply cyan accent.
 * @returns {ContainerBuilder}
 */
export function buildTrackCard({ header, track, subtext, accent = false }) {
	const title   = track.info.title;
	const artist  = track.info.author  || 'Unknown Artist';
	const artwork = track.info.artworkUrl;
	const uri     = track.info.uri     || 'https://discord.com';

	let formattedBody = `\`\`\`\n` +
		`REG_ID   : ${track.info.identifier || 'UNKNOWN'}\n` +
		`TITLE    : ${title.slice(0, 40)}\n` +
		`AUTHOR   : ${artist.slice(0, 40)}\n` +
		`DURATION : ${formatTime(track.info.duration)}\n`;
	
	if (subtext) {
		formattedBody += `META     : ${subtext}\n`;
	}
	
	formattedBody += `\`\`\`\n[SOURCE_LINK](${uri})`;

	return buildCard({ header, body: formattedBody, thumbnail: artwork, accent });
}

// Helper to format track duration nicely in monospaced logs
function formatTime(ms) {
	if (!ms || ms <= 0) return 'LIVE';
	const totalSeconds = Math.floor(ms / 1000);
	const minutes = Math.floor(totalSeconds / 60);
	const seconds = totalSeconds % 60;
	return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

// ─── Now Playing card ─────────────────────────────────────────────────────────

/**
 * Build the Now Playing telemetry card with custom controls.
 *
 * @param {object} track     Lavalink track object.
 * @param {object} requester Discord user object (may be null for autoplay).
 * @returns {ContainerBuilder}
 */
export function buildNowPlayingCard(track, requester) {
	const title   = track.info.title;
	const artist  = track.info.author  || 'Unknown Artist';
	const artwork = track.info.artworkUrl;
	const uri     = track.info.uri     || 'https://discord.com';
	const who     = requester?.username ?? 'AUTOPLAY';

	const container = new ContainerBuilder().setAccentColor(NAPSTER_CYAN);

	const monitorText =
		`\`\`\`\n` +
		`[NAPSTER SYSTEMS // ACTIVE_AUDIO_STREAM]\n` +
		`--------------------------------------------------\n` +
		`STATUS   : OPERATIONAL | PORT: 2333 | SECURE: YES\n` +
		`TITLE    : ${title.slice(0, 40)}\n` +
		`ARTIST   : ${artist.slice(0, 40)}\n` +
		`OPERATOR : ${who.toUpperCase()}\n` +
		`SOURCE   : ${track.info.sourceName?.toUpperCase() || 'UNKNOWN'}\n` +
		`--------------------------------------------------\n` +
		`\`\`\`` +
		`### [${title}](${uri})`;

	// ── Track section ────────────────────────────────────────────────────────
	container.addSectionComponents(
		new SectionBuilder()
			.addTextDisplayComponents(
				new TextDisplayBuilder().setContent(monitorText),
			)
			.setThumbnailAccessory(new ThumbnailBuilder().setURL(artwork)),
	);

	container.addSeparatorComponents(new SeparatorBuilder());

	// ── Select row (queue options) ────────────────────────────────────────────
	container.addActionRowComponents(
		new ActionRowBuilder().addComponents(
			new StringSelectMenuBuilder()
				.setCustomId('telemetry.controls_select')
				.setPlaceholder('[AUDIO CONTROL SUBSYSTEM - SETTINGS]')
				.addOptions([
					{ label: 'Shuffle Playback Buffer',  description: 'Randomize upcoming tracks',  value: 'shuffle'     },
					{ label: 'Loop: Off',                description: 'No repeat',                  value: 'loop_off'    },
					{ label: 'Loop: Track',              description: 'Repeat current track',       value: 'loop_track'  },
					{ label: 'Loop: Playback Buffer',    description: 'Repeat entire queue',        value: 'loop_queue'  },
					{ label: 'Volume −20%',              description: 'Decrease volume by 20%',     value: 'volume_down' },
					{ label: 'Volume +20%',              description: 'Increase volume by 20%',     value: 'volume_up'   },
				]),
		),
	);

	// ── Button row (transport controls) ──────────────────────────────────────
	container.addActionRowComponents(
		new ActionRowBuilder().addComponents(
			new ButtonBuilder().setCustomId('telemetry.previous').setEmoji('⏮️').setLabel('Prev') .setStyle(ButtonStyle.Secondary),
			new ButtonBuilder().setCustomId('telemetry.pause')   .setEmoji('⏸️').setLabel('Pause').setStyle(ButtonStyle.Primary),
			new ButtonBuilder().setCustomId('telemetry.skip')    .setEmoji('⏭️').setLabel('Skip') .setStyle(ButtonStyle.Secondary),
			new ButtonBuilder().setCustomId('telemetry.stop')    .setEmoji('⏹').setLabel('Stop') .setStyle(ButtonStyle.Danger),
		),
	);

	return container;
}

// ─── Reply helpers ────────────────────────────────────────────────────────────

/**
 * Send a ComponentsV2 container as a reply or followUp.
 *
 * @param {import('discord.js').Interaction} ctx
 * @param {ContainerBuilder} container
 * @param {object}  [opts]
 * @param {boolean} [opts.ephemeral=false]
 * @param {boolean} [opts.fetchReply=false]
 * @returns {Promise<import('discord.js').Message|null>}
 */
export async function sendContainer(ctx, container, { ephemeral = false, fetchReply = false } = {}) {
	const payload = {
		components:  [container],
		flags:       MessageFlags.IsComponentsV2,
		fetchReply,
	};
	if (ephemeral) payload.ephemeral = true;

	try {
		if (ctx.replied || ctx.deferred) return await ctx.followUp(payload);
		return await ctx.reply(payload);
	} catch {
		return null;
	}
}

/**
 * Edit an existing reply with a new container.
 *
 * @param {import('discord.js').Interaction} interaction
 * @param {ContainerBuilder} container
 */
export async function editContainer(interaction, container) {
	try {
		await interaction.editReply({
			components: [container],
			flags:      MessageFlags.IsComponentsV2,
		});
	} catch {
		// Expired or deleted — not actionable.
	}
}
