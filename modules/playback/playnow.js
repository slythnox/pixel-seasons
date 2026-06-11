import { Command } from "#engine/BaseCommand";
import { ContainerBuilder, MessageFlags, SectionBuilder, SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder, ThumbnailBuilder } from "discord.js";
import { PlaybackController } from "#controllers/PlaybackController";
import { QueueController } from "#controllers/QueueController";
import { db } from "#store/StoreManager";
import { config } from "#config/config";
// FIX (Fix 8): logger was used inside autocomplete() but never imported.
// Without this, any autocomplete error throws ReferenceError: logger is not defined.
import { logger } from "#helpers/ConsoleLogger";

class PlayNowCommand extends Command {
  constructor() {
    super({
      name: "playnow",
      description: "Play music immediately (skips current song)",
      usage: "playnow <query> [--src yt/am/sp/sc/dz]",
      aliases: ["pn", "playskip"],
      category: "music",
      examples: [
        "playnow never gonna give you up",
        "playnow rick astley --src yt",
        "playnow despacito --src sp",
        "playnow https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      ],
      cooldown: 3,
      voiceRequired: true,
      sameVoiceRequired: true,
      permissions: ["Connect", "Speak"],
      enabledSlash: true,
      slashData: {
        name: ["music", "playnow"],
        description: "Play music immediately (skips current song)",
        options: [
          {
            name: "query",
            description: "Song name, URL, or search query",
            type: 3,
            required: true,
            autocomplete: true,
          },
          {
            name: "source",
            description: "Music source to search from",
            type: 3,
            required: false,
            choices: [
              { name: "Spotify", value: "sp" },
              { name: "YouTube", value: "yt" },
              { name: "Apple Music", value: "am" },
              { name: "SoundCloud", value: "sc" },
              { name: "Deezer", value: "dz" },
            ],
          },
        ],
      },
    });
  }

  async autocomplete({ interaction, client }) {
    try {
      const focusedOption = interaction.options.getFocused(true);

      if (focusedOption.name === 'query') {
        const query = focusedOption.value;

        if (!query || query.length < 2) {
          return interaction.respond([]);
        }

        if (this._isUrl(query)) {
          return interaction.respond([
            { name: `URL: ${query.substring(0, 90)}${query.length > 90 ? '...' : ''}`, value: query }
          ]);
        }

        const source = interaction.options.getString('source') || 'yt';
        const searchSource = this._normalizeSource(source);

        try {
          let timeoutId;
          const timeoutPromise = new Promise((_, reject) => {
            timeoutId = setTimeout(() => reject(new Error('Timeout')), 2500);
          });

          const searchResult = await Promise.race([
            client.music.search(query, {
              source: searchSource,
              limit: 10
            }),
            timeoutPromise
          ]).finally(() => clearTimeout(timeoutId));

          if (!searchResult || !searchResult.tracks?.length) {
            return interaction.respond([
              { name: `No results found for "${query}"`, value: query }
            ]);
          }

          const suggestions = searchResult.tracks.slice(0, 25).map(track => {
            const title = track.info.title.length > 80
              ? track.info.title.substring(0, 77) + '...'
              : track.info.title;
            const author = track.info.author || 'Unknown';
            const duration = this._formatDuration(track.info.duration);

            return {
              name: `${title} - ${author} (${duration})`,
              value: track.info.uri || track.info.title
            };
          });

          await interaction.respond(suggestions);
        } catch (searchError) {
          logger.error('PlayNowCommand', 'Autocomplete search error:', searchError);
          return interaction.respond([
            { name: `Search "${query}"`, value: query }
          ]);
        }
      }
    } catch (error) {
      logger.error('PlayNowCommand', 'Autocomplete error:', error);
      try {
        await interaction.respond([]);
      } catch (e) {
      }
    }
  }

  // FIX (Fix 10): Removed legacy prefix execute({ message, args }) method.
  // The system is slash-only. This 60+ line method was dead code that referenced
  // message.guild, message.member, message.reply, etc. — none used in production.
  // Preserving slashExecute() and autocomplete() which are the active entry points.

  async execute({ client, interaction }) {
    try {
      // Acknowledge the interaction immediately to prevent the 3-second Gateway timeout
      await interaction.deferReply();

      const query = interaction.options.getString("query");
      const source = interaction.options.getString("source");

      // Send loading state immediately using editReply on the deferred interaction
      await interaction.editReply({
        components: [this._createLoadingContainer(query)],
        flags: MessageFlags.IsComponentsV2,
      });

      const player = client.music.getPlayer(interaction.guild.id);
      if (!player || (!player.playing && player.queue.tracks.length === 0)) {
        return interaction.editReply({
          components: [this._createErrorContainer("Nothing is currently playing. Use `/play` instead.")],
          flags: MessageFlags.IsComponentsV2,
        });
      }

      const pm = new PlaybackController(player);

      const result = await this._handlePlayNowRequest({
        client,
        guildId: interaction.guild.id,
        query,
        source,
        requester: interaction.user,
        pm,
      });

      await this._updateInteraction(interaction, result);
    } catch (error) {
      logger.error("PlayNowCommand", `Error in slash command: ${error.message}`, error);
      const errorContainer = this._createErrorContainer("An error occurred. Please try again.");
      try {
        if (interaction.replied || interaction.deferred) {
          await interaction.editReply({ components: [errorContainer], flags: MessageFlags.IsComponentsV2 });
        } else {
          await interaction.reply({ components: [errorContainer], flags: MessageFlags.IsComponentsV2, ephemeral: true });
        }
      } catch (e) {
      }
    }
  }

  async _handlePlayNowRequest({ client, guildId, query, source, requester, pm }) {
    try {
      const finalquery = query;
      const options = { requester };

      if (!this._isUrl(query)) {
        options.source = this._normalizeSource(source);
      }

      const searchResult = await client.music.search(finalquery, options);

      if (!searchResult || !searchResult.tracks?.length) {
        return { success: false, message: `No results found for: ${query}` };
      }

      if (searchResult.loadType === "playlist") {
        return this._handlePlayNowPlaylist(pm, searchResult, guildId, requester.id);
      } else {
        return this._handlePlayNowSingleTrack(pm, searchResult.tracks[0]);
      }
    } catch (error) {
      client.logger?.error("PlayNowCommand", `Error handling play now request: ${error.message}`, error);
      return { success: false, message: "An error occurred while processing your request." };
    }
  }

  async _handlePlayNowSingleTrack(playerManager, track) {
    await playerManager.addTracks(track, 0);
    await playerManager.skip();

    return { success: true, type: "playing_now", track };
  }

  async _handlePlayNowPlaylist(playerManager, searchResult, guildId, userId) {
    const tracks = searchResult.tracks;

    const qm = new QueueController(playerManager.player);
    const limitCheck = qm.canAdd(tracks.length, userId, guildId);

    if (!limitCheck.allowed) {
      return { success: false, message: limitCheck.message, isPremiumLimit: !limitCheck.hasPremium };
    }

    const tracksToAdd = limitCheck.canAddAll ? tracks : tracks.slice(0, limitCheck.limitedCount);
    let limitWarning = null;

    if (!limitCheck.canAddAll) {
      limitWarning = limitCheck.hasPremium
        ? `Added ${tracksToAdd.length} of ${tracks.length} tracks (premium queue limit reached)`
        : `Added ${tracksToAdd.length} of ${tracks.length} tracks (free tier limit reached). Upgrade to premium for up to ${config.queue?.maxSongs?.premium ?? 200} songs.`;
    }

    await playerManager.addTracks(tracksToAdd, 0);
    await playerManager.skip();

    if (limitWarning) {
      return {
        success: true,
        type: "playlist_playing_now_partial",
        playlist: searchResult.playlist,
        tracks: tracksToAdd,
        totalTracks: tracks.length,
        limitWarning
      };
    }

    return {
      success: true,
      type: "playlist_playing_now",
      playlist: searchResult.playlist,
      tracks: tracksToAdd
    };
  }

  _createLoadingContainer(query) {
    const container = new ContainerBuilder();

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`⏳ **Music Search - Play Now**`)
    );

