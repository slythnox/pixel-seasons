<div align="center">
 
<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=12,14,20,24&height=200&section=header&text=🎧%20Napster%20Music&fontSize=60&fontAlignY=35&desc=Production-Grade%20Discord%20Music%20Bot&descAlignY=60&descSize=20&animation=fadeIn&fontColor=ffffff"/>
 
</div>
 
<div align="center">
 
<!-- Core Stack Badges -->
<a href="https://discord.js.org"><img src="https://img.shields.io/badge/Discord.js-v14.22-5865F2?style=for-the-badge&logo=discord&logoColor=white&labelColor=0d1117" alt="Discord.js"/></a>
<a href="https://github.com/lavalink-devs/Lavalink"><img src="https://img.shields.io/badge/Lavalink-v4.x-3F51B5?style=for-the-badge&logo=soundcloud&logoColor=white&labelColor=0d1117" alt="Lavalink"/></a>
<a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-%3E%3D24.0.0-339933?style=for-the-badge&logo=node.js&logoColor=white&labelColor=0d1117" alt="Node.js"/></a>
<img src="https://img.shields.io/badge/ESModules-Native-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black&labelColor=0d1117" alt="ESModules"/>
 
</div>
 
<div align="center">
 
<!-- Feature Badges -->
<img src="https://img.shields.io/badge/SQLite-WAL%20Mode-003B57?style=for-the-badge&logo=sqlite&logoColor=white&labelColor=0d1117" alt="SQLite WAL"/>
<img src="https://img.shields.io/badge/Hybrid%20Sharding-Multi--Process-FF4500?style=for-the-badge&logo=node.js&logoColor=white&labelColor=0d1117" alt="Hybrid Sharding"/>
<img src="https://img.shields.io/badge/Spotify-Integration-1DB954?style=for-the-badge&logo=spotify&logoColor=white&labelColor=0d1117" alt="Spotify"/>
<img src="https://img.shields.io/badge/Last.fm-Autoplay-D51007?style=for-the-badge&logo=last.fm&logoColor=white&labelColor=0d1117" alt="Last.fm"/>
<img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge&labelColor=0d1117" alt="MIT License"/>
 
</div>
 
<br/>
 
<div align="center">
 
<!-- Status Badges -->
<img src="https://img.shields.io/badge/Status-Production%20Ready-brightgreen?style=flat-square&logo=checkmarx&logoColor=white"/>
<img src="https://img.shields.io/badge/Commands-50%2B-blueviolet?style=flat-square"/>
<img src="https://img.shields.io/badge/Audio%20Filters-20%2B-ff69b4?style=flat-square"/>
<img src="https://img.shields.io/badge/Scale-5000%2B%20Guilds-orange?style=flat-square"/>
<img src="https://img.shields.io/badge/Failover-Multi--Node-red?style=flat-square"/>
 
</div>
 
---
 
<div align="center">
 
<table>
<tr>
<td align="center" width="33%">
 
### ⚡ Blazing Fast
Sub-millisecond in-memory cache, WAL-mode SQLite, zero-latency premium state sync across all child processes
 
</td>
<td align="center" width="33%">
 
### 🛡️ Battle-Hardened
Multi-node Lavalink failover, 60s health watchdog, 20s track-start timeout, process-level crash boundaries
 
</td>
<td align="center" width="33%">
 
### 💎 Premium Engine
User & guild-based licensing, 200-song playback buffer, 24/7 keep-alive, advanced DSP filters, 50% cooldown reduction
 
</td>
</tr>
</table>
 
</div>
 
---
 
## 🎵 The Napster Legacy — A Name Born from Revolution
 
<div align="center">
 
> *"The music industry will never be the same."*
> — Every music exec in 1999
 
</div>
 
In **1999**, **Shawn Fanning** and **Sean Parker** unleashed **Napster** on the world — the original peer-to-peer file-sharing service that let millions of people share and download MP3s freely, fundamentally shattering the music industry's control over distribution. It was raw, rebellious, and revolutionary. Before streaming was a concept, Napster *was* the internet's soundtrack.
 
