import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { logger } from '#helpers/ConsoleLogger';

import DiscordHandler from './DiscordGateway.js';
import NodeHandler    from './LavalinkNodeGateway.js';
import PlayerHandler  from './LavalinkPlayerGateway.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class ListenerLoader {
	constructor(client) {
		this.client = client;
		this.loadedEvents = new Map();
		this.handlers = new Map();
		this.eventsPath = __dirname;
	}

	async loadAllEvents() {
		try {
			await this.loadHandlers();
			await this.loadEventsByType();

			const totalEvents = Array.from(this.loadedEvents.values()).reduce(
				(sum, events) => sum + events.length,
				0,
			);

			logger.success(
				'ListenerLoader',
				`Successfully loaded ${totalEvents} events`,
			);
			return true;
		} catch (error) {
			logger.error('ListenerLoader', 'Failed to load events', error);
			return false;
		}
	}

	async loadHandlers() {
		this.handlers.set('gateway', new DiscordHandler(this.client));
		this.handlers.set('lavalinkNode', new NodeHandler(this.client));
		this.handlers.set('lavalinkPlayer', new PlayerHandler(this.client));
		logger.info(
			'ListenerLoader',
			'Loaded event handlers: gateway, lavalinkNode, lavalinkPlayer',
		);
	}

	async loadEventsByType() {
		try {
			if (!fs.existsSync(this.eventsPath)) {
				logger.warn(
					'ListenerLoader',
					`Events directory not found: ${this.eventsPath}`,
				);
				return;
			}

			const eventTypeEntries = await fs.promises.readdir(
				this.eventsPath,
				{ withFileTypes: true },
			);

			for (const entry of eventTypeEntries) {
				if (entry.isDirectory()) {
					const eventType = entry.name;
					const eventTypePath = path.join(this.eventsPath, eventType);

					if (this.handlers.has(eventType)) {
						await this.recursiveLoadEvents(
							eventTypePath,
							eventType,
						);
					} else {
						logger.warn(
							'ListenerLoader',
							`No handler found for event type: ${eventType}`,
						);
					}
				}
			}
		} catch (error) {
			logger.error('ListenerLoader', 'Failed to load events by type', error);
		}
	}

	async recursiveLoadEvents(dirPath, eventType) {
		try {
			const entries = await fs.promises.readdir(dirPath, {
				withFileTypes: true,
			});

			for (const entry of entries) {
				const fullPath = path.join(dirPath, entry.name);

				if (entry.isDirectory()) {
					await this.recursiveLoadEvents(fullPath, eventType);
				} else if (entry.isFile() && entry.name.endsWith('.js')) {
					await this.loadEventFile(fullPath, eventType);
				}
			}
		} catch (error) {
			logger.error(
				'ListenerLoader',
				`Failed to read directory: ${dirPath}`,
				error,
			);
		}
	}

	async loadEventFile(filePath, eventType) {
		try {
			const module = await import(`file://${filePath}`);
			if (!module?.default) {
				logger.debug(
					'ListenerLoader',
					`Skipped ${path.basename(filePath)} — no default export`,
				);
				return;
			}

			const event = module.default;
			const handler = this.handlers.get(eventType);

			if (!handler) {
				logger.warn(
					'ListenerLoader',
					`No handler found for event type: ${eventType}`,
				);
				return;
			}

			await handler.register(event);

			if (!this.loadedEvents.has(eventType)) {
				this.loadedEvents.set(eventType, []);
			}
			this.loadedEvents.get(eventType).push(event);

			logger.info(
				'ListenerLoader',
				`Loaded ${eventType} event: ${event.name || 'unnamed'}`,
			);
		} catch (error) {
			logger.error(
				'ListenerLoader',
				`Failed to load event: ${filePath}`,
				error,
			);
		}
	}

	getLoadedEvents() {
		return Object.fromEntries(this.loadedEvents);
	}

	getHandlers() {
		return Array.from(this.handlers.keys());
	}

	getAvailableEventTypes() {
		try {
			if (!fs.existsSync(this.eventsPath)) return [];

			return fs
				.readdirSync(this.eventsPath, { withFileTypes: true })
				.filter(entry => entry.isDirectory())
				.map(entry => entry.name);
		} catch (error) {
			logger.error(
				'ListenerLoader',
				'Failed to get available event types',
				error,
			);
			return [];
		}
	}
}
