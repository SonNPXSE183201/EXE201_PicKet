# Triển khai Picket trên một VPS

<!-- current-project-status -->
**Đổi giới hạn CPU 07/12/2026 (~23:30, không deploy image):** `web` từ `cpus: 0.75` lên `cpus: 2.0` kèm `cpu_shares: 512`; `api` thêm `cpu_shares: 2048` để luôn được ưu tiên CPU khi tranh chấp với web. Áp bằng `docker update` trên `picket-web-1` và `picket-api-1` (không khởi động lại) và chép `compose.production.yml` mới vào `/opt/picket`; bản cũ ở `/opt/picket/compose.production.yml.bak-20261207-pre-web-cpu`. Kiểm tra: `compose config` hợp lệ, `/health` của api trả 200, web `/login` trả 200 trong mạng nội bộ. Đã merge vào `main` (PR #49, #50); CI deploy `main-202612071651-68ef23ab` lúc ~23:52 giữ đúng giới hạn (kiểm tra 08/12/2026: web `NanoCpus=2000000000`, `CpuShares=512`; api `3000000000`, `2048`; `/health` 200). Số đo: [LOAD_AWS_EC2_20261207.md](../docs/performance/LOAD_AWS_EC2_20261207.md).

**Deploy 07/12/2026 (`ocr-gemini-202612071957-34ba744b`):** triển khai lúc ~20:08 bằng `deploy/release.sh` (`api`, `web`, `admin-worker`; `DEPLOY_OK`) sau khi áp migration `20261207125644_receipt_ai_scans` qua Supabase MCP (production có 96 migration). Hai container orphan `picket-ocr-worker-1` và `picket-ocr-provider-1` được dừng và gỡ bỏ thủ công sau khi compose mới bỏ PaddleOCR. Smoke test: `POST /v1/ocr/receipt` trả `401` khi không có auth, `GET /v1/ocr/jobs` trả `401`, `/health` trả `200`. `learning-worker` vẫn chạy tag `admin-ai-keys-202612071742-7bc07459`. Bản mobile mới (Gemini tự động) chưa phát hành lên Google Play/landing; mới build QA APK `com.picket.mobile.bugqa` `1.6.0 (9000)`.

**Deploy 07/12/2026 (`admin-ai-keys-202612071742-7bc07459`):** popup chọn model AI kèm giá (chỉ model khoá gọi được), danh sách model lấy trực tiếp từ Google, phân trang lịch sử `?ailog=`, sửa tương phản theme tối của admin; cả 6 dịch vụ build lại từ cùng source (`DEPLOY_OK`, `REST_OK`).

**Deploy 07/12/2026 (`admin-ai-keys-202612071624-4ffa372d`):** thẻ **Khoá & model AI** (migration `20261207091246_ai_provider_settings`). `release.sh` build api/web/admin-worker; `ocr-provider`, `ocr-worker` và `learning-worker` được build lại từ cùng source, gắn tag `admin-ai-keys-202612071624-4ffa372d` (env thêm `PICKET_OCR_WORKER_IMAGE`; trước đó `ocr-worker` chạy image không tag từ 8 tuần trước). Env cũ ở `deploy/.env.production.bak-admin-ai-keys-202612071613-3e93dccf-rest`. Lần deploy đầu `admin-ai-keys-202612071613-3e93dccf` làm thẻ không hiện vì API trả 400 (`Invalid payment operation.`), đã sửa bằng release `admin-ai-keys-202612071624-4ffa372d`. Release `admin-ai-keys-202612071634-0d1c1dce` (migration `20261207093325_ai_provider_key_dots`) nhận khoá Google dạng mới `AQ.…` có dấu chấm và style lại thẻ.

**Deploy 07/12/2026 (`perf-tuning-202612070756-6e220da5`):** Caddyfile thêm pool kết nối tới api/web (`caddy reload`); giới hạn caddy nâng lên 1 CPU / 256 MB bằng `docker update` (không khởi động lại; compose đã ghi cùng giá trị). `ocr-provider` build tay thành `picket-ocr-provider:perf-tuning-202612070756-6e220da5`, env thêm `PICKET_OCR_PROVIDER_IMAGE`; image cũ gắn tag `picket-ocr-provider:pre-perf-20261207`, env cũ ở `deploy/.env.production.bak-20261207-pre-ocr-perf`. Đo lại cùng ngày: 500 kết nối từ 310 lên 3924 req/s (p99 6,3 s → 291 ms), không còn 502; 10 ảnh OCR cùng lúc RAM đỉnh 1,91 GB (trước 3,36 GB), yêu cầu vượt hàng chờ nhận 429.

**Deploy 07/12/2026 (`landing-worker-202612061902-28d65d10`):** api/web/admin-worker chuyển từ `main-202612041331-03afa638` (giữ để rollback) sang `landing-worker-202612061902-28d65d10`; Caddyfile mới bỏ khối landing và hai tên miền `sslip.io`, caddy đã được tạo lại theo compose mới. Landing chạy trên Cloudflare Worker + R2; 20 APK cũ (1.0.0 → 1.6.0) đã chép lên R2 để khôi phục. Sao lưu env trước deploy: `deploy/.env.production.bak-20261207-pre-landing-deploy`.

Trạng thái triển khai và nghiệm thu hiện hành (07/12/2026): [PROJECT_STATUS](../docs/PROJECT_STATUS.md). Các ghi chú cũ hơn bên dưới (`01/11`, `22/10`, `21/10`) là checkpoint lịch sử, không phải trạng thái production mới nhất. Trước mỗi lần triển khai, kiểm lại source, lockfile và artifact hiện hành.

**Checkpoint web ngày 01/11/2026 và 22/10/2026 (lịch sử):** đợt 01/11 dùng `picket-web:web-20261101-responsive-839e5cb-01` ([web production report](../.artifacts/picket-web-prod-20261101/DEPLOYMENT.md), [readback store](../docs/migration/STORE_RELEASE_READBACK_20261101.md)); đợt 22/10 dùng `picket-web:web-20261022-6993560` ([web production 22/10](../docs/migration/WEB_PRODUCTION_20261022.md)).

Increment API riêng ngày 21/10 (lịch sử): migrations `202610210003`/`202610210004` và image `picket-api:transaction-attempt-20261021` đã triển khai theo phê duyệt. Source dùng để build giữ ở `/opt/picket/releases/transaction-attempt-20261021`, không ghi đè cây `/opt/picket/apps/api`; không rebuild cây cũ khi triển khai tiếp. Image rollback được giữ, nhưng không tháo SQL fence sau khi đã xác nhận bỏ yêu cầu. Xem [báo cáo rollout/rollback](../docs/migration/RECEIPT_ATTEMPT_RECOVERY_TDD_20261021.md).

Compose production từ ngày 07/12/2026 (`ocr-gemini-202612071957-34ba744b`) gồm Caddy (HTTPS), Next.js và Dart Frog, cùng các worker theo profile (`admin-worker`, `learning-worker`); `ocr-provider` và `ocr-worker` (PaddleOCR) đã được gỡ bỏ và dừng trên VPS. Supabase cung cấp Postgres, Auth và Storage. API gọi Gemini qua HTTPS khi ứng dụng cần đọc lại hóa đơn; chi tiết hợp đồng và thứ tự rollout xem [OCR_AI.md](../docs/OCR_AI.md).

## Cấu hình tối thiểu

- Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM, 80 GB NVMe.
- Docker Engine cùng Docker Compose plugin.
- Hai DNS record trỏ về VPS: một cho web và một cho API.
- Mở inbound TCP `80`, TCP/UDP `443`; không mở `3000`, `8080`.
- Swap 2–4 GB để chống OOM đột ngột.

> Ghi chú bảo mật ngày 10/10/2026 đã lỗi thời: site đã mở production và Next.js/dependency đã được cập nhật sau checkpoint đó. Báo cáo deploy web 01/11 ghi build, test, lint và `npm audit --omit=dev` hiện hành. Trước một rollout tiếp theo, chạy lại các kiểm tra trên lockfile của chính source sắp phát hành; không dùng số phiên bản trong checkpoint cũ làm security gate.

Các ghi chú audit đầy đủ bên dưới là kết quả theo thời điểm. `npm audit --omit=dev` trong report web 01/11 không có vulnerability; điều này không thay cho lần audit mới trước một release khác.

Khi chuyển từ stack PaddleOCR đang chạy sang Gemini, kiểm tra lượng job đang xử lý và các ảnh OCR tạm chờ dọn. Giữ worker cũ cho đến khi job và ảnh hết hạn đã được xử lý. Sau khi triển khai thành công, dừng riêng `ocr-worker` và `ocr-provider` bằng Compose của bản cũ (bản sao trong thư mục backup của release). Giữ image cũ cho cửa sổ rollback.

## 1. Chuẩn bị Supabase và DNS

1. Áp dụng migration `20261207125644_receipt_ai_scans.sql` trước khi bật API OCR Gemini. Migration đóng đường tạo job PaddleOCR cũ.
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
backend cần quyền server. Chỉ backend nhận secret này. Thiết lập khóa và model Gemini trong trang quản trị AI hoặc dùng hai biến dự phòng `GEMINI_API_KEY`, `GEMINI_MODEL` của API.
Từ 08/12/2026 admin-worker đọc chi phí Gemini thật từ Cloud Billing: đặt
`GCP_BILLING_SUBSCRIPTION=projects/picket-510311/subscriptions/gemini-billing-budget-worker`.
Worker dùng service account trong `/run/secrets/play-reporting.json`; tài khoản này
phải có quyền `roles/pubsub.subscriber` trên subscription đó (đã cấp cho
`play-console-mcp@picket-510311.iam.gserviceaccount.com` ngày 08/12/2026). Để trống
thì worker bỏ qua bước này.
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

Kiểm tra trạng thái `caddy`, `web` và `api` bằng `docker compose ps`. Nếu API khởi động lại, xem log riêng của `api` và kiểm tra `SUPABASE_PUBLISHABLE_KEY`, `ALLOWED_ORIGINS`.

## 4. Smoke test

Từ máy Windows phát triển:

```powershell
.\deploy\smoke.ps1 `
  -WebUrl https://app.example.com `
  -ApiUrl https://api.example.com
```

Với tài khoản test, quét một ảnh đủ trường khi offline và một hóa đơn thiếu trường trên máy bằng gói Plus/Pro khi online. Kiểm tra yêu cầu đồng ý gửi ảnh, hạn mức trước/sau một lượt, màn sửa thông tin và ảnh đính kèm khi mở lại giao dịch. `EXPO_PUBLIC_OCR_AI_ENABLED=false` trong Android build chỉ bật luồng trên máy.

## 5. Vận hành và rollback

```bash
docker compose --env-file deploy/.env.production \
  -f compose.production.yml pull
docker compose --env-file deploy/.env.production \
  -f compose.production.yml up -d --build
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
- Cập nhật `learning-worker`, landing (Cloudflare Worker), `deploy/secrets` và volume riêng. Nếu cấu hình container `caddy` thay đổi, script báo để vận hành viên áp dụng lại dịch vụ.
- Migration Supabase chạy ở workflow (`SUPABASE_DB_URL`), không trong script.

Kiểm thử offline (docker/curl giả): `bash deploy/tests/release_test.sh`, chạy
trong job `deployment` của CI.

### Deploy tay từ máy Windows

Dùng khi không chạy workflow. Chạy trong **Git Bash** (không dùng PowerShell),
với OpenSSH của Windows và khoá `picket_ovh`:

```bash
SSH=/c/Windows/System32/OpenSSH/ssh.exe; SCP=/c/Windows/System32/OpenSSH/scp.exe
KEY="C:/Users/<bạn>/.ssh/picket_ovh"; VPS=ubuntu@51.79.207.154
COMMIT=$(git rev-parse --short=8 HEAD)
TAG="<tên-ngắn>-$(date -u +%Y%m%d%H%M)-$COMMIT"     # đặt tên theo skill picket-versioning

# 1. Đóng gói với LF (bắt buộc), rồi kiểm tra không còn \r
cd <thư mục tạm>
git -C /d/EXE201/Project -c core.autocrlf=false archive --format=tar.gz -o "src-$TAG.tar.gz" "$COMMIT"
tar -xzOf "src-$TAG.tar.gz" deploy/release.sh | grep -c $'\r'   # phải in 0

# 2. Chép lên VPS và chạy nền (không phụ thuộc phiên SSH)
"$SCP" -i "$KEY" "src-$TAG.tar.gz" "$VPS:/tmp/"
"$SSH" -i "$KEY" "$VPS" "tar -xzf /tmp/src-$TAG.tar.gz -O deploy/release.sh > /tmp/release.sh && \
  sudo setsid nohup bash /tmp/release.sh $TAG /tmp/src-$TAG.tar.gz > /tmp/release-$TAG.log 2>&1 < /dev/null &"

# 3. Chờ 5–10 phút rồi xem kết quả (kiểm tra thưa, xem mục lỗi 5)
"$SSH" -i "$KEY" "$VPS" "grep -E 'DEPLOY_OK|rollback|FAIL' /tmp/release-$TAG.log; tail -3 /tmp/release-$TAG.log"
```

Trước khi deploy:

- Thêm biến mới vào `/opt/picket/deploy/.env.production` và tạo thư mục volume mới
  (ví dụ `install -d -o 10001 -g 10001 -m 700 deploy/backups/database`) **trước**.
- Áp migration trước, và đổi tên file migration local cho khớp version production
  (`apply_migration` tự sinh timestamp riêng).
- Deploy khởi động lại `admin-worker`: kiểm tra không có sao lưu (`backup_runs.status`
  là `queued`/`running`), job phát hành APK hay đồng bộ đang chạy.

Sau khi deploy: `DEPLOY_OK <tag>` trong log, `docker ps` thấy api/web/admin-worker
chạy image `<tag>`, `curl https://api.picketfinance.com/health` trả 200, mở trang admin
bằng trình duyệt đã đăng nhập.

**Các lỗi đã gặp và cách tránh** (07/12/2026):

| # | Triệu chứng | Nguyên nhân | Cách làm đúng |
|---|---|---|---|
| 1 | `set: pipefail: invalid option name`, deploy dừng ngay | `git archive` trên Windows ra file CRLF | Luôn `git -c core.autocrlf=false archive`, kiểm tra `grep -c $'\r'` = 0 |
| 2 | Lệnh SSH gửi từ PowerShell lỗi lạ | here-string PowerShell chèn `\r` | Chạy SSH/scp từ Git Bash bằng `/c/Windows/System32/OpenSSH/*.exe` |
| 3 | `tar: Cannot connect to C: resolve failed` | GNU tar coi `C:/…` là `host:đường dẫn` | `cd` vào thư mục rồi dùng tên file tương đối (hoặc `--force-local`) |
| 4 | `sudo.exe: unexpected argument '-s'` | Lệnh gõ bằng `!` trong Claude Code chạy trên máy Windows, không có tương tác | Mở terminal riêng, `ssh` vào VPS rồi mới `sudo -s` và `set_var` |
| 5 | SSH tới VPS bị `Connection timed out` vài phút | Vòng kiểm tra mở SSH mỗi 20 giây; `pgrep -f "release.sh …"` tự khớp chính lệnh SSH nên vòng không dừng | Kiểm tra cách ≥ 60 giây, tìm `DEPLOY_OK` trong log thay cho `pgrep` |
| 6 | `curl https://app.picketfinance.com` trả 403 | Cloudflare challenge chặn curl (`Cf-Mitigated: challenge`) | Không phải lỗi deploy; kiểm tra bằng trình duyệt hoặc `api…/health` |
| 7 | Worker không nhận biến vừa sửa | `restart` không đọc lại env | `docker compose … --profile admin up -d --no-deps --no-build admin-worker` |
| 8 | Khoá `age1pq1…` bị từ chối | age 1.2.1 trong image chưa hỗ trợ khoá post-quantum | Tạo khoá X25519: `age-keygen -pq=false -o picket-db-backup-x25519.key` |
| 9 | Nhầm giá trị `DB_BACKUP_DATABASE_URL` | Dán endpoint R2 hoặc chuỗi Direct/Transaction | Supabase › Connect › Direct › **Session pooler** › URI, cổng 5432, thay mật khẩu DB |
| 10 | Khoá R2 bị lộ | Dán Access Key/Secret vào chat | Nhập thẳng bằng `set_var`; đã lộ thì Roll token rồi nhập lại |
| 11 | Lệnh kiểm tra `\r` in số lớn (ví dụ 406) dù file đúng LF | `$'\r'` bị hiểu sai trong một số phiên Git Bash nên `grep` khớp mọi dòng | Đếm bằng Python: `tar --force-local -xzOf src.tar.gz deploy/release.sh \| python -c "import sys;print(sys.stdin.buffer.read().count(b'\r'))"` (phải in 0) |
| 12 | `git archive -o` không tạo file ở thư mục hiện tại | `git -C <repo>` đổi thư mục làm việc nên `-o` tương đối ghi vào repo | Dùng đường dẫn tuyệt đối cho `-o`, hoặc `cd` vào repo |
| 13 | `source archive not found: src.tar.gz` ngay khi chạy `release.sh` | Tham số archive là đường dẫn tương đối, script không chạy trong `/tmp` | Truyền đường dẫn tuyệt đối `/tmp/src-…tar.gz` |
| 14 | Thẻ admin mới không hiện, API log `400` với `durationMs: 0` | `SupabaseGateway.paymentRpc` chỉ chuyển các hàm trong allowlist; route mới quên thêm tên hàm | Thêm tên RPC vào allowlist trong `apps/api/lib/src/supabase_gateway.dart` và test gateway thật, không chỉ gateway giả |
| 15 | Workflow **Deploy production** fail ở bước `Upload source and deploy` sau khi build xong 3 image, production giữ nguyên bản cũ (08/12/2026, `main-202612081616-18ae1e53`) | `/opt/picket/deploy/admin-worker` thuộc `root` do lần deploy tay 07/12 chạy bằng `sudo`; workflow chạy bằng `ubuntu` nên rsync code worker mới bị `Permission denied` | `sudo chown -R ubuntu:ubuntu /opt/picket/deploy/admin-worker` rồi chạy lại workflow; deploy tay không chạy `release.sh` bằng `sudo` |

Hàm `set_var` (chạy trong phiên `sudo -s` trên VPS; ký tự nhập không hiện, giá trị
không vào lịch sử shell):

```bash
set_var() { read -rsp "$1: " v; echo; f=/opt/picket/deploy/.env.production; grep -v "^$1=" "$f" > "$f.tmp"; printf "%s='%s'\n" "$1" "$v" >> "$f.tmp"; cat "$f.tmp" > "$f"; rm "$f.tmp"; unset v; }
```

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
age --decrypt -i picket-db-backup-x25519.key -o picket.dump picket-db-<UTC>.dump.age
sha256sum picket-db-<UTC>.dump.age               # so với cột sha256 trong backup_runs
pg_restore --list picket.dump | head            # xem nội dung
pg_restore --no-owner --no-privileges --dbname "<chuỗi kết nối DB đích>" picket.dump
```

Diễn tập khôi phục vào Postgres trống (đã làm ngày 07/12/2026 với bản
`picket-db-20261207T013304Z`; kết quả: 127 bảng, số dòng `auth.users`, `profiles`,
`transactions`, `wallets` và `schema_migrations` khớp production):

```bash
docker run -d --name picket-restore-test -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
docker cp picket.dump picket-restore-test:/tmp/picket.dump
# Postgres thường không có sẵn role của Supabase; policy RLS cần chúng
docker exec picket-restore-test psql -U postgres -c "do \$\$ declare r text; begin foreach r in array array['anon','authenticated','service_role','supabase_auth_admin','supabase_storage_admin','authenticator','supabase_admin','dashboard_user','pgbouncer'] loop execute format('create role %I nologin', r); end loop; end \$\$;"
docker exec picket-restore-test pg_restore --no-owner --no-privileges -U postgres -d postgres /tmp/picket.dump
docker rm -f picket-restore-test && rm picket.dump   # bản giải mã chứa dữ liệu người dùng
```

Lỗi duy nhất được phép là `schema "public" already exists`. Khôi phục vào một project
Supabase mới thì không cần tạo role.

### Triển khai bằng image từ GHCR

Workflow `Publish production images` chạy thủ công hoặc khi push tag `v*` và
đẩy hai image `picket-web` và `picket-api` lên GitHub Container Registry. Trước lần chạy đầu, cấu
hình ba repository variables `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`
và `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; đây đều là cấu hình public được đóng
vào bundle web, không dùng Supabase secret key.

Trên VPS, đặt `PICKET_WEB_IMAGE` và `PICKET_API_IMAGE` trong `deploy/.env.production` theo đúng
tag immutable, đăng nhập GHCR nếu package chưa public, rồi cập nhật mà không
build lại trên VPS:

```bash
docker compose --env-file deploy/.env.production -f compose.production.yml pull web api
docker compose --env-file deploy/.env.production -f compose.production.yml up -d --no-build web api
docker compose -f compose.production.yml ps
```

Không dùng tag `latest` cho production. Tag phiên bản giúp rollback bằng cách
đổi lại hai biến image và chạy lại `pull`/`up -d --no-build`.

Worker profile `admin` có thể ghim riêng bằng `PICKET_ADMIN_WORKER_IMAGE`.
Lượt PayOS/PIN ngày 04/11 đã deploy API/web/worker theo tag riêng và giữ Play
Billing; xem [bằng chứng, backup và lưu ý rollback phiên PIN](../docs/PAYOS_PRODUCTION_DEPLOYMENT_20261104.md).