This bot carries that name not just as homage, but as a philosophy: **music should be free, instant, and shared.** Just as the original Napster democratized access to music across millions of peers, **Napster Music** brings that same spirit to Discord — delivering high-fidelity, zero-barrier audio streaming to every server, at scale, with zero compromise.
 
---
 
## 🗺️ Architectural Workflow
 
<div align="center">
 
*A strict, non-blocking pipeline spanning clustered client processes, cache-backed command guards, a multi-node Lavalink manager, and comprehensive logging telemetry.*
 
</div>
 
```mermaid
graph TD
    User([Discord User]) -->|Slash Command| Gateway[Discord Gateway]
    Gateway -->|Shard Route| Shard[Discord Client Shard]
    Shard -->|Guard Pipeline| Guards[Request Guards]
    Guards -->|"Check Premium / Voice / Cooldowns"| GuardVerify{Guards Pass?}
    GuardVerify -->|No| Reject[Send Styled Error Card]
    GuardVerify -->|Yes| Executor[Command Executor]
    
    Executor -->|"Play / Skip / Pause"| PlayerController[Playback Controller]
    PlayerController -->|"Lavalink Commands"| AudioController[Audio Controller]
    
    subgraph Lavalink Cluster
        AudioController -->|"Primary Node"| NodeA["Lavalink Node A"]
        AudioController -->|"Fallback Node"| NodeB["Lavalink Node B"]
        NodeA -.->|"Failover Migration"| NodeB
    end
    
    subgraph Watchdog Systems
        Watchdog["Playback Watchdog"] -.->|"60s Health Monitor"| NodeA
        Watchdog -.->|"60s Health Monitor"| NodeB
        Watchdog -.->|"20s Track-Start Timeout"| AudioController
    end
    
    subgraph Store Layer
        Executor -->|"Write-Ahead Logging"| SQLite[("better-sqlite3 WAL")]
    end
    
    subgraph Telemetry & Diagnostics
        AudioController -->|"logger.timing / logger.perf"| ConsoleLog["Console & Bot Log"]
        ConsoleLog -->|Webhook| DiscordWebhook["Discord Error Channel"]
        Process["Process Error Boundaries"] -.->|"Memory & Heap Snapshots"| ConsoleLog
    end

    %% Custom Styling %%
    classDef default fill:#1e1e2e,stroke:#313244,stroke-width:1px,color:#cdd6f4;
    classDef highlight fill:#f5c2e7,stroke:#cba6f7,stroke-width:2px,color:#11111b;
    classDef success fill:#a6e3a1,stroke:#94e2d5,stroke-width:2px,color:#11111b;
    classDef warning fill:#f9e2af,stroke:#fab387,stroke-width:2px,color:#11111b;
    classDef danger fill:#f38ba8,stroke:#eba0ac,stroke-width:2px,color:#11111b;

    class User,Gateway highlight;
    class GuardVerify,NodeA,NodeB success;
    class Reject danger;
    class Watchdog,SQLite warning;
```
 
---
 
## 📋 Command Reference
 
<details>
<summary><b>🎵 Playback Commands</b> — <i>26 Commands</i></summary>
 
<br/>
 
<div align="center">
 
| Command | Description |
|:-------:|-------------|
| `/play` | Search & stream tracks from YouTube, Spotify, SoundCloud and more |
| `/playnow` | Instantly interrupt the queue and play a track right now |
| `/search` | Interactive search menu with paginated results |
| `/skip` | Skip current track or jump to a specific playback buffer position |
| `/previous` | Replay the last track from playback history |
| `/pause` / `/resume` | Pause or resume the active player stream |
| `/stop` | Stop playback and clear the entire session |
| `/np` | Display the active audio stream console panel |
| `/q` | View the full paginated playback buffer |
| `/loop` | Toggle track, playback buffer, or autoplay loop modes |
| `/shuffle` | Randomize the current playback buffer order |
| `/vol` | Fine-tune playback volume with a visual slider |
| `/seek` | Jump to a specific timestamp within the track |
| `/forward` / `/rewind` | Scrub forward or backward by a set duration |
| `/replay` | Restart the current track from the beginning |
| `/move` | Reorder a track to a different playback buffer position |
| `/remove` | Remove a specific track from the playback buffer |
| `/bump` | Bump a queued track to play next |
| `/clear` | Wipe the playback buffer without stopping current track |
| `/filter` | Apply DSP audio equalizer presets |
| `/ap` | Toggle Last.fm-powered autoplay mode |
| `/rec` | Get AI-curated track recommendations |
| `/lyric` | Fetch real-time lyrics for the playing track |
| `/history` | Browse the playback history log |
 
