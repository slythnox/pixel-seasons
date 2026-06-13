/**
 * @file ResponseHandler.js
 * @description Napster Music — shared utility for telemetry-themed replies.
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
	TextDisplayBuilder,
} from 'discord.js';

import { brand, config } from '#config/config';

// ─── Internal helpers ─────────────────────────────────────────────────────────

function buildSupportButton() {
	return new ButtonBuilder()
		.setLabel('Get Support')
		.setURL(brand.supportServer)
		.setStyle(ButtonStyle.Link);
}

/**
 * Monospaced container frame creator.
 */
function buildInfoContainer(header, body, button = null) {
	const container = new ContainerBuilder();
	container.setAccentColor(0x00FFD2); // Cyan telemetry color
	container.addTextDisplayComponents(new TextDisplayBuilder().setContent(header));

	if (body || button) {
		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small),
		);

		const section = new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(body || '\u200b'));
		if (button) section.setButtonAccessory(button);

		container.addSectionComponents(section);
	}

	return container;
}

async function sendReply(target, payload) {
	try {
		if (target.replied || target.deferred) {
			await target.followUp(payload);
		} else {
			await target.reply(payload);
		}
	} catch {
		// Channel deleted or interaction expired.
	}
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Ephemeral error reply.
 */
export async function sendError(target, message, detail = null) {
	const header = `[✘] Error: ${message}`;
	let body = '';
	if (detail) {
		body = `\`\`\`\nDetails:\n- ${detail}\n\`\`\``;
	} else {
		body = `\`\`\`\nDetails:\n- Access denied or invalid input\n\`\`\``;
	}

	const container = buildInfoContainer(header, body, buildSupportButton());

	await sendReply(target, {
		components: [container],
		flags:      MessageFlags.IsComponentsV2,
		ephemeral:  true,
	});
}

/**
 * Premium Required upsell card.
 */
export async function sendPremiumError(target, tierType) {
	const tierLabel = tierType === 'guild'
		? `${brand.premiumTier} (Server)`
		: brand.premiumTier;

	const header = `[💎] ${tierLabel} Required`;
	const body = 
		`\`\`\`\n` +
		`Premium Features:\n` +
		`- Maximum queue size: ${config.queue?.maxSongs?.premium ?? 200} songs (free: 50)\n` +
		`- 24/7 playback mode enabled\n` +
		`- Access to all audio filters\n` +
		`- Cooldowns reduced by 50%\n` +
		`\`\`\`\n-# Upgrade to **${brand.premiumTier}** to unlock. Join our support server for queries.`;

	const container = buildInfoContainer(header, body, buildSupportButton());

	await sendReply(target, {
		components: [container],
		flags:      MessageFlags.IsComponentsV2,
		ephemeral:  true,
	});
}

/**
 * Cooldown active error.
 */
export async function sendCooldownError(target, secondsRemaining, hasPremium) {
	const header = `[⏳] Cooldown Active`;
	const upsell = hasPremium
		? ''
		: `\n-# **${brand.premiumTier}** members receive 50% cooldown relief.`;

	const body = 
		`\`\`\`\n` +
		`Slow down:\n` +
		`- Time remaining: ${secondsRemaining}s\n` +
		`- Status: Cooldown active\n` +
		`\`\`\`${upsell}`;

	const container = buildInfoContainer(header, body);

	await sendReply(target, {
		components: [container],
		flags:      MessageFlags.IsComponentsV2,
		ephemeral:  true,
	});
}

/**
 * Blacklist suspension notification.
 */
export async function sendBlacklistNotification(target) {
	const header = `[✘] Access Suspended`;
	const body = 
		`\`\`\`\n` +
		`Suspension Details:\n` +
		`- Violation: Excessive cooldown bypass attempts\n` +
		`- Action: Access suspended\n` +
		`\`\`\`\n-# Contact the support team if you believe this is a mistake.`;

	const container = buildInfoContainer(header, body, buildSupportButton());

	await sendReply(target, {
		components: [container],
		flags:      MessageFlags.IsComponentsV2,
	});
}
