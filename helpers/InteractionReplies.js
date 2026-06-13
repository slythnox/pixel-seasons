export async function replyOrEdit(interaction, payload) {
	if (interaction.replied || interaction.deferred) {
		return interaction.editReply(payload);
	}
	return interaction.reply(payload);
}

export async function safeReplyOrEdit(interaction, payload, logger, scope = 'InteractionReplies') {
	try {
		return await replyOrEdit(interaction, payload);
	} catch (error) {
		logger?.warn?.(scope, `Failed to send interaction response: ${error.message}`, error);
		return null;
	}
}

export async function safeFollowUp(interaction, payload, logger, scope = 'InteractionReplies') {
	try {
		return await interaction.followUp(payload);
	} catch (error) {
		logger?.warn?.(scope, `Failed to send follow-up response: ${error.message}`, error);
		return null;
	}
}
