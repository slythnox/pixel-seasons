export function queueActionId(action, trackIndex, guildId) {
	return `${action}_${trackIndex}_${guildId}`;
}

export function parseQueueActionId(customId, guildId) {
	if (!customId?.endsWith(`_${guildId}`)) return null;

	const parts = customId.split('_');
	if (parts.length < 3) return null;

	parts.pop();
	const trackIndex = Number.parseInt(parts.pop(), 10);
	if (!Number.isInteger(trackIndex) || trackIndex < 0) return null;

	return {
		action: parts.join('_'),
		trackIndex,
	};
}

export function scopedId(prefix, guildId, ...parts) {
	return [prefix, ...parts, guildId].filter(part => part !== undefined && part !== null).join('_');
}
