/**
 * @file StoreWorker.js
 * @description Worker thread for offloading blocking better-sqlite3 operations
 * away from the main Node.js event loop.
 *
 * Protocol
 * ────────
 * The parent thread sends messages of the form:
 *   { id, op, dbPath, pragmas, sql, params }
 *
 * The worker responds with:
 *   { id, result }   on success
 *   { id, error }    on failure (error is the serialised message string)
 *
 * Supported ops: 'exec' | 'get' | 'all'
 *
 * A single worker instance serves ONE database file (one BetterSQLite3
 * connection), so each SqliteStore instance that wants async execution spawns
 * its own worker.
 */

import { parentPort } from 'worker_threads';
import BetterSQLite3  from 'better-sqlite3';

if (!parentPort) {
	throw new Error('StoreWorker must be run as a worker thread.');
}

/** @type {import('better-sqlite3').Database|null} */
let db = null;

/** Cache of prepared statement objects to avoid re-parsing on every call. */
const stmtCache = new Map();

/**
 * Returns a cached prepared statement, creating it lazily on first use.
 * @param {string} sql
 */
function getStmt(sql) {
	if (!stmtCache.has(sql)) {
		stmtCache.set(sql, db.prepare(sql));
	}
	return stmtCache.get(sql);
}

parentPort.on('message', (msg) => {
	const { id, op, dbPath, pragmas, sql, params = [] } = msg;

	// ── Init op: open the database connection ─────────────────────────────
	if (op === 'init') {
		try {
			stmtCache.clear();
			db?.close();
			db = new BetterSQLite3(dbPath, { fileMustExist: false });
			if (pragmas && Array.isArray(pragmas)) {
				for (const pragma of pragmas) db.pragma(pragma);
			}
			parentPort.postMessage({ id, result: true });
		} catch (err) {
			parentPort.postMessage({ id, error: err.message });
		}
		return;
	}

	if (op === 'close') {
		try {
			stmtCache.clear();
			db?.close();
			db = null;
			parentPort.postMessage({ id, result: true });
		} catch (err) {
			parentPort.postMessage({ id, error: err.message });
		}
		return;
	}

	// ── All other ops require an open connection ───────────────────────────
	if (!db) {
		parentPort.postMessage({ id, error: 'Worker database not initialised. Send op=init first.' });
		return;
	}

	try {
		const stmt = getStmt(sql);
		let result;

		switch (op) {
			case 'exec': result = stmt.run(params);  break;
			case 'get':  result = stmt.get(params);  break;
			case 'all':  result = stmt.all(params);  break;
			default:
				parentPort.postMessage({ id, error: `Unknown op: ${op}` });
				return;
		}

		parentPort.postMessage({ id, result });
	} catch (err) {
		parentPort.postMessage({ id, error: err.message });
	}
});
