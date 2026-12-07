# Báo Telegram cho chủ: gói mới và doanh thu ngày

`admin-worker` gửi tin Telegram cho chủ dự án:

- **Mỗi giao dịch mới** trong sổ doanh thu `revenue_ledger`: gói mua qua PayOS, gói mua và gia hạn qua Google Play (kể cả gia hạn báo qua RTDN), hoàn tiền và bồi hoàn. Tin ghi gói (Plus/Pro, số tháng), kênh, mã đơn PayOS, số tiền và giờ Việt Nam. Giao dịch Google Play ghi "ước tính" vì giá lấy từ bảng giá, Google chốt số thật trong báo cáo tháng. Giao dịch thử (tài khoản test Play) có nhãn riêng.
- **Báo cáo ngày** sau 08:00 giờ Việt Nam cho ngày hôm trước: thực thu (trừ hoàn tiền), so với hôm trước, số gói theo Plus/Pro, tách PayOS và Google Play, luỹ kế tháng. Giao dịch thử và dòng đã huỷ (`reversed`) không tính; dòng ngoại tệ chưa quy đổi VND được đếm riêng.

Tin **không** chứa id hay email người dùng, chỉ mã đơn PayOS để tra trong trang quản trị.

## Cách hoạt động

- Luồng thanh toán không đổi. Worker đọc sổ doanh thu qua hai RPC chỉ service role gọi được (migration `20261207110000_telegram_revenue_alerts`): `telegram_revenue_feed(p_after, p_limit)` trả các dòng sau con trỏ id, `telegram_daily_revenue(p_day)` trả tổng một ngày theo `Asia/Ho_Chi_Minh`.
- Worker kiểm tra mỗi 60 giây (`TELEGRAM_POLL_INTERVAL`). Con trỏ và ngày đã báo cáo lưu trong `/state/telegram.json` (volume `admin_worker_state`). Lần chạy đầu chỉ đặt con trỏ ở dòng mới nhất, không gửi lại giao dịch cũ. Gửi lỗi thì con trỏ dừng ở tin cuối đã gửi được và lần sau gửi tiếp, không bỏ sót, không lặp.
- Log worker không in token: lỗi gọi Telegram chỉ ghi "Telegram alerts unavailable".
- Thiếu `TELEGRAM_BOT_TOKEN` hoặc `TELEGRAM_OWNER_CHAT_ID` thì tính năng tắt.

## Tạo bot và bật trên VPS

1. Trong Telegram, mở **@BotFather**, gửi `/newbot`, đặt tên hiển thị (ví dụ `PicKet Doanh thu`) và username kết thúc bằng `bot`. BotFather trả về token dạng `123456789:AA…`. Giữ token như mật khẩu; lộ thì dùng `/revoke` trong BotFather để đổi.
2. Mở bot vừa tạo và bấm **Start** (bot chỉ nhắn được cho người đã bấm Start).
3. Lấy chat id: nhắn bất kỳ cho **@userinfobot**, nó trả `Id` của bạn (một số dương). Muốn gửi vào nhóm: thêm bot vào nhóm, nhắn một tin trong nhóm, rồi mở `https://api.telegram.org/bot<TOKEN>/getUpdates` trên máy của bạn và lấy `chat.id` (số âm).
4. SSH vào VPS, sửa `/opt/picket/deploy/.env.production` (quyền 600), thêm:
   ```
   TELEGRAM_BOT_TOKEN=<token từ BotFather>
   TELEGRAM_OWNER_CHAT_ID=<chat id>
   ```
5. Tạo lại `admin-worker` để nhận env. Lệnh này cần release đã có tính năng (compose live có hai biến trên); nếu chưa, chỉ cần deploy release mới, `release.sh` tự tạo lại worker với env mới.
   ```
   cd /opt/picket && sudo docker compose -p picket --env-file deploy/.env.production -f compose.production.yml --profile admin up -d admin-worker
   ```
   Trong vòng 1 phút, nếu đã quá 08:00 sẽ có ngay báo cáo của ngày hôm trước; đó là dấu hiệu bot đã chạy.

Tắt: xoá hai dòng trên (hoặc để trống) rồi chạy lại lệnh ở bước 5.
