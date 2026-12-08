# Vận hành admin platform Picket

Ngày 28/10/2026. Source triển khai: Next.js admin/Auth → Dart Frog → Supabase. Migrations: `20261027182538_admin_platform.sql` và `20261028060909_admin_lookup_audit.sql`. Đây là hướng dẫn triển khai và phục hồi. Lần rollout production ngày 28/10 được xác nhận riêng trong báo cáo nghiệm thu.

## Cấu hình

- Web chỉ nhận URL API, URL Supabase và publishable key. Không đưa secret/service-role/Google credential vào `NEXT_PUBLIC_*` hoặc `EXPO_PUBLIC_*`.
- API và admin-worker cần `SUPABASE_SECRET_KEY` phía server. `ADMIN_TELEMETRY_ENABLED` mặc định false.
- Worker chạy profile `admin`, 192 MiB / 0,25 CPU, non-root, filesystem chỉ đọc; `/state` ghi checkpoint, `/logs` chỉ đọc log đã redaction, `/tmp` tmpfs 16 MiB.
- `PLAY_REPORTS_BUCKET`: private Google Play report bucket, chỉ điền URI bucket thực đã kiểm chứng. Chưa có monthly report thì để trống và dashboard hiển thị chưa cấu hình.
- `PLAY_VITALS_ENABLED=false`, `PLAY_FINANCIAL_ENABLED=false` cho đến khi API/quyền/báo cáo thực được xác minh. Vitals dùng Reporting API, installs/sales dùng private CSV; không thay thế nguồn cho nhau.
- Credential Google chỉ ở `deploy/secrets/play-reporting.json` trên server, mount read-only. Không commit thư mục này.
- `ADMIN_SMTP_PROBE` chỉ kiểm tra TLS transport, không xác nhận giao email tới inbox. Backup probe chỉ kiểm tra file mới nhất; không thay thử restore.

## Trình tự rollout

1. Chạy tests/lint/typecheck, build web/API/worker, kiểm migration trên PostgreSQL 17 cô lập. Lưu ảnh và kết quả trong một thư mục artifact.
2. Kiểm tra migration remote/local và chỉ có migration dự kiến đang chờ. Sao lưu schema/data bằng quy trình backup hiện hành, kiểm file và diễn tập restore trên môi trường cô lập. Không in credential vào log.
3. Build image có tag bất biến, chuẩn bị landing đã kiểm checksum APK. Giữ image/config cũ và tất cả URL APK cũ.
4. Triển khai bản Edge `admin-user-action` trả 410 trước hoặc cùng cutover để không còn đường thao tác cũ bỏ qua MFA. Triển khai `_shared/google_play.ts` cùng các Edge Functions dùng nó sau migration metadata mới. Không thay giá/gói hoặc hoàn tiền.
5. Apply migration bằng Supabase CLI chuẩn để có migration history. Migration thêm role mặc định owner cho staff hiện có; không tự thêm tài khoản hoặc gỡ MFA.
6. Cập nhật API và web gần nhau trong cửa sổ vận hành. Các RPC admin cũ bị thu hồi execute nên web cũ không được giữ lâu sau migration. Consumer client cũ vẫn được Auth/API kiểm tra tài khoản; admin phải dùng web.
7. Caddy `adapt --validate` trước reload. Collector `/events` cùng origin; CSP connect-src self; log chỉ lưu đường APK allowlist, loại query/header/IP. Không đọc log chưa được lọc để nhập analytics.
8. Bật profile admin-worker, xác minh probe/checkpoint/nguồn chưa cấu hình đúng trạng thái. Bật telemetry server sau khi privacy notice đã lên và lựa chọn opt-in có mặt trên client; mặc định mobile tắt. Native phải cập nhật khai báo cửa hàng trước phát hành bản có telemetry.
9. Kiểm HTTPS Auth/admin, role/MFA, endpoint cũ 410, health, worker freshness, log redaction, download toàn bộ APK và SHA. Không bật bảo trì, khóa user thật hay gửi mail hàng loạt để test.

## Kiểm thử và giới hạn nguồn

