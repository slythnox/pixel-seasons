import { Command } from "#engine/BaseCommand";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} from "discord.js";
import { config, brand } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";
import { buildCard, buildErrorCard } from "#helpers/ConsoleUI";

class SupportCommand extends Command {
	constructor() {
		super({
			name: "support",
			description: "Get support and help with the bot.",
			usage: "support",
			aliases: ["help-server", "discord", "server"],
			category: "info",
			examples: ["support", "help-server"],
			cooldown: 5,
			enabledSlash: true,
			slashData: {
				name: "support",
				description: "Get support and help with the bot.",
			},
		});
	}

	async execute({ interaction }) {
		try {
			await interaction.reply({
				components: [this._createSupportContainer()],
				flags: MessageFlags.IsComponentsV2,
			});
		} catch (error) {
			logger.error("SupportCommand", `Error in slash command: ${error.message}`, error);
			const errorPayload = {
				components: [this._createErrorContainer("An error occurred while loading support information.")],
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(errorPayload).catch(() => {});
			} else {
				await interaction.reply(errorPayload).catch(() => {});
			}
		}
	}

	_createSupportContainer() {
		const content = `\`\`\`\n` +
			`Support Status: Active & Online\n` +
			`Support Server: ${brand.supportServer}\n` +
			`--------------------------------------------------\n` +
			`How we can help:\n` +
			`├─ Troubleshooting audio & connection issues\n` +
			`├─ Resolving premium subscription issues\n` +
			`├─ Feature requests & feedback submission\n` +
			`├─ Help with bot command usage\n` +
			`└─ Direct assistance from developers\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header: `[⭐] Get Support`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});

		const buttonRow = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setLabel('Support Server')
				.setStyle(ButtonStyle.Link)
				.setURL(config.links?.supportServer || "https://google.com")
				.setEmoji('➕')
		);

		container.addActionRowComponents(buttonRow);
		return container;
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}
}

export default new SupportCommand();
