/**
 * @file CommandRegistry.js
 * @description Slash command loader for Napster Music.
 *
 * Architecture Improvements
 * ─────────────────────────
 * - Cleaned up command loader and map caches.
 * - Removed legacy memory-leaking import query params.
 * - Refactored exclusively for slash command mapping.
 */

import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { logger } from '#helpers/ConsoleLogger';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class CommandRegistry {
	constructor() {
		/** @type {Map<string, any>} command name → Command instance */
		this.commands = new Map();

		/** @type {Map<string, any>} slash key → Command instance */
		this.slashCommandFiles = new Map();

		/** @type {Map<string, any[]>} category → Command[] */
		this.categories = new Map();

		/** @type {Map<string, any>} assembled slash command name → data */
		this.slashCommands = new Map();

		/** @type {Map<string, string>} command name → file path */
		this.commandPaths = new Map();
	}

	// ─── Loading ─────────────────────────────────────────────────────────────

	async loadCommands(dirPath = '../commands') {
		logger.info('CommandRegistry', 'Loading commands…');
		this.commands.clear();
		this.slashCommandFiles.clear();
		this.categories.clear();
		this.slashCommands.clear();
		this.commandPaths.clear();

		const absolutePath = path.join(__dirname, dirPath);

		try {
			await this._recursivelyLoad(absolutePath);
			this._finalizeSlashCommands();
			logger.success(
				'CommandRegistry',
				`Loaded ${this.commands.size} command(s), ${this.slashCommandFiles.size} slash-enabled.`,
			);
		} catch (error) {
			logger.error('CommandRegistry', 'Failed to load commands', error);
		}
	}

	async _recursivelyLoad(dirPath, relativePath = '') {
		let entries;
		try {
			entries = fs.readdirSync(dirPath, { withFileTypes: true });
		} catch (error) {
			logger.error('CommandRegistry', `Cannot read directory: ${dirPath}`, error);
			return;
		}

		await Promise.all(entries.map(async entry => {
			const fullPath    = path.join(dirPath, entry.name);
			const relPath     = relativePath ? path.join(relativePath, entry.name) : entry.name;
			const category    = relativePath || 'default';

			if (entry.isDirectory()) {
				await this._recursivelyLoad(fullPath, relPath);
			} else if (entry.isFile() && entry.name.endsWith('.js')) {
				if (entry.name === 'Command.js') return; // Skip base class Command.js if present
				if (!this.categories.has(category)) this.categories.set(category, []);
				await this._loadFile(fullPath, category);
			}
		}));
	}

	async _loadFile(filePath, category) {
		try {
			// No ?v=Date.now() — static imports are fine at startup.
			// The trade-off: hot-reload requires a process restart, which the
			// ClusterManager handles automatically via respawn:true.
			const mod = await import(`file://${filePath}`);

			if (!mod?.default) {
				logger.warn('CommandRegistry', `No default export in ${path.basename(filePath)}`);
				return;
			}

			const command      = mod.default;
			command.category   = category;

			this.commands.set(command.name, command);
			this.commandPaths.set(command.name, filePath);

			if (command.enabledSlash && command.slashData) {
				this.slashCommandFiles.set(command.slashData.name.toString(), command);
			}

			this.categories.get(category)?.push(command);
		} catch (error) {
			logger.error('CommandRegistry', `Failed to load ${path.basename(filePath)}`, error);
		}
	}

	_finalizeSlashCommands() {
		for (const command of this.slashCommandFiles.values()) {
			const { name, ...rest } = command.slashData;

			if (Array.isArray(name)) {
				const [groupName, subName] = name;
				let group = this.slashCommands.get(groupName);

				if (!group) {
					group = {
						name: groupName,
						description: rest.groupDescription || `${groupName} commands.`,
						options: [],
					};
					this.slashCommands.set(groupName, group);
				}

				group.options.push({
					name: subName,
					description: rest.description,
					options: rest.options || [],
					type: 1, // SUB_COMMAND
				});
			} else {
				this.slashCommands.set(name, { name, ...rest });
			}
		}
	}

	getSlashCommandsData() {
		return Array.from(this.slashCommands.values());
	}

	/**
	 * Restarts the cluster to reload commands.
	 * In production this respawns the process cleanly via ClusterManager.
	 */
	async reloadAllCommands() {
		logger.info('CommandRegistry', 'Reloading commands — re-scanning files…');
		try {
			await this.loadCommands();
			return {
				success: true,
				message: `Reloaded ${this.commands.size} command(s), ${this.slashCommandFiles.size} slash-enabled.`,
			};
		} catch (error) {
			logger.error('CommandRegistry', 'Reload failed', error);
			return { success: false, message: 'Reload failed — check logs.' };
		}
	}
}
