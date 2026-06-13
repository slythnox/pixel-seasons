/**
 * @file help.js
 * @description Napster Music — help command.
 *
 * Category-driven, compact, button/select-menu driven.
 * No giant embed walls. Navigation: Home → Category → Command detail.
 */

import { Command } from '#engine/BaseCommand';
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ComponentType,
	ContainerBuilder,
	MessageFlags,
	SectionBuilder,
	SeparatorBuilder,
	SeparatorSpacingSize,
	StringSelectMenuBuilder,
	TextDisplayBuilder,
	ThumbnailBuilder,
} from 'discord.js';
import { brand, config } from '#config/config';
import { buildErrorCard, buildCard, NAPSTER_CYAN } from '#helpers/ConsoleUI';
import { logger } from '#helpers/ConsoleLogger';

import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

// ─── Category display config ──────────────────────────────────────────────────

const CATEGORY_META = {
	music:    { icon: '🎵', label: 'Music'    },
	info:     { icon: '⭐',  label: 'Info'     },
	settings: { icon: '⚙️', label: 'Settings' },
	premium:  { icon: '💎',  label: 'Premium'  },
	Spotify:  { icon: '🔗',  label: 'Spotify'  },
	spotify:  { icon: '🔗',  label: 'Spotify'  },
};

function getCategoryMeta(name) {
	return CATEGORY_META[name] ?? { icon: '🛠️', label: cap(name) };
}

function cap(str) {
	if (!str || typeof str !== 'string') return 'Unknown';
	return str.charAt(0).toUpperCase() + str.slice(1);
}

// ─── Help command ─────────────────────────────────────────────────────────────

class HelpCommand extends Command {
	constructor() {
		super({
			name:        'help',
			description: 'Browse all available commands',
			usage:       'help [command]',
			aliases:     ['h', 'commands'],
			category:    'info',
			examples:    ['help', 'help play', 'help music'],
			cooldown:    3,
			enabledSlash: true,
			slashData: {
				name:        'help',
				description: 'Browse all available commands',
				options: [
					{
						name:         'command',
						description:  'Get info for a specific command',
						type:         3,
						required:     false,
						autocomplete: true,
					},
				],
			},
		});
	}

	// ── Autocomplete ────────────────────────────────────────────────────────

	async autocomplete({ interaction }) {
		try {
			const { commands } = await this._scan();
			const query        = interaction.options.getFocused().toLowerCase();

			const choices = [...new Set(
				[...commands.keys()].filter(k => commands.get(k).name === k),
			)]
				.filter(name => name.includes(query))
				.slice(0, 25)
				.map(name => ({ name, value: name }));

			await interaction.respond(choices);
		} catch {
			await interaction.respond([]).catch(() => {});
		}
	}

	// ── Slash execute ───────────────────────────────────────────────────────

	async execute({ client, interaction }) {
		try {
			const { commands, categories, subcategories } = await this._scan();
			const commandName = interaction.options.getString('command');

			if (commandName) {
				const command = commands.get(commandName.toLowerCase());
				if (!command) {
					return interaction.reply({
						components: [buildErrorCard(`Command \`${commandName}\` not found.`)],
						flags:      MessageFlags.IsComponentsV2,
						ephemeral:  true,
					});
				}
				const msg = await interaction.reply({
					components: [this._commandCard(command)],
					flags:      MessageFlags.IsComponentsV2,
					fetchReply: true,
				});
				this._setupCollector(msg, interaction.user.id, commands, categories, subcategories);
				return;
			}

			if (categories.size === 0) {
				return interaction.reply({
					components: [buildErrorCard('No commands found.')],
					flags:      MessageFlags.IsComponentsV2,
					ephemeral:  true,
				});
			}

			const msg = await interaction.reply({
				components: [this._homeCard(commands, categories, subcategories)],
				flags:      MessageFlags.IsComponentsV2,
				fetchReply: true,
			});
			this._setupCollector(msg, interaction.user.id, commands, categories, subcategories);

		} catch (error) {
			logger.error('HelpCommand', `Slash execute error: ${error.message}`, error);
			const errCard = buildErrorCard('An error occurred while loading help.');
			try {
				if (interaction.replied || interaction.deferred) {
					await interaction.editReply({ components: [errCard], flags: MessageFlags.IsComponentsV2 });
				} else {
					await interaction.reply({ components: [errCard], flags: MessageFlags.IsComponentsV2, ephemeral: true });
				}
			} catch {}
		}
	}