- SQL suite kiểm vai trò, MFA, owner cuối, idempotency, stale edit, audit trước/sau, independent review, thu hồi session ID, export và health failure/recovery.
- Web fixture dùng Auth giả lập cục bộ, database migration thực và Dart thực. Không chứng minh email thật, Google OAuth thật hoặc TOTP thật đã được nghiệm thu production.
- Stats phân biệt APK click / HTTP200,206 served requests / installs Google. HTTP range có thể tạo nhiều served requests; không tuyên bố số file hoàn tất hoặc số người cài.
- Người dùng hoạt động tính theo telemetry có đồng ý. Phiên bản chưa được quan sát hiển thị trống. Nguồn ngoài không có dữ liệu hiển thị N/A, không điền 0.
- Import tháng chạy lại atomically theo checksum; tháng hiện tại và tháng trước được kiểm lại. Lỗi parse/403 không ghi đè dữ liệu thành công cũ. Giữ timezone gốc.
- Doanh số sales là ước tính theo từng tiền tệ, không phải payout. Purchase cũ chưa có `is_test` giữ unknown đến khi verify lại; chỉ `false` được tính thuê bao thực.
- Nội dung: admin quản lý draft/review/publish và liên kết phiên bản đáp án cloud đã có. Nội dung giáo trình offline trong mobile vẫn cần build app khi sửa. Không tự tuyên bố review tài chính độc lập đã hoàn tất.

## Khoá & model AI (Gemini)

Thêm 07/12/2026 (migration `20261207091246_ai_provider_settings.sql`). Từ 08/12/2026 thẻ **Khoá & model AI** nằm ở mục riêng **Hệ thống › AI & chi phí Gemini** (`/admin/ai`), không còn ở **Cấu hình ứng dụng**. Mục này cần quyền `ai.keys.manage` (owner có sẵn); thao tác lưu cần MFA:

- Nhập khoá mới (để trống nếu chỉ đổi model), chọn model và ghi lý do. Danh sách model lấy trực tiếp từ Google (ListModels bằng khoá đã lưu, chỉ giữ model Gemini sinh được văn bản), không ghi cứng trong code; chưa có khoá hoặc Google không trả danh sách thì nhập mã model. Database chỉ kiểm tra dạng `gemini-…` (migration `20261207102637_ai_provider_live_models`). Mỗi lần lưu, kể cả chỉ đổi model, API gửi thử một yêu cầu sinh nội dung rất nhỏ (khoảng 6 token) bằng khoá mới hoặc khoá đã lưu; Google từ chối thì không lưu gì. Google vẫn liệt kê vài model đã ngừng (07/12/2026: `gemini-2.5-flash-lite` trả 404 cho người dùng mới, migration `20261207101923_ai_provider_retire_25` đã tự chuyển cấu hình 2.5 sang 3.5), nên bước gọi thử này là bắt buộc. Khoá có thể dạng `AIza…` hoặc `AQ.…`. Thẻ chỉ hiện tóm tắt (model đang dùng kèm giá, khoá …4 ký tự cuối và lúc xoay, số model khả dụng); nút **Chỉnh sửa** ở đầu thẻ mở popup gồm lưới model gọn (2 cột trên máy tính, 1 cột trên điện thoại; mỗi ô ghi tên, mã và giá vào/ra, model có lịch đổi giá gắn nhãn "Sắp đổi giá", rê chuột xem chi tiết), ô khoá, lý do và chân popup với nút Huỷ / Lưu cấu hình. Chỉ lưới model có thanh cuộn (mảnh, khi nhiều model hơn khung cao tối đa 248px trên máy tính, 30% màn hình trên điện thoại); ô khoá, lý do và nút luôn đứng yên. Popup ẩn thanh cuộn, trên điện thoại chiếm gần hết chiều rộng; lưu lỗi thì popup mở lại kèm thông báo (08/12/2026: thiết kế lại theo yêu cầu, thay ba ô nhập luôn hiện trên thẻ). Popup chỉ liệt kê model mà khoá đã lưu gọi thử được (kết quả gọi thử lưu đệm 6 giờ) và ghi giá USD mỗi 1M token vào/ra của gói trả phí Standard, đọc từ trang giá công khai của Google (lưu đệm 6 giờ, không ghi cứng); model chưa có trên trang giá ghi "Chưa có giá trên trang Google". Popup sắp xếp theo giá đầu vào tăng dần và có link tới trang giá gốc. Admin theme tối đã chỉnh màu nút, chip, ô nhập để đủ tương phản (07/12/2026). Lịch sử thay đổi phân trang phía server (`?ailog=`, 5 dòng/trang) giống thẻ xác thực OTP.
- Khoá nằm trong Supabase Vault (`picket_ai_gemini_key`), bảng `ai_provider_settings` chỉ giữ 4 ký tự cuối; lịch sử thay đổi không chứa khoá. Trình duyệt không bao giờ nhận lại khoá.
- `learning-worker` đọc khoá/model qua `ai_provider_runtime` mỗi phút, nên đổi có hiệu lực trong khoảng 1 phút, không cần SSH hay khởi động lại. Chưa lưu khoá nào thì worker dùng `GEMINI_API_KEY`/`GEMINI_MODEL` trong env như trước.
- Khoá phải thuộc project Google Cloud **PicKet `picket-510311`** (đang ở billing Prepay, trừ credit "Prepay – AI Studio"). Khoá của project không bật billing là free tier: giới hạn rất thấp và Google được dùng nội dung để cải thiện sản phẩm.
- Sau khi xoay: xoá khoá cũ trong Google AI Studio › API Keys.