</div>
</details>
 
<details>
<summary><b>🎙️ Spotify Integration Commands</b> — <i>3 Commands</i></summary>
 
<br/>
 
<div align="center">
 
| Command | Description |
|:-------:|-------------|
| `/spotify-link` | Link your Spotify account to unlock saved playlist features |
| `/spotify-playlists` | Browse and queue your personal Spotify playlists |
| `/unlink-sp` | Disconnect your linked Spotify account |
 
</div>
</details>
 
<details>
<summary><b>⚙️ Configuration Commands</b> — <i>2 Commands</i></summary>
 
<br/>
 
<div align="center">
 
| Command | Description |
|:-------:|-------------|
| `/stay247` | Toggle 24/7 keep-alive mode (Premium) |
| `/volume` | Set the guild-wide default playback volume (Premium) |
 
</div>
</details>
 
<details>
<summary><b>ℹ️ Telemetry & Info Commands</b> — <i>15 Commands</i></summary>
 
<br/>
 
<div align="center">
 
| Command | Description |
|:-------:|-------------|
| `/ping` | Display bot latency, Lavalink ping & shard info |
| `/botinfo` | Full bot statistics — guilds, users, uptime, memory |
| `/about` | About Napster Music and its telemetry console |
| `/help` | Dynamic, categorized command help menu |
| `/invite` | Generate a bot invite link |
| `/support` | Link to the official support server |
| `/score` | View your personal listening score |
| `/leaderboard` | Server listening leaderboard |
| `/globalleaderboard` | Cross-server listening rankings |
| `/pp` | User profile card with listening stats |
| `/feedback` | Submit feedback directly to the operations team |
| `/suggest` | Suggest a feature or improvement |
| `/report` | Report a bug or issue |
| `/team` | Meet the Napster Music operations team |
| `/tos` | View the Terms of Service |
 
</div>
</details>
 
<details>
<summary><b>🔧 Admin Commands</b> — <i>4 Commands</i></summary>
 
<br/>
 
<div align="center">
 
| Command | Description |
|:-------:|-------------|
| `/prem` | Grant or revoke premium for users or guilds |
| `/blacklist` | Add or remove guilds/users from the blacklist |
| `/slash` | Deploy or refresh slash commands globally or per guild |
| `/rl` | Hot-reload commands without restarting the bot |
 
</div>
</details>
 
---
 
## 🎛️ DSP Audio Filters
 
<div align="center">
 
**20+ Hand-Tuned Equalizer Presets across 6 categories:**
 
</div>
 
<div align="center">
<table>
<tr>
<th>🎸 Genre</th>
<th>🔊 Bass</th>
<th>🎤 Vocal</th>
<th>✨ Treble</th>
<th>🎮 Special</th>
<th>🔬 Experimental</th>
</tr>
<tr>
<td>
 
`pop` `rock`<br/>`electronic`<br/>`jazz` `classical`<br/>`hiphop` `reggae`
 
</td>
<td>
 
`bassboost`<br/>`superbass`<br/>`deepbass`
 
</td>
<td>
 
`vocals`
 
</td>
<td>
 
`treble`<br/>`bright`
 
</td>
<td>
 
`gaming`<br/>`nightcore`<br/>`vaporwave`<br/>`boost` `soft` `flat`
 
</td>
<td>
 
`warm` `metal`<br/>`oldschool`
 
</td>
</tr>
</table>
</div>
 
---
 
## ✨ Core Feature Deep-Dive
 
<details open>
<summary><b>🛡️ High-Availability & Stability</b></summary>
 
<br/>
 
