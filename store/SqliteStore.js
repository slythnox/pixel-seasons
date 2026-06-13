/**
 * @file SqliteStore.js
 * @description Base SQLite3 database wrapper for Napster Music.
 *
 * Synchronous API
 * ───────────────
 * exec(), get(), all(), prepare()
 *   → Used on all hot command-execution paths.  These are the original
 *     better-sqlite3 synchronous methods and remain unchanged so that
 *     existing code never breaks.
 *
 * Asynchronous API  (non-blocking)
 * ─────────────────────────────────
 * execAsync(), getAsync(), allAsync()
 *   → Offload the SQLite work to a dedicated worker thread so that the
 *     main Node.js event loop is never blocked.  Safe to await freely
 *     inside event handlers and background services.
 *   → The worker is spawned lazily on first use — no overhead if you
 *     never call the async API.
 */

import BetterSQLite3 from 'better-sqlite3';
import { Worker }    from 'worker_threads';
import fs            from 'node:fs';
import path          from 'node:path';
import { fileURLToPath } from 'url';
import { logger }    from '#helpers/ConsoleLogger';
import { metrics }   from '#helpers/Metrics';

const __dirname         = path.dirname(fileURLToPath(import.meta.url));
const WORKER_PATH       = path.join(__dirname, 'StoreWorker.js');

/** Maximum time (ms) to wait for a worker-thread response before rejecting. */
const WORKER_TIMEOUT_MS = 30_000;

export class SqliteStore {
	constructor(dbPath) {
		this.path = path.resolve(__dirname, '..', dbPath);

		// Ensure the directory exists (replaces fs-extra.ensureDirSync).
		fs.mkdirSync(path.dirname(this.path), { recursive: true });

		try {
			this.db = new BetterSQLite3(this.path, {
				fileMustExist: false,
				verbose:
					process.env.NODE_ENV === 'development'
						? msg => logger.debug('SqliteStore', msg)
						: null,
			});

			this.db.pragma('journal_mode = WAL');
			this.db.pragma('synchronous  = NORMAL');
		} catch (error) {
			logger.error(
				'SqliteStore',
				`Failed to connect to ${path.basename(dbPath)}`,
				error,
			);
			throw error;
		}

		/** @type {Worker|null} Worker thread for async ops (lazy-initialised). */
		this._worker       = null;
		/** @type {boolean} Whether the worker has received the init message. */
		this._workerReady  = false;
		/** @type {Promise<Worker>|null} In-flight worker initialisation. */
		this._workerInitPromise = null;
		/** @type {Map<number, {resolve: Function, reject: Function}>} */
		this._pending      = new Map();
		/** @type {number} Auto-incrementing request ID. */
		this._nextId       = 1;
	}

	// ─── Synchronous API (unchanged) ──────────────────────────────────────

	exec(sql, params = []) {
		const start = Date.now();
		try {
			const res = this.db.prepare(sql).run(params);
			const duration = Date.now() - start;
			metrics.increment('db_operation_total', { op: 'exec', async: 'false' });
			metrics.recordLatency('db_operation_duration_ms', duration, { op: 'exec', async: 'false' });
			return res;
		} catch (error) {
			const duration = Date.now() - start;
			metrics.increment('db_operation_error_total', { op: 'exec', async: 'false' });
			metrics.recordLatency('db_operation_duration_ms', duration, { op: 'exec', async: 'false' });
			logger.error('SqliteStore', `Failed to execute SQL: ${sql}`, error);
			throw error;
		}
	}

	get(sql, params = []) {
		const start = Date.now();
		try {
			const res = this.db.prepare(sql).get(params);
			const duration = Date.now() - start;
			metrics.increment('db_operation_total', { op: 'get', async: 'false' });
			metrics.recordLatency('db_operation_duration_ms', duration, { op: 'get', async: 'false' });
			return res;
		} catch (error) {
			const duration = Date.now() - start;
			metrics.increment('db_operation_error_total', { op: 'get', async: 'false' });
			metrics.recordLatency('db_operation_duration_ms', duration, { op: 'get', async: 'false' });
			logger.error('SqliteStore', `Failed to get row: ${sql}`, error);
			throw error;
		}
	}

	all(sql, params = []) {
		const start = Date.now();
		try {
			const res = this.db.prepare(sql).all(params);
			const duration = Date.now() - start;
			metrics.increment('db_operation_total', { op: 'all', async: 'false' });
			metrics.recordLatency('db_operation_duration_ms', duration, { op: 'all', async: 'false' });
			return res;
		} catch (error) {
			const duration = Date.now() - start;
			metrics.increment('db_operation_error_total', { op: 'all', async: 'false' });
			metrics.recordLatency('db_operation_duration_ms', duration, { op: 'all', async: 'false' });
			logger.error('SqliteStore', `Failed to get all rows: ${sql}`, error);
			throw error;
		}
	}

	prepare(sql) {
		try {
			return this.db.prepare(sql);
		} catch (error) {
			logger.error(
				'SqliteStore',
				`Failed to prepare statement: ${sql}`,
				error,
			);
			throw error;
		}
	}

	// ─── Async Worker API (non-blocking) ──────────────────────────────────

