import { Command } from "#engine/BaseCommand";
import { MessageFlags } from "discord.js";
import { config } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";
import { buildCard, buildErrorCard } from "#helpers/ConsoleUI";

class PrivacyPolicyCommand extends Command {
	constructor() {
		super({
			name: "privacy-policy",
			description: "View the bot's Privacy Policy and data handling practices.",
			usage: "pp",
			aliases: ["privacy", "privacypolicy", "data", "pp"],
			category: "info",
			examples: ["pp", "privacy"],
			cooldown: 5,
			enabledSlash: true,
			slashData: {
				name: "pp",
				description: "View the bot's Privacy Policy and data handling practices.",
			},
		});
	}

	async execute({ interaction }) {
		try {
			await interaction.reply({
				components: [this._createPrivacyContainer()],
				flags: MessageFlags.IsComponentsV2,
			});
		} catch (error) {
			logger.error("PrivacyPolicyCommand", `Error in slash command: ${error.message}`, error);
			const errorPayload = {
				components: [this._createErrorContainer("An error occurred while loading Privacy Policy.")],
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(errorPayload).catch(() => {});
			} else {
				await interaction.reply(errorPayload).catch(() => {});
			}
		}
	}

	_createPrivacyContainer() {
		const content = `\`\`\`\n` +
			`Status      : Compliant\n` +
			`Last Updated: August 2025\n` +
			`--------------------------------------------------\n` +
			`Data Collected:\n` +
			`├─ Discord User ID (Identity & Points sync)\n` +
			`├─ Guild ID (Server settings preservation)\n` +
			`├─ Playback history (Music recommendations)\n` +
			`└─ Premium status details\n\n` +
			`Data Utilization:\n` +
			`├─ Audio playback & queue management\n` +
			`├─ Spam prevention & rate limiting\n` +
			`└─ Database storage & sync\n\n` +
			`Your Rights:\n` +
			`├─ Request data deletion via support server\n` +
			`├─ View stored statistics using commands\n` +
			`└─ Opt-out by removing the bot from your server\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		return buildCard({
			header: `[ℹ️] Privacy Policy`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}
}

export default new PrivacyPolicyCommand();