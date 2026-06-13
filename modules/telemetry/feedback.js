import { Command } from "#engine/BaseCommand";
import { MessageFlags } from "discord.js";
import { config, brand } from "#config/config";
import { logger } from "#helpers/ConsoleLogger";
import { buildCard, buildErrorCard } from "#helpers/ConsoleUI";

class FeedbackCommand extends Command {
	constructor() {
		super({
			name: "feedback",
			description: "Send feedback about the bot to the developers.",
			usage: "feedback <your feedback>",
			aliases: ["fb"],
			category: "info",
			examples: ["feedback Great bot, love the music quality!", "fb The commands are very responsive"],
			cooldown: 30,
			enabledSlash: true,
			slashData: {
				name: "feedback",
				description: "Send feedback about the bot to the developers.",
				options: [
					{
						name: "message",
						type: 3,
						description: "Your feedback message",
						required: true,
					},
				],
			},
		});
	}

	async execute({ client, interaction }) {
		try {
			const feedbackMessage = interaction.options.getString('message');
			const success = await this._sendFeedback(client, interaction.user, feedbackMessage, interaction.guild);

			if (success) {
				await interaction.reply({
					components: [this._createSuccessContainer()],
					flags: MessageFlags.IsComponentsV2,
					ephemeral: true,
				});
			} else {
				await interaction.reply({
					components: [this._createErrorContainer("Failed to send feedback. Please try again later.")],
					flags: MessageFlags.IsComponentsV2,
					ephemeral: true,
				});
			}
		} catch (error) {
			logger.error("FeedbackCommand", `Error in slash command: ${error.message}`, error);
			const errorPayload = {
				components: [this._createErrorContainer("An error occurred while sending feedback.")],
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(errorPayload).catch(() => {});
			} else {
				await interaction.reply(errorPayload).catch(() => {});
			}
		}
	}

	async _sendFeedback(client, user, message, guild) {
		try {
			const developer = await client.users.fetch('931059762173464597').catch(() => null);
			if (!developer) return false;

			const feedbackContent = `**New Feedback Received**\n\n` +
				`**ℹ️ User:** ${user.tag} (${user.id})\n` +
				`**📁 Server:** ${guild ? `${guild.name} (${guild.id})` : 'Direct Message'}\n` +
				`**✅ Feedback:**\n${message}\n\n` +
				`**➕ Timestamp:** <t:${Math.floor(Date.now() / 1000)}:F>`;

			await developer.send(feedbackContent);
			return true;
		} catch (error) {
			logger.error("FeedbackCommand", `Error sending feedback: ${error.message}`, error);
			return false;
		}
	}

	_createSuccessContainer() {
		const content = `\`\`\`\n` +
			`Status       : Feedback Sent\n` +
			`Recipient    : Developer Team\n` +
			`--------------------------------------------------\n` +
			`Thank you for helping us improve ${brand.name}!\n\n` +
			`What happens next:\n` +
			`├─ Our team will review your feedback\n` +
			`├─ Feature requests are added to our backlog\n` +
			`└─ Bug reports are prioritized immediately\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		return buildCard({
			header: `[✔] Feedback Submitted`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});
	}

	_createUsageContainer() {
		const content = `\`\`\`\n` +
			`Command   : /feedback <message>\n` +
			`Examples  :\n` +
			`├─ /feedback Great bot, love the music quality!\n` +
			`├─ /feedback The commands are very responsive\n` +
			`└─ /feedback Could you add a sleep timer?\n\n` +
			`Types of Feedback:\n` +
			`├─ Feature requests & ideas\n` +
			`├─ User interface styling suggestions\n` +
			`└─ Playback & streaming issues\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		return buildCard({
			header: `[ℹ️] Feedback Help & Usage`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
		});
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}
}

export default new FeedbackCommand();
