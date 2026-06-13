import { Command } from "#engine/BaseCommand";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	MessageFlags,
} from "discord.js";
import { config } from "#config/config";
import { buildCard, buildErrorCard, buildLoadingCard } from "#helpers/ConsoleUI";
// FIX (Fix 13): Add module-level logger import for reliable error logging.
import { logger } from "#helpers/ConsoleLogger";

class PingCommand extends Command {
	constructor() {
		super({
			name: "ping",
			description: "Shows bot latency and connection information",
			usage: "ping",
			aliases: ["latency", "lag", "ms"],
			category: "info",
			examples: ["ping", "latency"],
			cooldown: 15,
			enabledSlash: true,
			slashData: {
				name: "ping",
				description: "Check bot latency and connection status",
			},
		});
	}

	// FIX (Fix 13): Removed stale prefix execute({ client, message, args }) method.
	// System is slash-only. This method referenced message.reply, message.author.id
	// which do not exist on the RequestContext object.
	// slashExecute() is the sole active entry point.

	async execute({ client, interaction }) {
		try {
			const startTime = Date.now();

			await interaction.reply({
				components: [this._createLoadingContainer()],
				flags: MessageFlags.IsComponentsV2,
				fetchReply: true,
			});

			const endTime = Date.now();
			const messageLatency = endTime - startTime;

			const pingMessage = await interaction.editReply({
				components: [this._createPingContainer(client, messageLatency)],
				flags: MessageFlags.IsComponentsV2,
			});

			this._setupCollector(pingMessage, interaction.user.id, client);
		} catch (error) {
			// FIX (Fix 13): Use imported logger instead of client.logger? for reliability.
			logger.error(
				"PingCommand",
				`Error in slash command: ${error.message}`,
				error,
			);
			try {
				if (interaction.replied || interaction.deferred) {
					await interaction.editReply({
						components: [
							this._createErrorContainer(
								"An error occurred while checking ping.",
							),
						],
					});
				} else {
					await interaction.reply({
						components: [
							this._createErrorContainer(
								"An error occurred while checking ping.",
							),
						],
						ephemeral: true,
					});
				}
			} catch (e) {}
		}
	}

	_createLoadingContainer() {
		return buildLoadingCard("Calculating latency...");
	}

	_createPingContainer(client, messageLatency) {
		const wsLatency = client.ws.ping;
		const uptime = this._formatUptime(client.uptime);

		const content = `\`\`\`\n` +
			`Discord API : ${wsLatency}ms\n` +
			`Message Latency : ${messageLatency}ms\n` +
			`Total Ping      : ${wsLatency + messageLatency}ms\n` +
			`--------------------------------------------------\n` +
			`Statistics:\n` +
			`├─ Uptime : ${uptime}\n` +
			`├─ Guilds : ${client.guilds.cache.size}\n` +
			`└─ Users  : ${client.users.cache.size}\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header: `[⚡] Connection Latency`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
			accent: true,
		});

		const buttonRow = new ActionRowBuilder().addComponents(
			new ButtonBuilder()
				.setCustomId("ping_refresh")
				.setLabel("Refresh")
				.setStyle(ButtonStyle.Secondary)
				.setEmoji('🔄'),
		);

		container.addActionRowComponents(buttonRow);
		return container;
	}

	_createErrorContainer(message) {
		return buildErrorCard(message);
	}

	_formatUptime(ms) {
		const seconds = Math.floor((ms / 1000) % 60);
		const minutes = Math.floor((ms / (1000 * 60)) % 60);
		const hours = Math.floor((ms / (1000 * 60 * 60)) % 24);
		const days = Math.floor(ms / (1000 * 60 * 60 * 24));

		if (days > 0) return `${days}d ${hours}h ${minutes}m`;
		if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
		if (minutes > 0) return `${minutes}m ${seconds}s`;
		return `${seconds}s`;
	}

	_setupCollector(message, userId, client) {
		const collector = message.createMessageComponentCollector({
			filter: (i) => i.user.id === userId,
			time: 300_000,
		});

		collector.on("collect", async (interaction) => {
			try {
				if (interaction.customId === "ping_refresh") {
					const startTime = Date.now();

					await interaction.update({
						components: [this._createLoadingContainer()],
						flags: MessageFlags.IsComponentsV2,
					});

					const endTime = Date.now();
					const messageLatency = endTime - startTime;

					await interaction.editReply({
						components: [this._createPingContainer(client, messageLatency)],
						flags: MessageFlags.IsComponentsV2,
					});
				}
			} catch (error) {
				// FIX (Fix 13): Use imported logger.
				logger.error(
					"PingCommand",
					`Error in collector: ${error.message}`,
					error,
				);
			}
		});

		collector.on("end", async () => {
			try {
				const fetchedMessage = await message.fetch().catch(() => null);
				if (fetchedMessage?.components.length > 0) {
					await fetchedMessage.edit({
						components: [this._createDisabledContainer(client)],
					});
				}
			} catch (error) {
				if (error.code !== 10008) {
					// FIX (Fix 13): Use imported logger.
					logger.error(
						"PingCommand",
						`Error updating expired components: ${error.message}`,
						error,
					);
				}
			}
		});
	}

	_createDisabledContainer(client) {
		const wsLatency = client.ws.ping;
		const uptime = this._formatUptime(client.uptime);

		const content = `\`\`\`\n` +
			`Discord API : ${wsLatency}ms\n` +
			`Message Latency : Expired\n` +
			`Total Ping      : ${wsLatency}ms\n` +
			`--------------------------------------------------\n` +
			`Statistics:\n` +
			`├─ Uptime : ${uptime}\n` +
			`├─ Guilds : ${client.guilds.cache.size}\n` +
			`└─ Users  : ${client.users.cache.size}\n` +
			`--------------------------------------------------\n` +
			`*This command has expired. Run the command again.*\n` +
			`\`\`\``;

		return buildCard({
			header: `[⚡] Connection Latency (Expired)`,
			body: content,
			thumbnail: config.assets?.defaultThumbnail || config.assets?.defaultTrackArtwork,
		});
	}
}

export default new PingCommand();