	/**
	 * Lazily spawns the worker thread and waits for it to initialise.
	 * Subsequent calls return immediately once the worker is ready.
	 *
	 * @returns {Promise<Worker>}
	 */
	async _ensureWorker() {
		if (this._worker && this._workerReady) return this._worker;
		if (this._workerInitPromise) return this._workerInitPromise;

		this._workerInitPromise = new Promise((resolve, reject) => {
			const worker = new Worker(WORKER_PATH);
			this._worker = worker;

			worker.on('message', (msg) => {
				// First message is always the init response.
				if (!this._workerReady) {
					if (msg.error) {
						this._workerInitPromise = null;
						reject(new Error(`Worker init failed: ${msg.error}`));
					} else {
						this._workerReady = true;
						this._workerInitPromise = null;
						resolve(worker);
					}
					return;
				}

				// Subsequent messages resolve/reject queued promises.
				const pending = this._pending.get(msg.id);
				if (!pending) return;
				this._pending.delete(msg.id);

				if (msg.error) {
					pending.reject(new Error(msg.error));
				} else {
					pending.resolve(msg.result);
				}
			});

			worker.on('error', (err) => {
				logger.error('SqliteStore', 'Worker thread error:', err);
				// Reject all pending requests.
				for (const [, p] of this._pending) p.reject(err);
				this._pending.clear();
				this._workerReady = false;
				this._worker      = null;
				this._workerInitPromise = null;
				reject(err);
			});

			worker.on('exit', (code) => {
				if (code !== 0) {
					logger.warn('SqliteStore', `Worker exited with code ${code}`);
				}
				const error = new Error(`SQLite worker exited with code ${code}`);
				for (const [, p] of this._pending) p.reject(error);
				this._pending.clear();
				this._workerReady = false;
				this._worker      = null;
				this._workerInitPromise = null;
			});

			// Send the init message with the DB path and required pragmas.
			worker.postMessage({
				id:      0,
				op:      'init',
				dbPath:  this.path,
				pragmas: ['journal_mode = WAL', 'synchronous = NORMAL'],
			});
		});

		return this._workerInitPromise;
	}

	/**
	 * Sends an async request to the worker thread.
	 * @private
	 */
	async _workerRequest(op, sql, params = []) {
		const start = Date.now();
		const worker = await this._ensureWorker();
		const id     = this._nextId++;

		return new Promise((resolve, reject) => {
			// Hard-limit timeout: if the worker thread stalls, reject promptly
			// rather than hanging forever.  A stuck worker is diagnosed via the
			// warning log and the caller's try/catch handles the rejection.
			const timer = setTimeout(() => {
				if (this._pending.has(id)) {
					this._pending.delete(id);
					logger.warn(
						'SqliteStore',
						`Worker request timed out after ${WORKER_TIMEOUT_MS}ms (op=${op}, id=${id})`,
					);
					const duration = Date.now() - start;
					metrics.increment('db_operation_error_total', { op, async: 'true' });
					metrics.recordLatency('db_operation_duration_ms', duration, { op, async: 'true' });
					reject(new Error(`SqliteStore worker timeout after ${WORKER_TIMEOUT_MS}ms (op=${op})`));
				}
			}, WORKER_TIMEOUT_MS);
			timer.unref?.();

			this._pending.set(id, {
				resolve: (value) => {
					clearTimeout(timer);
					const duration = Date.now() - start;
					metrics.increment('db_operation_total', { op, async: 'true' });
					metrics.recordLatency('db_operation_duration_ms', duration, { op, async: 'true' });
					resolve(value);
				},
				reject:  (err)   => {
					clearTimeout(timer);
					const duration = Date.now() - start;
					metrics.increment('db_operation_error_total', { op, async: 'true' });
					metrics.recordLatency('db_operation_duration_ms', duration, { op, async: 'true' });
					reject(err);
				},
			});
			worker.postMessage({ id, op, sql, params });
		});
	}

	/**
	 * Non-blocking equivalent of `exec()`.
	 * @param {string} sql
	 * @param {Array}  [params=[]]
	 * @returns {Promise<import('better-sqlite3').RunResult>}
	 */
	execAsync(sql, params = []) {
		return this._workerRequest('exec', sql, params);
	}

	/**
	 * Non-blocking equivalent of `get()`.
	 * @param {string} sql
	 * @param {Array}  [params=[]]
	 * @returns {Promise<object|undefined>}
	 */
	getAsync(sql, params = []) {
		return this._workerRequest('get', sql, params);
	}

	/**
	 * Non-blocking equivalent of `all()`.
	 * @param {string} sql
	 * @param {Array}  [params=[]]
	 * @returns {Promise<object[]>}
	 */
	allAsync(sql, params = []) {
		return this._workerRequest('all', sql, params);
	}

	// ─── Lifecycle ────────────────────────────────────────────────────────

	close() {
		try {
			// Gracefully terminate the worker before closing the main connection.
			if (this._worker) {
				this._worker.terminate().catch(() => {});
				this._worker      = null;
				this._workerReady = false;
				this._workerInitPromise = null;
			}

			this.db.close();
			logger.info(
				'SqliteStore',
				`Closed connection to ${path.basename(this.path)}`,
			);
		} catch (error) {
			logger.error(
				'SqliteStore',
				`Failed to close connection to ${path.basename(this.path)}`,
				error,
			);
		}
	}
}
