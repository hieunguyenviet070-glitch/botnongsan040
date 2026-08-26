require("dotenv").config();

const Database = require("better-sqlite3");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  Partials,
} = require("discord.js");
const { createNotificationController } = require("./lib/notification-setup");

const DATABASE_PATH = process.env.DATABASE_PATH || "./discord-forwarder.sqlite";
const DISCORD_TOKEN =
  process.env.DISCORD_TOKEN?.trim() || process.env.BOT_TOKEN?.trim();
const ROLE_MENTION_TTL_MS = 5 * 60 * 1000;
const EMBED_BUTTON_URL =
  process.env.EMBED_BUTTON_URL?.trim() ||
  "https://discord.com/channels/880309287056965633/1531672149276758067";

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
    "Thiếu DISCORD_TOKEN hoặc BOT_TOKEN. Hãy tạo .env từ .env.example và điền bot token.",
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
    base_content TEXT NOT NULL DEFAULT '',
    role_mentions_json TEXT NOT NULL DEFAULT '[]',
    role_mentions_expire_at INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_message_mappings_target_message_id
    ON message_mappings (target_message_id);

  CREATE TABLE IF NOT EXISTS role_mappings (
    source_guild_id TEXT NOT NULL,
    source_role_id TEXT NOT NULL,
    source_role_name TEXT NOT NULL,
    target_guild_id TEXT NOT NULL,
    target_role_id TEXT NOT NULL,
    target_role_name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (source_guild_id, source_role_id, target_guild_id)
  );
