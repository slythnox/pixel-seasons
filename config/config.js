import dotenv from 'dotenv';
dotenv.config();

/**
 * @description Centralised bot identity constants.
 * Import `brand` instead of hardcoding "Napster Music" or version strings.
 */
export const brand = {
  /** Public bot name shown in embeds, status, and error messages. */
  name: 'Napster Music',
  /** Short form used in compact contexts (e.g., progress bars). */
  short: 'Napster',
  /** Marketing name for the paid tier. */
  premiumTier: 'Napster Premium',
  /** Current bot version — keep in sync with package.json. */
  version: '1.0.0',
  /** Support server invite URL. */
  supportServer: process.env.SUPPORT_SERVER_URL || 'https://discord.gg/your-server',
  /** GitHub URL for source / links. */
  github: process.env.GITHUB_URL || 'https://github.com/your-repo/napster-music',
};

const getEnvUrl = (key, fallback) => {
  const val = process.env[key];
  if (val && (val.startsWith('http://') || val.startsWith('https://'))) {
    return val;
  }
  return fallback;
};

export const config = {
  // Bot authentication token from Discord Developer Portal
  token: process.env.DISCORD_TOKEN,

  // Discord application client ID (found in Developer Portal)
  clientId: process.env.CLIENT_ID,

  // Array of Discord user IDs with owner privileges
  // Multiple IDs should be comma-separated in .env file
  ownerIds: (process.env.OWNER_IDS || '').split(',').map(id => id.trim()).filter(Boolean),

  // Lavalink node configuration for music streaming
  // Supports multiple nodes for load balancing and redundancy
  nodes: [
    {
      id: 'node-eu',
      host: process.env.LAVALINK_EU_HOST || process.env.LAVALINK_HOST || 'localhost',
      port: parseInt(process.env.LAVALINK_EU_PORT || process.env.LAVALINK_PORT) || 2333,
      authorization: process.env.LAVALINK_EU_PASSWORD || process.env.LAVALINK_PASSWORD || 'youshallnotpass',
      secure: (process.env.LAVALINK_EU_SECURE || process.env.LAVALINK_SECURE) === 'true',
      retryAmount: 5,
      retryDelay: 3000,
      requestSignalTimeoutMS: 30000,
    },
    {
      id: 'node-us',
      host: process.env.LAVALINK_US_HOST || process.env.LAVALINK_HOST || 'localhost',
      port: parseInt(process.env.LAVALINK_US_PORT || process.env.LAVALINK_PORT) || 2333,
      authorization: process.env.LAVALINK_US_PASSWORD || process.env.LAVALINK_PASSWORD || 'youshallnotpass',
      secure: (process.env.LAVALINK_US_SECURE || process.env.LAVALINK_SECURE) === 'true',
      retryAmount: 5,
      retryDelay: 3000,
      requestSignalTimeoutMS: 30000,
    },
  ],

  // Application environment (development/production)
  environment: process.env.NODE_ENV || 'development',

  // Enable debug logging (auto-enabled in development mode)
  debug: process.env.DEBUG === 'true' || process.env.NODE_ENV === 'development',

  // SqliteStore file paths
  database: {
    guild:    './store/data/guild.db',
    user:     './store/data/user.db',
    premium:  './store/data/premium.db',
    scores:   './store/data/scores.db',
  },

  // External links
  links: {
    supportServer: brand.supportServer,
  },

  // Bot presence/status configuration
  status: {
    name: process.env.STATUS_TEXT || `${brand.name} 🎵`,
    onlineStatus: process.env.STATUS_TYPE || 'online',
    type: 'CUSTOM',
  },

  // Napster Music color palette (Spotify-inspired)
  colors: {
    primary:  '#1DB954', // Napster green
    accent:   '#121212', // Deep black
    info:     '#1DB954',
    success:  '#1ED760',
    warning:  '#F59B23',
    error:    '#E84545',
  },

  // Discord webhook configuration for logging
  webhook: {
    enabled:   process.env.WEBHOOK_ENABLED !== 'false',
    url:       process.env.WEBHOOK_URL || null,
    username:  process.env.WEBHOOK_USERNAME || `${brand.name} Logger`,
    avatarUrl: process.env.WEBHOOK_AVATAR_URL || null,
    levels: {
      info:    { enabled: process.env.WEBHOOK_INFO_ENABLED    !== 'false' },
      success: { enabled: process.env.WEBHOOK_SUCCESS_ENABLED !== 'false' },
      warning: { enabled: process.env.WEBHOOK_WARNING_ENABLED !== 'false' },
      error:   { enabled: process.env.WEBHOOK_ERROR_ENABLED   !== 'false' },
      debug:   { enabled: process.env.WEBHOOK_DEBUG_ENABLED   === 'true'  },
    },
  },

  features: {
    stay247: true,
    botFarmProtection: {
      enabled:    process.env.BOT_FARM_PROTECTION !== 'false',
      minMembers: parseInt(process.env.BOT_FARM_MIN_MEMBERS) || 5,
    },
  },

  // Queue limitations based on user tier
  queue: {
    maxSongs: {
      free:    50,
      premium: 200,
    },
  },

  // Default image assets for embeds
  assets: {
    defaultTrackArtwork: getEnvUrl('DEFAULT_TRACK_ARTWORK', 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?auto=format&fit=crop&w=512&q=80'),
    defaultThumbnail:    getEnvUrl('DEFAULT_THUMBNAIL', 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?auto=format&fit=crop&w=512&q=80'),
    helpThumbnail:       getEnvUrl('HELP_THUMBNAIL', 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?auto=format&fit=crop&w=512&q=80'),
  },

  // Spotify API credentials
  spotify: {
    clientId:     process.env.SPOTIFY_CLIENT_ID,
    clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
  },

  // Last.fm API configuration
  lastfm: {
    apiKey: process.env.LASTFM_API_KEY,
  },

  // Music search configuration
  search: {
    maxResults: 6,
    defaultSources: ['spsearch'],
  },

  // Music player default settings
  player: {
    defaultVolume:  100,
    seekStep:       10_000,
    maxHistorySize: 50,
    idleTimeout:    300_000, // 5 minutes
    stay247: {
      reconnectDelay:      5000,
      maxReconnectAttempts: 3,
      checkInterval:       30_000,
    },
  },

  // Bot metadata
  version: '1.0.0',
};
