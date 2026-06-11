import { logger } from '#helpers/ConsoleLogger';

export default {
	name: "disconnect",
	once: false,
	async execute(node, reason, ...args) {
		try {
			const client = args[args.length - 1];
			const activePlayers = client?.music?.lavalink?.players 
				? [...client.music.lavalink.players.values()].filter(p => p.node?.id === node.id).length 
				: 0;

			logger.warn(
				'LavalinkNode', 
				`🔌 Lavalink Node #${node.id} disconnected | ` +
				`reason=${reason ?? 'unknown'} ` +
				`activePlayers=${activePlayers}`
			);

			if (activePlayers > 0) {
				logger.warn(
					'LavalinkNode',
					`⚠️  CRITICAL: Node #${node.id} disconnected with ${activePlayers} active player(s)! Failover migration will be initiated.`
				);
			}
		} catch (error) {
			logger.error('LavalinkNode', 'Error in node disconnect event handler:', error);
		}
	}
};