import { Command } from "#engine/BaseCommand";
import {
	ContainerBuilder,
	MessageFlags,
	SectionBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
	TextDisplayBuilder,
	ThumbnailBuilder,
} from "discord.js";
import { config, brand } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";

class SuggestCommand extends Command {
	constructor() {
		super({
			name: "suggest",
			description: "Suggest new features or improvements for the bot.",
			usage: "suggest <your suggestion>",
			aliases: ["suggestion", "feature", "request"],
			category: "info",
			examples: ["suggest Add spotify playlist import", "suggestion Volume boost feature"],
			cooldown: 30,
			enabledSlash: true,
			slashData: {
				name: "suggest",
				description: "Suggest new features or improvements for the bot.",
				options: [
					{
						name: "suggestion",
						type: 3,
						description: "Your feature suggestion or improvement idea",
						required: true,
					},
				],
			},
		});
	}



	async execute({ client, interaction }) {
		try {
			const suggestionText = interaction.options.getString('suggestion');
			const success = await this._sendSuggestion(client, interaction.user, suggestionText, interaction.guild);

			if (success) {
				await interaction.reply({
					components: [this._createSuccessContainer()],
					flags: MessageFlags.IsComponentsV2,
					ephemeral: true,
				});
			} else {
				await interaction.reply({
					components: [this._createErrorContainer("Failed to send suggestion. Please try again later.")],
					flags: MessageFlags.IsComponentsV2,
					ephemeral: true,
				});
			}
		} catch (error) {
			logger.error("SuggestCommand", `Error in slash command: ${error.message}`, error);
			const errorPayload = {
				components: [this._createErrorContainer("An error occurred while sending suggestion.")],
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(errorPayload).catch(() => {});
			} else {
				await interaction.reply(errorPayload).catch(() => {});
			}
		}
	}

	async _sendSuggestion(client, user, suggestion, guild) {
		try {
			const developer = await client.users.fetch('931059762173464597').catch(() => null);
			if (!developer) return false;

			const suggestionContent = `**➕ New Suggestion Received**\n\n` +
				`**ℹ️ User:** ${user.tag} (${user.id})\n` +
				`**📁 Server:** ${guild ? `${guild.name} (${guild.id})` : 'Direct Message'}\n` +
				`**➕ Suggestion:**\n${suggestion}\n\n` +
				`**✅ Timestamp:** <t:${Math.floor(Date.now() / 1000)}:F>\n` +
				`**🔄 Type:** Feature Suggestion`;

			await developer.send(suggestionContent);
			return true;
		} catch (error) {
			logger.error("SuggestCommand", `Error sending suggestion: ${error.message}`, error);
			return false;
		}
	}

	_createSuccessContainer() {
		const container = new ContainerBuilder();

		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(`✅ **Suggestion Sent**`)
		);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
		);

		const content = `**Thank you for your suggestion!**\n\n` +
			`Your feature suggestion has been successfully sent to our development team. We love hearing ideas from our community!\n\n` +
			`**ℹ️ What happens next:**\n` +
			`├─ Our team will review your suggestion\n` +
			`├─ We'll evaluate feasibility and impact\n` +
			`├─ Popular suggestions get priority consideration\n` +
			`└─ Approved features are added to our roadmap\n\n` +
			`**➕ Implementation:** Good suggestions are typically considered for the next major update cycle.\n\n` +
			`**📁 Stay Updated:** Join our support server to track suggestion status and upcoming features!\n\n` +
			`*Thank you for helping shape ${brand.name}'s future!*`;


		const section = new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(content))
			.setThumbnailAccessory(new ThumbnailBuilder().setURL(config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork));

		container.addSectionComponents(section);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
		);

		return container;
	}

	_createUsageContainer() {
		const container = new ContainerBuilder();

		container.addTextDisplayComponents(
			new TextDisplayBuilder().setContent(`ℹ️ **Suggestion Usage**`)
		);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
		);

		const content = `**How to suggest features:**\n\n` +
			`**✅ Usage:** \`suggest <your suggestion>\`\n` +
			`**📁 Examples:**\n` +
			`├─ \`suggest Add spotify playlist import\`\n` +
			`├─ \`suggest Volume boost feature for quiet songs\`\n` +
			`└─ \`suggest Custom sound effects and audio filters\`\n\n` +
			`**➕ Good Suggestions Include:**\n` +
			`├─ Clear description of the feature\n` +
			`├─ How it would improve user experience\n` +
			`├─ Specific use cases or examples\n` +
			`└─ Why it would benefit the community\n\n` +
			`**🔄 Popular Suggestion Categories:**\n` +
			`├─ Music playback enhancements\n` +
			`├─ Queue management features\n` +
			`├─ Audio effects and filters\n` +
			`├─ Playlist and favorites systems\n` +
			`├─ User interface improvements\n` +
			`└─ Integration with music platforms\n\n` +
			`*Help us build the features you want to see!*`;

		const section = new SectionBuilder()
			.addTextDisplayComponents(new TextDisplayBuilder().setContent(content))
			.setThumbnailAccessory(new ThumbnailBuilder().setURL(config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork));

		container.addSectionComponents(section);

		container.addSeparatorComponents(
			new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
		);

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

export default new SuggestCommand();
