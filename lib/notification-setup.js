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

const NOTIFICATION_GROUPS = [
  {
    key: "seed",
    label: "Hạt giống",
    description: "Chọn từng loại hạt giống muốn nhận thông báo.",
    definitions: [
      {
        key: "seed:saguaro",
        name: "Xương Rồng Saguaro",
        label: "Xương Rồng Saguaro",
        channelId: "1540546022760120503",
        emoji: { id: "1531990343657062520", name: "Xuong_rong", animated: true },
      },
      {
        key: "seed:golden-thorn",
        name: "Xương Rồng Gai Vàng",
        label: "Xương Rồng Gai Vàng",
        channelId: "1540541735363543242",
        emoji: { id: "1540104918537343136", name: "gaivang" },
      },
      {
        key: "seed:pear-thorn",
        name: "Xương Rồng Lê Gai",
        label: "Xương Rồng Lê Gai",
        channelId: "1540541739025039432",
        emoji: { id: "1540104862946041937", name: "legai" },
      },
      {
        key: "seed:cholla",
        name: "Xương Rồng Cholla",
        label: "Xương Rồng Cholla",
        channelId: "1540541742695059586",
        emoji: { id: "1540105182791082006", name: "Cholla", animated: true },
      },
      {
        key: "seed:apple",
        name: "Táo",
        label: "Táo",
        channelId: "1523935570290802761",
        emoji: { id: "1531990494878498877", name: "tao", animated: true },
      },
      {
        key: "seed:grape",
        name: "Nho",
        label: "Nho",
        channelId: "1523935571427332098",
        emoji: { id: "1531990650134859948", name: "nho", animated: true },
      },
      {
        key: "seed:pumpkin",
        name: "Bí Ngô",
        label: "Bí Ngô",
        channelId: "1523935573356843138",
        emoji: { id: "1531990996957659166", name: "bi_ngo", animated: true },
      },
      {
        key: "seed:watermelon",
        name: "Dưa Hấu",
        label: "Dưa Hấu",
        channelId: "1523935574916993036",
        emoji: { id: "1531990424791679018", name: "duahau", animated: true },
      },
      {
        key: "seed:coconut",
        name: "Dừa",
        label: "Dừa",
        channelId: "1523935589232283759",
        emoji: { id: "1531990962962956399", name: "dua", animated: true },
      },
      {
        key: "seed:mango",
        name: "Xoài",
        label: "Xoài",
        channelId: "1523935580772368465",
        emoji: { id: "1531990383695757444", name: "xoai", animated: true },
      },
      {
        key: "seed:bean",
        name: "Đậu",
        label: "Đậu",
        channelId: "1523935590981304480",
        emoji: { id: "1531990918952124556", name: "dau", animated: true },
      },
      {
        key: "seed:starfruit",
        name: "Khế",
        label: "Khế",
        channelId: "1523935585536835625",
        emoji: {
          id: "1532090006703964270",
          name: "khecowaezgifcomresize",
          animated: true,
        },
      },
      {
        key: "seed:sugar-apple",
        name: "Táo Đường",
        label: "Táo Đường",
        channelId: "1523935592923004968",
        emoji: { id: "1532046281914974329", name: "tao_duong", animated: true },
      },
      {
        key: "seed:papaya",
        name: "Đu Đủ",
        label: "Đu Đủ",
        channelId: "1523935578419363944",
        emoji: { id: "1532049208067231956", name: "du_du", animated: true },
      },
      {
        key: "seed:cherimoya",
        name: "Mãng Cầu",
        label: "Mãng Cầu",
        channelId: "1523935587499769876",
        emoji: { id: "1532048895943643446", name: "mang_cau", animated: true },
      },
      {
        key: "seed:cherry",
        name: "Anh Đào",
        label: "Anh Đào",
        channelId: "1523935576917545081",
        emoji: { id: "1532053796639867011", name: "anh_dao", animated: true },
      },
      {
        key: "seed:hydrangea",
        name: "Cẩm Tú Cầu",
        label: "Cẩm Tú Cầu",
        channelId: "1523935584077217824",
        emoji: { id: "1532094525860745427", name: "tucau", animated: true },
      },
      {
        key: "seed:lily",
        name: "Hoa Loa Kèn",
        label: "Hoa Loa Kèn",
        channelId: "1523935582429118495",
        emoji: { id: "1531990740169658491", name: "loa_ken", animated: true },
      },
      {
        key: "seed:rose",
        name: "Hoa Hồng",
        label: "Hoa Hồng",
        channelId: "1523935593992552482",
        emoji: { id: "1531990782490181692", name: "hoa_hong", animated: true },
      },
    ],
  },
  {
    key: "weather",
    label: "Thời tiết",
    description: "Chọn từng hiện tượng thời tiết muốn nhận thông báo.",
    definitions: [
      {
        key: "weather:day",
        name: "Trời Sáng",
        label: "Trời Sáng",
        channelId: "1523935596039639090",
        emoji: { id: "1523956231805599764", name: "emoji_113" },
      },
      {
        key: "weather:night",
        name: "Trời Tối",
        label: "Trời Tối",
        channelId: "1523957712222818414",
        emoji: { id: "1523956027026968586", name: "emoji_112" },
      },
      {
        key: "weather:moon",
        name: "Ánh Trăng",
        label: "Ánh Trăng",
        channelId: "1523935597557973012",
        emoji: { id: "1532068594110824468", name: "anh_trang" },
      },
      {
        key: "weather:rain",
        name: "Mưa",
        label: "Mưa",
        channelId: "1523935599231242300",
        emoji: { id: "1532068423540932729", name: "mua_rao" },
      },
      {
        key: "weather:storm",
        name: "Bão",
        label: "Bão",
        channelId: "1523935601194176633",
        emoji: { id: "1532068454637502566", name: "mua_bao" },
      },
      {
        key: "weather:aurora",
        name: "Cực Quang",
        label: "Cực Quang",
        channelId: "1523935602913837197",
        emoji: { id: "1532068555858903131", name: "cuc_quang" },
      },
      {
        key: "weather:wind",
        name: "Gió",
        label: "Gió",
        channelId: "1523935605577220176",
        emoji: { id: "1532068495179780126", name: "gio" },
      },
      {
        key: "weather:fog",
        name: "Sương Mù",
        label: "Sương Mù",
        channelId: "1523935607326249010",
        emoji: { id: "1532068394571141361", name: "suong_mu" },
      },
      {
        key: "weather:sand-wind",
        name: "Gió Cát",
        label: "Gió Cát",
        channelId: "1523935609054298185",
        emoji: { id: "1532068527509471384", name: "gio_cat" },
      },
      {
        key: "weather:morning-fog",
        name: "Sương Sớm",
        label: "Sương Sớm",
        channelId: "1523935610803458068",
        emoji: { id: "1532068359926055133", name: "suong_som" },
      },
      {
        key: "weather:heat",
        name: "Nắng Nóng",
        label: "Nắng Nóng",
        channelId: "1523935612120338526",
        emoji: { id: "1532104291500949525", name: "Nang_nong" },
      },
    ],
  },
  {
    key: "tools",
    label: "Nông cụ",
    description: "Chọn từng loại nông cụ muốn nhận thông báo.",
    definitions: [
      {
        key: "tools:regular-watering-can",
        name: "Vòi Tưới Thường",
        label: "Vòi Tưới Thường",
        channelId: "1523935617375932570",
        emoji: { id: "1532041549721108630", name: "voi_xanh", animated: true },
      },
      {
        key: "tools:advanced-watering-can",
        name: "Vòi Tưới Cao Cấp",
        label: "Vòi Tưới Cao Cấp",
        channelId: "1523935619070427306",
        emoji: { id: "1531990612734251090", name: "voi_xanh", animated: true },
      },
      {
        key: "tools:super-watering-can",
        name: "Vòi Tưới Siêu Cao Cấp",
        label: "Vòi Tưới Siêu Cao Cấp",
        channelId: "1523935620454420602",
        emoji: { id: "1531990577728720996", name: "voi_do" },
      },
    ],
  },
];

