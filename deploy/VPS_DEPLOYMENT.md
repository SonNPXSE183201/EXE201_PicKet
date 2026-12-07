# Triển khai Picket trên một VPS

<!-- current-project-status -->
**Deploy 07/12/2026 (`landing-worker-202612061902-28d65d10`):** api/web/admin-worker chuyển từ `main-202612041331-03afa638` (giữ để rollback) sang `landing-worker-202612061902-28d65d10`; Caddyfile mới bỏ khối landing và hai tên miền `sslip.io`, caddy đã được tạo lại theo compose mới. Landing chạy trên Cloudflare Worker + R2; 20 APK cũ (1.0.0 → 1.6.0) đã chép lên R2 để khôi phục. Sao lưu env trước deploy: `deploy/.env.production.bak-20261207-pre-landing-deploy`.

Trạng thái triển khai và nghiệm thu cập nhật 01/11/2026: [PROJECT_STATUS](../docs/PROJECT_STATUS.md) · [readback store](../docs/migration/STORE_RELEASE_READBACK_20261101.md) · [web production report](../.artifacts/picket-web-prod-20261101/DEPLOYMENT.md). Lần deploy web mới nhất chỉ thay web container; API, database và OCR không đổi.

**Checkpoint web ngày 22/10/2026 (lịch sử):** image `picket-web:web-20261022-6993560`, source/build context ở `/opt/picket/releases/web-20261022-6993560/source`. Đợt mới hơn 01/11 dùng `picket-web:web-20261101-responsive-839e5cb-01`; xem report hiện hành ở trên. Giữ báo cáo [web production 22/10](../docs/migration/WEB_PRODUCTION_20261022.md) làm bằng chứng của rollout cũ.

Phát hành/nghiệm thu hiện hành: [PROJECT_STATUS.md](../docs/PROJECT_STATUS.md). Landing static đang phục vụ Android **1.0.14/code 28**; manifest và URL APK đã được đọc lại 01/11 ([bằng chứng](../docs/migration/STORE_RELEASE_READBACK_20261101.md)). Phần hướng dẫn và các phiên bản bên dưới ghi theo ngày là checkpoint lịch sử, không phải trạng thái production mới nhất. Trước mỗi lần triển khai, kiểm lại source, lockfile và artifact hiện hành.

Increment API riêng ngày 21/10: migrations `202610210003`/`202610210004` và image `picket-api:transaction-attempt-20261021` đã triển khai theo phê duyệt. Source dùng để build giữ ở `/opt/picket/releases/transaction-attempt-20261021`, không ghi đè cây `/opt/picket/apps/api`; không rebuild cây cũ khi triển khai tiếp. Image rollback được giữ, nhưng không tháo SQL fence sau khi đã xác nhận bỏ yêu cầu. Xem [báo cáo rollout/rollback](../docs/migration/RECEIPT_ATTEMPT_RECOVERY_TDD_20261021.md).

Stack production gồm Caddy (HTTPS), Next.js, Dart Frog, OCR worker và
PP-OCRv5 mobile chạy CPU. Supabase/Postgres/Auth/Storage vẫn là managed service,
không chạy trên VPS này.

## Cấu hình tối thiểu

- Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM, 80 GB NVMe.
- Docker Engine cùng Docker Compose plugin.
- Hai DNS record trỏ về VPS: một cho web và một cho API.
- Mở inbound TCP `80`, TCP/UDP `443`; không mở `3000`, `8000`, `8080`.
- Swap 2-4 GB chỉ để chống OOM đột ngột, không coi là RAM cho OCR.

> Ghi chú bảo mật ngày 10/10/2026 đã lỗi thời: site đã mở production và Next.js/dependency đã được cập nhật sau checkpoint đó. Báo cáo deploy web 01/11 ghi build, test, lint và `npm audit --omit=dev` hiện hành. Trước một rollout tiếp theo, chạy lại các kiểm tra trên lockfile của chính source sắp phát hành; không dùng số phiên bản trong checkpoint cũ làm security gate.

