const fs = require("fs");
const path = require("path");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
} = require("discord.js");

const ROLE_FILE_PATH = path.resolve(__dirname, "..", "emojis.json");
const DEFAULT_REFRESH_MINUTES = 60;
const MONTHLY_LIMIT = Math.max(
  1,
  Number.parseInt(process.env.MONTHLY_NOTIFICATION_LIMIT || "5", 10) || 5,
);
const EXEMPT_ROLE_IDS = new Set(
  (process.env.NOTIFICATION_EXEMPT_ROLE_IDS ||
    process.env.NOTIFICATION_EXEMPT_ROLE_ID ||
    "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
);

const ROLE_DEFINITIONS = [
  {
    key: "seed",
    name: "🌱 Hạt giống",
    label: "Hạt giống",
    description: "Thông báo về hạt giống",
  },
  {
    key: "weather",
    name: "🌤️ Thời tiết",
    label: "Thời tiết",
    description: "Thông báo về thời tiết",
  },
  {
    key: "tools",
    name: "🛠️ Nông cụ",
    label: "Nông cụ",
    description: "Thông báo về nông cụ",
  },
];

const REFRESH_OPTIONS = [
  { value: "15", label: "Mỗi 15 phút" },
  { value: "30", label: "Mỗi 30 phút" },
  { value: "60", label: "Mỗi 60 phút" },
  { value: "120", label: "Mỗi 2 giờ" },
];

const CUSTOM_IDS = {
  customize: "notification:customize",
  disable: "notification:disable",
  refreshUi: "notification:refresh-ui",
  roles: "notification:roles",
  refreshTime: "notification:refresh-time",
  missingDonate: "notification:missing-donate",
  missingInvite: "notification:missing-invite",
};

const setupCommand = new SlashCommandBuilder()
  .setName("setup")
  .setDescription("Cấu hình role nhận thông báo cho server")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator.toString())
  .setDMPermission(false);

function isValidUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function isMissingAccessError(error) {
  return (
    error?.code === 50001 ||
    error?.rawError?.code === 50001 ||
    /missing access/i.test(error?.message || "")
  );
}

function getConfiguredUrl(name) {
  const value = process.env[name]?.trim();
  return value && isValidUrl(value) ? value : null;
}

function readRoleRegistry() {
  if (!fs.existsSync(ROLE_FILE_PATH)) {
    return { notificationRoles: {} };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(ROLE_FILE_PATH, "utf8"));
    return {
      ...parsed,
      notificationRoles:
        parsed && typeof parsed.notificationRoles === "object"
          ? parsed.notificationRoles
          : {},
    };
  } catch (error) {
    throw new Error(`emojis.json không hợp lệ: ${error.message}`);
  }
}

function writeRoleRegistry(roleIds) {
  const current = readRoleRegistry();
  const next = {
    ...current,
    notificationRoles: roleIds,
  };
  const temporaryPath = `${ROLE_FILE_PATH}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  fs.renameSync(temporaryPath, ROLE_FILE_PATH);
}

function createSetupEmbed() {
  return new EmbedBuilder()
    .setColor(0x4f8a5b)
    .setTitle("Cấu hình thông báo")
    .setDescription(
      "Chọn các nút bên dưới để quản lý thông báo. Các lựa chọn của bạn sẽ được lưu tự động.",
    )
    .addFields(
      ROLE_DEFINITIONS.map((definition) => ({
        name: definition.label,
        value: definition.description,
        inline: true,
      })),
      {
        name: "Thời gian làm mới",
        value: "Chọn khoảng thời gian nhận lại thông báo trong phần tùy chỉnh.",
        inline: false,
      },
    )
    .setFooter({ text: "Chỉ quản trị viên mới có thể chạy /setup." });
}

function createSetupComponents() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(CUSTOM_IDS.customize)
        .setLabel("Tùy chỉnh thông báo")
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(CUSTOM_IDS.disable)
        .setLabel("Tắt tất cả thông báo")
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}

function createSupportComponents() {
  const donateUrl = getConfiguredUrl("DONATE_URL");
  const inviteUrl = getConfiguredUrl("INVITE_URL");
  const row = new ActionRowBuilder();

  if (donateUrl) {
    row.addComponents(
      new ButtonBuilder()
        .setLabel("Donate")
        .setStyle(ButtonStyle.Link)
        .setURL(donateUrl),
    );
  } else {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(CUSTOM_IDS.missingDonate)
        .setLabel("Donate")
        .setStyle(ButtonStyle.Secondary),
    );
  }

  if (inviteUrl) {
    row.addComponents(
      new ButtonBuilder()
        .setLabel("Mời bạn bè")
        .setStyle(ButtonStyle.Link)
        .setURL(inviteUrl),
    );
  } else {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(CUSTOM_IDS.missingInvite)
        .setLabel("Mời bạn bè")
        .setStyle(ButtonStyle.Secondary),
    );
  }

  return [row];
}

function createLimitEmbed(remaining = 0) {
  return new EmbedBuilder()
    .setColor(0xd9534f)
    .setTitle("Bạn đã hết lượt sử dụng tháng này")
    .setDescription(
      `Bạn đã dùng hết ${MONTHLY_LIMIT} lượt tùy chỉnh trong tháng. Hãy Donate hoặc mời bạn bè để tiếp tục sử dụng.`,
    )
    .addFields({
      name: "Lượt còn lại",
      value: String(Math.max(0, remaining)),
      inline: true,
    });
}

function getMonthKey() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(
    2,
    "0",
  )}`;
}

