import { logger } from '#helpers/ConsoleLogger';

export default class DiscordHandler {
	constructor(client) {
		this.client = client;
		this.registeredEvents = new Map();
	}

	async register(event) {
		try {
			const listener = (...args) => {
				// FIX (Fix 3): Synchronous try/catch cannot catch async errors thrown
				// after the first await in execute(). Wrapping with Promise.resolve()
				// ensures the rejection is always caught, preventing unhandled rejections.
				Promise.resolve(event.execute(...args, this.client)).catch(error => {
					logger.error(
						'DiscordEvent',
						`Error in Discord event ${event.name}:`,
						error,
					);
				});
			};

			if (event.once) {
				this.client.once(event.name, listener);
			} else {
				this.client.on(event.name, listener);
			}

			this.registeredEvents.set(event.name, listener);
			return true;
		} catch (error) {
			logger.error(
				'DiscordEvent',
				`Failed to register Discord event: ${event.name}`,
				error,
			);
			return false;
		}
	}

	async unregister(eventName) {
		if (this.registeredEvents.has(eventName)) {
			this.client.removeListener(
				eventName,
				this.registeredEvents.get(eventName),
			);
			this.registeredEvents.delete(eventName);
		}
	}

	async unregisterAll() {
		for (const [eventName, listener] of this.registeredEvents) {
			this.client.removeListener(eventName, listerner);
		}
		this.registeredEvents.clear();
	}
}	
     