require("dotenv").config();

const Database = require("better-sqlite3");
const {
  Client,
  Events,
  GatewayIntentBits,
  Partials,
} = require("discord.js");

const DATABASE_PATH = process.env.DATABASE_PATH || "./discord-forwarder.sqlite";
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;

function log(level, message) {
  console.log(`[${level}] ${message}`);
}

function getRequiredEnv(name) {
  const value = process.env[name]?.trim();
  return value || null;
}

function isDiscordId(value) {
  return /^\d{15,25}$/.test(value);
}

function loadChannelPairs() {
  const pairs = [];
  const missing = [];

  for (let index = 1; index <= 4; index += 1) {
    const sourceChannelId = getRequiredEnv(`SOURCE_CHANNEL_${index}`);
    const targetChannelId = getRequiredEnv(`TARGET_CHANNEL_${index}`);

    if (!sourceChannelId) missing.push(`SOURCE_CHANNEL_${index}`);
    if (!targetChannelId) missing.push(`TARGET_CHANNEL_${index}`);

    pairs.push({
      index,
      sourceChannelId,
      targetChannelId,
    });
  }

  if (missing.length > 0) {
    throw new Error(`Thiếu biến môi trường: ${missing.join(", ")}`);
  }

  const invalid = pairs.flatMap((pair) => {
    const invalidIds = [];
    if (!isDiscordId(pair.sourceChannelId)) {
      invalidIds.push(`SOURCE_CHANNEL_${pair.index}`);
    }
    if (!isDiscordId(pair.targetChannelId)) {
      invalidIds.push(`TARGET_CHANNEL_${pair.index}`);
    }
    return invalidIds;
  });

  if (invalid.length > 0) {
    throw new Error(
      `Channel ID không hợp lệ ở: ${invalid.join(", ")}. Hãy dùng Discord Channel ID dạng số.`,
    );
  }

  const sourceIds = new Set(pairs.map((pair) => pair.sourceChannelId));
  const targetIds = new Set(pairs.map((pair) => pair.targetChannelId));
  const duplicateSources = pairs
    .map((pair) => pair.sourceChannelId)
    .filter((id, index, all) => all.indexOf(id) !== index);
  const duplicateTargets = pairs
    .map((pair) => pair.targetChannelId)
    .filter((id, index, all) => all.indexOf(id) !== index);
  const overlappingIds = [...sourceIds].filter((id) => targetIds.has(id));

  if (duplicateSources.length > 0) {
    throw new Error("Mỗi SOURCE_CHANNEL phải là một kênh khác nhau.");
  }

  if (duplicateTargets.length > 0) {
    throw new Error("Mỗi TARGET_CHANNEL phải là một kênh khác nhau.");
  }

  if (overlappingIds.length > 0) {
    throw new Error(
      `Một channel không được vừa là nguồn vừa là đích vì có thể tạo vòng lặp: ${overlappingIds.join(", ")}`,
    );
  }

  return pairs;
}

if (!DISCORD_TOKEN) {
  throw new Error(
    "Thiếu DISCORD_TOKEN. Hãy tạo .env từ .env.example và điền bot token.",
  );
}

const channelPairs = loadChannelPairs();
const pairBySourceChannelId = new Map(
  channelPairs.map((pair) => [pair.sourceChannelId, pair]),
);

