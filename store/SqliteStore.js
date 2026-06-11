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

const __dirname     = path.dirname(fileURLToPath(import.meta.url));
const WORKER_PATH   = path.join(__dirname, 'StoreWorker.js');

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
		/** @type {Map<number, {resolve: Function, reject: Function}>} */
		this._pending      = new Map();
		/** @type {number} Auto-incrementing request ID. */
		this._nextId       = 1;
	}

	// ─── Synchronous API (unchanged) ──────────────────────────────────────

	exec(sql, params = []) {
		try {
			return this.db.prepare(sql).run(params);
		} catch (error) {
			logger.error('SqliteStore', `Failed to execute SQL: ${sql}`, error);
			throw error;
		}
	}

	get(sql, params = []) {
		try {
			return this.db.prepare(sql).get(params);
		} catch (error) {
			logger.error('SqliteStore', `Failed to get row: ${sql}`, error);
			throw error;
		}
	}

	all(sql, params = []) {
		try {
			return this.db.prepare(sql).all(params);
		} catch (error) {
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

		return new Promise((resolve, reject) => {
			const worker = new Worker(WORKER_PATH);
			this._worker = worker;

			worker.on('message', (msg) => {
				// First message is always the init response.
				if (!this._workerReady) {
					if (msg.error) {
						reject(new Error(`Worker init failed: ${msg.error}`));
					} else {
						this._workerReady = true;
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
			});

			worker.on('exit', (code) => {
				if (code !== 0) {
					logger.warn('SqliteStore', `Worker exited with code ${code}`);
				}
				this._workerReady = false;
				this._worker      = null;
			});

			// Send the init message with the DB path and required pragmas.
			worker.postMessage({
				id:      0,
				op:      'init',
				dbPath:  this.path,
				pragmas: ['journal_mode = WAL', 'synchronous = NORMAL'],
			});
		});
	}

	/**
	 * Sends an async request to the worker thread.
	 * @private
	 */
	async _workerRequest(op, sql, params = []) {
		const worker = await this._ensureWorker();
		const id     = this._nextId++;

		return new Promise((resolve, reject) => {
			this._pending.set(id, { resolve, reject });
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
