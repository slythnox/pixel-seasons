/**
 * @file slashcmd.js
 * @description Slash command dispatcher for Napster Music.
 *
 * Routes every ChatInputCommandInteraction through the guard pipeline
 * before invoking the matching command's execute() method.
 *
 * The old prefix-compat dual-path routing has been removed — this handler
 * is now interaction-only.
 */

import { logger }    from '#helpers/ConsoleLogger';
import { runGuards } from '#helpers/RequestGuards';
import { sendError } from '#helpers/ResponseHandler';
import { metrics }  from '#helpers/Metrics';

export default {
	name: 'interactionCreate',
	once: false,

	async execute(interaction, client) {
		// ── Chat input commands ────────────────────────────────────────────
		if (interaction.isChatInputCommand()) {
			return _handleSlashCommand(interaction, client);
		}

		// ── Autocomplete ───────────────────────────────────────────────────
		if (interaction.isAutocomplete()) {
			return _handleAutocomplete(interaction, client);
		}
	},
};

// ─── Slash command handler ────────────────────────────────────────────────────

async function _handleSlashCommand(interaction, client) {
	// Build the lookup key (handles both top-level and subcommand group formats).
	const groupName = interaction.options.getSubcommandGroup(false);
	const subName   = interaction.options.getSubcommand(false);

	let command = null;

	if (groupName && subName) {
		// /group subcommand  →  key: "group"
		command = client.commandHandler.slashCommandFiles.get(`${groupName},${subName}`)
			?? client.commandHandler.commands.get(subName);
	} else if (subName) {
		// /command subcommand  →  key: "command,subcommand"
		command = client.commandHandler.slashCommandFiles.get(`${interaction.commandName},${subName}`)
			?? client.commandHandler.commands.get(subName);
	} else {
		// /command
		command = client.commandHandler.commands.get(interaction.commandName);
	}

	if (!command) {
		logger.warn('SlashCmd', `Unknown command: /${interaction.commandName} (from user ${interaction.user.id})`);
		await sendError(interaction, 'Unknown Command', 'This command no longer exists. Try `/help` for a list of commands.');
		return;
	}

	const startTime = Date.now();
	try {
		const ctx = await runGuards(interaction, command, { client });
		if (!ctx) {
			logger.timing('SlashCmd', `/${command.name} execution blocked by guards`, startTime, 'debug');
			metrics.increment('command_blocked_total', { command: command.name });
			return; // Blocked — guard already replied.
		}
		await command.execute(ctx);
		const duration = Date.now() - startTime;
		metrics.increment('command_success_total', { command: command.name });
		metrics.recordLatency('command_execution_duration_ms', duration, { command: command.name });
		logger.timing('SlashCmd', `/${command.name} executed successfully`, startTime);
	} catch (error) {
		const duration = Date.now() - startTime;
		metrics.increment('command_error_total', { command: command.name });
		metrics.recordLatency('command_execution_duration_ms', duration, { command: command.name });
		logger.timing('SlashCmd', `/${command.name} execution failed`, startTime, 'debug');
		logger.error('SlashCmd', `Error executing /${command.name}`, error);

		try {
			const payload = {
				content:   '❌ An unexpected error occurred. Please try again.',
				ephemeral: true,
			};
			if (interaction.replied || interaction.deferred) {
				await interaction.followUp(payload);
			} else {
				await interaction.reply(payload);
			}
		} catch {
			// Interaction already expired — nothing we can do.
		}
	}
}

// ─── Autocomplete handler ─────────────────────────────────────────────────────

async function _handleAutocomplete(interaction, client) {
	// FIX (Fix 4): interaction.commandName only returns the root name (e.g. "music"),
	// which fails to look up grouped subcommands like /music play or /music search.
	// Mirror the same resolution logic used in _handleSlashCommand so autocomplete
	// receives the correct Command instance for all grouped and top-level commands.
	const groupName = interaction.options.getSubcommandGroup(false);
	const subName   = interaction.options.getSubcommand(false);

	let command = null;

	if (groupName && subName) {
		command = client.commandHandler.slashCommandFiles.get(`${groupName},${subName}`)
			?? client.commandHandler.commands.get(subName);
	} else if (subName) {
		command = client.commandHandler.slashCommandFiles.get(`${interaction.commandName},${subName}`)
			?? client.commandHandler.commands.get(subName);
	} else {
		command = client.commandHandler.commands.get(interaction.commandName);
	}

	if (!command?.autocomplete) return;

	try {
		await command.autocomplete({ interaction, client });
	} catch (error) {
		logger.error('Autocomplete', `Error in autocomplete for /${interaction.commandName}`, error);
		try {
			await interaction.respond([]);
		} catch {
			// Already responded or expired.
		}
	}
}