    container.addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
    );

    const content = `**Searching to play immediately...**\n\n` +
      `├─ **🎵 Query:** ${query}\n` +
      `├─ **📁 Priority:** Immediate playback\n` +
      `└─ **ℹ️ Status:** Processing search request\n\n` +
      `*This will skip the current song when found*`;

    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(content)
        )
        .setThumbnailAccessory(
          new ThumbnailBuilder().setURL(config.assets.searchIcon || config.assets.defaultTrackArtwork)
        )
    );

    return container;
  }

  _createErrorContainer(message, isPremiumLimit = false) {
    const container = new ContainerBuilder();

    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`❌ **${isPremiumLimit ? "Queue Limit" : "Error"}**`)
    );

    container.addSeparatorComponents(
      new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
    );

    const content = `**Something went wrong**\n\n` +
      `├─ **ℹ️ Issue:** ${message}\n` +
      `└─ **🔄 Action:** Try again or contact support\n\n` +
      `*Please check your input and try again*`;

    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(content)
        )
        .setThumbnailAccessory(
          new ThumbnailBuilder().setURL(config.assets.errorIcon || config.assets.defaultTrackArtwork)
        )
    );

    return container;
  }

  _createSuccessContainer(result) {
    const container = new ContainerBuilder();

    if (result.type === "playing_now") {
      const { track } = result;

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`🎵 **Now Playing Immediately**`)
      );

      container.addSeparatorComponents(
        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
      );

      const content = `**Track Information**\n\n` +
        `├─ **✅ Title:** ${track.info.title}\n` +
        `├─ **📁 Artist:** ${track.info.author || "Unknown"}\n` +
        `├─ **ℹ️ Duration:** ${this._formatDuration(track.info.duration)}\n` +
        `└─ **➕ Status:** Playing immediately\n\n` +
        `*Previous song was skipped for immediate playback*`;

      container.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(content)
          )
          .setThumbnailAccessory(
            new ThumbnailBuilder().setURL(track.info.artworkUrl || config.assets.defaultTrackArtwork)
          )
      );

    } else if (result.type.startsWith("playlist_playing_now")) {
      const { playlist, tracks, limitWarning, totalTracks } = result;
      const trackCount = tracks.length;

      let title, description;
      if (result.type === "playlist_playing_now") {
        title = "Playing Playlist Now";
        description = `Playing ${trackCount} tracks immediately`;
      } else {
        title = "Playing Playlist Now";
        description = "Partial playlist loaded";
      }

      const firstTrackArt = tracks[0]?.info?.artworkUrl;

      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`📁 **${title}**`)
      );

      container.addSeparatorComponents(
        new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small)
      );

      const content = `**Playlist Information**\n\n` +
        `├─ **✅ Name:** ${playlist.name}\n` +
        `├─ **➕ Tracks Added:** ${trackCount}\n` +
        `├─ **ℹ️ Total Tracks:** ${totalTracks || trackCount}\n` +
        `└─ **📁 Status:** ${description}\n\n` +
        `${limitWarning || "*All tracks loaded and playing immediately*"}`;

      container.addSectionComponents(
        new SectionBuilder()
          .addTextDisplayComponents(
            new TextDisplayBuilder().setContent(content)
          )
          .setThumbnailAccessory(
            new ThumbnailBuilder().setURL(firstTrackArt || config.assets.defaultTrackArtwork)
          )
      );
    }

    return container;
  }

  async _updateInteraction(interaction, result) {
    try {
      const container = result.success ? this._createSuccessContainer(result) : this._createErrorContainer(result.message, result.isPremiumLimit);

      await interaction.editReply({
        content: '',
        components: [container],
      });
    } catch (error) {
      // FIX (Fix 9): Was `client.logger?.error(...)` — client is not in scope here.
      // Use the imported logger directly.
      logger.error("PlayNowCommand", `Error updating interaction: ${error.message}`, error);
    }
  }

  _parseFlags(args) {
    const flags = { query: [], source: null };
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === "--src" || arg === "--source") {
        if (i + 1 < args.length) flags.source = args[++i];
      } else if (!arg.startsWith("--")) {
        flags.query.push(arg);
      }
    }
    return { query: flags.query.join(" "), source: flags.source };
  }

  _normalizeSource(source) {
    const sourceMap = {
      yt: "ytsearch", youtube: "ytsearch",
      sp: "spsearch", spotify: "spsearch",
      am: "amsearch", apple: "amsearch",
      sc: "scsearch", soundcloud: "scsearch",
      dz: "dzsearch", deezer: "dzsearch",
      js:"jssearch", jiosaavn: "jssearch", saavn:"jssearch"
    };
    return sourceMap[source?.toLowerCase()] || "spsearch";
  }

  _isUrl(string) {
    try {
      new URL(string);
      return true;
    } catch {
      return false;
    }
  }

  _formatDuration(ms) {
    if (!ms || ms < 0) return "Live";
    const seconds = Math.floor((ms / 1000) % 60).toString().padStart(2, "0");
    const minutes = Math.floor((ms / (1000 * 60)) % 60).toString().padStart(2, "0");
    const hours = Math.floor(ms / (1000 * 60 * 60));
    if (hours > 0) return `${hours}:${minutes}:${seconds}`;
    return `${minutes}:${seconds}`;
  }
}

export default new PlayNowCommand();