import { validateEnv } from '#helpers/ConfigValidator';
validateEnv(); // Exits early with a clear message if required env vars are missing.

const [
	{ NapsterClient },
	{ logger },
	{ config, brand },
] = await Promise.all([
	import('#engine/NapsterClient'),
	import('#helpers/ConsoleLogger'),
	import('#config/config'),
]);

// ─── Boot ─────────────────────────────────────────────────────────────────────

const client = new NapsterClient();

const main = async () => {
	logger.info('Napster', `🎵 ${brand.name} v${config.version} starting up…`);
	try {
		await client.init();
	} catch (error) {
		logger.error('Napster', '🎵 Fatal startup error', error);
		process.exit(1);
	}
};

// ─── Graceful shutdown ────────────────────────────────────────────────────────

const shutdown = async signal => {
	logger.info('Shutdown', `Received ${signal} — shutting down gracefully…`);
	try {
		await client.cleanup();
		logger.success('Shutdown', `${brand.name} shut down cleanly.`);
		process.exit(0);
	} catch (error) {
		logger.error('Shutdown', 'Error during shutdown', error);
		process.exit(1);
	}
};

// ─── Process-level error boundaries ──────────────────────────────────────────

/**
 * Formats a memory snapshot for crash diagnostics.
 * Safe to call even if process.memoryUsage() throws.
 */
function _memorySnapshot() {
	try {
		const mem = process.memoryUsage();
		return [
			`rss=${(mem.rss         / 1_048_576).toFixed(1)}MB`,
			`heap=${(mem.heapUsed   / 1_048_576).toFixed(1)}/${(mem.heapTotal / 1_048_576).toFixed(1)}MB`,
			`ext=${(mem.external    / 1_048_576).toFixed(1)}MB`,
		].join(' ');
	} catch {
		return '(memory unavailable)';
	}
}

process.on('unhandledRejection', (reason, promise) => {
	const uptimeSec = Math.floor(process.uptime());
	logger.error(
		'Process',
		`Unhandled Promise Rejection (uptime=${uptimeSec}s ${_memorySnapshot()})`,
		reason instanceof Error ? reason : new Error(String(reason)),
	);
	// Log promise reference in debug mode for stack-trace correlation.
	logger.debug('Process', `Rejected promise: ${String(promise)}`);
});

process.on('uncaughtException', (error, origin) => {
	const uptimeSec = Math.floor(process.uptime());
	logger.error(
		'Process',
		`Uncaught Exception [origin=${origin}] (uptime=${uptimeSec}s ${_memorySnapshot()})`,
		error,
	);
});

process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// ─── Start ────────────────────────────────────────────────────────────────────

main();

export default client;
