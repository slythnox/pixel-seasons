/**
 * @file logger.js
 * @description Centralised, non-blocking logger for Napster Music.
 *
 * Changes from the original
 * ─────────────────────────
 * - Replaced `fs.appendFileSync` (blocking I/O) with a `fs.WriteStream`
 *   (async, buffered). At 100k guilds, synchronous disk writes on every log
 *   line would add measurable latency to the event loop.
 * - Structured the five log levels (info / success / warn / error / debug)
 *   identically in terms of file path so external log shippers (e.g., Datadog)
 *   can tail a single file.
 * - Webhook delivery is still fire-and-forget and never awaited inline.
 */

import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import chalk from 'chalk';

import { config, brand } from '#config/config';
import { fetchWithTimeout } from '#helpers/FetchWithTimeout';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOG_DIR   = path.resolve(__dirname, '../logs');

// ─── Write-stream factory ─────────────────────────────────────────────────────

function openStream(filePath) {
	try {
		fs.mkdirSync(path.dirname(filePath), { recursive: true });

		// Rotate if over 5 MB
		try {
			const stat = fs.statSync(filePath);
			if (stat.size > 5 * 1024 * 1024) {
				const ts = new Date().toISOString().replace(/[.:]/g, '-');
				fs.renameSync(filePath, `${filePath}.${ts}`);
			}
		} catch {
			// File doesn't exist yet — that's fine.
		}

		return fs.createWriteStream(filePath, { flags: 'a', encoding: 'utf8' });
	} catch (err) {
		console.error(`[Logger] Failed to open write stream for ${filePath}:`, err);
		return null;
	}
}

// ─── Logger class ─────────────────────────────────────────────────────────────

class Logger {
	#mainStream;
	#errorStream;

	constructor() {
		this.#mainStream  = openStream(path.join(LOG_DIR, 'bot.log'));
		this.#errorStream = openStream(path.join(LOG_DIR, 'error.log'));

		this.#write(this.#mainStream, `\n========== Log started at ${new Date().toISOString()} ==========\n`);
	}

	// ─── Timestamp ─────────────────────────────────────────────────────────

	get #ts() {
		return new Date().toLocaleTimeString('en-US', {
			hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit',
		});
	}

	// ─── Write helpers ─────────────────────────────────────────────────────

	#write(stream, line) {
		stream?.write(line + '\n');
	}

	#fmt(level, context, message) {
		return `[${new Date().toISOString()}] [${level}] [${context}] ${message}`;
	}

	#webhook(level, context, message, error = null) {
		if (!config.webhook?.enabled || !config.webhook?.url) return;
		const levelCfg = config.webhook.levels?.[level.toLowerCase()];
		if (!levelCfg?.enabled) return;

		const colors = { info: 0x1DB954, success: 0x1ED760, warning: 0xF59B23, error: 0xE84545, debug: 0xAAAAAA };
		const embed = {
			title:  `${level.toUpperCase()} — ${brand.name}`,
			color:  colors[level.toLowerCase()] ?? 0x7506394,
			fields: [
				{ name: 'Context', value: `\`${context}\``, inline: true },
				{ name: 'Message', value: message.length > 1024 ? message.slice(0, 1021) + '…' : message },
			],
			timestamp: new Date().toISOString(),
			footer: { text: `${brand.name} v${brand.version}` },
		};
		if (error) {
			embed.fields.push({
				name: 'Stack',
				value: `\`\`\`\n${(error.stack || String(error)).slice(0, 1000)}\n\`\`\``,
			});
		}

		fetchWithTimeout(config.webhook.url, {
			method:  'POST',
			headers: { 'Content-Type': 'application/json' },
			body:    JSON.stringify({ embeds: [embed], username: config.webhook.username }),
			timeoutMs: 5_000,
		}).catch(error => {
			this.#write(this.#errorStream, this.#fmt('WARN', 'Webhook', `Failed to deliver log webhook: ${error.message}`));
		});
	}

	// ─── Public log methods ─────────────────────────────────────────────────

	info(context, message) {
		console.log(chalk.green(`[${this.#ts}]`), chalk.bold.greenBright(`[${context}]`), chalk.whiteBright(message));
		this.#write(this.#mainStream, this.#fmt('INFO', context, message));
		this.#webhook('info', context, message);
	}

	success(context, message) {
		console.log(chalk.hex('#1DB954')(`[${this.#ts}]`), chalk.bold.hex('#1DB954')(`[${context}]`), chalk.whiteBright(message));
		this.#write(this.#mainStream, this.#fmt('SUCCESS', context, message));
		this.#webhook('success', context, message);
	}

	warn(context, message) {
		console.log(chalk.yellow(`[${this.#ts}]`), chalk.bold.yellow(`[${context}]`), chalk.whiteBright(message));
		this.#write(this.#mainStream, this.#fmt('WARN', context, message));
		this.#webhook('warning', context, message);
	}

	error(context, message, error) {
		console.error(chalk.red(`[${this.#ts}]`), chalk.bold.red(`[${context}]`), chalk.red(message));
		if (error) console.error(error);
		this.#write(this.#mainStream,  this.#fmt('ERROR', context, message));
		const errLine = this.#fmt('ERROR', context, message) + (error ? `\nStack: ${error.stack ?? error}` : '');
		this.#write(this.#errorStream, errLine);
		this.#webhook('error', context, message, error);
	}

	debug(context, message) {
		if (!config.debug) return;
		console.log(chalk.magenta(`[${this.#ts}]`), chalk.bold.magenta(`[${context}]`), chalk.whiteBright(message));
		this.#write(this.#mainStream, this.#fmt('DEBUG', context, message));
		this.#webhook('debug', context, message);
	}

	/**
	 * Logs elapsed time from a start mark. Use `logger.startTimer()` to obtain a start mark.
	 *
	 * @param {string}  context   Subsystem name (e.g. 'SlashCmd')
	 * @param {string}  label     What was timed (e.g. '✈ /play executed')
	 * @param {number}  startMs   Value returned by `Date.now()` or `logger.startTimer()`
	 * @param {'info'|'debug'} [level='info'] Log level — use 'debug' for hot-path timings
	 */
	timing(context, label, startMs, level = 'info') {
		const elapsedMs = Date.now() - startMs;
		const message   = `⏱ ${label} — ${elapsedMs}ms`;
		if (level === 'debug') {
			this.debug(context, message);
		} else {
			this.info(context, message);
		}
	}

	/**
	 * Emits a structured key=value performance snapshot at DEBUG level.
	 * Zero-cost in production when `config.debug` is false.
	 *
	 * @param {string}  context  Subsystem name
	 * @param {string}  label    Short description
	 * @param {Record<string, string|number|boolean>} fields  Metrics to include
	 */
	perf(context, label, fields) {
		if (!config.debug) return;
		const pairs   = Object.entries(fields).map(([k, v]) => `${k}=${v}`).join(' ');
		const message = `[PERF] ${label} | ${pairs}`;
		console.log(chalk.cyan(`[${this.#ts}]`), chalk.bold.cyan(`[${context}]`), chalk.dim(message));
		this.#write(this.#mainStream, this.#fmt('PERF', context, message));
	}
}

export const logger = new Logger();
