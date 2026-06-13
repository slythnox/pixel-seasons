import { Command } from "#engine/BaseCommand";
import { MessageFlags } from "discord.js";
import { config, brand } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";
import { buildCard, buildErrorCard } from "#helpers/ConsoleUI";

class ReportCommand extends Command {
	constructor() {
		super({
			name: "report",
			description: "Report bugs or issues with the bot to the developers.",
			usage: "report <issue description>",
			aliases: ["bug", "issue"],
			category: "info",
			examples: ["report Music stops playing randomly", "bug Commands not responding in voice channel"],
			cooldown: 30,
			enabledSlash: true,
			slashData: {
				name: "report",
				description: "Report bugs or issues with the bot to the developers.",
				options: [
					{
						name: "issue",
						type: 3,
						description: "Describe the bug or issue you're experiencing",
						required: true,
					},
				],
			},
		});
	}

	async execute({ client, interaction }) {
		try {
			const issueDescription = interaction.options.getString('issue');
			const success = await this._sendReport(client, interaction.user, issueDescription, interaction.guild);

			if (success) {
				await interaction.reply({
					components: [this._createSuccessContainer()],
					flags: MessageFlags.IsComponentsV2,
					ephemeral: true,
				});
			} else {
				await interaction.reply({
					components: [this._createErrorContainer("Failed to send report. Please try again later.")],
					flags: MessageFlags.IsComponentsV2,
					ephemeral: true,
				});
			}
		} catch (error) {
			logger.error("ReportCommand", `Error in slash command: ${error.message}`, error);
			const errorPayload = {
				components: [this._createErrorContainer("An error occurred while sending report.")],
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(errorPayload).catch(() => {});
			} else {
				await interaction.reply(errorPayload).catch(() => {});
			}
		}
	}

	async _sendReport(client, user, issue, guild) {
		try {
			const developer = await client.users.fetch('931059762173464597').catch(() => null);
			if (!developer) return false;

			const reportContent = `**❌ Bug Report Received**\n\n` +
				`**ℹ️ User:** ${user.tag} (${user.id})\n` +
				`**📁 Server:** ${guild ? `${guild.name} (${guild.id})` : 'Direct Message'}\n` +
				`**❌ Issue:**\n${issue}\n\n` +
				`**➕ Timestamp:** <t:${Math.floor(Date.now() / 1000)}:F>\n` +
				`**🔄 Priority:** High - Bug Report`;

			await developer.send(reportContent);
			return true;
		} catch (error) {
			logger.error("ReportCommand", `Error sending report: ${error.message}`, error);
			return false;
		}
	}

	_createSuccessContainer() {
		const content = `\`\`\`\n` +
			`Status      : Submitted Successfully\n` +
			`Recipient   : Development Team\n` +
			`--------------------------------------------------\n` +
			`Thank you for reporting this issue!\n\n` +
			`Next Steps:\n` +
			`├─ Developers will review your report\n` +
			`├─ Replicating the issue to identify the cause\n` +
			`├─ Scheduling a fix for the next update\n` +
			`└─ Estimated resolution within 24-48 hours\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		return buildCard({
			header: `[✔] Bug Report Submitted`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});
	}

	_createUsageContainer() {
		const content = `\`\`\`\n` +
			`Command   : /report <issue description>\n` +
			`Examples  :\n` +
			`├─ /report Music stops playing randomly\n` +
			`└─ /report Commands not responding in voice\n\n` +
			`Issues to report:\n` +
			`├─ Audio stops playing or stutters\n` +
			`├─ Bot leaves voice channels unexpectedly\n` +
			`└─ Commands timing out or returning errors\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		return buildCard({
			header: `[ℹ️] Bug Report Guide`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
		});
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}
}

export default new ReportCommand();
