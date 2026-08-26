---
name: Discord slash command registration
description: Guild slash commands require the Discord OAuth applications.commands scope in addition to bot permissions.
---

Guild command registration can return `Missing Access` even when the bot token logs in successfully and the bot has channel permissions.

**Why:** Discord separates the OAuth installation scope `applications.commands` from the guild permission `Use Application Commands`; an installation with only the `bot` scope cannot register or use guild slash commands.

**How to apply:** When a bot logs in but guild command registration fails, verify the bot is in the target guild and re-authorize it with both `bot` and `applications.commands` scopes before changing application code.