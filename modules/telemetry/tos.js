import { Command } from "#engine/BaseCommand";
import { MessageFlags } from "discord.js";
import { config, brand } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";
import { buildCard, buildErrorCard } from "#helpers/ConsoleUI";

class TermsOfServiceCommand extends Command {
	constructor() {
		super({
			name: "tos",
			description: "View the bot's Terms of Service and usage guidelines.",
			usage: "tos",
			aliases: ["terms", "termsofservice", "rules"],
			category: "info",
			examples: ["tos", "terms"],
			cooldown: 5,
			enabledSlash: true,
			slashData: {
				name: "tos",
				description: "View the bot's Terms of Service and usage guidelines.",
			},
		});
	}

	async execute({ interaction }) {
		try {
			await interaction.reply({
				components: [this._createTermsContainer()],
				flags: MessageFlags.IsComponentsV2,
			});
		} catch (error) {
			logger.error("TermsOfServiceCommand", `Error in slash command: ${error.message}`, error);
			const errorPayload = {
				components: [this._createErrorContainer("An error occurred while loading Terms of Service.")],
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(errorPayload).catch(() => {});
			} else {
				await interaction.reply(errorPayload).catch(() => {});
			}
		}
	}

	_createTermsContainer() {
		const content = `\`\`\`\n` +
			`Terms of Service & Usage Policy\n` +
			`Effective : August 2025\n` +
			`--------------------------------------------------\n` +
			`Acceptable Use:\n` +
			`├─ Use bot responsibly & follow Discord's ToS\n` +
			`├─ Respect command cooldown rate limits\n` +
			`└─ Do not exploit or abuse bot features\n\n` +
			`Prohibited Activities:\n` +
			`├─ Illegal activities or policy violations\n` +
			`├─ Bypassing rate limits or bot restrictions\n` +
			`└─ Disrupting service availability for others\n\n` +
			`Enforcement:\n` +
			`├─ Violations result in cooldowns or bans\n` +
			`├─ Automated spam protection is active\n` +
			`└─ Decisions are at the discretion of developers\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		return buildCard({
			header: `[ℹ️] Terms of Service`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}
}

export default new TermsOfServiceCommand();