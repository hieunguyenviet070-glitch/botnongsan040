# Discord Message Forwarder

Bot này theo dõi 4 kênh nguồn và chuyển tiếp tin nhắn do bot khác gửi sang 4 kênh đích tương ứng.

## Chức năng

- Bỏ qua toàn bộ tin nhắn do thành viên gửi.
- Bỏ qua tin nhắn do chính bot này gửi để tránh vòng lặp.
- Giữ nội dung, embed, thumbnail, image, footer, timestamp và attachment khi Discord API cho phép.
- Đồng bộ tin nhắn đích khi tin nhắn nguồn được chỉnh sửa.
- Xóa tin nhắn đích khi tin nhắn nguồn bị xóa.
- Lưu mapping bằng SQLite để dữ liệu không mất sau khi khởi động lại.
- Hỗ trợ message partial bằng cách fetch lại message từ Discord trước khi đồng bộ.
- Tự đọc Role mention từ nội dung, Embed title/description/fields và footer/author text.
- Tìm Role cùng tên chính xác ở server đích, lưu mapping Role đã chọn và tự tag Role đích.
- Nếu có nhiều Role cùng tên, ưu tiên mapping đã lưu; lần đầu chọn Role có vị trí cao hơn.
- Tự thu hồi các Role mention do bot thêm sau 5 phút mà không xóa nội dung gốc.
- Ghi log với các nhãn `[FORWARD]`, `[EDIT]`, `[DELETE]`, `[SKIP]`, `[ERROR]`.

## Cài đặt trên Replit

### 1. Tạo bot Discord

1. Mở [Discord Developer Portal](https://discord.com/developers/applications).
2. Chọn **New Application** hoặc chọn application hiện có.
3. Vào **Bot** → **Reset Token** → sao chép token.
4. Trong **Bot** → **Privileged Gateway Intents**, bật:
   - **Message Content Intent**
5. Vào **OAuth2** → **URL Generator**:
   - Chọn scopes `bot` và `applications.commands` (scope thứ hai bắt buộc để đăng ký `/setup`).
   - Chọn các quyền:
     - View Channel
     - Read Message History
     - Send Messages
     - Embed Links
     - Attach Files
     - Manage Messages
6. Mở URL được tạo để mời bot vào server có 8 kênh cần dùng.

### 2. Lấy Channel ID

1. Trong Discord, mở **User Settings** → **Advanced** → bật **Developer Mode**.
2. Nhấp chuột phải vào từng kênh → **Copy Channel ID**.
3. Điền 4 cặp source/target vào biến môi trường.

### 3. Tạo biến môi trường

Sao chép `.env.example` thành `.env` nếu chạy cục bộ. Trên Replit, nên tạo biến trong **Secrets**:

```text
DISCORD_TOKEN
SOURCE_CHANNEL_1
TARGET_CHANNEL_1
SOURCE_CHANNEL_2
TARGET_CHANNEL_2
SOURCE_CHANNEL_3
TARGET_CHANNEL_3
SOURCE_CHANNEL_4
TARGET_CHANNEL_4
```

Không đưa token thật vào mã nguồn hoặc commit `.env`.

### 4. Chạy bot

Trong Shell của Replit:

```bash
npm start
```

Khi chạy thành công, log sẽ hiển thị `[READY]` và 4 channel pair. File `discord-forwarder.sqlite` sẽ được tạo tự động.

## Cấu hình role thông báo bằng `/setup`

Sau khi bot đã được mời vào server mục tiêu với các quyền `View Channels`,
`Send Messages`, `Embed Links`, `Use Application Commands`, `Manage Roles` và
`Read Message History`, quản trị viên chạy `/setup`.

Bot sẽ tạo hoặc đồng bộ role riêng cho từng loại hạt giống, thời tiết và nông cụ,
ghi ID vào `emojis.json`, rồi gửi embed cấu hình. Role cao nhất của bot phải nằm
trên các role thông báo này. Người dùng có thể chọn nhiều loại hạt giống, nhiều
hiện tượng thời tiết, nhiều nông cụ, chọn thời gian làm mới (15 phút, 30 phút,
60 phút hoặc 2 giờ), hoặc tắt toàn bộ thông báo; thao tác tắt chỉ gỡ các role
thông báo và giữ nguyên các role khác.

Mỗi tài khoản có mặc định 5 lượt mở phần tùy chỉnh mỗi tháng. Có thể đổi bằng
`MONTHLY_NOTIFICATION_LIMIT` và miễn giới hạn cho role bằng
`NOTIFICATION_EXEMPT_ROLE_IDS`. Đặt `DONATE_URL` và `INVITE_URL` để các nút hỗ trợ
mở đúng liên kết của server.

## Tự động map và tag Role

Không cần nhập Role ID. Khi tin nhắn bot nguồn có Role mention dạng `<@&ROLE_ID>`, bot sẽ:

1. Đọc Role nguồn từ server chứa kênh nguồn và lấy tên Role.
2. Tìm Role có cùng tên chính xác trong server chứa kênh đích.
3. Lưu mapping Role nguồn → Role đích trong SQLite để ưu tiên lần sau.
4. Thêm Role mention đích vào tin nhắn chuyển tiếp.
5. Sau 5 phút, gỡ mention tự động nhưng giữ nguyên nội dung, Embed và file.

Role trong Embed title, description, fields, footer và author cũng được phát hiện. Nếu không tìm được Role cùng tên, bot không tag. Nếu Role đích không bật **Allow anyone to @mention this role**, bot cần quyền **Mention Everyone**; nếu không có quyền này, Role đó sẽ bị bỏ qua.

Khi tin nhắn nguồn được edit, bot đọc lại toàn bộ Role mention, cập nhật tin nhắn đích hiện có và đặt lại timer 5 phút cho các Role mới. Khi tin nhắn nguồn bị xóa, timer cũng được hủy.

## Cấu hình Run trên Replit

Nếu muốn bot tự chạy khi bấm Run, đặt lệnh Run là:

```bash
npm start
```

Để bot hoạt động liên tục, giữ Replit Deployment/Reserved VM phù hợp với nhu cầu của bạn. SQLite cần nằm trong vùng lưu trữ persistent của project.

## Kiểm tra nhanh

```bash
npm run bot:check
```

Lệnh này kiểm tra cú pháp JavaScript mà không đăng nhập Discord.

## Lưu ý an toàn

- Không dùng token bot trong tin nhắn, mã nguồn hoặc ảnh chụp màn hình.
- Bot chỉ forward message có `message.author.bot === true`.
- Cấu hình không cho phép một channel vừa là nguồn vừa là đích, giúp ngăn vòng lặp cấu hình.
- Discord.js tự quản lý hàng đợi và rate limit của REST API; lỗi vẫn được ghi log thay vì làm crash bot.