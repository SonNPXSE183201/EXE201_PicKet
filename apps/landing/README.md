# Picket landing page

Landing tại **https://picketfinance.com** (Cloudflare Worker `picket-landing`), độc lập với Next.js ở `web/` và `app.picketfinance.com`. Source công khai ở `site/`; `dist/` là output build và không commit. Không có analytics hoặc font từ bên thứ ba. Animation/tương tác dùng module JavaScript local theo progressive enhancement; nội dung và link tải vẫn đọc được khi tắt JavaScript.

Readback ngày 07/12/2026: `https://picketfinance.com/release.json` (đọc từ R2) phục vụ APK **1.7.0 / versionCode 44 ARM64**, 63.574.047 bytes, file `picket-1.7.0-44-20261207-80f35453.apk` (tải lên R2 bằng wrangler, APK trước `release.json`; trang privacy/terms mới deploy cùng ngày). File `release.json` trong repo được đồng bộ với bản live (`npm run sync:release` lấy từ registry); bản live do trang quản trị ghi vào R2. Trạng thái Google Play xem [trạng thái dự án](../../docs/PROJECT_STATUS.md); các mục phát hành cũ dưới đây là checkpoint lịch sử.

## Sửa giao diện và xem thử

- `site/index.html`: nội dung, liên hệ, footer, FAQ và bảng hỗ trợ.
- `site/launch-assets/paper-motion-v1.css`, `landing-r2.css`: giao diện landing v2 (Paper).
- `site/launch-assets/landing-responsive.css`: breakpoint cho điện thoại gập, tablet, laptop và màn hình lớn.
- `site/launch-assets/paper-motion-v1.js`: link cửa hàng, parallax, chọn bước, vé tải; không gọi API, không có animation theo cuộn.
- `site/launch-assets/legal-v2.css`, `site/privacy.html`, `site/account-deletion.html`: trang chính sách dùng chung header/footer với landing. Bản source ngày 07/12/2026 nêu rõ khi nào ảnh hóa đơn được gửi tới Google Gemini, cách ghi nhớ lựa chọn và tính lượt. Cần phát hành trang quyền riêng tư cùng đợt bật OCR Gemini.
- `site/launch-assets/`: ảnh v2, logo `picket-mark-192.png`, badge Google Play/APKPure, font Nunito 600/800 local.
- Nút tải: Google Play (`https://play.google.com/store/apps/details?id=com.picket.mobile`) và APKPure (`https://apkpure.com/picket/com.picket.mobile`) cùng gắn ở hero, vé tải và footer; link APK trực tiếp vẫn có ở mục tải và footer.
- `release.json`: metadata của APK đã được ký và xác minh. Không đổi metadata chỉ vì sửa landing.

Để xem source landing trong lúc chỉnh sửa:

```powershell
cd apps/landing
npm install
npm run dev
```

Mở `http://localhost:4175`. Development server phục vụ trực tiếp thư mục
`site/`; link tải APK chỉ được kiểm chứng trong output build hoàn chỉnh.

Để tạo và xem output build với APK đã ký, chạy tại thư mục gốc repository bằng
PowerShell, với Node và Python đã cài:

```powershell
npm test --prefix apps/landing
$env:PICKET_APK = (Resolve-Path '.artifacts/releases/picket-1.0.14-28-20261101-1713c3df.apk').Path
npm run build --prefix apps/landing
python -m http.server 4175 --bind 127.0.0.1 --directory apps/landing/dist
```

Mở `http://127.0.0.1:4175`. Kiểm tra cả desktop/mobile, footer, bảng hỗ trợ và link tải. Build kiểm đúng byte size và SHA-256 từ `release.json`, từ chối APK thiếu hoặc không khớp. Việc xác minh mã gói/chữ ký/ABI thực phải làm bằng công cụ Android trước khi duyệt metadata.

## Đưa code landing mới nhất lên production (Cloudflare Workers)

Từ 12/2026, `picketfinance.com` chạy trên **Cloudflare Worker `picket-landing`** (tài khoản Cloudflare giữ tên miền), không chạy trên VPS nữa.

- **Worker** (`worker/handler.mjs`):
  - Dựng 4 trang theo `release.json` lấy từ R2 (lưu đệm 30 giây).
  - Phục vụ `/release.json` và `/downloads/<tệp>.apk` (kèm `.sha256`) từ bucket R2 `picket-landing`, hỗ trợ tải tiếp (Range).
  - Chuyển tiếp `POST /events` về `https://api.picketfinance.com/v1/telemetry`.
  - Chuyển `/login`, `/register`, `/dashboard`, `/admin`… sang `app.picketfinance.com`.
