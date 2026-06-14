import { Command } from "#engine/BaseCommand";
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
	ThumbnailBuilder,
} from "discord.js";
import { brand, config } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";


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
		const container = new ContainerBuilder();

		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(`ℹ️ **Development Team**`)
		);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
		);

		const content = `**Meet our development team!**\n\n` +
			`**✅ Lead Developer & Owner:** slythnox\n` +
			`**📁 Bot Name:** ${brand.name}\n` +
			`**➕ Specialization:** Music Bot\n` +
			`**🔄 Status:** Active Development\n\n` +
			`*We're constantly working to improve your experience with ${brand.name}!*`;


		const section = new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(content))
			.setThumbnailAccessory(new ThumbnailBuilder().setURL(config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork));

		container.addSectionComponents(section);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
		);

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
		const container = new ContainerBuilder();

		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(`❌ **Error**`)
		);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
		);

		const section = new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(message))
			.setThumbnailAccessory(new ThumbnailBuilder().setURL(config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork));

		container.addSectionComponents(section);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
		);

		return container;
	}
}

export default new TeamInfoCommand();