- **Multi-Node Failover Clustering** — Configure multiple Lavalink nodes (EU, US regions). If a node goes offline mid-song, `AudioController` immediately detects the crash, flags fallback nodes, and migrates all active players to the healthiest alternative — resuming playback seamlessly with zero user intervention.
 
- **Node Health Watchdog** — A background daemon (`PlaybackWatchdog.js`) runs health scans every **60 seconds**, emitting telemetry warnings when a node's JVM heap exceeds **85%** or virtual CPU load spikes past **80%**.
 
- **Track-Start Watchdog** — A hard **20-second timeout** arms on every track change. If Lavalink fails to resolve or stream a track (common with stale YouTube resources), the bot auto-skips the stuck entry to prevent silent, dead buffers.
 
- **Heartbeat Supervision** — The `ClusterManager` is extended with `HeartbeatManager` (2s interval, max 5 missed beats). Dead clusters are auto-respawned using `gracefulSwitch` restart mode.
 
- **Bot Farm Shield** — Commands are automatically ignored in servers with fewer than **5 members**, protecting public resources from rate-limit exhaustion and webhook raids.
 
- **Graceful Shutdown** — `SIGINT` / `SIGTERM` signals trigger a controlled `client.cleanup()` sequence before the process exits.
 
</details>
 
<details>
<summary><b>💎 Hybrid Premium Engine</b></summary>
 
<br/>
 
- **Dual Licensing** — User-based AND guild-based premium tiers, each backed by an optimized `better-sqlite3` WAL repository.
- **Premium Perks Unlocked:**
  - 24/7 keep-alive voice connection mode
  - Extended **200-song** playback buffer limit
  - Advanced DSP audio filters
  - Guild-wide default volume configuration
  - **50% reduced** command cooldown multipliers
- **Zero-Latency Cache** — In-memory dual-layer cache (`InMemoryCache.js`) synchronizes all premium state changes instantly across child processes, bypassing slow database round-trips.
- **Expiry Service** — `PremiumExpiryJob.js` runs an hourly background scanner that automatically revokes expired user and guild premium subscriptions.
 
</details>
 
<details>
<summary><b>🚀 Performance & Scalability</b></summary>
 
<br/>
 
- **Hybrid Sharding** — `discord-hybrid-sharding` runs 2 shards per cluster process, scaling cleanly to **20,000+ guilds** without saturating Node.js's single-threaded event loop.
- **WAL-Mode SqliteStore** — `better-sqlite3` in full Write-Ahead Logging mode achieves near-zero latency writes and eliminates table locking under concurrent load.
- **Memory Ratelimit Buckets** — `ThrottleManager.js` uses in-memory bucket tracking to neutralize spam patterns and aggressive API abuse before they hit Discord's gateway.
- **ESModule-Native** — The entire codebase runs as native ES Modules (`"type": "module"`) with path aliases via `package.json` `"imports"` — no transpilation, no build step.
- **Canvas Rendering** — `@napi-rs/canvas` powers dynamic, beautiful music card image generation directly in the Node.js process.
 
</details>
 
<details>
<summary><b>📊 Telemetry & Observability</b></summary>
 
<br/>
 
The bot ships a production-grade observability layer with zero extra tooling required.
 
**Structured Log Format:**
```
[17:59:12] [SUCCESS] [LavalinkNode] ✅ Connected | address=127.0.0.1:2333 players=0 ping=12ms version=4.0.0
[17:59:18] [INFO] [TrackStart] Track started | guild=1234567890 title="Blinding Lights" duration=200s source=spotify
[18:00:00] [WARN] [PlaybackWatchdog] ⚠ Node heap at 87% | node=node-eu heap=87% vcpu=45%
```
 
- **`logger.timing()`** — Measures command interaction and event processing latencies.
- **`logger.perf()`** — Emits `key=value` telemetry rows at `DEBUG` level; auto-bypassed in production when `config.debug` is `false`.
- **Crash Footprints** — `unhandledRejection` / `uncaughtException` boundaries capture RSS, V8 heap (used/total), external heap, and process uptime before logging.
- **Discord Webhook Streaming** — Configurable per-level webhook logging (`INFO`, `SUCCESS`, `WARNING`, `ERROR`, `DEBUG`) streams telemetry directly to a Discord channel.
- **Watchdog Correlator** — When a stuck-track watchdog triggers, it snapshots the exact node CPU/memory/ping at that moment for pinpoint diagnosis.
 