const db = new Database(DATABASE_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS message_mappings (
    source_message_id TEXT PRIMARY KEY,
    target_message_id TEXT NOT NULL,
    source_channel_id TEXT NOT NULL,
    target_channel_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_message_mappings_target_message_id
    ON message_mappings (target_message_id);
`);

const statements = {
  getMapping: db.prepare(`
    SELECT source_message_id, target_message_id, source_channel_id, target_channel_id
    FROM message_mappings
    WHERE source_message_id = ?
  `),
  insertMapping: db.prepare(`
    INSERT INTO message_mappings (
      source_message_id,
      target_message_id,
      source_channel_id,
      target_channel_id
    )
    VALUES (?, ?, ?, ?)
    ON CONFLICT(source_message_id) DO UPDATE SET
      target_message_id = excluded.target_message_id,
      source_channel_id = excluded.source_channel_id,
      target_channel_id = excluded.target_channel_id
  `),
  deleteMapping: db.prepare(`
    DELETE FROM message_mappings
    WHERE source_message_id = ?
  `),
};

function isUnknownMessageError(error) {
  return error?.code === 10008 || error?.rawError?.code === 10008;
}

function isPartialMessage(message) {
  return Boolean(message?.partial);
}

async function fetchCompleteMessage(message) {
  if (!message) return null;
  if (!isPartialMessage(message)) return message;

  try {
    return await message.fetch();
  } catch (error) {
    if (isUnknownMessageError(error)) {
      log("SKIP", `Source message không còn tồn tại: ${message.id}`);
      return null;
    }
    throw error;
  }
}

function createMessagePayload(message, { forEdit = false } = {}) {
  const payload = {};

  if (message.content) {
    payload.content = message.content;
  }

  if (message.embeds?.length) {
    payload.embeds = message.embeds.map((embed) => embed.toJSON());
  }

  if (message.attachments?.size) {
    payload.files = [...message.attachments.values()].map((attachment) => ({
      attachment: attachment.url,
      ...(attachment.name ? { name: attachment.name } : {}),
    }));
  }

  if (forEdit) {
    // Keep only the new files from the source message. Without this, Discord
    // may retain an attachment that was removed from the source message.
    payload.attachments = [];
  }

  if (!payload.content && !payload.embeds?.length && !payload.files?.length) {
    payload.content = "\u200b";
  }

  // Preserve text without allowing forwarded content to ping members or roles.
  payload.allowedMentions = { parse: [] };
  return payload;
}

async function fetchTextChannel(channelId) {
  const channel = await client.channels.fetch(channelId);

  if (!channel || !channel.isTextBased() || typeof channel.send !== "function") {
    throw new Error(`Channel ${channelId} không phải kênh text có thể gửi tin.`);
  }

  return channel;
}

async function forwardMessage(sourceMessage, pair, eventLabel = "FORWARD") {
  const targetChannel = await fetchTextChannel(pair.targetChannelId);
  const targetMessage = await targetChannel.send(createMessagePayload(sourceMessage));

  statements.insertMapping.run(
    sourceMessage.id,
    targetMessage.id,
    pair.sourceChannelId,
    pair.targetChannelId,
  );

  log(
    eventLabel,
    `${sourceMessage.id} → ${targetMessage.id} (${pair.sourceChannelId} → ${pair.targetChannelId})`,
  );
  return targetMessage;
}

async function handleMessageCreate(message) {
  const pair = pairBySourceChannelId.get(message.channelId);
  if (!pair) return;

  if (!message.author?.bot) {
    log("SKIP", `User message: ${message.id}`);
    return;
  }

  if (message.author.id === client.user?.id) {
    log("SKIP", `Own bot message: ${message.id}`);
    return;
  }

  if (statements.getMapping.get(message.id)) {
    log("SKIP", `Message đã có mapping: ${message.id}`);
    return;
  }

  try {
    await forwardMessage(message, pair);
  } catch (error) {
    log("ERROR", `FORWARD ${message.id}: ${error.message}`);
  }
}

async function handleMessageUpdate(oldMessage, newMessage) {
  const sourceMessageId = newMessage.id || oldMessage.id;
  const mapping = statements.getMapping.get(sourceMessageId);
  if (!mapping) return;

  try {
    const sourceMessage = await fetchCompleteMessage(newMessage);
    if (!sourceMessage) return;

    const targetChannel = await fetchTextChannel(mapping.target_channel_id);
    const targetMessage = await targetChannel.messages.fetch(
      mapping.target_message_id,
    );

    await targetMessage.edit(createMessagePayload(sourceMessage, { forEdit: true }));
    log("EDIT", `${sourceMessageId} → ${mapping.target_message_id}`);
  } catch (error) {
    if (isUnknownMessageError(error)) {
      try {
        const sourceMessage = await fetchCompleteMessage(newMessage);
        if (!sourceMessage) return;

        const pair = pairBySourceChannelId.get(mapping.source_channel_id);
        if (!pair) {
          statements.deleteMapping.run(sourceMessageId);
          log("SKIP", `Không còn cấu hình source channel: ${mapping.source_channel_id}`);
          return;
        }

        statements.deleteMapping.run(sourceMessageId);
        await forwardMessage(sourceMessage, pair, "EDIT");
      } catch (recoveryError) {
        log("ERROR", `EDIT recovery ${sourceMessageId}: ${recoveryError.message}`);
      }
      return;
    }

    log("ERROR", `EDIT ${sourceMessageId}: ${error.message}`);
  }
}

async function handleMessageDelete(message) {
  const sourceMessageId = message.id;
  const mapping = statements.getMapping.get(sourceMessageId);
  if (!mapping) return;

  try {
    const targetChannel = await fetchTextChannel(mapping.target_channel_id);
    const targetMessage = await targetChannel.messages.fetch(
      mapping.target_message_id,
    );
    await targetMessage.delete();

    statements.deleteMapping.run(sourceMessageId);
    log("DELETE", `${sourceMessageId} → ${mapping.target_message_id}`);
  } catch (error) {
    if (isUnknownMessageError(error)) {
      statements.deleteMapping.run(sourceMessageId);
      log(
        "DELETE",
        `${sourceMessageId} → ${mapping.target_message_id} (đích đã bị xóa trước đó)`,
      );
      return;
    }

    log("ERROR", `DELETE ${sourceMessageId}: ${error.message}`);
  }
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel, Partials.Message],
});

client.once(Events.ClientReady, (readyClient) => {
  log("READY", `Đã đăng nhập Discord: ${readyClient.user.tag}`);
  for (const pair of channelPairs) {
    log(
      "READY",
      `Pair ${pair.index}: ${pair.sourceChannelId} → ${pair.targetChannelId}`,
    );
  }
  log("READY", `SQLite: ${DATABASE_PATH}`);
});

client.on(Events.MessageCreate, (message) => {
  void handleMessageCreate(message);
});

client.on(Events.MessageUpdate, (oldMessage, newMessage) => {
  void handleMessageUpdate(oldMessage, newMessage);
});

client.on(Events.MessageDelete, (message) => {
  void handleMessageDelete(message);
});

client.on(Events.Error, (error) => {
  log("ERROR", `Discord client: ${error.message}`);
});

process.on("unhandledRejection", (error) => {
  log("ERROR", `Unhandled rejection: ${error?.message || error}`);
});

function shutdown(signal) {
  log("INFO", `Nhận ${signal}, đang đóng bot...`);
  db.close();
  client.destroy();
}

process.once("SIGINT", () => shutdown("SIGINT"));
process.once("SIGTERM", () => shutdown("SIGTERM"));

client.login(DISCORD_TOKEN).catch((error) => {
  log("ERROR", `Không thể đăng nhập Discord: ${error.message}`);
  db.close();
  process.exitCode = 1;
});