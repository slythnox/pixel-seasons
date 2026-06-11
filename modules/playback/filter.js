/**
 * @file filter.js
 * @description Consolidated audio filter command for Napster Music.
 *
 * Usage:
 *   /filter preset:bassboost   — Apply a preset EQ filter
 *   /filter preset:none        — Reset all filters
 */

import { Command }  from '#engine/BaseCommand';
import { filters }  from '#config/filters';
import { MessageFlags } from 'discord.js';
import { buildCard, buildErrorCard, buildSuccessCard, editContainer, NAPSTER_CYAN } from '#helpers/ConsoleUI';

const FILTER_NAMES = filters.getNames?.() ?? Object.keys(filters).filter(k => typeof filters[k] !== 'function');

function label(name) {
	return name.charAt(0).toUpperCase() + name.slice(1);
}

class FilterCommand extends Command {
	constructor() {
		super({
			name:              'filter',
			description:       'Apply or reset audio EQ filters',
			category:          'music',
			cooldown:          3,
			voiceRequired:     true,
			sameVoiceRequired: true,
			playerRequired:    true,
			playingRequired:   true,
			enabledSlash:      true,
			slashData: {
				name:        'filter',
				description: 'Apply an equalizer preset to the current player',
				options: [
					{
						name:         'preset',
						description:  'Filter preset name — use "none" to reset',
						type:         3,
						required:     true,
						autocomplete: true,
					},
				],
			},
		});
	}

	// ── Autocomplete ─────────────────────────────────────────────────────────

	async autocomplete({ interaction }) {
		const query = interaction.options.getFocused()?.toLowerCase() ?? '';

		const choices = [
			{ name: 'None (Reset filters)', value: 'none' },
			...FILTER_NAMES.map(name => ({ name: label(name), value: name })),
		]
			.filter(c => c.name.toLowerCase().includes(query) || c.value.toLowerCase().includes(query))
			.slice(0, 25);

		await interaction.respond(choices).catch(() => {});
	}

	// ── Slash execute ─────────────────────────────────────────────────────────

	async execute(ctx) {
		const { interaction, pm } = ctx;
		const preset = interaction.options.getString('preset', true).toLowerCase();

		await interaction.deferReply({ ephemeral: true });

		// ── Reset ────────────────────────────────────────────────────────────
		if (preset === 'none' || preset === 'reset' || preset === 'off') {
			try {
				await pm.player.setEQ([]);
				await pm.player.setFilters({});
			} catch {
				return editContainer(interaction, buildErrorCard('Failed to reset filters. Please try again.'));
			}
			return editContainer(interaction, buildSuccessCard('Filters reset — audio is back to original quality.'));
		}

		// ── Apply preset ──────────────────────────────────────────────────────
		const bands = filters[preset];
		if (!bands) {
			const available = FILTER_NAMES.slice(0, 8).map(label).join(', ');
			return editContainer(interaction, buildErrorCard(
				`Unknown preset: \`${preset}\`\n-# Available: ${available}… · Use autocomplete for the full list.`,
			));
		}

		try {
			await pm.player.setEQ(bands);
		} catch {
			return editContainer(interaction, buildErrorCard('Failed to apply filter. Please try again.'));
		}

		return editContainer(interaction, buildCard({
			header:  `🎧 **${label(preset)}** filter active`,
			body:    `-# Use \`/filter preset:none\` to reset.`,
			accent:  true,
		}));
	}
}

export default new FilterCommand();