function getRoleIds(roleMap) {
  return ROLE_DEFINITIONS.map((definition) => roleMap[definition.key]).filter(
    Boolean,
  );
}

function getSelectedRoleKeys(member, roleMap) {
  return ROLE_DEFINITIONS.filter((definition) =>
    member.roles.cache.has(roleMap[definition.key]),
  ).map((definition) => definition.key);
}

function getRoleMapFromRegistry() {
  const registry = readRoleRegistry();
  const roleMap = registry.notificationRoles || {};
  const missing = ROLE_DEFINITIONS.filter(
    (definition) => !roleMap[definition.key],
  ).map((definition) => definition.key);

  if (missing.length > 0) {
    throw new Error(
      `Chưa có ID role nhận thông báo (${missing.join(
        ", ",
      )}). Hãy chạy /setup trước.`,
    );
  }

  return roleMap;
}

function createPreferenceEmbed(member, roleMap, preference, notice) {
  const selected = getSelectedRoleKeys(member, roleMap);
  const selectedLabels = ROLE_DEFINITIONS.filter((definition) =>
    selected.includes(definition.key),
  ).map((definition) => definition.label);

  return new EmbedBuilder()
    .setColor(0x4f8a5b)
    .setTitle("Tùy chỉnh thông báo")
    .setDescription(
      notice ||
        "Chọn role nhận thông báo và thời gian làm mới. Mỗi lựa chọn được lưu ngay khi bạn chọn.",
    )
    .addFields(
      {
        name: "Role đang bật",
        value: selectedLabels.length ? selectedLabels.join(", ") : "Không có",
        inline: true,
      },
      {
        name: "Thời gian làm mới",
        value: `${preference.refreshMinutes} phút`,
        inline: true,
      },
    )
    .setFooter({ text: `Lượt tùy chỉnh tháng này được áp dụng theo tài khoản.` });
}

function createPreferenceComponents(member, roleMap, preference) {
  const selected = new Set(getSelectedRoleKeys(member, roleMap));
  const rolesMenu = new StringSelectMenuBuilder()
    .setCustomId(CUSTOM_IDS.roles)
    .setPlaceholder("Chọn role nhận thông báo")
    .setMinValues(0)
    .setMaxValues(ROLE_DEFINITIONS.length)
    .addOptions(
      ROLE_DEFINITIONS.map((definition) => ({
        label: definition.label,
        value: definition.key,
        description: definition.description,
        default: selected.has(definition.key),
      })),
    );

  const refreshMenu = new StringSelectMenuBuilder()
    .setCustomId(CUSTOM_IDS.refreshTime)
    .setPlaceholder("Chọn thời gian làm mới")
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(
      REFRESH_OPTIONS.map((option) => ({
        ...option,
        default: Number(option.value) === preference.refreshMinutes,
      })),
    );

  return [
    new ActionRowBuilder().addComponents(rolesMenu),
    new ActionRowBuilder().addComponents(refreshMenu),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(CUSTOM_IDS.refreshUi)
        .setLabel("Refresh")
        .setStyle(ButtonStyle.Secondary),
    ),
  ];
}

function getBotPermissionCheck(interaction, botMember) {
  const permissions = interaction.channel?.permissionsFor(botMember);
  const required = [
    ["View Channels", PermissionFlagsBits.ViewChannel],
    ["Send Messages", PermissionFlagsBits.SendMessages],
    ["Embed Links", PermissionFlagsBits.EmbedLinks],
    ["Use Application Commands", PermissionFlagsBits.UseApplicationCommands],
    ["Manage Roles", PermissionFlagsBits.ManageRoles],
    ["Read Message History", PermissionFlagsBits.ReadMessageHistory],
  ];

  return {
    missing: required
      .filter(([, permission]) => !permissions?.has(permission))
      .map(([name]) => name),
  };
}

