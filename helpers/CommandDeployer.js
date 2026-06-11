/**
 * @file CommandDeployer.js
 * @description Hash-gated slash command deployer.
 *
 * Problem it solves
 * -----------------
 * Deploying slash commands on every `clientReady` fires a `PUT /applications/:id/commands`
 * request unconditionally — even when nothing changed.  Discord rate-limits global
 * command deployments aggressively (the endpoint has a very low per-day quota in
 * production).  Doing this inside a sharded bot makes it worse: every cluster fires
 * the same PUT on start.
 *
 * Solution
 * --------
 * 1.  Serialise the current slash command definitions to JSON.
 * 2.  SHA-256 hash that JSON.
 * 3.  Read the previously stored hash from `database/data/slash-hash.json`.
 * 4.  Only call Discord's API when the hash has changed **and** we are running
 *     on shard/cluster 0 (to prevent duplicate deploys in sharded setups).
 * 5.  Persist the new hash to disk after a successful deployment.
 *
 * The hash file also records `deployedAt` and `commandCount` so you can inspect
 * it to understand when commands were last pushed.
 */

import { createHash }  from 'crypto';
import { Routes }      from 'discord.js';
import fs              from 'fs-extra';
import path            from 'path';
import { fileURLToPath } from 'url';

import { config }  from '#config/config';
import { logger }  from '#helpers/ConsoleLogger';

// ─── Constants ────────────────────────────────────────────────────────────────

const __dirname   = path.dirname(fileURLToPath(import.meta.url));

/**
 * Absolute path to the on-disk hash record.
 * Lives alongside the SQLite databases so it survives between deployments but
 * is excluded from git via the `.gitignore` entry for `database/data/`.
 */
const HASH_FILE = path.resolve(__dirname, '../database/data/slash-hash.json');

// ─── Hash helpers ─────────────────────────────────────────────────────────────

/**
 * Deterministically serialises the slash command array and returns its SHA-256
 * digest as a hex string.
 *
 * Sort keys so that property-order differences in the command objects don't
 * produce spurious hash mismatches between Node.js versions.
 *
 * @param {object[]} commandsData
 * @returns {string} 64-character hex digest.
 */
function hashCommands(commandsData) {
	// JSON.stringify with a replacer that sorts object keys alphabetically.
	const sorted = JSON.stringify(commandsData, (_, value) =>
		value && typeof value === 'object' && !Array.isArray(value)
			? Object.fromEntries(Object.entries(value).sort())
			: value,
	);
	return createHash('sha256').update(sorted).digest('hex');
}

/**
 * Reads the previously stored hash from disk.
 * Returns `null` when the file doesn't exist or can't be parsed — this
 * guarantees a deploy on the very first run.
 *
 * @returns {string|null}
 */
function readStoredHash() {
	try {
		if (!fs.existsSync(HASH_FILE)) return null;
		const record = fs.readJsonSync(HASH_FILE);
		return typeof record?.hash === 'string' ? record.hash : null;
	} catch {
		// Corrupted file — force a fresh deployment.
		return null;
	}
}

/**
 * Persists the new hash and deployment metadata to disk.
 *
 * @param {string} hash
 * @param {number} commandCount
 */
function persistHash(hash, commandCount) {
	try {
		fs.ensureDirSync(path.dirname(HASH_FILE));
		fs.writeJsonSync(
			HASH_FILE,
			{
				hash,
				commandCount,
				deployedAt: new Date().toISOString(),
			},
			{ spaces: 2 },
		);
	} catch (error) {
		// Non-fatal — the bot still works, it will just re-deploy next restart.
		logger.warn('CommandDeployer', 'Failed to write hash file — commands will redeploy on next start.', error);
	}
}

// ─── Shard guard ─────────────────────────────────────────────────────────────

/**
 * Returns `true` only when this process should be the one calling Discord's
 * REST API.  In sharded mode that is cluster 0 / shard 0; in unsharded mode
 * (local dev) it is always true.
 *
 * @param {import('discord.js').Client & { cluster?: import('discord-hybrid-sharding').ClusterClient }} client
 * @returns {boolean}
 */
function isDeployingCluster(client) {
	// discord-hybrid-sharding attaches `client.cluster`.
	if (client.cluster) {
		return client.cluster.id === 0;
	}
	// Running without sharding (e.g. `node src/index.js` directly).
	return true;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Deploys global application commands **only when the command definitions have
 * changed** since the last successful deployment.
 *
 * Safe to call on every `clientReady` — it will return early without touching
 * Discord's API when nothing has changed.
 *
 * @param {import('discord.js').Client & { cluster?: any, commandHandler: any, rest: import('@discordjs/rest').REST }} client
 * @returns {Promise<void>}
 */
export async function deploySlashCommands(client) {
	// Only deploy from the authoritative shard to prevent duplicate API calls.
	if (!isDeployingCluster(client)) {
		logger.debug('CommandDeployer', `Skipping deployment — not the primary cluster (id: ${client.cluster?.id ?? 'n/a'})`);
		return;
	}

	const commandsData = client.commandHandler.getSlashCommandsData();

	if (!commandsData.length) {
		logger.warn('CommandDeployer', 'No slash commands found — skipping deployment.');
		return;
	}

	const currentHash = hashCommands(commandsData);
	const storedHash  = readStoredHash();

	if (currentHash === storedHash) {
		logger.info(
			'CommandDeployer',
			`Commands unchanged (${commandsData.length} commands, hash: ${currentHash.slice(0, 8)}…). Skipping API call.`,
		);
		return;
	}

	logger.info(
		'CommandDeployer',
		`Hash changed (${storedHash ? storedHash.slice(0, 8) + '…' : 'none'} → ${currentHash.slice(0, 8)}…). Deploying ${commandsData.length} slash commands…`,
	);

	try {
		let finalCommands = [...commandsData];
		try {
			// Fetch currently registered global commands to check for Entry Point commands (type 4)
			// Discord blocks bulk updates that omit an application's Entry Point command (DiscordAPIError 50240)
			const existingCommands = await client.rest.get(
				Routes.applicationCommands(config.clientId)
			);
			if (Array.isArray(existingCommands)) {
				const entryPointCmds = existingCommands.filter(cmd => cmd.type === 4);
				if (entryPointCmds.length > 0) {
					logger.info('CommandDeployer', `Found ${entryPointCmds.length} Entry Point command(s) registered on Discord. Preserving them in the bulk update.`);
					for (const cmd of entryPointCmds) {
						finalCommands.push({
							name: cmd.name,
							name_localizations: cmd.name_localizations,
							description: cmd.description,
							description_localizations: cmd.description_localizations,
							type: cmd.type,
							integration_types: cmd.integration_types,
							contexts: cmd.contexts,
							options: cmd.options
						});
					}
				}
			}
		} catch (fetchError) {
			logger.warn('CommandDeployer', 'Failed to fetch existing commands for Entry Point command inspection. Proceeding with local list.', fetchError);
		}

		await client.rest.put(
			Routes.applicationCommands(config.clientId),
			{ body: finalCommands },
		);

		persistHash(currentHash, commandsData.length);

		logger.success(
			'CommandDeployer',
			`Successfully deployed ${commandsData.length} slash commands (total payload size: ${finalCommands.length}).`,
		);
	} catch (error) {
		// Log but do NOT persist the hash so we retry on the next boot.
		logger.error('CommandDeployer', 'Deployment failed — will retry on next restart.', error);
	}
}