</details>
 
---
 
## 📂 Codebase Architecture
 
```
napster-music/
├── assets/                     # Branding resources & project assets
│
├── modules/                    # Slash command controllers (50+ commands)
│   ├── admin/                  # Bot operator tools: Prem.js, blacklist.js, slash.js, rl.js
│   ├── telemetry/              # Telemetry & info: ping.js, botinfo.js, help.js, score.js …
│   ├── playback/               # Core playback: Play.js, search.js, filter.js, lyric.js …
│   ├── config/                 # Guild config: stay247.js, volume.js
│   └── integration/            # Spotify: Spotify-link.js, Spotify-playlists.js, unlink-sp.js
│
├── config/                     # Central configuration
│   ├── config.js               # Environment validation & configuration registry
│   ├── emoji.js                # Styled emoji layout parameters for player cards
│   └── filters.js              # 20+ DSP equalizer profiles (Bassboost, Nightcore …)
│
├── engine/                     # System core classes
│   ├── BaseCommand.js          # Abstract base Command configuration controller
│   └── NapsterClient.js        # Client orchestration layer — extends Discord.Client
│
├── store/                      # Storage layer
│   ├── data/                   # Live SQLite files (.db, -wal, -shm)
│   ├── schema/                 # Repository models: GuildSchema.js, PremiumSchema.js, UserSchema.js, ScoresSchema.js
│   ├── SqliteStore.js          # better-sqlite3 runner & WAL mode activator
│   └── StoreManager.js         # Unified connector & repository indexer
│
├── listeners/                  # Event system
│   ├── gateway/                # Gateway events: ready, voiceStateUpdate, interactionCreate
│   ├── lavalinkNode/           # Lavalink node events: connect, disconnect, error
│   ├── lavalinkPlayer/         # Audio events: trackStart, queueEnd, trackStuck …
│   ├── DiscordGateway.js       # Discord gateway events bootstrap
│   ├── ListenerLoader.js       # Unified event scanner & loader engine
│   ├── LavalinkNodeGateway.js  # Lavalink node listeners deployment
│   └── LavalinkPlayerGateway.js # Lavalink player state subscriber
│
├── controllers/                # Central backend coordinators
│   ├── CommandRegistry.js      # Interaction routing, execution & guard validation
│   ├── AudioController.js      # Lavalink node pooling, session failover & recovery
│   ├── PlaybackController.js   # Custom proxy wrapper around Lavalink player instances
│   ├── PlaybackWatchdog.js     # Stuck-track protection & node health watchdog timers
│   └── QueueController.js      # Guild player playback queue management
│
├── jobs/                       # Async background workers
│   └── PremiumExpiryJob.js     # Hourly scanner & cleaner for expired premium subscriptions
│
├── helpers/                    # Generic helpers & utilities
│   ├── InMemoryCache.js        # Dual-layer in-memory zero-latency cache manager
│   ├── RequestContext.js       # Unified wrapper around slash interactions
│   ├── RequestGuards.js        # Pre-flight validations: cooldowns, permissions, bot bounds
│   ├── ResponseHandler.js      # Standardized styled interaction reply pipeline
│   ├── ThrottleManager.js      # Memory-bucket throttling & ratelimit tracking
│   ├── ListenerUtils.js        # Fast Discord API entity retrieval helpers
│   ├── AudioVisualizer.js      # Dynamic rich embed & track card generator (@napi-rs/canvas)
│   ├── CommandDeployer.js      # Global & guild slash command API synchronisation
│   ├── SpotifyClient.js        # Spotify API auth & track entity resolver
│   ├── StringFormatters.js     # String helpers, size checkers, time parsers
│   ├── ConsoleLogger.js        # Buffered console & file logging engine with chalk
│   ├── PermissionChecker.js    # Channel permission validation helpers
│   ├── ConsoleUI.js            # Monospaced telemetry card builder
│   └── ConfigValidator.js      # Startup env validity enforcer
│
├── main.js                     # Application bootstrap — boot, shutdown, crash boundaries
├── cluster.js                  # ClusterManager & HeartbeatManager supervisor
├── package.json                # ESModule config, path aliases & dependencies
└── readme.md                   # You are here
```
 
