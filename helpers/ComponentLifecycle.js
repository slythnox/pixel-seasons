import { ComponentType } from 'discord.js';

const STALE_DISCORD_CODES = new Set([10003, 10008, 50001]);

export function isIgnorableDiscordError(error) {
	return STALE_DISCORD_CODES.has(error?.code);
}

export function disableComponents(components = []) {
	return components.map(component => {
		if (component.type === ComponentType.ActionRow) {
			return {
				...component.toJSON(),
				components: component.components.map(sub => ({
					...sub.toJSON(),
					disabled: true,
				})),
			};
		}

		if (component.type === ComponentType.Container || component.type === ComponentType.Section) {
			const out = {
				...component.toJSON(),
				components: disableComponents(component.components),
			};

			if (component.accessory?.type === ComponentType.Button) {
				out.accessory = {
					...component.accessory.toJSON(),
					disabled: true,
				};
			}

			return out;
		}

		return component.toJSON();
	});
}

export async function disableMessageComponents(message, logger, scope = 'ComponentLifecycle') {
	try {
		if (!message?.components?.length) return false;
		await message.edit({ components: disableComponents(message.components) });
		return true;
	} catch (error) {
		if (!isIgnorableDiscordError(error)) {
			logger?.error?.(scope, `Failed to disable components: ${error.message}`, error);
		}
		return false;
	}
}
