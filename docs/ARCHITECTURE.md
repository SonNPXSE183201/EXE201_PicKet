# Kiến trúc Picket

<!-- project-status-link -->
> Đồng bộ tài liệu 07/12/2026: [Trạng thái hiện hành](PROJECT_STATUS.md). Trạng thái triển khai, phiên bản và các điều kiện nghiệm thu được quản lý tại tài liệu trạng thái chung.

Phát hành/nghiệm thu hiện hành: [PROJECT_STATUS.md](PROJECT_STATUS.md). Landing APK là site riêng (`apps/landing`) chạy trên Cloudflare Worker, APK và manifest lưu trong R2, không thay Next.js; Android kiểm tra manifest HTTPS và xác minh APK native trước khi mở xác nhận cài đặt hệ thống.

## Độ bền dữ liệu và ảnh trên Android

- Draft/picker/outbox/cache được cách ly theo owner; khi OS không giao ảnh sau process death, khôi phục draft đã lưu và nhắc chọn lại, không nhận ảnh không xác định owner.
- Calendar dùng cache preview mã hóa nhỏ riêng, chỉ đọc ảnh đầy đủ khi mở viewer; không giải mã toàn bộ cache ảnh để dựng lịch. Kiểm thử tải lạnh, cuộn và ảnh offline được đo riêng.
- Trước ghi ảnh/preview, dùng dung lượng **khả dụng** của data partition (không tính reserved blocks), chừa headroom; đây là preflight, lỗi ghi cạnh tranh vẫn phải bảo toàn ảnh/metadata cũ.
- Khóa attempt hóa đơn phía server dùng cùng advisory lock với mutation để client chỉ sửa sau xác nhận abandon hoặc hoàn tất transaction đã commit; mất phản hồi không cho phép tái sử dụng key cũ.

Bằng chứng và giới hạn: [nghiệm thu phần 1 ngày 22/10](migration/PART1_ACCEPTANCE_20261022.md). Đây không phải thay đổi stack/backend ngoài các migration/API đã được phê duyệt riêng.

## Trạng thái hiện tại

Giai đoạn nền móng đã tách giao diện mới khỏi dữ liệu bằng REST API:

```text
┌────────────────┐       ┌──────────────────┐
│ Next.js 16     │──────▶│                  │
└────────────────┘       │ Dart Frog API    │──────▶ Supabase Auth
                         │ /v1/finance/...  │──────▶ Postgres + RLS
┌────────────────┐       │                  │
│ Expo SDK 57    │──────▶│                  │
└────────────────┘       └──────────────────┘
         │
         └── ML Kit trên máy → Dart API → Gemini khi cần đọc lại
```

Expo là Android client duy nhất. Flutter và iOS không còn nằm trong phạm vi
repository; mọi nghiệp vụ mobile mới phải được triển khai trong `apps/mobile`.

## Ranh giới trách nhiệm

### Dart Frog API

- Nhận Supabase access token qua `Authorization: Bearer ...`.
- Xác minh token với Supabase Auth.
- Dùng publishable key cùng JWT người dùng khi gọi REST/RPC, vì vậy RLS vẫn là lớp bảo vệ dữ liệu cuối cùng.
- Client dùng publishable key. Dart giữ thông tin xác thực đặc quyền trên server cho các RPC nội bộ cần quyền quản trị.
- Snapshot và `expectedRevision` chỉ là contract tương thích tạm thời. API đích
  dùng CRUD theo entity, idempotency key và optimistic locking theo record;
  xung đột trả HTTP `409`.
- Hợp đồng máy đọc được nằm tại `apps/api/public/openapi.yaml`.

### Next.js và Expo

- Cùng dùng `@picket/api-client` và `@picket/domain`.
- Không truy cập trực tiếp bảng dữ liệu từ client; finance contract đi qua Dart API/RPC và được lưu trong 15 bảng domain.
- Supabase SDK phía client chỉ nên đảm nhiệm phiên đăng nhập; access token được gửi đến Dart API.

### OCR

Từ ngày 07/12/2026 (backend `ocr-gemini-202612071957-34ba744b` và migration `20261207125644_receipt_ai_scans` đã triển khai lên production; bản mobile mới chưa phát hành lên Google Play/landing, mới build QA APK `com.picket.mobile.bugqa` `1.6.0 (9000)`), Android chạy ML Kit và parser ngay trên thiết bị (không giới hạn, hoạt động offline). Khi tầng 1 thiếu trường hoặc cần kiểm tra và người dùng đã đồng ý một lần, client tự động gửi ảnh đã nén đến `POST /v1/ocr/receipt` bằng access token (không còn nút "OCR nâng cao" hay hàng đợi PaddleOCR). Dart giữ một lượt theo tháng lịch Việt Nam (Free 0, Plus 30, Pro 100 lượt/tháng) và gọi Gemini bằng khóa phía server. Chỉ kết quả hóa đơn mua hàng có tổng tiền hoặc dòng hàng mới được tính lượt; lỗi nhà cung cấp và ảnh ngoài loại chứng từ được hoàn lượt. Ảnh gửi đọc lại không được ghi vào Storage ở bước này. Các route cũ `/v1/ocr/jobs` và `/v1/ocr/jobs/{id}` trả HTTP `410` (`OCR_FALLBACK_RETIRED`) cho app bản cũ.

Người dùng kiểm tra, sửa tên cửa hàng, ngày, từng sản phẩm, số lượng, đơn giá, thành tiền và tổng thanh toán trước khi lưu. Việc đính kèm ảnh vào giao dịch là thao tác riêng. ML Kit cần bản Android có module native. Chi tiết: [OCR_AI.md](OCR_AI.md).

## Lộ trình tiếp theo

1. Hoàn tất Google OAuth web/Android và accessibility matrix.
2. Xác minh duplicate receipt Expo end to end.
3. Benchmark ML Kit Latin trên Android RAM thấp và corpus hóa đơn mở rộng.
4. Loại traffic snapshot compatibility sau thời gian quan sát production.
5. Hoàn tất Google Play Billing khi có Play Console và thiết bị thật.
6. Chạy staged rollout Android với monitoring và rollback window.

## Biến môi trường

| Thành phần | Biến | Ghi chú |
| --- | --- | --- |
| Dart API | `APP_ENV` | Dùng `production` trên hosting; bật fail-fast HTTPS/CORS |
| Dart API | `SUPABASE_URL` | URL HTTPS của Supabase project |
| Dart API | `SUPABASE_PUBLISHABLE_KEY` | Publishable/anon key, không dùng secret key |
| Dart API | `ALLOWED_ORIGINS` | Danh sách origin web, phân cách bằng dấu phẩy |
| Dart API | `SUPABASE_SECRET_KEY` | Hoàn tất lượt OCR và đọc cấu hình Gemini qua RPC server |
| Dart API | `GEMINI_API_KEY`, `GEMINI_MODEL` | Cấu hình dự phòng khi không lấy được khóa và model từ trang quản trị |
| Expo | `EXPO_PUBLIC_OCR_AI_ENABLED` | Đặt `false` để chỉ chạy ML Kit |
| Next.js | `NEXT_PUBLIC_API_URL` | URL Dart API thấy được từ trình duyệt |
| Expo | `EXPO_PUBLIC_API_URL` | URL Dart API thấy được từ thiết bị/emulator |