	// ── Card builders ────────────────────────────────────────────────────────

	/**
	 * Home screen — lists categories with a select menu.
	 */
	_homeCard(commands, categories, subcategories) {
		const uniqueCmds = [...commands.values()].filter(
			(v, idx, arr) => arr.findIndex(c => c.name === v.name) === idx,
		);

		const headerText = `[⭐] Command Menu`;
		
		let bodyText = `\`\`\`\n` +
			`Status    : Online\n` +
			`Categories: ${categories.size} available\n` +
			`Commands  : ${uniqueCmds.length} loaded\n` +
			`Access    : Public\n` +
			`--------------------------------------------------\n`;
			
		const catLines = [...categories.keys()]
			.map(cat => {
				const meta  = getCategoryMeta(cat);
				const count = (categories.get(cat) || []).length;
				const label = meta.label.padEnd(10, ' ');
				return `├─ ${meta.icon} ${label} : ${count.toString().padStart(2, '0')} commands`;
			})
			.join('\n');
			
		bodyText += catLines + `\n` +
			`└─ Select a category from the menu below\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header: headerText,
			body: bodyText,
			thumbnail: config.assets?.helpThumbnail || config.assets?.defaultThumbnail || 'https://github.com/slythnox/image-hosting/blob/main/akshew.jpg?raw=true',
			accent: true,
		});

		// Category select
		const catOptions = [...categories.keys()].map(cat => {
			const meta  = getCategoryMeta(cat);
			const count = (categories.get(cat) || []).length;
			return {
				label:       meta.label,
				value:       cat,
				description: `${count} command${count === 1 ? '' : 's'}`,
			};
		});

		container.addActionRowComponents(
			new ActionRowBuilder().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId('help_category_select')
					.setPlaceholder('Select Category')
					.addOptions(catOptions),
			),
		);

		return container;
	}

	/**
	 * Category screen — lists commands in a select menu.
	 */
	_categoryCard(category, categories, subcategories) {
		const commands = categories.get(category) || [];
		const meta     = getCategoryMeta(category);

		if (commands.length === 0 && (!subcategories.get(category) || subcategories.get(category).size === 0)) {
			return buildErrorCard(`No commands found in **${meta.label}**.`);
		}

		// Collect all commands (direct + subcategory)
		const allCmds = [...commands];
		const subcats = subcategories.get(category);
		if (subcats) {
			for (const [, subcatCmds] of subcats) allCmds.push(...subcatCmds);
		}

		const uniqueList = allCmds.filter((cmd, idx, arr) => arr.findIndex(c => c.name === cmd.name) === idx);

		const headerText = `[${meta.icon}] ${meta.label} Category`;
		
		let bodyText = `\`\`\`\n` +
			`Category  : ${meta.label}\n` +
			`Commands  : ${uniqueList.length} available\n` +
			`--------------------------------------------------\n`;

		const cmdLines = uniqueList
			.map((cmd, index) => {
				const num = (index + 1).toString().padStart(2, '0');
				const name = `/${cmd.name}`.padEnd(15, ' ');
				const desc = cmd.description ? (cmd.description.length > 30 ? cmd.description.slice(0, 27) + '...' : cmd.description) : 'No description';
				return `├─ [${num}] ${name} :: ${desc}`;
			})
			.join('\n');

		bodyText += cmdLines + `\n` +
			`└─ Select a command below for more details\n` +
			`--------------------------------------------------\n` +
			`\`\`\``;

		const container = buildCard({
			header: headerText,
			body: bodyText,
			thumbnail: config.assets?.helpThumbnail || config.assets?.defaultThumbnail || 'https://github.com/slythnox/image-hosting/blob/main/akshew.jpg?raw=true',
			accent: true,
		});

		// Command select
		const cmdOptions = uniqueList
			.slice(0, 25)
			.map(cmd => ({
				label:       cmd.name,
				value:       cmd.name,
				description: (cmd.description || 'No description').slice(0, 100),
			}));

		container.addActionRowComponents(
			new ActionRowBuilder().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(`help_cmd_select_${category}`)
					.setPlaceholder('Select Command')
					.addOptions(cmdOptions),
			),
		);