### Chi phí Gemini (08/12/2026)

Migration `20261208135508_ai_usage_costs.sql` (đã áp production 08/12/2026 qua Supabase MCP), route `GET/POST /v1/admin/ai-usage`. Phần đầu mục **AI & chi phí Gemini**:

- Bố cục giống trang **Tài chính**: dòng giải thích, thanh chọn kỳ 7 / 30 / 90 ngày (theo ngày Việt Nam) kèm nút **Bảng giá Google**, rồi 5 ô KPI: chi phí tháng này (kèm thanh tiến độ so với ngân sách), dự kiến cuối tháng (chi phí từ đầu tháng chia số ngày đã qua, nhân số ngày của tháng), chi phí trong kỳ và trung bình mỗi lượt quét, lượt gọi Gemini (lỗi, lượt Học tài chính), token vào / ra (viết gọn 4,7k, 1,2 tr).
- **Biểu đồ chi phí** là biểu đồ đường giống biểu đồ doanh thu; rê chuột hoặc chạm vào một ngày sẽ hiện thẻ ghi thứ, ngày, chi phí ước tính, lượt quét, lỗi, token vào/ra và lượt Học tài chính. Dưới biểu đồ, thẻ **Theo model** (phân trang 5 model/trang, `?modelPage=`) nằm cạnh thẻ **Ngân sách tháng** trên máy tính; dưới 1100px hai thẻ xếp chồng. Cuối trang là thẻ **Khoá & model AI**.
- **Chi phí là ước tính (USD)** = token PicKet đã ghi lại × bảng giá Google hiện tại (cùng nguồn giá với popup chọn model, lưu đệm 6 giờ). Hoá đơn thật vẫn xem ở Google AI Studio hoặc Cloud Billing. Chỉ OCR hoá đơn (`receipt_ai_scans`) có token; Học tài chính chỉ đếm lượt (`learning_ai_daily_usage`, tối đa 100 lượt/ngày, mỗi lượt vài trăm token), nên không tính tiền phần này. Lần gọi thử khi lưu khoá/model và mọi lệnh gọi bằng cùng khoá ngoài PicKet không được tính. Model chưa có trên trang giá Google thì ghi "Chưa có giá" và không cộng tiền.
- **Ngân sách tháng** (USD, để trống để tắt): nút **Đặt ngân sách** mở popup gồm số tiền và lý do; cần MFA và kiểm tra revision chung với cấu hình khoá/model. Mỗi lần đổi được ghi vào lịch sử của thẻ khoá. Khi chi phí tháng đạt 80% ngân sách, hoặc dự kiến cuối tháng vượt ngân sách, trang hiện cảnh báo vàng; đạt 100% thì hiện cảnh báo đỏ. Ngân sách chỉ để cảnh báo, không chặn lệnh gọi Gemini; muốn chặn thì đặt giới hạn trong Google Cloud. Bot Telegram của chủ dự án nhắn khi chạm 50%, 80% và 100% (xem [TELEGRAM_ALERTS](TELEGRAM_ALERTS.md)). Ô số tiền chỉ nhận số lớn hơn 0, tối đa 100.000 USD, hai chữ số thập phân, dấu chấm hoặc phẩy; chữ, dấu trừ và `e` bị lọc ngay khi gõ, và API, SQL cũng từ chối 0 (migration `20261208152839_ai_budget_telegram`, 08/12/2026).
- **Lượt gọi và lịch sử đồng bộ** (08/12/2026, migration `20261208152905_ai_usage_google_sync`): KPI **Tổng lượt gọi Gemini** cộng lượt quét hoá đơn, Học tài chính và các lượt đã đồng bộ từ Google AI Studio (bảng `ai_usage_external`, gồm cả lượt lỗi). Lịch sử 07–08/12/2026 đã ghi để tổng khớp trang Usage của Google (336 lượt, 172.256 token vào, 48.345 token ra); các lượt PicKet gọi sau đó tự cộng thêm. Lượt gọi ngoài app (thử model trên máy dev) không tự ghi.
- **Giới hạn chi phí API** (thẻ Google Cloud): nhập tay giới hạn VND đã đặt trên Google (nút sửa cần MFA và lý do). Thẻ so với chi phí thật Google tính trong tháng, lấy từ Budget **PicKet Gemini API** của billing account Firebase Payment (chỉ project PicKet, dịch vụ Gemini API, ₫150.000/tháng, ngưỡng 50/80/100%). Budget gửi số liệu qua topic Pub/Sub `projects/picket-510311/topics/gemini-billing-budget`; admin-worker kéo từ subscription `gemini-billing-budget-worker` mỗi 5 phút (biến `GCP_BILLING_SUBSCRIPTION`) và lưu bằng RPC `ai_google_billing_record`. Google báo chậm vài giờ đến 1 ngày; khi chưa có số liệu thẻ hiện **Chờ Google báo**.
- Nút **Đặt ngân sách** / **Đổi ngân sách** là nút lớn tô màu chủ đạo kèm dòng phụ giải thích ngưỡng cảnh báo; nút **Chỉnh sửa** của thẻ khoá là nút viên thuốc nhạt. Mỗi nút có icon riêng trong vòng tròn: đồng hồ đo (`budget`) và chìa khoá (`key`). Thanh bên dùng icon riêng cho **AI & chi phí Gemini** (`ai-cost`, sao lấp lánh kèm đồng xu) và **Sổ doanh thu** (`ledger`, cuốn sổ), không còn trùng icon với **Tài chính**. Các icon mới vẽ cùng kiểu nét 1.7, đầu tròn, màu theo chữ như bộ icon admin cũ (08/12/2026).
- Giao diện responsive: ô KPI tự chia cột theo bề rộng (5 ô một hàng trên máy tính rộng, 1 cột trên điện thoại); bảng model chuyển sang dạng thẻ trên điện thoại; popup hiện dạng sheet từ dưới lên. Mở popup không còn làm trang nở rộng khi thanh cuộn bị ẩn (08/12/2026, áp dụng cho mọi popup admin).

