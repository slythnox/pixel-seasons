/**
 * @file Command.js
 * @description Base class for all Napster Music slash commands.
 *
 * Every command file must:
 *   1. Extend `Command`
 *   2. Call `super(options)` in the constructor
 *   3. Override `execute(ctx)` — the single execution entry-point
 *   4. Optionally override `autocomplete(ctx)` for slash autocomplete
 *
 * There is no prefix command system — this bot is slash-only.
 */

export class BaseCommand {
	constructor(options = {}) {
		this.name        = options.name;
		this.description = options.description || 'No description provided';
		this.category    = options.category    || 'Miscellaneous';
		this.cooldown    = options.cooldown    ?? 3;
		this.examples    = options.examples    || [];

		// Bot & user permission requirements
		this.permissions     = options.permissions     || [];
		this.userPermissions = options.userPermissions || [];

		// Access control
		this.ownerOnly   = options.ownerOnly   || false;
		this.maintenance = options.maintenance || false;

		// Premium gates
		this.userPrem  = options.userPrem  || false;
		this.guildPrem = options.guildPrem || false;
		this.anyPrem   = options.anyPrem   || false;

		// Voice channel requirements
		this.voiceRequired      = options.voiceRequired      || false;
		this.sameVoiceRequired  = options.sameVoiceRequired  || false;

		// Player state requirements
		this.playerRequired  = options.playerRequired  || false;
		this.playingRequired = options.playingRequired || false;

		// Slash command registration payload
		this.enabledSlash = options.enabledSlash ?? true;
		this.slashData    = options.slashData    || null;
	}

	/**
	 * Main execution method.  All commands must override this.
	 * Called by the interaction handler after all guards pass.
	 *
	 * @param {import('#helpers/RequestContext').RequestContext} ctx
	 * @returns {Promise<void>}
	 */
	async execute(ctx) {
		throw new Error(`Command "${this.name}" does not implement execute().`);
	}

	/**
	 * Optional autocomplete handler.  Override in commands that use
	 * `autocomplete: true` on one of their options.
	 *
	 * @param {{ interaction: import('discord.js').AutocompleteInteraction, client: any }} ctx
	 * @returns {Promise<void>}
	 */
	async autocomplete(ctx) {}

	// ─── Backward-compat shim ────────────────────────────────────────────────
	// Old command files defined `slashExecute()` instead of `execute()`.
	// This bridge lets them work without touching every individual file.
	// New commands should override `execute()` directly.
	async slashExecute(ctx) {
		return this.execute(ctx);
	}
}

export { BaseCommand as Command };