- **Ảnh, CSS, JS:** nằm trong `site/launch-assets/` và được tải lên cùng Worker.
- **Đếm lượt tải APK:** Worker ghi vào Analytics Engine (`picket_landing_downloads`). `deploy/admin-worker` đọc số này bằng `CLOUDFLARE_ANALYTICS_TOKEN`.
- **Địa chỉ cũ dạng sslip.io:** đã ngừng phục vụ.

Triển khai sau khi review và commit (cần `npx wrangler login` bằng tài khoản là thành viên của tài khoản Cloudflare PicKet):

```powershell
cd apps/landing
npm test
npm run deploy:worker   # build:worker rồi wrangler deploy
```

Sửa giao diện chỉ cần chạy lại `deploy:worker`. APK và `release.json` trên R2 không bị đụng tới.

Sau khi triển khai, kiểm tra:
- `https://picketfinance.com`, `/privacy.html`, `/account-deletion.html`, `/terms.html`, `/release.json`;
- tải APK và đối chiếu SHA-256;
- `/login` vẫn chuyển sang web.

**Quay lại bản trước:** chạy `npx wrangler rollback`, hoặc chọn phiên bản cũ trong Cloudflare → Workers → picket-landing → Deployments.

Các script cũ `scripts/deploy.ps1` và `deploy/deploy-landing.py` chỉ dùng khi phải đưa landing về VPS. Khi đó đặt `PICKET_LANDING_ON_VPS=1` cho `deploy/release.sh` và khôi phục khối landing trong `deploy/Caddyfile` từ lịch sử git.

## Phát hành APK từ trang quản trị (không cần build lại landing)

Admin có quyền **Phát hành APK trên landing** tải APK đã ký ở `app.picketfinance.com/admin/settings` (thẻ *Phát hành APK landing*).

1. Trình duyệt cắt APK thành các phần 45 MiB, vì gói Supabase Free giới hạn 50 MB mỗi object.
2. `deploy/admin-worker` ghép các phần rồi tự kiểm tra: gói `com.picket.mobile`, versionCode lớn hơn bản đang phát hành, chữ ký v2/v3 đúng khóa phát hành, kích thước và SHA-256.
3. Khi admin bấm **Phát hành**, admin-worker tải APK và tệp `.sha256` lên R2 (`downloads/`), rồi mới ghi `release.json`. Admin-worker không bao giờ ghi đè một tên tệp đã có bằng nội dung khác.
4. Worker đọc `release.json` mới trong vòng 30 giây, nên không cần triển khai lại.

**Khôi phục** trỏ lại một bản đã phát hành trước đó; APK cũ luôn được giữ trên R2.

Cấu hình trong `deploy/.env.production`:
- `LANDING_PUBLISH_ENABLED=true`;
- `LANDING_R2_ACCOUNT_ID`, `LANDING_R2_ACCESS_KEY_ID`, `LANDING_R2_SECRET_ACCESS_KEY`: R2 API token chỉ có quyền Object Read & Write trên bucket `picket-landing`.

Tải APK lên R2 bằng tay (khi không dùng trang quản trị):

```powershell
npx wrangler r2 object put picket-landing/downloads/<tệp>.apk --file <đường dẫn APK> --content-type application/vnd.android.package-archive --remote
npx wrangler r2 object put picket-landing/release.json --file release.json --content-type "application/json; charset=utf-8" --remote
```

Luôn tải APK trước, `release.json` sau cùng.

## Phát hành APK mới khác với cập nhật landing

### Đồng bộ `release.json` từ trang Phiên bản (admin)

`npm run sync:release` đọc `GET /v1/releases/landing` (mặc định `https://api.picketfinance.com`, đổi bằng `PICKET_API_URL`) và ghi lại `release.json` nếu registry có bản landing mới. Bước build vẫn kiểm tra byte APK theo manifest này, nên APK đã ký phải khớp trước khi deploy.

### Liên kết Google Play

Landing v2 cấu hình `PLAY_STORE_URL` trong `site/launch-assets/paper-motion-v1.js` (hiện trỏ tới
`https://play.google.com/store/apps/details?id=com.picket.mobile`) và đồng bộ `href` trực tiếp
trong các trang HTML để vẫn hoạt động khi tắt JavaScript. Badge vẫn là ảnh chính thức tiếng Việt lưu cục bộ, không dùng CDN.

