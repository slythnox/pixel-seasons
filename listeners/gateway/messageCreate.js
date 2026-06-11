import { ChannelType } from 'discord.js';

export default {
	name: 'messageCreate',
	once: false,

	async execute(message, client) {
		// Ignore bot messages
		if (message.author.bot) return;

		// Only handle in guild text channels
		if (message.channel.type !== ChannelType.GuildText) return;

		// Check if the bot was pinged (directly mentioned)
		const botMentionRegex = new RegExp(`^<@!?${client.user.id}>$`);
		const isDirectPing = botMentionRegex.test(message.content.trim());

		if (isDirectPing) {
			try {
				await message.reply({
					content: `🎵 **Hello! I'm Napster Music.**\nI play high-quality music in your voice channel.\nUse \`/help\` to see a list of my slash commands!`,
					allowedMentions: { repliedUser: true },
				});
			} catch (error) {
				client.logger.error('PingIntro', 'Failed to send introduction message', error);
			}
		}
	},
};
