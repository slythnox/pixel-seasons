import { logger } from "#helpers/ConsoleLogger";

export default {
	name: "raw",
	once: false,
	/**
	 * @param {object} data - Raw WebSocket payload from Discord.
	 * @param {import('discord.js').Client} client - Injected by the event handler wrapper.
	 *
	 * FIX (Fix 1): Removed `import client from "../../../main.js"`.
	 * Importing index.js triggers main() as a module side-effect, which starts
	 * a second NapsterClient, causing duplicate Discord logins and duplicate
	 * event listeners. The client is already injected by DiscordHandler as the
	 * last argument to execute() — use that instead.
	 */
	async execute(data, ...args) {
		try {
			// In sharded mode, raw event emits (packet, shardId).
			// DiscordHandler appends client.music, client.
			// So client is always the last argument passed to execute().
			const client = args[args.length - 1];
			if (client && client.lavalink) {
				client.lavalink.sendRawData(data);
			} else {
				// Fallback to searching the arguments in case of other injection configurations
				const realClient = args.find(arg => arg && arg.lavalink);
				if (realClient && realClient.lavalink) {
					realClient.lavalink.sendRawData(data);
				}
			}
		} catch (error) {
			logger.error("LavalinkClient", "Error in raw event handler:", error);
		}
	},
};