Để đưa **mobile source mới** tới người dùng, phải build APK/AAB production mới với versionCode tăng và khóa ký hiện có; xác minh bằng `apksigner`/`aapt2`, kiểm tra cấu hình API và nghiệm thu cài mới/cập nhật giữ dữ liệu. Sau đó cập nhật `release.json` bằng metadata thực, dùng filename có hash mới rồi chạy lại script landing. Google Play cần upload AAB riêng; script landing không phát hành Google Play.

Sửa landing không làm thay đổi APK. Lượt motion/release tiếp theo ngày 27/10 đã đưa APK 1.0.7/code 20 lên landing, chứa UI Paper mới. Ảnh native vẫn dùng dữ liệu QA tổng hợp; không coi đó là nghiệm thu thiết bị thật.

## Phục hồi bản landing trước

- **Giao diện:** chạy `npx wrangler rollback` trong `apps/landing`.
- **APK đang phát hành:** dùng **Khôi phục** trên trang quản trị, hoặc ghi lại `release.json` cũ lên R2. Không xoá tệp trong `downloads/`.

Kiểm tra lại HTTPS, font, link tải và checksum sau khi phục hồi.

## Thiết kế và bằng chứng

Paper dùng đúng palette mobile: canvas `#FFF8ED`, surface `#FFFCF5`, text `#302132`, muted `#72636E`, primary `#793268`, border `#EADDD5`; font Nunito 400/700 local. Dùng nút pill, thẻ radius 22, nền mint/lilac/peach và minh họa từ `apps/mobile/assets/paper`. Ảnh native chỉ chứa dữ liệu tổng hợp của tài khoản QA; không công bố tài khoản thật. Không thêm nhận xét khách hàng, lượng người dùng, giờ hỗ trợ hoặc thông tin pháp nhân chưa được xác minh.

Bảng hỗ trợ dùng HTML Popover: mở bằng nút Hỗ trợ, đóng bằng ×, Escape hoặc bấm ngoài; kênh liên hệ luôn có ở footer khi trình duyệt cũ không hỗ trợ Popover. FAQ/checksum dùng details/summary. Link ngoài có tên rõ, tab mới được báo cho screen reader; focus hiển thị và tôn trọng reduced motion.

[Báo cáo deploy Paper](../../docs/migration/LANDING_PAPER_DEPLOYMENT_20261027.md) · [Trạng thái dự án](../../docs/PROJECT_STATUS.md).

[Nghiên cứu motion và kiểm chứng](../../docs/migration/LANDING_MOTION_RESEARCH_20261027.md) · [Android 1.0.7/code 20](../../docs/migration/ANDROID_RELEASE_1_0_7_20261027.md).

## Cập nhật điều hướng và chuyển động 27/10

Đã bỏ nút bật/tắt chuyển động theo yêu cầu chủ dự án. Hiệu ứng tự khởi chạy khi mở trang; hiệu ứng trang trí tự chạy kết thúc sau một lượt, còn phản hồi theo con trỏ/cuộn vẫn hoạt động. Thiết lập reduced motion của hệ thống vẫn được ưu tiên.

Các liên kết section trong trang cuộn đến nội dung mà không thêm hash vào URL khi JavaScript hoạt động; giữ query string, focus và liên kết gốc cho keyboard/no-JS. Link cũ có fragment hợp lệ vẫn mở đúng section rồi làm sạch URL bằng replaceState, không tạo thêm history entry.

## APK 1.0.9/code 22 — 28/10/2026

Landing production đã cập nhật APK ARM64 1.0.9/code 22, ký cùng khóa các bản trực tiếp trước đó. Đã tải toàn bộ APK công khai và đối chiếu SHA-256; cập nhật native từ code 18 sang code 22 trên máy ảo x86_64 giữ tài khoản, số dư và 4 ví. Bản x86 chỉ dùng QA, không phải file tải public. Xem [báo cáo vòng đời và phát hành](../../docs/migration/BILLING_RELEASE_ACCEPTANCE_20261028.md).

## APK 1.0.14/code 28 — readback 01/11/2026

Manifest production trả version 1.0.14/code 28; URL tải APK trả HTTP 200 và đúng Content-Length 161.644.903 bytes. SHA-256 công khai khớp artifact build đã ký. Google Play Internal và alpha cũng có code 28 completed; APKPure có artifact local nhưng trạng thái portal chưa xác minh. Xem [readback cửa hàng](../../docs/migration/STORE_RELEASE_READBACK_20261101.md) và [artifact build](../../.artifacts/apkpure-store-20261101/BUILD-AND-LISTING.txt).
