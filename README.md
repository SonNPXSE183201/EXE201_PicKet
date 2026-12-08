# Picket

Trạng thái chung: [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md); [mục lục tài liệu](docs/README.md).

Hiện trạng ngày **07/12/2026**:

| Thành phần | Trạng thái |
| --- | --- |
| Mobile | Source và bản phát hành **1.7.0 / versionCode 44** (07/12/2026) |
| Google Play | Production: 1.7.0 (44) đã được duyệt và đang phát hành (trang Play Store công khai hiện 1.7.0, cập nhật 07/12/2026; kiểm tra 08/12/2026), 100%; internal 1.7.0 (44); closed testing (`alpha`) 1.6.0 (43); beta trống |
| Landing https://picketfinance.com | Cloudflare Worker `picket-landing` + R2; phục vụ APK 1.7.0 (44) ARM64 (07/12/2026) |
| Web https://app.picketfinance.com và API https://api.picketfinance.com | VPS, release `main-202612071651-68ef23ab` (CI deploy từ `main` ngày 07/12/2026 ~23:52; `api`, `web`, `admin-worker`; web tối đa 2 vCPU, api ưu tiên CPU; `learning-worker` giữ `admin-ai-keys-202612071742-7bc07459`) |
| Supabase | Project `qyokoyopodjtvfyunyde`, 97 migration trong source; production có 96 (đã áp tới `20261207125644_receipt_ai_scans` qua Supabase MCP ngày 07/12/2026). `20261208090000_ai_usage_costs` (mục admin AI & chi phí Gemini) chưa áp |
| Sao lưu DB | `admin-worker` sao lưu hằng ngày lúc 03:00 (giờ Việt Nam), mã hoá `age`, giữ trên VPS và R2; đã diễn tập khôi phục ngày 07/12/2026 |

Picket dùng một kiến trúc thống nhất: Next.js cho web, Expo/React Native cho
Android và Dart Frog cho toàn bộ backend nghiệp vụ.

```text
Next.js web ────┐
                ├── REST / OpenAPI ── Dart Frog ── Supabase / Postgres
Expo Android ───┘
```

Thiết kế chuẩn duy nhất: [PICKET-DESIGN.md](PICKET-DESIGN.md). Việc còn mở: [BACKLOG](docs/BACKLOG.md).

## Cấu trúc chính

- `apps/api`: API Dart Frog; xác thực Supabase JWT, giữ nguyên RLS và cung cấp profile/onboarding/preferences cùng finance contract trên các bảng chuẩn hóa.
- `apps/mobile`: Expo SDK 57 / React Native; ứng dụng Android chính thức.
- `apps/landing`: landing tải APK chạy trên Cloudflare Worker; APK và `release.json` nằm trong R2, dùng chung manifest phiên bản với chức năng cập nhật trong app.
- `web`: Next.js 16; web client và admin portal.
- `packages/api-client`: REST client dùng chung cho Next.js và Expo.
- `packages/domain-ts`: hợp đồng dữ liệu tài chính TypeScript.
- `packages/design-tokens`: màu sắc và kích thước dùng chung.
- `supabase`: schema, RLS, RPC và Edge Functions hiện tại.
- `deploy`: cấu hình VPS (`compose.production.yml`, Caddy, `release.sh`) và `admin-worker` (thu thập số liệu, phát hành APK lên R2, sao lưu DB).

Chi tiết quyết định kiến trúc và lộ trình nằm trong
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
[ADR-001](docs/architecture/ADR-001-next-expo-dart.md) và
[feature parity matrix](docs/migration/FEATURE_PARITY.md).

## Chạy local

Tạo file `.env` từ `.env.example` trong từng ứng dụng cần chạy, sau đó:

```powershell
cd apps/api
dart_frog dev

cd web
npm install
npm run dev

cd apps/mobile
npm install
npm run start
```

Android Emulator truy cập máy host qua `http://10.0.2.2:8080`. Điện thoại thật cần đặt `EXPO_PUBLIC_API_URL` thành IP LAN của máy chạy API.

## Triển khai production một VPS

Cấu hình production ngày 07/12/2026 dùng Caddy, Next.js, Dart Frog và admin-worker trong
`compose.production.yml`; landing không chạy trên VPS. Hướng dẫn DNS, secret, build,
smoke test, rollback, sao lưu/khôi phục DB và deploy tay từ Windows (kèm bảng lỗi
thường gặp): [deploy/VPS_DEPLOYMENT.md](deploy/VPS_DEPLOYMENT.md).

Backend OCR Gemini (`ocr-gemini-202612071957-34ba744b`) và migration `20261207125644_receipt_ai_scans` đã triển khai lên production ngày 07/12/2026 (container `picket-ocr-worker-1` và `picket-ocr-provider-1` đã dừng và gỡ bỏ); bản mobile 1.7.0 (44) có OCR Gemini tự động đã lên landing và đã gửi Google Play production ngày 07/12/2026 (đang chờ duyệt). Trong luồng mới, Android đọc hóa đơn bằng ML Kit trên máy không giới hạn. Khi cần đọc lại và người dùng đồng ý một lần, tài khoản Plus/Pro tự động gọi Gemini qua `POST /v1/ocr/receipt` với hạn mức theo tháng lịch Việt Nam (Free 0, Plus 30, Pro 100 lượt/tháng), không còn nút "OCR nâng cao" hay dịch vụ PaddleOCR. Người dùng kiểm tra và sửa tên cửa hàng, ngày, từng món và tổng tiền trước khi lưu. Chi tiết: [docs/OCR_AI.md](docs/OCR_AI.md).

Kiểm tra SQL/migration local: `npm ci --prefix supabase/tests` rồi `npm run test:db`. Lệnh `npm test` đã bao gồm kiểm tra này cùng landing/mobile/web/API; backend CI cũng thực thi nó. Chi tiết: [Supabase](supabase/README.md).

## Kiểm tra và dọn output

Chạy `npm test`, `npm run lint`, `npm run typecheck` trước bàn giao. Xem `npm run cleanup:generated` trước khi xóa; sao lưu mọi APK/AAB khác nhau vào `.artifacts/releases/`, rồi chạy `npm run cleanup:generated:apply`. Không commit `.env`, keystore, APK/AAB hoặc cache. Artifact phát hành giữ local, không nằm trong Git.

Landing: [build/deploy/rollback](apps/landing/README.md). Push lên `main` chạy workflow `Validate Picket source`; khi pass, `Deploy production` deploy api/web/admin-worker lên VPS bằng `deploy/release.sh`. Landing (Cloudflare Worker), migration Supabase và Google Play không tự deploy.
