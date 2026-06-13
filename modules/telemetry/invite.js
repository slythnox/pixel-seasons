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

class InviteCommand extends Command {
	constructor() {
		super({
			name: "invite",
			description: "Get the bot's invite link to add it to your server.",
			usage: "invite",
			aliases: ["inv", "add", "addbot"],
			category: "info",
			examples: ["invite", "inv"],
			cooldown: 5,
			enabledSlash: true,
			slashData: {
				name: "invite",
				description: "Get the bot's invite link to add it to your server.",
			},
		});
	}

	async execute({ client, interaction }) {
		try {
			await interaction.reply({
				components: [this._createInviteContainer(client)],
				flags: MessageFlags.IsComponentsV2,
			});
		} catch (error) {
			logger.error("InviteCommand", `Error in slash command: ${error.message}`, error);
			const errorPayload = {
				components: [this._createErrorContainer("An error occurred while generating invite link.")],
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.editReply(errorPayload).catch(() => {});
			} else {
				await interaction.reply(errorPayload).catch(() => {});
			}
		}
	}

	_createInviteContainer(client) {
		const inviteLink = `https://discord.com/api/oauth2/authorize?client_id=${client.user.id}&permissions=8&scope=bot%20applications.commands`;

		const content = `\`\`\`\n` +
			`Bot ID    : ${client.user.id}\n` +
			`Permissions: Administrator\n` +
			`Scopes     : bot, applications.commands\n` +
			`--------------------------------------------------\n` +
			`Features:\n` +
			`├─ High-quality audio streaming\n` +
			`├─ Seamless queue management\n` +
			`├─ Spotify and YouTube support\n` +
			`└─ 24/7 music playback availability\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header: `[💎] Invite Napster Music`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});

		const buttonRow = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setLabel('Add to Server')
				.setStyle(ButtonStyle.Link)
				.setURL(inviteLink)
				.setEmoji('➕')
		);

		container.addActionRowComponents(buttonRow);
		return container;
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}
}

export default new InviteCommand();