Các ghi chú audit đầy đủ bên dưới là kết quả theo thời điểm. `npm audit --omit=dev` trong report web 01/11 không có vulnerability; điều này không thay cho lần audit mới trước một release khác.

Compose giới hạn PP-OCR ở 2.25 CPU, 4 GB RAM và một inference đồng thời. Web,
API và Caddy vẫn còn tài nguyên để phản hồi khi OCR đang chạy. Đây là cấu hình
MVP lưu lượng thấp; nếu hàng đợi OCR tăng liên tục thì tách riêng provider/worker
hoặc chuyển fallback sang serverless GPU.

## 1. Chuẩn bị Supabase và DNS

1. Giữ nguyên migrations production đã push.
2. Tạo `A` record cho `app.example.com` và `api.example.com` về IP VPS.
3. Trong Supabase Authentication > URL Configuration:
   - Site URL: `https://app.example.com`
   - Redirect URL: `https://app.example.com/auth/callback`
   - Giữ callback deep link mobile hiện có.
4. Google OAuth vẫn dùng callback của Supabase:
   `https://PROJECT_REF.supabase.co/auth/v1/callback`.
   Giá trị cần điền trong Google Console, Supabase Dashboard và cách kiểm thử
   web/Android nằm ở [GOOGLE_OAUTH_SETUP.md](../docs/migration/GOOGLE_OAUTH_SETUP.md).

## 2. Tạo cấu hình bí mật

Trên VPS, clone/copy source rồi chạy:

```bash
cd /opt/picket
cp deploy/.env.production.example deploy/.env.production
chmod 600 deploy/.env.production
openssl rand -hex 32
```

Điền giá trị thật vào `deploy/.env.production`. Compose truyền
`SUPABASE_SECRET_KEY` cho Dart API thực hiện PayOS/PIN/quản trị và các worker
backend cần quyền server. Web/Expo và OCR provider không nhận secret này.
Không commit file `.env.production`. Nếu VPS đã có file thật, giữ cấu hình đang
chạy và chỉ bổ sung các biến mới; không ghi đè bằng file local chưa điền đầy đủ.

Các giá trị `REPLACE_ME` trong file mẫu cố ý không hợp lệ. API/worker sẽ thoát
ngay nếu bạn quên thay key, thay vì khởi động với cấu hình production giả.

## 3. Kiểm tra và khởi động

```bash
docker compose --env-file deploy/.env.production \
  -f compose.production.yml config --quiet

docker compose --env-file deploy/.env.production \
  -f compose.production.yml build

docker compose --env-file deploy/.env.production \
  -f compose.production.yml up -d

docker compose --env-file deploy/.env.production \
  -f compose.production.yml ps
```

Build OCR lần đầu lâu vì tải PaddlePaddle và hai model mobile vào image. Theo
dõi trạng thái mà không in biến môi trường:

```bash
docker compose -f compose.production.yml logs -f --tail=100 \
  caddy web api ocr-provider ocr-worker
```

Khi chạy ổn, `docker compose ps` phải cho thấy `web`, `api`, `ocr-provider` và
`ocr-worker` ở trạng thái `Up`; provider chuyển sang `healthy` sau khi nạp hai
model. Nếu API restart, kiểm tra trước tiên `SUPABASE_PUBLISHABLE_KEY` và
`ALLOWED_ORIGINS`. Nếu worker restart, kiểm tra `SUPABASE_SECRET_KEY`, token OCR
và log lease job.

## 4. Smoke test

Từ máy Windows phát triển:

```powershell
.\deploy\smoke.ps1 `
  -WebUrl https://app.example.com `
  -ApiUrl https://api.example.com