const ROLE_DEFINITIONS = NOTIFICATION_GROUPS.flatMap(
  (group) => group.definitions,
);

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
    notificationRoles: {
      ...current.notificationRoles,
      ...roleIds,
    },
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
      "Bot sẽ tự tạo role cho từng loại hạt giống và thời tiết. Người dùng chọn các role muốn nhận trong phần tùy chỉnh.",
    )
    .addFields(
      NOTIFICATION_GROUPS.map((group) => ({
        name: `${group.label} (${group.definitions.length} loại)`,
        value: group.description,
        inline: true,
      })),
      {
        name: "Thời gian làm mới",
        value: REFRESH_OPTIONS.map((option) => option.label).join(" • "),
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

function getGroupDefinitions(groupKey) {
  return (
    NOTIFICATION_GROUPS.find((group) => group.key === groupKey)?.definitions ||
    []
  );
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
  const roleMenus = NOTIFICATION_GROUPS.map((group) => {
    const rolesMenu = new StringSelectMenuBuilder()
      .setCustomId(`${CUSTOM_IDS.roles}:${group.key}`)
      .setPlaceholder(`Chọn ${group.label.toLocaleLowerCase()}`)
      .setMinValues(0)
      .setMaxValues(group.definitions.length)
      .addOptions(
        group.definitions.map((definition) => ({
          label: definition.label,
          value: definition.key,
          description: definition.channelId
            ? `Kênh: ${definition.channelId}`
            : `Nhận thông báo ${definition.label}`,
          emoji: definition.emoji,
          default: selected.has(definition.key),
        })),
      );

    return new ActionRowBuilder().addComponents(rolesMenu);
  });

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
    ...roleMenus,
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
      selected_roles_json TEXT NOT NULL DEFAULT '[]',
      refresh_minutes INTEGER NOT NULL DEFAULT ${DEFAULT_REFRESH_MINUTES},
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const preferenceColumns = new Set(
    db
      .prepare("PRAGMA table_info(notification_preferences)")
      .all()
      .map((column) => column.name),
  );

  if (!preferenceColumns.has("selected_roles_json")) {
    db.exec(
      "ALTER TABLE notification_preferences ADD COLUMN selected_roles_json TEXT NOT NULL DEFAULT '[]'",
    );
  }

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
      SELECT
        seed_enabled,
        weather_enabled,
        tools_enabled,
        selected_roles_json,
        refresh_minutes
      FROM notification_preferences
      WHERE user_id = ?
    `),
    savePreference: db.prepare(`
      INSERT INTO notification_preferences (
        user_id,
        seed_enabled,
        weather_enabled,
        tools_enabled,
        selected_roles_json,
        refresh_minutes
      )
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        seed_enabled = excluded.seed_enabled,
        weather_enabled = excluded.weather_enabled,
        tools_enabled = excluded.tools_enabled,
        selected_roles_json = excluded.selected_roles_json,
        refresh_minutes = excluded.refresh_minutes,
        updated_at = CURRENT_TIMESTAMP
    `),
  };

  let targetGuildId = process.env.TARGET_GUILD_ID?.trim() ||
    process.env.SETUP_GUILD_ID?.trim() ||
    null;

  function savePreferences(userId, selectedKeys, refreshMinutes) {
    const selected = new Set(selectedKeys);
    statements.savePreference.run(
      userId,
      [...selected].some(
        (key) => key === "seed" || key.startsWith("seed:"),
      )
        ? 1
        : 0,
      [...selected].some(
        (key) => key === "weather" || key.startsWith("weather:"),
      )
        ? 1
        : 0,
      [...selected].some((key) => key === "tools" || key.startsWith("tools:"))
        ? 1
        : 0,
      JSON.stringify([...selected]),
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
      await interaction.deferReply();
      await syncNotificationRoles(interaction.guild);
      await interaction.editReply({
        embeds: [createSetupEmbed()],
        components: createSetupComponents(),
      });
    } catch (error) {
      log("ERROR", `SETUP: ${error.message}`);
      const errorReply = {
        content: `Không thể đồng bộ role thông báo: ${error.message}`,
      };
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(errorReply).catch((replyError) => {
          log("ERROR", `SETUP reply: ${replyError.message}`);
        });
      } else {
        await interaction.reply({ ...errorReply, ephemeral: true });
      }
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

  async function applySelectedRoles(
    member,
    roleMap,
    selectedKeys,
    groupKey = null,
  ) {
    const definitions = groupKey
      ? getGroupDefinitions(groupKey)
      : ROLE_DEFINITIONS;
    const selectedIds = new Set(
      selectedKeys.map((key) => roleMap[key]).filter(Boolean),
    );
    const groupRoleIds = definitions
      .map((definition) => roleMap[definition.key])
      .filter(Boolean);
    const removeIds = groupRoleIds.filter(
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
    const groupKey = interaction.customId.slice(
      `${CUSTOM_IDS.roles}:`.length,
    );
    const groupDefinitions = getGroupDefinitions(groupKey);
    if (groupDefinitions.length === 0) {
      await interaction.reply({
        content: "Nhóm thông báo không hợp lệ. Hãy chạy lại /setup.",
        ephemeral: true,
      });
      return;
    }

    const groupKeys = new Set(
      groupDefinitions.map((definition) => definition.key),
    );
    const selectedKeys = [
      ...getSelectedRoleKeys(member, roleMap).filter(
        (key) => !groupKeys.has(key),
      ),
      ...interaction.values,
    ];
    await applySelectedRoles(member, roleMap, interaction.values, groupKey);
    savePreferences(member.id, selectedKeys, preference.refreshMinutes);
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
    } else if (interaction.customId.startsWith(`${CUSTOM_IDS.roles}:`)) {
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
  NOTIFICATION_GROUPS,
  REFRESH_OPTIONS,
};