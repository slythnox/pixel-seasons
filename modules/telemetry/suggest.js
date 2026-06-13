import { Command } from "#engine/BaseCommand";
import { MessageFlags } from "discord.js";
import { config, brand } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";
import { buildCard, buildErrorCard } from "#helpers/ConsoleUI";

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
		const content = `\`\`\`\n` +
			`Status      : Submitted Successfully\n` +
			`Recipient   : Development Team\n` +
			`--------------------------------------------------\n` +
			`Thank you for your feature suggestion!\n\n` +
			`Next Steps:\n` +
			`├─ Suggestion queued for design review\n` +
			`├─ Reviewing feasibility & technical impact\n` +
			`├─ Community feedback shapes priorities\n` +
			`└─ Approved ideas added to the roadmap\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		return buildCard({
			header: `[✔] Suggestion Submitted`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});
	}

	_createUsageContainer() {
		const content = `\`\`\`\n` +
			`Command   : /suggest <your suggestion>\n` +
			`Examples  :\n` +
			`├─ /suggest Add spotify playlist import\n` +
			`└─ /suggest Volume boost feature for quiet songs\n\n` +
			`Popular Request Areas:\n` +
			`├─ Audio effects & sound adjustments\n` +
			`├─ Audio queue options\n` +
			`└─ Custom playlist features\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		return buildCard({
			header: `[ℹ️] Suggestion Guide`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
		});
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}
}

export default new SuggestCommand();
