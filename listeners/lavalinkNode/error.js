import { logger } from '#helpers/ConsoleLogger';

export default {
	name: "error",
	once: false,
	async execute(node, error, ...args) {
		try {
			const client = args[args.length - 1];
			const errMsg = error?.message ?? String(error);
			const errCode = error?.code ?? 'unknown';
			const connected = node.connected ? 'YES' : 'NO';
			const activePlayers = client?.music?.lavalink?.players 
				? [...client.music.lavalink.players.values()].filter(p => p.node?.id === node.id).length 
				: 0;

			logger.error(
				'LavalinkNode', 
				`❌ Node #${node.id} error | ` +
				`message="${errMsg}" ` +
				`code=${errCode} ` +
				`connected=${connected} ` +
				`activePlayers=${activePlayers}`,
				error
			);

			// Note: We avoid JSON.stringify on raw AudioController/Client (args) 
			// because they contain deep circular references that trigger stack overflows.
			// Inspect if there is a real payload passed as third argument from nodeManager (which is index 0 of args)
			if (args.length > 2 && args[0] && typeof args[0] === 'object' && args[0] !== client && args[0] !== client?.music) {
				try {
					logger.debug(
						'LavalinkNode', 
						`Node #${node.id} error payload: ${JSON.stringify(args[0])}`
					);
				} catch {}
			}
		} catch (error_) {
			logger.error('LavalinkNode', 'Error in node error event handler:', error_);
		}
	}
};