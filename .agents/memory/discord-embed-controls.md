---
name: Discord embed controls
description: Constraint for hyperlink buttons attached to forwarded Discord embeds.
---

Discord message components belong to the message, so a hyperlink button cannot be embedded inside an individual Embed. For a message with multiple Embeds, use one shared button row below the Embed group.

**Why:** Discord's API models components separately from the embed payload.

**How to apply:** Add or remove the message-level button row when the forwarded source message gains or loses embeds, and keep the destination URL configurable without changing the original embed content.