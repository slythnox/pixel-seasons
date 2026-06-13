import { Command } from "#engine/BaseCommand";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} from "discord.js";
import { brand, config } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";
import { buildCard, buildErrorCard } from "#helpers/ConsoleUI";

class TeamInfoCommand extends Command {
	constructor() {
		super({
			name: "teaminfo",
			description: "Shows information about the development team.",
			usage: "teaminfo",
			aliases: ["dev", "papa", "devteam", "team"],
			category: "info",
			examples: ["teaminfo", "dev"],
			cooldown: 3,
			enabledSlash: true,
			slashData: {
				name: "teaminfo",
				description: "Get information about the development team.",
			},
		});
	}

	async execute({ interaction }) {
		try {
			await interaction.reply({
				components: [this._createTeamInfoContainer()],
				flags: MessageFlags.IsComponentsV2,
			});
		} catch (error) {
			logger.error("TeamInfoCommand", `Error in slash command: ${error.message}`, error);
			const errorPayload = {
				components: [this._createErrorContainer("An error occurred while loading team information.")],
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(errorPayload).catch(() => {});
			} else {
				await interaction.reply(errorPayload).catch(() => {});
			}
		}
	}

	_createTeamInfoContainer() {
		const content = `\`\`\`\n` +
			`Lead Dev : slythnox\n` +
			`Role     : Creator & Lead Developer\n` +
			`Status   : Active Development\n` +
			`--------------------------------------------------\n` +
			`Continuous updates & improvements in progress.\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header: `[💎] Development Team`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});

		const buttonRow = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setLabel('GitHub')
				.setStyle(ButtonStyle.Link)
				.setURL(brand.github)
		);

		container.addActionRowComponents(buttonRow);
		return container;
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}
}

export default new TeamInfoCommand();