```

Sau đó thực hiện E2E bằng tài khoản test: đăng nhập Google/email, tạo giao dịch,
chụp hóa đơn, buộc dùng cloud fallback, kiểm tra receipt rồi đăng xuất/đăng nhập
lại. Chỉ bật `EXPO_PUBLIC_OCR_FALLBACK_ENABLED=true` trong APK demo sau khi bước
này đạt.

## 5. Vận hành và rollback

```bash
docker compose --env-file deploy/.env.production \
  -f compose.production.yml pull
docker compose --env-file deploy/.env.production \
  -f compose.production.yml up -d --build --remove-orphans
docker compose -f compose.production.yml ps
docker stats --no-stream
```

Giữ image/tag ổn định trước mỗi lần nâng cấp để rollback. Dữ liệu người dùng ở
Supabase nên rollback container không rollback database migration; migration
production phải luôn backward-compatible trong cửa sổ rollback.

### Deploy tự động bằng `deploy/release.sh`

Workflow `Deploy production` chép source (`git archive`) và `deploy/release.sh`
lên VPS rồi chạy `release.sh <tag> /tmp/source.tar.gz`; có thể chạy tay với đúng
hai tham số đó. Mỗi lần chạy dùng thư mục `/opt/picket/releases/<tag>/`:

1. Sao lưu cấu hình đang chạy vào `backup/` (`compose.production.yml`,
   `Caddyfile`, cả thư mục `admin-worker/`) và `env.before`.
2. Kiểm tra compose mới bằng `docker compose ... config --quiet` với file env
   thật; nếu Caddyfile đổi thì `caddy validate` bản mới bên trong container caddy
   đang chạy. Lỗi ở bước này không chạm vào file live hay container.
3. Build `picket-api:<tag>`, `picket-web:<tag>`, `picket-admin-worker:<tag>`;
   log từng build ở `build-<service>.log`.
4. Đồng bộ từ source vào `/opt/picket`: `compose.production.yml`,
   `deploy/Caddyfile` (ghi đè tại chỗ để bind mount thấy nội dung mới) và
   `deploy/admin-worker/` (rsync `--delete`, bỏ qua `__pycache__`).
5. Đổi ba dòng `PICKET_API_IMAGE`, `PICKET_WEB_IMAGE`,
   `PICKET_ADMIN_WORKER_IMAGE` (thêm dòng nếu thiếu), `up -d --no-deps --no-build`
   cho `api web` và `admin-worker` (profile `admin`), rồi `caddy reload` nếu
   Caddyfile đổi — không restart caddy.
6. Kiểm tra 4 URL (policy, forecast, `/register`, trang chủ landing) và `admin-worker` phải
   `running`, không restart sau ~20 giây.
7. Thành công: in tóm tắt image và file nào đã đổi, rồi dọn image cũ (giữ 5 tag
   mới nhất mỗi repo cùng mọi image env/container đang dùng) và build cache cũ
   hơn 7 ngày. Đặt `PICKET_PRUNE=0` để bỏ bước dọn.

**Rollback tự động:** mọi lỗi sau khi đổi file/container (health, worker
crash-loop, `up` lỗi) khôi phục `env.before`, compose, Caddyfile và thư mục
admin-worker từ `backup/`, `up` lại api/web/admin-worker bằng image cũ,
`caddy reload` nếu Caddyfile đã đổi, in danh sách đã khôi phục và thoát khác 0.
Rollback tay về một release cũ: chép lại các file trong
`releases/<tag>/backup/` và `env.before` rồi chạy cùng các lệnh `up`/`reload`.

**Vẫn phải làm tay:**

- Thêm **secret/biến mới** vào `deploy/.env.production` trước khi merge code cần
  chúng (script chỉ sửa các dòng `PICKET_*_IMAGE`; compose mới thiếu biến bắt buộc
  sẽ dừng ở bước kiểm tra).
- Cập nhật OCR (`ocr-provider`, `ocr-worker`), `learning-worker`, landing
  (Cloudflare Worker: `cd apps/landing && npm run deploy:worker`), `deploy/secrets`, volume. Nếu compose đổi định nghĩa
  `caddy`/OCR, script chỉ in cảnh báo; chạy `up -d <service>` bằng tay.
- Migration Supabase chạy ở workflow (`SUPABASE_DB_URL`), không trong script.

Kiểm thử offline (docker/curl giả): `bash deploy/tests/release_test.sh`, chạy
trong job `deployment` của CI.

### Phát hành APK landing từ trang quản trị

Từ 07/12/2026 `picketfinance.com` là Cloudflare Worker `picket-landing`
(`apps/landing`, xem README ở đó); APK và `release.json` nằm trong bucket R2
`picket-landing`. VPS không còn phục vụ landing hay các tên miền `sslip.io`.

Admin có quyền `release.landing.publish` (và MFA) tải APK ở **Cấu hình ứng dụng ›
Phát hành APK landing**. Trình duyệt cắt APK thành các phần 45 MiB
(`<đường dẫn>.part000`, `.part001`, …) và tải thẳng vào bucket riêng
`landing-apk-uploads`, vì gói Supabase Free giới hạn mỗi object 50 MB; không cần
nâng gói Supabase. `admin-worker` (profile `admin`) ghép các phần theo thứ tự
(thiếu/thừa phần hoặc vượt 150 MiB là từ chối), rồi kiểm tra gói, versionCode, chữ ký v2/v3 với
chứng chỉ phát hành đã ghim (`LANDING_RELEASE_CERT_SHA256`), kích thước và
SHA-256, rồi khi admin bấm Phát hành/Khôi phục mới ghi APK vào
`downloads/<file>.apk` trên R2 (kèm metadata `sha256`) và ghi `release.json` cuối
cùng. Worker đọc lại `release.json` (cache 30 giây) để render trang, nên không cần
deploy lại landing. Khôi phục chỉ đổi `release.json` sang APK cũ đã có trên R2;
thiếu file thì job báo lỗi và landing giữ nguyên.

Biến cần có trong `deploy/.env.production` (bật đăng APK khi đủ cả bốn biến R2):

```bash
LANDING_PUBLISH_ENABLED=true
LANDING_R2_ACCOUNT_ID=...              # account Cloudflare giữ tên miền
LANDING_R2_ACCESS_KEY_ID=...           # R2 API token: Object Read & Write, chỉ bucket picket-landing
LANDING_R2_SECRET_ACCESS_KEY=...
LANDING_R2_BUCKET=picket-landing
CLOUDFLARE_ACCOUNT_ID=...              # đếm lượt tải APK (Analytics Engine)
CLOUDFLARE_ANALYTICS_TOKEN=...         # API token: Account Analytics Read
```

Hai token đều giới hạn IP của VPS (cả IPv4 lẫn IPv6, vì Python trên host ưu tiên
IPv6; container admin-worker đi ra bằng IPv4). Đổi IP VPS thì phải sửa bộ lọc IP
của token. Worker nhận việc mỗi ~60 giây; file tạm nằm trong volume
`admin_worker_scratch`, không dùng tmpfs `/tmp`.

Ba trang `/privacy.html`, `/account-deletion.html`, `/terms.html` được loại khỏi
luật WAF "managed challenge for page visits" để Google Play (user agent
`GooglePlayConsole`) đọc được URL chính sách và URL xoá tài khoản; không bật lại
bước xác minh cho ba trang này.

### Sao lưu cơ sở dữ liệu

Từ 07/12/2026 `admin-worker` sao lưu DB Supabase (migration
`20261207004605_database_backups`). Chủ sở hữu (hoặc người có quyền `backup.manage`, kèm
MFA) cấu hình ở **Cấu hình › Sao lưu cơ sở dữ liệu**: bật/tắt lịch hằng ngày, giờ chạy
(giờ Việt Nam), số bản giữ trên VPS (1–30), bật bản sao R2 và số bản giữ trên R2
(1–365), nút **Sao lưu ngay** (tối đa 6 lần/24 giờ). Mỗi phút worker kiểm tra lịch:

1. `pg_dump --format=custom` các schema `public, picket_private, auth, storage,
   supabase_migrations, cron` qua **Session pooler** của Supabase (IPv4, cổng 5432).
   Không gồm `realtime`, `vault` và tệp trong Storage (ảnh hoá đơn…).
2. `pg_restore --list` kiểm tra bản dump; không có dữ liệu bảng nào là lỗi.
3. Mã hoá bằng `age` tới khoá công khai của chủ sở hữu, lưu
   `deploy/backups/database/picket-db-<UTC>.dump.age` (thư mục của uid 10001). Bản dump
   chưa mã hoá chỉ nằm trong volume scratch trong lúc chạy rồi bị xoá.
4. Nếu bật R2: tải lên bucket riêng tư `picket-db-backups` (khoá `db/<tên file>`, metadata
   `sha256`); chỉ khi tải lên thành công mới xoá bản R2 cũ vượt số bản giữ.
5. Báo kết quả về `backup_runs`; mục sức khoẻ **backup** là "ok" khi bản thành công gần
   nhất chưa quá 36 giờ.

Biến trong `deploy/.env.production` (do chủ sở hữu tự nhập, không dán vào chat):

```bash
DB_BACKUP_DATABASE_URL=postgresql://postgres.<ref>:<mật khẩu DB>@aws-...pooler.supabase.com:5432/postgres
DB_BACKUP_AGE_RECIPIENT=age1...         # khoá CÔNG KHAI; khoá bí mật giữ ngoài VPS
DB_BACKUP_R2_ACCESS_KEY_ID=...          # R2 token: Object Read & Write, chỉ bucket picket-db-backups
DB_BACKUP_R2_SECRET_ACCESS_KEY=...
```

Khoá bí mật age **không bao giờ** đặt trên VPS. Mất khoá bí mật thì mọi bản sao lưu
đều vô dụng; hãy cất nó ở trình quản lý mật khẩu và một nơi offline.

Khôi phục (làm thủ công, trên máy có khoá bí mật; thử trước vào DB trống):

```bash
age --decrypt -i picket-db-backup.key -o picket.dump picket-db-<UTC>.dump.age
pg_restore --list picket.dump | head            # xem nội dung
pg_restore --no-owner --no-privileges --dbname "<chuỗi kết nối DB đích>" picket.dump
```

### Triển khai bằng image từ GHCR

Workflow `Publish production images` chạy thủ công hoặc khi push tag `v*` và
đẩy bốn image `picket-web`, `picket-api`, `picket-ocr-worker` và
`picket-ocr-provider` lên GitHub Container Registry. Trước lần chạy đầu, cấu
hình ba repository variables `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`
và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; đây đều là cấu hình public được đóng
vào bundle web, không dùng Supabase secret key.

Trên VPS, đặt bốn biến `PICKET_*_IMAGE` trong `deploy/.env.production` theo đúng
tag immutable, đăng nhập GHCR nếu package chưa public, rồi cập nhật mà không
build lại trên VPS:

```bash
docker compose --env-file deploy/.env.production -f compose.production.yml pull web api ocr-worker ocr-provider
docker compose --env-file deploy/.env.production -f compose.production.yml up -d --no-build web api ocr-provider ocr-worker
docker compose -f compose.production.yml ps
```

Không dùng tag `latest` cho production. Tag phiên bản giúp rollback bằng cách
đổi lại bốn biến image và chạy lại `pull`/`up -d --no-build`.

Worker profile `admin` có thể ghim riêng bằng `PICKET_ADMIN_WORKER_IMAGE`.
Lượt PayOS/PIN ngày 04/11 đã deploy API/web/worker theo tag riêng và giữ Play
Billing; xem [bằng chứng, backup và lưu ý rollback phiên PIN](../docs/PAYOS_PRODUCTION_DEPLOYMENT_20261104.md).