## Quyền và phục hồi

Mọi mutation cần lý do và aal2, kiểm role mới ở SQL. Không cho admin đọc/sửa nội dung tài chính riêng tư. Thay role có hiệu lực với request tiếp theo. Thu hồi phiên dùng denylist session ID; refresh cùng ID vẫn bị chặn, đăng nhập mới được tạo phiên mới nếu tài khoản không bị khóa.

Mobile kiểm policy trước khi mở các provider dữ liệu, kiểm lại khi foreground/token đổi. Khi offline, chỉ user thường đã xác minh có allowance theo owner tối đa 24 giờ; thay role lúc thiết bị hoàn toàn offline chỉ được nhận biết khi kết nối lại hoặc hết hạn allowance. API online luôn kiểm role hiện hành. Không xóa outbox chưa đồng bộ để thực thi policy; giữ dữ liệu cách ly theo owner tránh mất dữ liệu.

Nếu mất owner/MFA: quy trình khôi phục danh tính do chủ dự án quản lý qua Supabase, có ghi nhận vận hành; không có nút bypass công khai. Last-owner guard ngăn gỡ owner cuối qua UI.

## Rollback

- Dừng worker và tắt collector flag nếu phát hiện nhập dữ liệu không đúng. Giữ checkpoint/log bằng chứng.
- Revert API/web/Caddy về image/config trước đã lưu. Không khôi phục Edge thao tác legacy nếu điều đó mở lại bypass MFA; dùng trang bảo trì admin tạm thời thay vì tái mở quyền cũ.
- Migration là additive nhưng revocation và account policy thay hành vi: không drop bảng/audit để rollback. Ưu tiên forward fix theo migration mới. Nếu cần full DB restore, chỉ thực hiện trong cửa sổ đã chốt với backup đã verify; sẽ ảnh hưởng dữ liệu sau thời điểm backup.
- Restore rehearsal cô lập ngày 28/10 đã kiểm dump custom-format, canary và chạy lại admin SQL suite; bằng chứng local `postgres17-restore*.log`. Không suy thành backup production đã được restore.

