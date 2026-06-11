/**
 * @file PlaybackWatchdog.js
 * @description Two independent watchdog mechanisms for Napster Music's Lavalink players.
 *
 * ## 1. Node Health Monitor (every 60 s)
 * Periodically interrogates every connected Lavalink node and logs a warning
 * when memory or CPU usage exceeds the configured thresholds.
 * Helps catch degraded nodes before users experience audio quality issues.
 *
 * ## 2. Track-Start Hard Timeout (20 s)
 * When `player.play()` is called, a 20-second timer is started.
 * If `trackStart` fires normally the timer is cancelled (`cancelPlayTimeout`).
 * If the timer fires first it means Lavalink silently failed to start the track
 * (common with YouTube UNRESOLVED tracks) — the player is told to skip, which
 * triggers the regular error/skip flow and prevents a permanently silent queue.
 *
 * Usage (in AudioController.js)
 * ──────────────────────────
 *   import { startNodeHealthWatchdog, schedulePlayTimeout, cancelPlayTimeout } from './PlaybackWatchdog.js';
 *   startNodeHealthWatchdog(lavalinkManager, logger);        // call once after init
 *   schedulePlayTimeout(player, logger);                     // call after player.play()
 *   cancelPlayTimeout(guildId);                              // call in trackStart event
 */

import { logger as defaultLogger } from '#helpers/ConsoleLogger';

// ─── Node health watchdog ─────────────────────────────────────────────────────

/** Check interval for node health in milliseconds. */
const NODE_HEALTH_INTERVAL_MS = 60_000;

/** Memory warning threshold — 85 % of system RAM allocated to the JVM heap. */
const MEMORY_WARN_PERCENT = 85;

/** CPU load warning threshold (0–100 %). */
const CPU_WARN_PERCENT = 80;

/**
 * Starts a periodic background check of all connected Lavalink nodes.
 * Logs warnings for high memory or CPU usage and errors for unreachable nodes.
 *
 * Call once after `lavalink.init()` succeeds.
 *
 * @param {import('lavalink-client').LavalinkManager} lavalink
 * @param {typeof defaultLogger} [log]
 * @returns {ReturnType<typeof setInterval>} The timer, so callers can `clearInterval` if needed.
 */
export function startNodeHealthWatchdog(lavalink, log = defaultLogger) {
	const timer = setInterval(async () => {
		try {
			const nodes = lavalink.nodeManager.nodes;
			if (!nodes?.size) return;

			for (const [nodeId, node] of nodes) {
				if (!node.connected) {
					log.warn('NodeHealth', `⚠️  Node "${nodeId}" is DISCONNECTED`);
					continue;
				}

				// ── Memory check ──────────────────────────────────────────────
				const mem = node.stats?.memory;
				if (mem?.allocated > 0) {
					const usedPct = ((mem.used / mem.allocated) * 100).toFixed(1);
					if (parseFloat(usedPct) >= MEMORY_WARN_PERCENT) {
						log.warn(
							'NodeHealth',
							`⚠️  Node "${nodeId}" high memory: ${usedPct}% ` +
							`(${(mem.used / 1_048_576).toFixed(0)} MB / ` +
							`${(mem.allocated / 1_048_576).toFixed(0)} MB)`,
						);
					}
				}

				// ── CPU check ─────────────────────────────────────────────────
				const cpu = node.stats?.cpu;
				if (cpu?.cores > 0) {
					const lavalinkCpuPct = ((cpu.lavalinkLoad ?? 0) * 100).toFixed(1);
					if (parseFloat(lavalinkCpuPct) >= CPU_WARN_PERCENT) {
						log.warn(
							'NodeHealth',
							`⚠️  Node "${nodeId}" high CPU: ${lavalinkCpuPct}% ` +
							`(${cpu.cores} core${cpu.cores !== 1 ? 's' : ''})`,
						);
					}
				}

				// ── Player count ──────────────────────────────────────────────
				const playerCount = node.stats?.players ?? 0;
				log.debug(
					'NodeHealth',
					`✅  Node "${nodeId}" OK — ${playerCount} active player(s)`,
				);
			}
		} catch (error) {
			log.error('NodeHealth', 'Error during node health check', error);
		}
	}, NODE_HEALTH_INTERVAL_MS);

	// Don't block process exit.
	timer.unref?.();

	log.info('NodeHealth', `🔍 Node health watchdog started (every ${NODE_HEALTH_INTERVAL_MS / 1000}s)`);
	return timer;
}

// ─── Track-start hard timeout ─────────────────────────────────────────────────

/** How long to wait for `trackStart` before forcing a skip (ms). */
const PLAY_TIMEOUT_MS = 20_000;

/**
 * guildId → NodeJS.Timeout — tracks per-guild play-start timers.
 * Module-level so it survives across PlaybackController instances.
 *
 * @type {Map<string, ReturnType<typeof setTimeout>>}
 */
const playTimers = new Map();

/**
 * Arms a 20-second timer for `player.guildId`.
 * If `trackStart` fires before the timer expires, call `cancelPlayTimeout()`
 * to disarm it.  If the timer fires, the player is told to skip the current
 * (stuck) track.
 *
 * Call immediately **after** `player.play()`.
 *
 * @param {import('lavalink-client').Player} player
 * @param {typeof defaultLogger} [log]
 */
export function schedulePlayTimeout(player, log = defaultLogger) {
	const guildId = player.guildId;
	cancelPlayTimeout(guildId); // Clear any previous timer for this guild.

	const timer = setTimeout(async () => {
		playTimers.delete(guildId);

		// Only act if the player is still in a "started but not playing" state.
		if (!player || player.playing) return;

		const trackTitle = player.queue.current?.info?.title ?? '(unknown)';
		
		const node = player.node;
		let nodeStatsStr = 'node=unknown';
		if (node) {
			const mem = node.stats?.memory;
			const cpu = node.stats?.cpu;
			const memPct = mem?.allocated > 0 ? ((mem.used / mem.allocated) * 100).toFixed(1) + '%' : 'unknown';
			const cpuPct = cpu?.cores > 0 ? ((cpu.lavalinkLoad ?? 0) * 100).toFixed(1) + '%' : 'unknown';
			const ping = node.ping ?? 'unknown';
			nodeStatsStr = `node=${node.id} ping=${ping}ms memory=${memPct} cpu=${cpuPct}`;
		}

		log.warn(
			'PlaybackWatchdog',
			`⏱️  Track-start timeout for guild ${guildId} — skipping stuck track: "${trackTitle}" | ${nodeStatsStr}`,
		);

		try {
			if (player.queue.tracks.length > 0) {
				await player.skip();
			} else {
				await player.stopPlaying();
			}
		} catch (err) {
			log.error('PlaybackWatchdog', `Failed to skip stuck track for guild ${guildId}`, err);
		}
	}, PLAY_TIMEOUT_MS);

	timer.unref?.();
	playTimers.set(guildId, timer);
}

/**
 * Cancels the play-start timer for `guildId`.
 * Must be called in the `trackStart` event handler to prevent false positives.
 *
 * @param {string} guildId
 */
export function cancelPlayTimeout(guildId) {
	const timer = playTimers.get(guildId);
	if (timer) {
		clearTimeout(timer);
		playTimers.delete(guildId);
	}
}