---
 
## 📦 Getting Started
 
### Prerequisites
 
<div align="center">
 
| Requirement | Version | Link |
|-------------|---------|------|
| ![Node.js](https://img.shields.io/badge/Node.js-≥24.0.0-339933?logo=node.js&logoColor=white&style=flat-square) | `>= 24.0.0` | [nodejs.org](https://nodejs.org) |
| ![Discord](https://img.shields.io/badge/Discord%20Bot%20Token-Required-5865F2?logo=discord&logoColor=white&style=flat-square) | Latest | [Developer Portal](https://discord.com/developers/applications) |
| ![Lavalink](https://img.shields.io/badge/Lavalink-v4.x-3F51B5?logo=soundcloud&logoColor=white&style=flat-square) | `>= 4.0.0` | [Lavalink Releases](https://github.com/lavalink-devs/Lavalink/releases) |
| ![Spotify](https://img.shields.io/badge/Spotify-Developer%20App-1DB954?logo=spotify&logoColor=white&style=flat-square) | — | [developer.spotify.com](https://developer.spotify.com/dashboard) |
| ![Last.fm](https://img.shields.io/badge/Last.fm-API%20Key-D51007?logo=last.fm&logoColor=white&style=flat-square) | — | [last.fm/api](https://www.last.fm/api) |
 
</div>
 
### 1. Clone & Install
 
```bash
git clone https://github.com/your-username/Napster-Music.git
cd Napster-Music
npm install
```
 
### 2. Configure Environment
 
Copy `.env.example` to `.env` and fill in your credentials:
 
```env
# ─── DISCORD ──────────────────────────────────────────────
DISCORD_TOKEN=your_discord_bot_token_here
CLIENT_ID=your_bot_client_id_here
OWNER_IDS=your_discord_user_id_here
 
# ─── LAVALINK CLUSTERING ──────────────────────────────────
LAVALINK_HOST=your_lavalink_host
LAVALINK_PORT=2333
LAVALINK_PASSWORD=youshallnotpass
LAVALINK_SECURE=false
 
# Regional failover nodes (optional but recommended)
LAVALINK_EU_HOST=eu_lavalink_host
LAVALINK_EU_PORT=2333
LAVALINK_EU_PASSWORD=youshallnotpass
 
LAVALINK_US_HOST=us_lavalink_host
LAVALINK_US_PORT=2333
LAVALINK_US_PASSWORD=youshallnotpass
 
# ─── INTEGRATIONS ─────────────────────────────────────────
SPOTIFY_CLIENT_ID=your_spotify_client_id
SPOTIFY_CLIENT_SECRET=your_spotify_client_secret
LASTFM_API_KEY=your_lastfm_api_key
 
# ─── WEBHOOK TELEMETRY ────────────────────────────────────
WEBHOOK_ENABLED=true
WEBHOOK_URL=your_discord_webhook_url
WEBHOOK_USERNAME="Napster Music Diagnostics"
WEBHOOK_INFO_ENABLED=true
WEBHOOK_SUCCESS_ENABLED=true
WEBHOOK_WARNING_ENABLED=true
WEBHOOK_ERROR_ENABLED=true
 
# ─── SYSTEM ───────────────────────────────────────────────
NODE_ENV=production
DEBUG=false
STATUS_TEXT=/help | Napster Music 🎵
```
 
### 3. Launch
 
<div align="center">
 
| Mode | Command | Description |
|------|---------|-------------|
| 🟢 **Production** | `npm start` | Spawns `ClusterManager` with hybrid sharding via `cluster.js` |
| 🔵 **Development** | `npm run dev` | Node `--watch` mode for hot file reloading |
| 🧪 **Test** | `npm test` | Runs the Node.js built-in test runner |
 
</div>
 
---
 
## 🛠️ Production Diagnostics
 
<div align="center">
 
```
╔══════════════════════════════════════════════════════════╗
║              ⚠️  DIAGNOSTIC REFERENCE                    ║
╠══════════════════════════════════════════════════════════╣
║  Issue                    Where to Look                  ║
║ ─────────────────────── ──────────────────────────────── ║
║  Crash / Exception       logs/error.log → RSS/Heap dump  ║
║  WAL Write Failures      store/data/ → check perms       ║
║  Node Connectivity       config/config.js → node hosts   ║
║  Premium Not Applied     store/data/premium.db           ║
║  High Latency            /ping → Lavalink node ping      ║
╚══════════════════════════════════════════════════════════╝
```
 
</div>
 
### Quick Diagnostic Checklist
 
**1. Lavalink Health**
- Run `/ping` — if Lavalink shows `N/A` or `>800ms`, the node is disconnected or choked.
- Check logs for: `[LavalinkNode] WARNING: Node disconnected`
 
**2. Premium Cache Sync**
- Run `/prem` to verify a user's premium state.
- Inspect `./store/data/` for the correct SQLite record if cache invalidation is suspected.
 
**3. Crash Dump Analysis**
 
Every `unhandledRejection` / `uncaughtException` logs a full memory snapshot before graceful recovery:
 
```
[PROCESS] Unhandled Rejection (uptime=3721s rss=142.3MB heap=89.1/128.0MB ext=12.4MB)
```
 
Fields captured: **Process Uptime** · **Heap Used/Total** · **RSS (Physical RAM)** · **External Memory (C++ bindings)**
 
**4. Cluster Death Recovery**
 
Clusters configured with `respawn: true` and `restartMode: 'gracefulSwitch'` auto-restart on death. Monitor with:
```
[ClusterManager] Cluster 2 ==> Died with exit code 1. Respawning...
[ClusterManager] Cluster 2 ==> Ready
```
 
---
 
## 📦 Dependency Map
 
<div align="center">
 
| Package | Version | Role |
|---------|---------|------|
| `discord.js` | `^14.22.0` | Discord API gateway, interactions & embeds |
| `lavalink-client` | `^2.5.7` | Lavalink v4 node management & audio streaming |
| `discord-hybrid-sharding` | `^2.2.6` | Multi-process cluster & shard supervisor |
| `better-sqlite3` | `^11.9.1` | WAL-mode SQLite — guild, user & premium data |
| `@napi-rs/canvas` | `^0.1.74` | Native canvas for music card image generation |
| `chalk` | `^5.4.1` | Colored terminal output for the logger |
| `dotenv` | `^16.6.1` | Environment variable loader |
| `moment` + `moment-duration-format` | `^2.30.1` | Duration & timestamp formatting |
| `undici` | `^7.8.0` | High-performance HTTP client for API requests |
| `ms` | `^2.1.3` | Millisecond time string parser |
| `fs-extra` | `^11.3.0` | Enhanced file system utilities |
 
</div>
 
---
 
## 🤝 License & Credits
 
<div align="center">
 
**Napster Music** is open source and released under the **MIT License**.
 
<br/>
 
Built with ❤️ by **Napster Console Operations**
 
<br/>
 
<a href="https://discord.js.org"><img src="https://img.shields.io/badge/Discord.js-Framework-5865F2?style=for-the-badge&logo=discord&logoColor=white"/></a>
<a href="https://github.com/lavalink-devs/Lavalink"><img src="https://img.shields.io/badge/Lavalink-Audio%20Core-3F51B5?style=for-the-badge&logo=soundcloud&logoColor=white"/></a>
<a href="https://github.com/WiseLibs/better-sqlite3"><img src="https://img.shields.io/badge/better--sqlite3-SqliteStore-003B57?style=for-the-badge&logo=sqlite&logoColor=white"/></a>
 
</div>
 
---
 
<div align="center">
 
<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=12,14,20,24&height=100&section=footer&animation=fadeIn"/>
 
<sub>*Napster Music — Because music was always meant to be free.*</sub>
 
</div>