`);

const messageMappingColumns = new Set(
  db
    .prepare("PRAGMA table_info(message_mappings)")
    .all()
    .map((column) => column.name),
);

if (!messageMappingColumns.has("base_content")) {
  db.exec("ALTER TABLE message_mappings ADD COLUMN base_content TEXT NOT NULL DEFAULT ''");
}

if (!messageMappingColumns.has("role_mentions_json")) {
  db.exec(
    "ALTER TABLE message_mappings ADD COLUMN role_mentions_json TEXT NOT NULL DEFAULT '[]'",
  );
}

if (!messageMappingColumns.has("role_mentions_expire_at")) {
  db.exec(
    "ALTER TABLE message_mappings ADD COLUMN role_mentions_expire_at INTEGER",
  );
}

const statements = {
  getMapping: db.prepare(`
    SELECT
      source_message_id,
      target_message_id,
      source_channel_id,
      target_channel_id,
      base_content,
      role_mentions_json,
      role_mentions_expire_at
    FROM message_mappings
    WHERE source_message_id = ?
  `),
  listMessageMappings: db.prepare(`
    SELECT target_message_id, target_channel_id
    FROM message_mappings
  `),
  saveMapping: db.prepare(`
    INSERT INTO message_mappings (
      source_message_id,
      target_message_id,
      source_channel_id,
      target_channel_id,
      base_content,
      role_mentions_json,
      role_mentions_expire_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_message_id) DO UPDATE SET
      target_message_id = excluded.target_message_id,
      source_channel_id = excluded.source_channel_id,
      target_channel_id = excluded.target_channel_id,
      base_content = excluded.base_content,
      role_mentions_json = excluded.role_mentions_json,
      role_mentions_expire_at = excluded.role_mentions_expire_at
  `),
  clearRoleMentions: db.prepare(`
    UPDATE message_mappings
    SET role_mentions_json = '[]', role_mentions_expire_at = NULL
    WHERE source_message_id = ?
  `),
  listActiveRoleMappings: db.prepare(`
    SELECT
      source_message_id,
      target_message_id,
      source_channel_id,
      target_channel_id,
      base_content,
      role_mentions_json,
      role_mentions_expire_at
    FROM message_mappings
    WHERE role_mentions_expire_at IS NOT NULL
  `),
  deleteMapping: db.prepare(`
    DELETE FROM message_mappings
    WHERE source_message_id = ?
  `),
  getRoleMapping: db.prepare(`
    SELECT
      source_role_name,
      target_role_id,
      target_role_name
    FROM role_mappings
    WHERE source_guild_id = ?
      AND source_role_id = ?
      AND target_guild_id = ?
  `),
  saveRoleMapping: db.prepare(`
    INSERT INTO role_mappings (
      source_guild_id,
      source_role_id,
      source_role_name,
      target_guild_id,
      target_role_id,
      target_role_name
    )
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(source_guild_id, source_role_id, target_guild_id) DO UPDATE SET
      source_role_name = excluded.source_role_name,
      target_role_id = excluded.target_role_id,
      target_role_name = excluded.target_role_name
  `),
};

const roleMentionTimers = new Map();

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

function addRoleMentionIdsFromText(text, roleIds) {
  if (typeof text !== "string") return;

  for (const match of text.matchAll(/<@&(\d{15,25})>/g)) {
    roleIds.add(match[1]);
  }
}

function extractSourceRoleMentionIds(message) {
  const roleIds = new Set();

  if (message.mentions?.roles) {
    for (const roleId of message.mentions.roles.keys()) {
      roleIds.add(roleId);
    }
  }

  addRoleMentionIdsFromText(message.content, roleIds);

  for (const embed of message.embeds || []) {
    const embedData =
      typeof embed.toJSON === "function" ? embed.toJSON() : embed;
    addRoleMentionIdsFromText(embedData.title, roleIds);
    addRoleMentionIdsFromText(embedData.description, roleIds);
    addRoleMentionIdsFromText(embedData.footer?.text, roleIds);
    addRoleMentionIdsFromText(embedData.author?.name, roleIds);

    for (const field of embedData.fields || []) {
      addRoleMentionIdsFromText(field.name, roleIds);
      addRoleMentionIdsFromText(field.value, roleIds);
    }
  }

  return [...roleIds];
}

async function fetchGuild(guildId) {
  if (!guildId) return null;
  return client.guilds.cache.get(guildId) || client.guilds.fetch(guildId);
}

async function fetchRole(guild, roleId) {
  if (!guild) return null;
  const cachedRole = guild.roles.cache.get(roleId);
  if (cachedRole) return cachedRole;

  try {
    return await guild.roles.fetch(roleId);
  } catch (error) {
    if (!isUnknownMessageError(error)) {
      log("ERROR", `Không thể đọc Role ${roleId}: ${error.message}`);
    }
    return null;
  }
}

async function canBotMentionRole(targetChannel, role) {
  if (role.mentionable) return true;

  const targetGuild = targetChannel.guild;
  let botMember = targetGuild?.members.me;

  if (!botMember && targetGuild && client.user) {
    botMember = await targetGuild.members.fetch(client.user.id).catch(() => null);
  }

  const permissions = botMember
    ? targetChannel.permissionsFor(botMember)
    : null;
  const canMention = Boolean(
    permissions?.has(PermissionFlagsBits.MentionEveryone),
  );

  if (!canMention) {
    log(
      "SKIP",
      `Role "${role.name}" (${role.id}) không mentionable và bot thiếu quyền Mention Everyone`,
    );
  }

  return canMention;
}

async function findTargetRoleByName(
  sourceGuild,
  sourceRole,
  targetGuild,
  targetChannel,
) {
  const savedMapping = statements.getRoleMapping.get(
    sourceGuild.id,
    sourceRole.id,
    targetGuild.id,
  );

  if (savedMapping) {
    const savedRole = await fetchRole(targetGuild, savedMapping.target_role_id);
    if (
      savedRole &&
      savedRole.name === sourceRole.name &&
      (await canBotMentionRole(targetChannel, savedRole))
    ) {
      return savedRole;
    }
  }

  let candidates = [...targetGuild.roles.cache.values()].filter(
    (role) => role.name === sourceRole.name && !role.managed,
  );

  if (candidates.length === 0) {
    try {
      await targetGuild.roles.fetch();
      candidates = [...targetGuild.roles.cache.values()].filter(
        (role) => role.name === sourceRole.name && !role.managed,
      );
    } catch (error) {
      log(
        "ERROR",
        `Không thể đọc Role server đích "${sourceRole.name}": ${error.message}`,
      );
    }
  }

  candidates.sort(
    (left, right) =>
      right.position - left.position || left.id.localeCompare(right.id),
  );

  for (const candidate of candidates) {
    if (!(await canBotMentionRole(targetChannel, candidate))) continue;

    statements.saveRoleMapping.run(
      sourceGuild.id,
      sourceRole.id,
      sourceRole.name,
      targetGuild.id,
      candidate.id,
      candidate.name,
    );
    return candidate;
  }

  log(
    "SKIP",
    `Không tìm thấy Role đích được phép mention với tên chính xác "${sourceRole.name}"`,
  );
  return null;
}

async function resolveTargetRoleMentions(sourceMessage, targetChannel) {
  const sourceRoleIds = extractSourceRoleMentionIds(sourceMessage);
  if (sourceRoleIds.length === 0) return [];

  const sourceGuild = await fetchGuild(sourceMessage.guildId);
  const targetGuild = targetChannel.guild;

  if (!sourceGuild || !targetGuild) {
    log(
      "SKIP",
      `Không thể xác định server nguồn/đích để map Role cho message ${sourceMessage.id}`,
    );
    return [];
  }

  const targetRoleIds = new Set();

  for (const sourceRoleId of sourceRoleIds) {
    const sourceRole = await fetchRole(sourceGuild, sourceRoleId);
    if (!sourceRole) {
      log("SKIP", `Không tìm thấy Role nguồn ${sourceRoleId}`);
      continue;
    }

    const targetRole = await findTargetRoleByName(
      sourceGuild,
      sourceRole,
      targetGuild,
      targetChannel,
    );

    if (targetRole) {
      targetRoleIds.add(targetRole.id);
      log(
        "ROLE",
        `"${sourceRole.name}" ${sourceRole.id} → ${targetRole.name} ${targetRole.id}`,
      );
    }
  }

  return [...targetRoleIds];
}

function getBaseContent(message) {
  if (message.content) return message.content;
  if (!message.embeds?.length && !message.attachments?.size) return "\u200b";
  return "";
}

function createEmbedLinkComponents(message) {
  if (!message.embeds?.length) return [];

  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setLabel("tại đây")
        .setStyle(ButtonStyle.Link)
        .setURL(EMBED_BUTTON_URL),
    ),
  ];
}

function getUpdatedEmbedLinkComponents(message) {
  let changed = false;
  const components = message.components.map((row) => {
    const rowData = typeof row.toJSON === "function" ? row.toJSON() : row;
    const updatedRowComponents = (rowData.components || []).map((component) => {
      const label = typeof component.label === "string"
        ? component.label.toLocaleLowerCase()
        : "";
      const isEmbedLinkButton =
        component.type === 2 && component.style === 5 && label === "tại đây";

      if (!isEmbedLinkButton || component.url === EMBED_BUTTON_URL) {
        return component;
      }

      changed = true;
      return {
        ...component,
        url: EMBED_BUTTON_URL,
      };
    });

    return {
      ...rowData,
      components: updatedRowComponents,
    };
  });

  return changed ? components : null;
}

async function updateExistingEmbedLinkUrls() {
  let updatedCount = 0;

  for (const mapping of statements.listMessageMappings.all()) {
    try {
      const targetChannel = await fetchTextChannel(mapping.target_channel_id);
      const targetMessage = await targetChannel.messages.fetch(
        mapping.target_message_id,
      );
      if (!targetMessage.embeds?.length || !targetMessage.components?.length) {
        continue;
      }

      const components = getUpdatedEmbedLinkComponents(targetMessage);
      if (!components) continue;

      await targetMessage.edit({ components });
      updatedCount += 1;
    } catch (error) {
      if (isUnknownMessageError(error)) continue;
      log(
        "ERROR",
        `Không thể cập nhật hyperlink message ${mapping.target_message_id}: ${error.message}`,
      );
    }
  }

  log("EDIT", `Đã cập nhật ${updatedCount} hyperlink embed hiện có`);
}

function createMessagePayload(
  message,
  { forEdit = false, targetRoleIds = [] } = {},
) {
  const payload = {};
  const baseContent = getBaseContent(message);
  const rolePrefix = targetRoleIds.map((roleId) => `<@&${roleId}>`).join(" ");

  if (rolePrefix) {
    payload.content = `${rolePrefix}\n${baseContent}`;
  } else if (forEdit || baseContent) {
    payload.content = baseContent;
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

  // Discord components belong to the message, not to an individual embed.
  // This renders one "tại đây" hyperlink button below every forwarded message
  // that contains one or more embeds, and removes it if an edit removes embeds.
  if (message.embeds?.length || forEdit) {
    payload.components = createEmbedLinkComponents(message);
  }

  if (!payload.content && !payload.embeds?.length && !payload.files?.length) {
    payload.content = "\u200b";
  }

  // Block all incidental mentions, while explicitly allowing only the mapped
  // destination roles to notify members during the five-minute window.
  payload.allowedMentions = {
    parse: [],
    roles: targetRoleIds,
  };
  return payload;
}

async function fetchTextChannel(channelId) {
  const channel = await client.channels.fetch(channelId);

  if (!channel || !channel.isTextBased() || typeof channel.send !== "function") {
    throw new Error(`Channel ${channelId} không phải kênh text có thể gửi tin.`);
  }

  return channel;
}

function clearRoleMentionTimer(sourceMessageId) {
  const timer = roleMentionTimers.get(sourceMessageId);
  if (timer) {
    clearTimeout(timer);
    roleMentionTimers.delete(sourceMessageId);
  }
}

function scheduleRoleMentionExpiry(sourceMessageId, expiresAt) {
  clearRoleMentionTimer(sourceMessageId);
  if (!expiresAt) return;

  const delay = Math.max(0, Number(expiresAt) - Date.now());
  const timer = setTimeout(() => {
    void expireRoleMentions(sourceMessageId);
  }, delay);

  timer.unref?.();
  roleMentionTimers.set(sourceMessageId, timer);
}

async function expireRoleMentions(sourceMessageId) {
  roleMentionTimers.delete(sourceMessageId);
  const mapping = statements.getMapping.get(sourceMessageId);
  if (!mapping || !mapping.role_mentions_expire_at) return;

  if (Number(mapping.role_mentions_expire_at) > Date.now()) {
    scheduleRoleMentionExpiry(
      sourceMessageId,
      mapping.role_mentions_expire_at,
    );
    return;
  }

  try {
    const targetChannel = await fetchTextChannel(mapping.target_channel_id);
    const targetMessage = await targetChannel.messages.fetch(
      mapping.target_message_id,
    );

    await targetMessage.edit({
      content: mapping.base_content,
      allowedMentions: { parse: [], roles: [] },
    });
    statements.clearRoleMentions.run(sourceMessageId);
    log("EDIT", `Đã thu hồi Role mention sau 5 phút: ${sourceMessageId}`);
  } catch (error) {
    if (isUnknownMessageError(error)) {
      log(
        "SKIP",
        `Không thể thu hồi Role mention vì message đích đã bị xóa: ${sourceMessageId}`,
      );
      statements.clearRoleMentions.run(sourceMessageId);
      return;
    }

    log("ERROR", `ROLE expiry ${sourceMessageId}: ${error.message}`);
  }
}

function persistMessageMapping({
  sourceMessage,
  targetMessage,
  pair,
  baseContent,
  targetRoleIds,
  roleMentionsExpireAt,
}) {
  statements.saveMapping.run(
    sourceMessage.id,
    targetMessage.id,
    pair.sourceChannelId,
    pair.targetChannelId,
    baseContent,
    JSON.stringify(targetRoleIds),
    roleMentionsExpireAt,
  );

  scheduleRoleMentionExpiry(sourceMessage.id, roleMentionsExpireAt);
}

async function forwardMessage(sourceMessage, pair, eventLabel = "FORWARD") {
  const targetChannel = await fetchTextChannel(pair.targetChannelId);
  const targetRoleIds = await resolveTargetRoleMentions(
    sourceMessage,
    targetChannel,
  );
  const roleMentionsExpireAt = targetRoleIds.length
    ? Date.now() + ROLE_MENTION_TTL_MS
    : null;
  const targetMessage = await targetChannel.send(
    createMessagePayload(sourceMessage, { targetRoleIds }),
  );

  persistMessageMapping({
    sourceMessage,
    targetMessage,
    pair,
    baseContent: getBaseContent(sourceMessage),
    targetRoleIds,
    roleMentionsExpireAt,
  });

  log(
    eventLabel,
    `${sourceMessage.id} → ${targetMessage.id} (${pair.sourceChannelId} → ${pair.targetChannelId})${
      targetRoleIds.length ? ` [roles: ${targetRoleIds.join(", ")}]` : ""
    }`,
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
    const targetRoleIds = await resolveTargetRoleMentions(
      sourceMessage,
      targetChannel,
    );
    const targetMessage = await targetChannel.messages.fetch(
      mapping.target_message_id,
    );

    await targetMessage.edit(
      createMessagePayload(sourceMessage, {
        forEdit: true,
        targetRoleIds,
      }),
    );
    const roleMentionsExpireAt = targetRoleIds.length
      ? Date.now() + ROLE_MENTION_TTL_MS
      : null;
    persistMessageMapping({
      sourceMessage,
      targetMessage,
      pair: {
        sourceChannelId: mapping.source_channel_id,
        targetChannelId: mapping.target_channel_id,
      },
      baseContent: getBaseContent(sourceMessage),
      targetRoleIds,
      roleMentionsExpireAt,
    });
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
  clearRoleMentionTimer(sourceMessageId);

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

const notificationController = createNotificationController({
  client,
  db,
  log,
  targetChannelId: channelPairs[0].targetChannelId,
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

  for (const mapping of statements.listActiveRoleMappings.all()) {
    scheduleRoleMentionExpiry(
      mapping.source_message_id,
      mapping.role_mentions_expire_at,
    );
  }

  void updateExistingEmbedLinkUrls();
  void notificationController.registerSetupCommand().catch((error) => {
    log("ERROR", `SETUP command registration: ${error.message}`);
  });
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

client.on(Events.InteractionCreate, (interaction) => {
  void notificationController.handleInteraction(interaction).catch((error) => {
    log("ERROR", `Interaction: ${error.message}`);
    const response = {
      content: "Đã xảy ra lỗi khi xử lý thao tác. Vui lòng thử lại sau.",
      ephemeral: true,
    };

    if (interaction.replied || interaction.deferred) {
      void interaction.followUp(response).catch(() => {});
    } else {
      void interaction.reply(response).catch(() => {});
    }
  });
});

client.on(Events.Error, (error) => {
  log("ERROR", `Discord client: ${error.message}`);
});

process.on("unhandledRejection", (error) => {
  log("ERROR", `Unhandled rejection: ${error?.message || error}`);
});

function shutdown(signal) {
  log("INFO", `Nhận ${signal}, đang đóng bot...`);
  for (const timer of roleMentionTimers.values()) {
    clearTimeout(timer);
  }
  roleMentionTimers.clear();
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