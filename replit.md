# Discord Message Forwarder

Discord bot chuyển tiếp và đồng bộ tin nhắn do bot khác gửi giữa bốn cặp kênh Discord.

## Run & Operate

- `pnpm install` — install dependencies
- `npm start` — run the Discord message forwarder
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `npm run bot:check` — check bot JavaScript syntax without logging into Discord
- Required secrets/env: `DISCORD_TOKEN`, plus four `SOURCE_CHANNEL_N`/`TARGET_CHANNEL_N` pairs
- Optional env: `DATABASE_PATH` and `EMBED_BUTTON_URL`
- See `.env.example` and `DISCORD_BOT_SETUP.md` for Discord permissions and setup

## Stack

- pnpm workspaces, Node.js 24
- Discord.js 14
- DB: SQLite via better-sqlite3

## Where things live

- `index.js` — Discord client, forwarding logic, update/delete synchronization, and SQLite mapping
- `.env.example` — required Discord token and four source/target channel pairs
- `DISCORD_BOT_SETUP.md` — Replit and Discord Developer Portal setup guide

## Architecture decisions

- Uses SQLite in the project directory so source/target mappings survive process restarts.
- Uses `message.author.bot` as the primary filter and explicitly skips this client's own user ID.
- Fetches partial messages before editing so cached/incomplete Discord events do not corrupt the target.
- Rejects source/target channel overlap to prevent configuration-level forwarding loops.
- Maps mentioned source Roles to exact-name destination Roles, persists the selected match, and removes automatic mentions after five minutes.

## Product

The bot forwards bot-authored content across four configured Discord channel pairs while preserving embeds and attachments, then mirrors edits and deletions.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- Enable Message Content Intent in the Discord Developer Portal.
- The bot must have View Channel, Read Message History, Send Messages, Embed Links, Attach Files, and Manage Messages permissions.
- For non-mentionable destination Roles, the bot also needs Mention Everyone; Role names are matched exactly and no Role IDs are configured manually.
- Never commit `.env` or the generated SQLite files.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
