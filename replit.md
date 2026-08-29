# Discord Message Forwarder & Notification Setup

Discord bot chuyển tiếp và đồng bộ tin nhắn do bot khác gửi giữa bốn cặp kênh Discord,
đồng thời cung cấp slash command `/setup` để quản lý role nhận thông báo.

## Run & Operate

- `pnpm install` — install dependencies
- `npm start` — run the Discord message forwarder
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `npm run bot:check` — check bot JavaScript syntax without logging into Discord
- Required secrets/env: `DISCORD_TOKEN` (hoặc `BOT_TOKEN`), plus four `SOURCE_CHANNEL_N`/`TARGET_CHANNEL_N` pairs
- Optional env: `DATABASE_PATH`, `EMBED_BUTTON_URL`, `TARGET_GUILD_ID`,
  `MONTHLY_NOTIFICATION_LIMIT`, `NOTIFICATION_EXEMPT_ROLE_IDS`, `DONATE_URL`,
  `INVITE_URL`, and `MONGODB_URI`
- See `.env.example` and `DISCORD_BOT_SETUP.md` for Discord permissions and setup

## Stack

- pnpm workspaces, Node.js 24
- Discord.js 14
- DB: SQLite via better-sqlite3

## Where things live

- `index.js` — Discord client, forwarding logic, update/delete synchronization, and SQLite mapping
- `lib/notification-setup.js` — `/setup`, notification-role sync, interactive menus, quota, and preferences
- `emojis.json` — notification role IDs, populated by `/setup`
- `.env.example` — required Discord token and four source/target channel pairs
- `DISCORD_BOT_SETUP.md` — Replit and Discord Developer Portal setup guide

## Architecture decisions

- Uses SQLite in the project directory so source/target mappings survive process restarts.
- Uses `message.author.bot` as the primary filter and explicitly skips this client's own user ID.
- Fetches partial messages before editing so cached/incomplete Discord events do not corrupt the target.
- Rejects source/target channel overlap to prevent configuration-level forwarding loops.
- Maps mentioned source Roles to exact-name destination Roles, persists the selected match, and removes automatic mentions after five minutes.
- Registers `/setup` in the guild resolved from `TARGET_GUILD_ID` or `TARGET_CHANNEL_1`.
- Uses SQLite for monthly usage and notification preferences; `MONGODB_URI` is checked but not required.

## Product

The bot forwards bot-authored content across four configured Discord channel pairs while preserving embeds and attachments, then mirrors edits and deletions.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Enable Message Content Intent in the Discord Developer Portal.
- The bot must have View Channel, Read Message History, Send Messages, Embed Links, Attach Files, and Manage Messages permissions.
- `/setup` additionally requires Use Application Commands and Manage Roles. The bot's highest role must be above all notification roles created for the seed, weather, and tool options.
- For non-mentionable destination Roles, the bot also needs Mention Everyone; Role names are matched exactly and no Role IDs are configured manually.
- Never commit `.env` or the generated SQLite files.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
