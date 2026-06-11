import { logger } from '#helpers/ConsoleLogger';

export default {
	name: "connect",
	once: false,
	async execute(node, ...args) {
		try {
			const client = args[args.length - 1];
			const activePlayers = client?.music?.lavalink?.players 
				? [...client.music.lavalink.players.values()].filter(p => p.node?.id === node.id).length 
				: 0;

			const ping = node.ping ?? 'unknown';
			const version = node.version ?? node.info?.version ?? 'unknown';

			logger.success(
				'LavalinkNode', 
				`✅ Lavalink Node #${node.id} connected successfully | ` +
				`address=${node.options.host}:${node.options.port} ` +
				`players=${activePlayers} ` +
				`ping=${ping}ms ` +
				`version=${version}`
			);
		} catch (error) {
			logger.error('LavalinkNode', 'Error in node connect event handler:', error);
		}
	}
};