function createNotificationController({ client, db, log, targetChannelId }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS notification_usage (
      user_id TEXT NOT NULL,
      month_key TEXT NOT NULL,
      uses INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, month_key)
    );

    CREATE TABLE IF NOT EXISTS notification_preferences (
      user_id TEXT PRIMARY KEY,
      seed_enabled INTEGER NOT NULL DEFAULT 0,
      weather_enabled INTEGER NOT NULL DEFAULT 0,
      tools_enabled INTEGER NOT NULL DEFAULT 0,
      refresh_minutes INTEGER NOT NULL DEFAULT ${DEFAULT_REFRESH_MINUTES},
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const statements = {
    getUsage: db.prepare(`
      SELECT uses
      FROM notification_usage
      WHERE user_id = ? AND month_key = ?
    `),
    incrementUsage: db.prepare(`
      INSERT INTO notification_usage (user_id, month_key, uses)
      VALUES (?, ?, 1)
      ON CONFLICT(user_id, month_key) DO UPDATE SET uses = uses + 1
    `),
    getPreference: db.prepare(`
      SELECT seed_enabled, weather_enabled, tools_enabled, refresh_minutes
      FROM notification_preferences
      WHERE user_id = ?
    `),
    savePreference: db.prepare(`
      INSERT INTO notification_preferences (
        user_id, seed_enabled, weather_enabled, tools_enabled, refresh_minutes
      )
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        seed_enabled = excluded.seed_enabled,
        weather_enabled = excluded.weather_enabled,
        tools_enabled = excluded.tools_enabled,
        refresh_minutes = excluded.refresh_minutes,
        updated_at = CURRENT_TIMESTAMP
    `),
  };

  let targetGuildId = process.env.TARGET_GUILD_ID?.trim() ||
    process.env.SETUP_GUILD_ID?.trim() ||
    null;

  function savePreferences(userId, selectedKeys, refreshMinutes) {
    statements.savePreference.run(
      userId,
      selectedKeys.includes("seed") ? 1 : 0,
      selectedKeys.includes("weather") ? 1 : 0,
      selectedKeys.includes("tools") ? 1 : 0,
      refreshMinutes,
    );
  }

  function getPreference(member, roleMap) {
    const stored = statements.getPreference.get(member.id);
    const selectedKeys = getSelectedRoleKeys(member, roleMap);
    const refreshMinutes = stored?.refresh_minutes || DEFAULT_REFRESH_MINUTES;

    if (!stored) {
      savePreferences(member.id, selectedKeys, refreshMinutes);
    }

    return { selectedKeys, refreshMinutes };
  }

  function getUsageStatus(member) {
    const isExempt = [...EXEMPT_ROLE_IDS].some((roleId) =>
      member.roles.cache.has(roleId),
    );
    if (isExempt) {
      return { exempt: true, remaining: null, uses: 0 };
    }

    const uses = statements.getUsage.get(member.id, getMonthKey())?.uses || 0;
    return {
      exempt: false,
      remaining: Math.max(0, MONTHLY_LIMIT - uses),
      uses,
    };
  }

  function getTargetGuildFromChannel(channel) {
    return channel?.guild || null;
  }

  async function resolveTargetGuild() {
    if (targetGuildId) {
      return client.guilds.fetch(targetGuildId);
    }

    const channel = await client.channels.fetch(targetChannelId);
    const guild = getTargetGuildFromChannel(channel);
    if (!guild) {
      throw new Error(
        `Không thể xác định server mục tiêu từ TARGET_CHANNEL_1 (${targetChannelId}).`,
      );
    }
    targetGuildId = guild.id;
    return guild;
  }

  async function registerSetupCommand() {
    let guild;
    try {
      guild = await resolveTargetGuild();
    } catch (error) {
      if (isMissingAccessError(error)) {
        throw new Error(
          "Bot không truy cập được server mục tiêu. Hãy đảm bảo bot đã ở server chứa TARGET_CHANNEL_1 và được mời với OAuth2 scopes: bot và applications.commands.",
        );
      }
      throw error;
    }
    let commands;
    try {
      commands = await guild.commands.fetch();
    } catch (error) {
      if (isMissingAccessError(error)) {
        throw new Error(
          "Discord từ chối quyền đăng ký slash command (Missing Access). Hãy mời lại bot với OAuth2 scopes: bot và applications.commands.",
        );
      }
      throw error;
    }
    const existing = commands.find((command) => command.name === "setup");
    if (existing) {
      await existing.edit(setupCommand.toJSON());
    } else {
      await guild.commands.create(setupCommand.toJSON());
    }
    log("READY", `Đã đăng ký slash command /setup tại server ${guild.id}`);
  }

  async function fetchMember(interaction) {
    return interaction.guild.members.fetch(interaction.user.id);
  }

  async function syncNotificationRoles(guild) {
    await guild.roles.fetch();
    const botMember = await guild.members.fetch(client.user.id);
    const roleIds = {};

    for (const definition of ROLE_DEFINITIONS) {
      const existingId = readRoleRegistry().notificationRoles?.[definition.key];
      let role = existingId ? guild.roles.cache.get(existingId) : null;

      if (!role || role.managed || role.name !== definition.name) {
        role = guild.roles.cache.find(
          (candidate) =>
            !candidate.managed && candidate.name === definition.name,
        );
      }

      if (!role) {
        role = await guild.roles.create({
          name: definition.name,
          mentionable: false,
          reason: "Đồng bộ role thông báo từ /setup",
        });
        log("SETUP", `Đã tạo role ${definition.name} (${role.id})`);
      }

      if (role.managed || role.position >= botMember.roles.highest.position) {
        throw new Error(
          `Role "${role.name}" phải nằm thấp hơn role cao nhất của bot. Hãy kéo role bot lên trên các role thông báo rồi chạy lại /setup.`,
        );
      }

      roleIds[definition.key] = role.id;
    }

    writeRoleRegistry(roleIds);
    return roleIds;
  }

  async function handleSetup(interaction) {
    if (!interaction.inGuild()) {
      await interaction.reply({
        content: "Lệnh này chỉ dùng được trong server.",
        ephemeral: true,
      });
      return;
    }

    if (
      !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
    ) {
      await interaction.reply({
        content: "Chỉ thành viên có quyền Administrator mới được dùng /setup.",
        ephemeral: true,
      });
      return;
    }

    if (targetGuildId && interaction.guildId !== targetGuildId) {
      await interaction.reply({
        content: "Lệnh /setup chỉ được dùng trong server mục tiêu.",
        ephemeral: true,
      });
      return;
    }

    const botMember = await interaction.guild.members.fetch(client.user.id);
    const permissionCheck = getBotPermissionCheck(interaction, botMember);
    if (permissionCheck.missing.length > 0) {
      await interaction.reply({
        content: `Bot đang thiếu quyền: ${permissionCheck.missing.join(
          ", ",
        )}. Hãy cấp đủ quyền rồi chạy lại /setup.`,
        ephemeral: true,
      });
      return;
    }

    try {
      await syncNotificationRoles(interaction.guild);
      await interaction.reply({
        embeds: [createSetupEmbed()],
        components: createSetupComponents(),
      });
    } catch (error) {
      log("ERROR", `SETUP: ${error.message}`);
      await interaction.reply({
        content: `Không thể đồng bộ role thông báo: ${error.message}`,
        ephemeral: true,
      });
    }
  }

  async function handleCustomize(interaction) {
    const member = await fetchMember(interaction);
    const usage = getUsageStatus(member);
    if (!usage.exempt && usage.remaining <= 0) {
      await interaction.reply({
        embeds: [createLimitEmbed(usage.remaining)],
        components: createSupportComponents(),
        ephemeral: true,
      });
      return;
    }

    if (!usage.exempt) {
      statements.incrementUsage.run(member.id, getMonthKey());
    }

    const roleMap = getRoleMapFromRegistry();
    const preference = getPreference(member, roleMap);
    await interaction.reply({
      embeds: [createPreferenceEmbed(member, roleMap, preference)],
      components: createPreferenceComponents(member, roleMap, preference),
      ephemeral: true,
    });
  }

  async function applySelectedRoles(member, roleMap, selectedKeys) {
    const selectedIds = new Set(
      selectedKeys.map((key) => roleMap[key]).filter(Boolean),
    );
    const allRoleIds = getRoleIds(roleMap);
    const removeIds = allRoleIds.filter(
      (roleId) => member.roles.cache.has(roleId) && !selectedIds.has(roleId),
    );
    const addIds = [...selectedIds].filter(
      (roleId) => !member.roles.cache.has(roleId),
    );

    if (removeIds.length > 0) await member.roles.remove(removeIds);
    if (addIds.length > 0) await member.roles.add(addIds);
  }

  async function updatePreferenceView(interaction, notice) {
    const member = await fetchMember(interaction);
    const roleMap = getRoleMapFromRegistry();
    const preference = getPreference(member, roleMap);
    await interaction.update({
      embeds: [createPreferenceEmbed(member, roleMap, preference, notice)],
      components: createPreferenceComponents(member, roleMap, preference),
    });
  }

  async function handleRoleSelection(interaction) {
    const member = await fetchMember(interaction);
    const roleMap = getRoleMapFromRegistry();
    const preference = getPreference(member, roleMap);
    await applySelectedRoles(member, roleMap, interaction.values);
    savePreferences(member.id, interaction.values, preference.refreshMinutes);
    await updatePreferenceView(interaction, "Đã lưu role nhận thông báo của bạn.");
  }

  async function handleRefreshSelection(interaction) {
    const member = await fetchMember(interaction);
    const roleMap = getRoleMapFromRegistry();
    const selectedKeys = getSelectedRoleKeys(member, roleMap);
    const refreshMinutes = Number(interaction.values[0]);
    const validRefresh = REFRESH_OPTIONS.some(
      (option) => Number(option.value) === refreshMinutes,
    );

    if (!validRefresh) {
      await interaction.reply({
        content: "Thời gian làm mới không hợp lệ.",
        ephemeral: true,
      });
      return;
    }

    savePreferences(member.id, selectedKeys, refreshMinutes);
    await updatePreferenceView(
      interaction,
      `Đã lưu thời gian làm mới: ${refreshMinutes} phút.`,
    );
  }

  async function handleDisable(interaction) {
    const member = await fetchMember(interaction);
    const roleMap = getRoleMapFromRegistry();
    const preference = getPreference(member, roleMap);
    await applySelectedRoles(member, roleMap, []);
    savePreferences(member.id, [], preference.refreshMinutes);
    await interaction.reply({
      content:
        "Đã tắt toàn bộ thông báo. Các role khác của bạn vẫn được giữ nguyên.",
      ephemeral: true,
    });
  }

  async function handleMissingSupportButton(interaction) {
    const setting =
      interaction.customId === CUSTOM_IDS.missingDonate
        ? "DONATE_URL"
        : "INVITE_URL";
    await interaction.reply({
      content: `Quản trị viên chưa cấu hình ${setting}. Hãy thêm biến môi trường này rồi khởi động lại bot.`,
      ephemeral: true,
    });
  }

  async function handleInteraction(interaction) {
    if (interaction.isChatInputCommand() && interaction.commandName === "setup") {
      await handleSetup(interaction);
      return;
    }

    if (!interaction.isButton() && !interaction.isStringSelectMenu()) return;

    if (!interaction.inGuild()) {
      await interaction.reply({
        content: "Tương tác này chỉ dùng được trong server.",
        ephemeral: true,
      });
      return;
    }

    if (interaction.customId === CUSTOM_IDS.customize) {
      await handleCustomize(interaction);
    } else if (interaction.customId === CUSTOM_IDS.disable) {
      await handleDisable(interaction);
    } else if (interaction.customId === CUSTOM_IDS.refreshUi) {
      await updatePreferenceView(interaction);
    } else if (interaction.customId === CUSTOM_IDS.roles) {
      await handleRoleSelection(interaction);
    } else if (interaction.customId === CUSTOM_IDS.refreshTime) {
      await handleRefreshSelection(interaction);
    } else if (
      interaction.customId === CUSTOM_IDS.missingDonate ||
      interaction.customId === CUSTOM_IDS.missingInvite
    ) {
      await handleMissingSupportButton(interaction);
    }
  }

  if (process.env.MONGODB_URI?.trim()) {
    log(
      "CONFIG",
      "MONGODB_URI đã có mặt; notification state hiện vẫn dùng SQLite của project để đồng bộ với forwarder.",
    );
  } else {
    log(
      "CONFIG",
      "MONGODB_URI chưa được cấu hình; notification state dùng SQLite persistent.",
    );
  }

  if (EXEMPT_ROLE_IDS.size === 0) {
    log(
      "CONFIG",
      "Chưa cấu hình NOTIFICATION_EXEMPT_ROLE_ID(S); mọi tài khoản dùng quota mặc định.",
    );
  }

  return {
    registerSetupCommand,
    handleInteraction,
  };
}

module.exports = {
  createNotificationController,
};