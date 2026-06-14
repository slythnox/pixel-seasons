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
		.setLabel('[SUPPORT_DESK]')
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
	const header = `[✘ SECURE_FAIL] ${message.toUpperCase()}`;
	let body = '';
	if (detail) {
		body = `\`\`\`\nDIAGNOSTICS:\n- ${detail}\n\`\`\``;
	} else {
		body = `\`\`\`\nDIAGNOSTICS:\n- ACCESS_DENIED_OR_INVALID_INPUT\n\`\`\``;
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
		? `${brand.premiumTier.toUpperCase()} (SERVER)`
		: brand.premiumTier.toUpperCase();

	const header = `[💎 TIER_RESTRICTION] ${tierLabel} REQUIRED`;
	const body = 
		`\`\`\`\n` +
		`LIMITATIONS CLEARED UPON UPGRADE:\n` +
		`- Playback buffer max songs: ${config.queue?.maxSongs?.premium ?? 200} (free limit: 50)\n` +
		`- stay247 operational mode activated\n` +
		`- Advanced frequency audio filters enabled\n` +
		`- Throttle intervals reduced by 50%\n` +
		`\`\`\`\n-# Upgrade to **${brand.premiumTier}** to unlock. invite support console for queries.`;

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
	const header = `[▲ THROTTLED] SYSTEM COOLING ACTIVE`;
	const upsell = hasPremium
		? ''
		: `\n-# **${brand.premiumTier}** members receive 50% cooldown relief.`;

	const body = 
		`\`\`\`\n` +
		`RATE_LIMIT_HIT:\n` +
		`- Cooling sequence remaining: ${secondsRemaining}s\n` +
		`- Status: Temporary lock\n` +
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
	const header = `[✘ ACCESS_SUSPENDED] SECURITY VOID`;
	const body = 
		`\`\`\`\n` +
		`SECURITY_STATUS:\n` +
		`- Violation: Excessive cooldown bypass attempts\n` +
		`- Action: Node access revoked\n` +
		`\`\`\`\n-# Contact ${brand.name} operations command center if this is a diagnostic error.`;

	const container = buildInfoContainer(header, body, buildSupportButton());

	await sendReply(target, {
		components: [container],
		flags:      MessageFlags.IsComponentsV2,
	});
}