## Cập nhật code production lần sau

Dùng source đã review tại commit/tag bất biến, chạy quality gates, build image, áp migration được kiểm trước, cập nhật compose/image tags rồi kiểm health và UI. `git push` chỉ chuyển source lên GitHub; không tự triển khai nếu không có pipeline deploy. Không dùng `git pull` trực tiếp đè working tree server hoặc đưa `.env`, key ký APK vào image/source. Các lệnh và tag cụ thể của lần rollout phải được lưu trong báo cáo release.


## Trạng thái image production gần nhất

API/admin platform giữ baseline triển khai `admin-20261028`; web image hiện tại là `picket-web:web-20261101-responsive-839e5cb-01`. Lượt 01/11 chỉ cập nhật web container, không redeploy API/database/OCR. Báo cáo có release ID, nguồn, phạm vi và rollback tại [web production 01/11](../.artifacts/picket-web-prod-20261101/DEPLOYMENT.md). Worker dùng image `picket-admin-worker`. File cấu hình production là `compose.production.yml`, phải chỉ rõ `-f`.

Với rollout API/admin đã được phê duyệt, source và migration phải theo release cụ thể; không coi web image mới là API image. Lệnh stack đầy đủ dưới đây chỉ dùng khi chủ đích cập nhật các service liệt kê:

```sh
cd /opt/picket
docker compose --env-file deploy/.env.production -f compose.production.yml --profile admin up -d --no-build --no-deps api web caddy admin-worker
```

Lệnh này chỉ chuyển sang image đã build/kiểm, không tự lấy source mới từ GitHub. Mỗi lần cập nhật: kiểm source/commit → tests/build → backup → migration → cập nhật tag image trong env server → lệnh trên → HTTPS/probe/screenshot. Giữ env và credential trên server. Backup cấu hình trước rollout nằm tại `deploy/admin-rollbacks/20261028` với quyền hạn chế; không đưa thư mục này vào Git.

Từ 07/12/2026 landing chạy trên Cloudflare Worker `picket-landing`, APK và `release.json` nằm trong R2; landing đang công bố APK 1.6.0 (43). Phát hành APK mới từ trang quản trị (**Cấu hình ứng dụng › Phát hành APK landing**), không cần build lại landing. Chi tiết: [landing README](../apps/landing/README.md) và [VPS_DEPLOYMENT](../deploy/VPS_DEPLOYMENT.md). Sao lưu DB hằng ngày do `admin-worker` thực hiện; cấu hình ở **Cấu hình › Sao lưu cơ sở dữ liệu**.