		container.addActionRowComponents(
			new ActionRowBuilder().addComponents(
				new ButtonBuilder().setCustomId('help_home').setLabel('[ Back to Home ]').setStyle(ButtonStyle.Secondary),
			),
		);

		return container;
	}

	/**
	 * Command detail card — compact command info.
	 */
	_commandCard(command) {
		const meta = getCategoryMeta(command.category || 'misc');

		const headerText = `[⭐] Command: /${command.name}`;

		const flags = [];
		if (command.voiceRequired)    flags.push('Voice Connection');
		if (command.playerRequired)   flags.push('Active Player');
		if (command.userPrem || command.guildPrem || command.anyPrem) flags.push('Premium Required');
		const reqString = flags.length ? flags.join(' | ') : 'None';

		let bodyText = `\`\`\`\n` +
			`Command     : /${command.name}\n` +
			`Description : ${command.description || 'No description'}\n` +
			`Usage       : ${command.usage || command.name}\n` +
			`Cooldown    : ${command.cooldown || 0}s\n` +
			`Aliases     : ${command.aliases?.length ? command.aliases.join(', ') : 'None'}\n` +
			`Requirements: ${reqString}\n` +
			`--------------------------------------------------\n`;

		if (command.examples && command.examples.length > 0) {
			bodyText += `Examples:\n` +
				command.examples.map(ex => `  ├─ /${ex}`).join('\n') + `\n` +
				`--------------------------------------------------\n`;
		}

		bodyText += `\`\`\``;

		const container = buildCard({
			header: headerText,
			body: bodyText,
			thumbnail: config.assets?.helpThumbnail || config.assets?.defaultThumbnail || 'https://github.com/slythnox/image-hosting/blob/main/akshew.jpg?raw=true',
			accent: true,
		});

		const navButtons = [
			new ButtonBuilder().setCustomId('help_home').setLabel('[ Back to Home ]').setStyle(ButtonStyle.Secondary),
		];
		if (command.category) {
			navButtons.unshift(
				new ButtonBuilder()
					.setCustomId(`help_back_cat_${command.category}`)
					.setLabel('[ Back to Category ]')
					.setStyle(ButtonStyle.Secondary),
			);
		}

		container.addActionRowComponents(new ActionRowBuilder().addComponents(navButtons));

		return container;
	}

	// ── Collector ────────────────────────────────────────────────────────────

	_setupCollector(message, userId, commands, categories, subcategories) {
		const filter    = i => i.user.id === userId;
		const collector = message.createMessageComponentCollector({ filter, time: 300_000 });

		collector.on('collect', async interaction => {
			try {
				await interaction.deferUpdate();

				// Home button
				if (interaction.customId === 'help_home') {
					await interaction.editReply({
						components: [this._homeCard(commands, categories, subcategories)],
						flags:      MessageFlags.IsComponentsV2,
					});
					return;
				}

				// Category select
				if (interaction.customId === 'help_category_select') {
					const cat = interaction.values[0];
					await interaction.editReply({
						components: [this._categoryCard(cat, categories, subcategories)],
						flags:      MessageFlags.IsComponentsV2,
					});
					return;
				}

				// Command select (from category page)
				if (interaction.customId.startsWith('help_cmd_select_')) {
					const cmdName = interaction.values[0];
					const command = commands.get(cmdName);
					if (command) {
						await interaction.editReply({
							components: [this._commandCard(command)],
							flags:      MessageFlags.IsComponentsV2,
						});
					}
					return;
				}

				// Back to category
				if (interaction.customId.startsWith('help_back_cat_')) {
					const cat = interaction.customId.replace('help_back_cat_', '');
					await interaction.editReply({
						components: [this._categoryCard(cat, categories, subcategories)],
						flags:      MessageFlags.IsComponentsV2,
					});
					return;
				}

			} catch (error) {
				logger.error('HelpCommand', `Collector error: ${error.message}`, error);
			}
		});

		collector.on('end', async (_, reason) => {
			if (reason === 'limit' || reason === 'messageDelete') return;
			try {
				const msg = message.fetchReply ? await message.fetchReply().catch(() => null) : message;
				if (!msg?.components?.length) return;
				const disabled = _disableComponents(msg.components);
				await msg.edit({ components: disabled, flags: MessageFlags.IsComponentsV2 });
			} catch (error) {
				if (![10008, 50001].includes(error.code)) {
					logger.error('HelpCommand', `Error disabling components: ${error.message}`, error);
				}
			}
		});
	}

	// ── Directory scanner ─────────────────────────────────────────────────────

	async _scan() {
		const commandsPath = path.join(process.cwd(), 'modules');
		const commands     = new Map();
		const categories   = new Map();
		const subcategories = new Map();

		if (!fs.existsSync(commandsPath)) {
			logger.warn('HelpCommand', 'Commands directory not found');
			return { commands, categories, subcategories };
		}

		const recursivelyScan = async (dir, relativePath = '') => {
			let entries;
			try {
				entries = fs.readdirSync(dir, { withFileTypes: true });
			} catch (error) {
				logger.error('HelpCommand', `Cannot read directory: ${dir}`, error);
				return;
			}

			await Promise.all(entries.map(async entry => {
				const fullPath = path.join(dir, entry.name);
				const relPath  = relativePath ? path.join(relativePath, entry.name) : entry.name;
				const category = relativePath || 'misc';

				if (entry.isDirectory()) {
					await recursivelyScan(fullPath, relPath);
				} else if (entry.isFile() && entry.name.endsWith('.js')) {
					if (entry.name === 'Command.js') return;
					try {
						const { default: cmd } = await import(pathToFileURL(fullPath).href);
						if (!cmd || typeof cmd !== 'object') return;

						const finalCategory = cmd.category || category;
						if (finalCategory === 'developer') return; // exclude developer commands from public help

						const command = { ...cmd, category: finalCategory };
						commands.set(command.name, command);

						if (Array.isArray(command.aliases)) {
							for (const alias of command.aliases) commands.set(alias, command);
						}

						if (!categories.has(finalCategory)) categories.set(finalCategory, []);
						const catCmds = categories.get(finalCategory);
						if (!catCmds.find(c => c.name === command.name)) catCmds.push(command);
					} catch (error) {
						logger.error('HelpCommand', `Error loading command from ${entry.name}:`, error);
					}
				}
			}));
		};

		try {
			await recursivelyScan(commandsPath);
		} catch (error) {
			logger.error('HelpCommand', 'Error scanning commands directory:', error);
		}

		return { commands, categories, subcategories };
	}
}

// ─── Component disabler ───────────────────────────────────────────────────────

function _disableComponents(components) {
	return components.map(c => {
		if (c.type === ComponentType.ActionRow) {
			return { ...c.toJSON(), components: c.components.map(s => ({ ...s.toJSON(), disabled: true })) };
		}
		if (c.type === ComponentType.Container) {
			return { ...c.toJSON(), components: _disableComponents(c.components) };
		}
		if (c.type === ComponentType.Section) {
			const out = { ...c.toJSON(), components: _disableComponents(c.components) };
			if (c.accessory?.type === ComponentType.Button) {
				out.accessory = { ...c.accessory.toJSON(), disabled: true };
			}
			return out;
		}
		return c.toJSON();
	});
}

export default new HelpCommand();