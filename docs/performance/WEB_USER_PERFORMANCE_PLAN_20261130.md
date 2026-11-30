# Kế hoạch tăng tốc các trang người dùng trên web (2026-11-30)

## 1. Bối cảnh

Người dùng phản ánh: bấm các mục ở thanh bên của không gian cá nhân (`/dashboard`, `/transactions`, `/accounts`, `/budgets`, `/insights`, `/forecast`…) tải rất chậm, trong khi các trang quản trị (`/admin/...`) chuyển gần như tức thì. Tài liệu này ghi lại nguyên nhân gốc (có dẫn chứng mã nguồn), các sửa đổi đã thực hiện, số liệu đo được, các phương án bộ nhớ đệm đã nghiên cứu và lộ trình tiếp theo.

Phạm vi: `web/` (Next.js 16.4.6, App Router), `apps/api` (Dart Frog), `supabase/`. Không chạm `apps/mobile`, phần thanh toán (`billing`) và `onboarding`.

## 2. Vì sao trang quản trị nhanh hơn

Hai phía có kiến trúc điều hướng gần như giống nhau: cùng `requireApiSession()` bọc trong `cache()` của React, cùng cơ chế làm nóng (prefetch đầy đủ khi trình duyệt rảnh), cùng `staleTimes` 300 giây và cùng liên kết thanh bên có `prefetch` theo ý định (rê chuột/chạm). Khác biệt nằm ở **chi phí của mỗi lần dựng một trang** và ở **việc bộ nhớ đệm phía trình duyệt bị xóa sạch sau mỗi lần ghi**.

### 2.1 Mỗi yêu cầu API của người dùng tốn gấp đôi số lượt gọi Supabase

- `apps/api/routes/v1/_middleware.dart` (dòng 13–31 trước khi sửa): mọi route `/v1/*` không phải quản trị đều gọi `gateway.accountAccess(token)` trước khi chạy handler. Hàm này (`supabase_gateway.dart`, `adminRpc`) gọi `authenticate()` → `GET /auth/v1/user`, rồi `POST /rest/v1/rpc/account_access`.
- Sau đó handler lại gọi `authenticate()` lần nữa (ví dụ `listTransactions`, `listAccounts`, `currentProfile` trong `supabase_gateway.dart`), rồi mới truy vấn dữ liệu.
- Tổng cộng: **4 lượt gọi tuần tự tới Supabase cho mỗi yêu cầu API của người dùng**, trong khi `/v1/admin/*` bỏ qua middleware nên chỉ tốn **2 lượt** (`authenticate` + một RPC `admin_portal`).
- Ngoài ra mỗi `SupabaseGateway` tự tạo `http.Client()` mới và đóng ngay sau yêu cầu (`SupabaseGateway(...)` dòng 35–37, `close()` dòng 2331). Middleware và handler dùng hai gateway khác nhau nên **mỗi yêu cầu mở hai kết nối TCP + TLS mới** tới Supabase, không tái sử dụng kết nối.

### 2.2 Trang người dùng gọi nhiều yêu cầu, và gọi tuần tự

- Trang quản trị: `admin/[section]/page.tsx` → `AdminModule` gọi **một** RPC tổng hợp `admin_portal` cho mỗi mục.
- Trang người dùng: `web/src/core/finance/load-transactions.ts` (trước khi sửa) đọc **toàn bộ lịch sử giao dịch**, mỗi trang 100 dòng, **lần lượt từng trang một**. Hàm này được dùng ở 11 trang: tổng quan, giao dịch, ví, ngân sách, thống kê, dự báo, đối soát, hộp kiểm tra, chi tiết/hoàn tiền/chia giao dịch, cùng bảng thông báo. Người dùng có 1.000 giao dịch phải chờ 10 yêu cầu nối tiếp, mỗi yêu cầu lại tốn 4 lượt gọi Supabase như mục 2.1.
- `web/src/core/finance/load-spending-splits.ts` (trước khi sửa): đọc phần chia giao dịch theo từng nhóm 25 mã, **tuần tự** (ngân sách, thống kê, thông báo).
- `web/src/app/(finance)/dashboard/page.tsx` dòng 27–37 và `forecast/page.tsx` dòng 12–15 (trước khi sửa): chờ xong `Promise.all` rồi mới gọi `loadForecast` → `api.forecastSettings` — một thác nước không cần thiết.

Ước lượng đường găng khi dựng `/dashboard` cho người dùng có 1.000 giao dịch (trước khi sửa): `accountAccess` (2 lượt) + 10 trang giao dịch × 4 lượt + `forecastSettings` (4 lượt) ≈ **46 lượt gọi Supabase nối tiếp**, chưa kể bắt tay TLS. Một trang quản trị: `accountAccess` (2) + `admin_portal` (2) ≈ **4 lượt**.

### 2.3 Bộ nhớ đệm phía trình duyệt bị xóa sau mỗi lần ghi và không được làm nóng lại

- Mọi thao tác ghi của người dùng đi qua `createFinanceFetch` (`web/src/core/finance/finance-fetch.ts`) và gọi `revalidateTag` (`finance-cache.ts`). Đồng bộ thời gian thực (`finance-realtime.tsx`) cũng gọi server action `refreshFinance` (`refresh-finance.ts`), trong đó có `revalidateTag`.
- Trong Next.js 16.4.6, khi một server action có revalidate, bộ định tuyến phía trình duyệt **xóa toàn bộ bộ nhớ prefetch** (`node_modules/next/dist/client/components/router-reducer/reducers/server-action-reducer.js`, đoạn gọi `invalidateEntirePrefetchCache`, kèm chú thích “TODO: Evict only segments with matching tags and/or paths”). Tài liệu chính thức cũng ghi: bộ đệm phía khách bị vô hiệu bởi `revalidateTag`, `revalidatePath`, `updateTag`, `router.refresh` hoặc ghi cookie.
- Effect làm nóng trong `finance-realtime.tsx` (trước khi sửa, phụ thuộc `[router, targets]`) **chỉ chạy một lần khi tải trang**. Sau lần ghi đầu tiên (thêm một giao dịch, hoặc nhận một sự kiện realtime), mọi trang đã làm nóng bị xóa và không bao giờ được làm nóng lại; mỗi cú bấm thanh bên sau đó là một lần dựng nguội với toàn bộ chi phí ở mục 2.1–2.2. Trang quản trị ít ghi nên hiếm khi gặp tình huống này.

### 2.4 Những điểm đã kiểm tra và không phải nguyên nhân chính

- `getClaims()` trên web: dự án Supabase dùng khóa ký bất đối xứng ES256 (đã kiểm tra `https://<project>.supabase.co/auth/v1/.well-known/jwks.json`), nên `getClaims()` kiểm tra JWT cục bộ, không gọi mạng. `getSession()` chỉ đọc cookie.
- `requireApiSession` đã được bọc `cache()` nên layout và page dùng chung một lần kiểm tra trong cùng yêu cầu.
- Chỉ mục cơ sở dữ liệu: `transactions_active_owner_occurred_idx (user_id, occurred_at desc, id desc) where deleted_at is null` (`supabase/migrations/202610080002_incremental_transactions.sql`) khớp đúng truy vấn liệt kê; chính sách RLS dùng `(select auth.uid())` nên không bị đánh giá lại theo từng dòng.
- `AnnouncementBanner` đã nằm trong `Suspense`; bảng thông báo chỉ tải khi mở menu.
- Đã có bộ nhớ đệm dữ liệu 15 giây theo phiên (`force-cache` + thẻ theo băm của token) cho các lượt đọc lặp lại.

## 3. Những thay đổi đã thực hiện

### 3.1 API (`apps/api`)

1. **Ghi nhớ xác thực trong phạm vi một yêu cầu** (`withRequestAuthMemo` trong `lib/src/supabase_gateway.dart`, dùng ở `routes/v1/_middleware.dart`). Khi middleware đã xác thực token qua `/auth/v1/user`, handler của cùng yêu cầu dùng lại kết quả thay vì gọi lại. Bản ghi nhớ chỉ tồn tại trong `Zone` của một yêu cầu, chỉ áp dụng cho đúng chuỗi token đó, và không bao giờ lưu kết quả bị từ chối. Mỗi yêu cầu API của người dùng giảm từ 4 xuống 3 lượt gọi Supabase. Không thay đổi mô hình bảo mật: kiểm tra khóa tài khoản `account_access` vẫn chạy ở mọi yêu cầu.
2. **Một HTTP client giữ kết nối cho mỗi isolate** (`_sharedSupabaseClient`, `idleTimeout` 10 giây). Gateway không truyền client sẽ dùng client chung; `close()` không đóng client chung. Client truyền vào hoặc client do `http.runWithClient` cung cấp (kiểm thử) giữ nguyên hành vi cũ. Tránh hai lần bắt tay TCP + TLS mỗi yêu cầu.
3. Kiểm thử mới: `apps/api/test/request_auth_memo_test.dart` (6 ca: không có bản ghi nhớ thì luôn xác thực; cùng token trong một yêu cầu chỉ xác thực một lần dù qua hai gateway; token khác thì xác thực lại; bản ghi nhớ không vượt qua yêu cầu; token bị từ chối không được ghi nhớ; đóng gateway không làm hỏng client chung).

### 3.2 Web (`web/`)

1. `src/core/finance/load-transactions.ts`: đọc trang theo các vòng tăng dần 1, 1, 2, 4, 4… (tối đa 4 yêu cầu song song). Lịch sử ngắn vẫn chỉ tốn 1–2 yêu cầu; lịch sử dài không còn phải chờ từng trang; lãng phí tối đa 3 yêu cầu sau trang cuối. Giữ nguyên thứ tự, loại trùng theo mã, và vẫn báo lỗi nếu bất kỳ trang nào thất bại (không bao giờ tính số dư trên dữ liệu thiếu). Với 1.000 giao dịch: từ 10 vòng nối tiếp còn 5 vòng; với 2.050 giao dịch: từ 21 vòng còn 8 vòng.
2. `src/core/finance/bounded-parallel.ts` (`mapBounded`) và `load-spending-splits.ts`: đọc các nhóm 25 mã song song tối đa 4 nhóm, giữ thứ tự.
3. `src/features/forecast/load-forecast.ts` (`loadForecastSettings`), `dashboard/page.tsx`, `forecast/page.tsx`: bắt đầu tải cài đặt dự báo song song với các lượt đọc khác, bỏ một bậc thác nước.
4. `src/app/(finance)/finance-realtime.tsx`: làm nóng lại các trang chính sau mỗi lần chuyển trang và sau mỗi lần làm mới realtime (`warmGeneration`). Trang nào còn trong bộ đệm thì bộ định tuyến bỏ qua, không gửi yêu cầu; trang bị xóa do một lần ghi sẽ được làm nóng lại khi trình duyệt rảnh (vẫn tôn trọng chế độ tiết kiệm dữ liệu và mạng 2G).
5. Kiểm thử mới/cập nhật: `web/test/load-transactions.test.mjs` (thêm 3 ca: lịch sử ngắn không đọc thừa, lịch sử dài đọc song song có giới hạn và đúng thứ tự, số dòng chia hết cho kích thước trang), `web/test/user-navigation-performance.test.mjs` (4 ca).

### 3.3 Ước lượng hiệu quả (đường găng khi dựng một trang)

| Kịch bản | Trước | Sau |
|---|---|---|
| Một yêu cầu API người dùng | 4 lượt Supabase + 2 bắt tay TLS | 3 lượt, kết nối được tái sử dụng |
| `/dashboard`, 1.000 giao dịch | ≈ 2 + 10×4 + 4 = 46 lượt nối tiếp | ≈ 2 + 5×3 = 17 lượt nối tiếp |
| `/budgets`, 150 khoản chi trong tháng | 2 vòng giao dịch + 6 vòng chia nối tiếp | 2 vòng giao dịch + 2 vòng chia |
| Bấm thanh bên sau khi vừa thêm giao dịch | dựng nguội mọi trang | trang đã được làm nóng lại khi rảnh |

Các con số trên là số lượt gọi trên đường găng, suy ra từ mã nguồn. Độ trễ thực tế phụ thuộc thời gian khứ hồi VPS ↔ Supabase (cả hai ở Singapore) và thời gian xử lý của GoTrue/PostgREST. Đo từ máy phát triển ở Việt Nam tới Supabase: kết nối ≈ 58–77 ms, TLS thêm ≈ 70 ms, phản hồi `/auth/v1/health` ≈ 200 ms tổng; từ VPS sẽ thấp hơn nhiều, nhưng mỗi lượt vẫn gồm thời gian xử lý phía máy chủ.

## 4. Kết quả kiểm tra

- `apps/api`: `dart analyze` không lỗi; `dart test` 261/261 đạt.
- `web`: 149/149 kiểm thử `node --test` đạt; `eslint` 0 lỗi (13 cảnh báo có sẵn, không thuộc tệp đã sửa); `next typegen && tsc --noEmit` đạt; `next build` (Turbopack, biến môi trường công khai giả lập) đạt, 47 trang, mọi route người dùng vẫn là động (`ƒ`). Next.js 16 không còn in kích thước gói JS theo route nên chưa có số đo kích thước gói; các thay đổi không thêm thư viện phía khách.
- Chưa đo được thời gian thực trên production vì không dùng tài khoản thật; cần đo lại sau triển khai (mục 6).

## 5. Nghiên cứu các phương án tối ưu thêm

Đánh giá theo: lợi ích kỳ vọng, chi phí/độ phức tạp, rủi ro (riêng tư dữ liệu từng người, số dư cũ, đồng bộ nhiều thiết bị) và khuyến nghị.

### 5.1 Xác thực JWT cục bộ trên API thay cho `/auth/v1/user`

- Supabase cho phép kiểm tra JWT bằng khóa công khai (JWKS) khi dự án dùng khóa ký bất đối xứng; lợi ích chính là bỏ lượt gọi mạng tới Auth ([Supabase: JWT Signing Keys](https://supabase.com/blog/jwt-signing-keys), [Supabase: JSON Web Token](https://supabase.com/docs/guides/auth/jwts)). Dự án đang dùng ES256.
- Lợi ích: bỏ thêm 1 lượt mỗi yêu cầu (3 → 2), tương đương trang quản trị.
- Chi phí: thêm thư viện kiểm tra JWT cho Dart, bộ nhớ đệm JWKS có cơ chế làm mới khi xoay khóa.
- Rủi ro: JWT còn hạn vẫn hợp lệ sau khi đăng xuất cho tới khi hết hạn (mặc định 1 giờ). Rủi ro này đã được giảm vì `account_access` vẫn chạy ở mọi yêu cầu (khóa tài khoản có hiệu lực ngay), và PostgREST tự kiểm tra chữ ký khi truy vấn.
- Khuyến nghị: **làm ở giai đoạn 2**, kèm kiểm thử xoay khóa.

### 5.2 Endpoint tổng hợp cho từng màn hình (giống `admin_portal`)

- Ví dụ `GET /v1/finance/overview?month=` trả về số dư ví, tổng thu/chi tháng, chi theo danh mục (đã tính phần chia) và giao dịch gần đây trong một RPC Postgres.
- Lợi ích: lớn nhất trong các phương án. Bỏ việc tải toàn bộ lịch sử giao dịch về Next.js chỉ để cộng số dư; một màn hình còn 1 yêu cầu API.
- Chi phí: trung bình–cao (RPC mới, hợp đồng OpenAPI, kiểm thử pgTAP, sửa nhiều trang).
- Rủi ro: phải giữ đúng quy tắc tính số dư hiện có trong `@picket/domain` (hoàn tiền, chuyển khoản, phần chia); cần kiểm thử đối chiếu với kết quả tính phía web hiện tại.
- Khuyến nghị: **giai đoạn 2, ưu tiên `/dashboard`, `/budgets`, `/insights`**. Trang `/transactions` chuyển sang phân trang thật phía máy chủ (keyset theo `occurred_at, id`) thay vì tải hết rồi lọc.

### 5.3 Phân trang keyset và tăng kích thước trang

- Phân trang theo `offset` phải quét qua các dòng bị bỏ qua; keyset dùng chỉ mục nên ổn định ([PostgREST: Pagination and Count](https://docs.postgrest.org/en/v12/references/api/pagination_count.html), [PostgREST issue #3325](https://github.com/postgrest/postgrest/issues/3325)). PostgREST trên Supabase giới hạn mặc định 1.000 dòng mỗi phản hồi và cắt im lặng ([Supabase discussion #3765](https://github.com/orgs/supabase/discussions/3765)).
- Có thể nâng giới hạn `limit` của `GET /v1/transactions` từ 100 lên 500 (vẫn dưới giới hạn 1.000) để giảm số yêu cầu 5 lần. Cần triển khai API trước web, và web phải có đường lùi khi API cũ trả lỗi 400.
- Khuyến nghị: **giai đoạn 2**, làm cùng 5.2.

### 5.4 Bộ nhớ đệm của Next.js 16 (`use cache`, `cacheComponents`, `staleTimes`)

- `'use cache'` cần bật `cacheComponents`; mỗi chỉ thị nên đi cùng `cacheLife`; vô hiệu bằng `cacheTag` + `updateTag` (đọc-lại-ngay-sau-ghi trong server action) hoặc `revalidateTag(tag, 'max')` ([Next.js: use cache](https://nextjs.org/docs/app/api-reference/directives/use-cache), [Next.js: cacheLife](https://nextjs.org/docs/app/api-reference/functions/cacheLife), [Next.js: Caching](https://nextjs.org/docs/app/getting-started/caching)).
- `'use cache: private'` cho phép đọc cookie trong phạm vi đệm nhưng **không lưu trên máy chủ giữa các yêu cầu ở môi trường production** — chỉ dùng chung trong một yêu cầu và cho bộ định tuyến phía khách (tài liệu đi kèm `next@16.4.6`, `use-cache-private.md`).
- Bật `cacheComponents` (PPR) cho phép trả khung trang tĩnh ngay lập tức rồi truyền dữ liệu theo luồng. Đây là thay đổi lớn: mọi truy cập `cookies()`/`headers()` phải nằm trong `Suspense`, cấu hình `staleTimes` thử nghiệm sẽ được thay bằng `cacheLife`.
- Dự án đang dùng `fetch` với `force-cache` + thẻ theo phiên (tương đương `unstable_cache` về hiệu quả) — đủ cho hiện tại.
- Hạn chế quan trọng: mọi `revalidateTag` trong server action đều xóa **toàn bộ** bộ nhớ prefetch phía khách (mục 2.3). Có thể thay `revalidateTag` trong `refreshFinance` bằng cơ chế nhẹ hơn (ví dụ chỉ `refresh()` và để dữ liệu đệm 15 giây tự hết hạn khi sự kiện đến từ thiết bị khác), nhưng phải chấp nhận số dư có thể cũ tối đa 15 giây.
- Khuyến nghị: **chưa bật `cacheComponents` ngay**; thử ở nhánh riêng ở giai đoạn 3 sau khi có endpoint tổng hợp. Trước mắt giữ `staleTimes` và cơ chế làm nóng lại đã thêm.

### 5.5 HTTP caching / ETag giữa web và API

- API có thể trả `ETag` (băm nội dung) và nhận `If-None-Match` để trả `304`, tiết kiệm băng thông khi dữ liệu không đổi.
- Lợi ích: nhỏ trong kiến trúc hiện tại vì web và API cùng một VPS (băng thông nội bộ rẻ); vẫn phải xác thực và truy vấn để tính ETag, trừ khi có phiên bản dữ liệu (ví dụ `max(row_version)` theo người dùng).
- Rủi ro: thấp; phải luôn kèm `Cache-Control: private, no-store` để Cloudflare không lưu dữ liệu cá nhân.
- Khuyến nghị: **ưu tiên thấp**; có giá trị hơn cho ứng dụng di động qua mạng di động.

### 5.6 Redis/Valkey tự host trên VPS

- Valkey là nhánh của Redis 7.2.4, giấy phép BSD 3 điều khoản, tương thích giao thức Redis; Redis 8 dùng ba giấy phép trong đó có AGPLv3 ([Percona: Redis vs Valkey](https://www.percona.com/blog/choosing-the-right-key-value-store-redis-vs-valkey/), [Better Stack: Valkey vs Redis](https://betterstack.com/community/comparisons/redis-vs-valkey/)). Nếu dùng, chọn Valkey.
- Lợi ích có thể có: (a) bộ đệm dùng chung giữa các isolate của API (hiện mỗi isolate có `TtlCache` riêng); (b) đệm kết quả `account_access`/xác thực vài giây; (c) bộ đệm dữ liệu của Next.js dùng chung nếu chạy nhiều bản sao web.
- Chi phí: thêm một container, bộ nhớ, giám sát, sao lưu cấu hình; mã vô hiệu hóa ở mọi đường ghi (API, worker OCR, ứng dụng di động ghi trực tiếp qua API, trigger Postgres).
- Rủi ro: dữ liệu tài chính cá nhân nằm trong một kho phụ (cần khóa theo người dùng, mã hóa kênh nội bộ, TTL ngắn); số dư cũ giữa nhiều thiết bị nếu bỏ sót một đường ghi; thêm một điểm lỗi.
- Đánh giá: nút thắt hiện tại là **số lượt gọi nối tiếp** và **việc tải toàn bộ lịch sử**, không phải tải trên Postgres. Một tầng Redis không sửa được hai điều đó; endpoint tổng hợp (5.2) và xác thực cục bộ (5.1) mang lại nhiều hơn với rủi ro thấp hơn. Chỉ có một VPS và một bản sao web nên bộ đệm dữ liệu sẵn có của Next.js đã dùng chung.
- Khuyến nghị: **chưa cần Redis lúc này.** Xem xét lại khi (1) chạy nhiều bản sao API/web, (2) có số đo p95 cho thấy Postgres/PostgREST là nút thắt sau khi làm 5.1–5.2, hoặc (3) cần giới hạn tần suất dùng chung giữa các isolate.

### 5.7 Chỉ mục và materialized view trong Postgres

- Chỉ mục cho truy vấn liệt kê giao dịch đã đủ (mục 2.4).
- Materialized view cho tổng hợp theo tháng: làm mới tốn kém và không phù hợp dữ liệu từng người thay đổi liên tục; số dư cũ là rủi ro lớn cho ứng dụng tài chính.
- Phương án tốt hơn khi dữ liệu lớn: bảng tổng hợp theo người dùng + tháng được cập nhật bằng trigger trong cùng giao dịch ghi (luôn nhất quán), hoặc RPC tính trực tiếp trên chỉ mục.
- Khuyến nghị: **giai đoạn 3**, chỉ khi RPC tổng hợp (5.2) đo được chậm với người dùng nhiều dữ liệu. Dùng `EXPLAIN (ANALYZE, BUFFERS)` và báo cáo hiệu năng trong bảng điều khiển Supabase trước khi thêm chỉ mục.

### 5.8 CDN Cloudflare

- Tệp trong `/_next/static/` có băm trong tên và được Next.js trả `public, max-age=31536000, immutable`, nên có thể đệm mạnh ở biên ([Next.js: CDN caching](https://nextjs.org/docs/app/guides/cdn-caching)). Cloudflare mặc định không đệm HTML động; Cache Rules có thể bỏ qua đệm khi có cookie phiên ([Cloudflare: Cache Rules settings](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/)).
- Khuyến nghị: **giai đoạn 1 (cấu hình, không cần mã)** — tạo Cache Rule “Eligible for cache, tôn trọng header gốc” cho `app.picketfinance.com/_next/static/*` và ảnh tĩnh; giữ nguyên bỏ qua đệm cho mọi trang HTML/RSC và toàn bộ `api.picketfinance.com` (dữ liệu cá nhân). Kiểm tra bằng header `cf-cache-status`.

### 5.9 SWR / TanStack Query phía khách

- Cho phép hiển thị dữ liệu cũ ngay rồi làm mới nền, và cập nhật lạc quan sau khi ghi.
- Chi phí: cao — hiện mọi trang là Server Component và mọi lượt đọc phải qua API Dart với token; chuyển sang đọc phía khách cần lộ token cho trình duyệt gọi API trực tiếp (CORS đã có) và viết lại nhiều trang.
- Rủi ro: hai nguồn sự thật (RSC và bộ đệm khách), phức tạp khi đồng bộ realtime nhiều thiết bị.
- Khuyến nghị: **không làm toàn bộ**; chỉ cân nhắc cho các thành phần tương tác cao (ví dụ danh sách giao dịch cuộn vô hạn) sau giai đoạn 2.

### 5.10 Các cải tiến nhỏ khác

- Layout `(finance)/layout.tsx` chờ `api.currentProfile` chỉ để lấy tên hiển thị; có thể truyền promise vào một thành phần khách dùng `use()` trong `Suspense` để khung trang hiện sớm hơn khi tải cứng trang. Lợi ích chỉ khi tải lại toàn trang (layout không dựng lại khi điều hướng trong ứng dụng).
- Bỏ lần làm mới realtime trùng lặp ngay sau một thao tác ghi của chính tab đó (thao tác ghi đã revalidate và trả dữ liệu mới).
- Đo đạc: thêm log thời gian (`Server-Timing`) cho từng lượt gọi Supabase trong API và cho tổng thời gian dựng trang ở Next.js để có p50/p95 thực tế thay vì ước lượng.

## 6. Lộ trình đề xuất

**Giai đoạn 1 — đã làm trong nhánh này, triển khai ngay**
- Ghi nhớ xác thực trong một yêu cầu và client HTTP giữ kết nối (API).
- Đọc giao dịch và phần chia song song có giới hạn; bỏ thác nước cài đặt dự báo; làm nóng lại trang sau khi ghi (web).
- Việc cần làm thêm khi triển khai: triển khai API và web cùng lúc (không phụ thuộc thứ tự); sau triển khai đo lại thời gian chuyển trang trên tài khoản QA nhiều giao dịch; Cloudflare đã đệm sẵn `/_next/static/*` (kiểm tra 30/11/2026: `cf-cache-status: HIT`, `cache-control: public, max-age=31536000, immutable`), không cần thêm Cache Rule.

**Giai đoạn 2a — đã làm tiếp trong nhánh này**
- API trả header `server-timing: app;dur=…` cho mọi yêu cầu (cùng số đo với log `durationMs`), xem được trong DevTools.
- Bộ nhớ đệm token đã xác thực trong tiến trình API: khoá là SHA-256 của token, sống tối đa 30 giây và không quá `exp` của token, tối đa 2000 mục. Một lượt dựng trang gọi API nhiều lần nay chỉ hỏi `/auth/v1/user` một lần, mỗi yêu cầu còn 2 lượt gọi Supabase như trang quản trị. Kiểm tra `account_access` vẫn chạy mọi yêu cầu, mọi truy vấn vẫn gửi token cho PostgREST kiểm chữ ký và hạn. Đánh đổi: phiên vừa đăng xuất ở nơi khác còn được chấp nhận tối đa 30 giây. Cách này thay cho xác thực JWT cục bộ bằng JWKS (cùng hiệu quả, ít mã mật mã hơn).
- Trang giao dịch tối đa 1000 dòng (bằng giới hạn `max_rows` của PostgREST). Web đọc trang 1000 dòng trước, nên đa số lịch sử chỉ cần một yêu cầu; nếu API cũ trả 400 trong lúc triển khai lệch phiên bản, web lùi về trang 100 dòng trong 5 phút.

**Giai đoạn 2b — đã làm trong nhánh này**
- Số dư ví tính trong Postgres: RPC `finance_wallet_balances()` (migration `20261130180000_finance_wallet_balances.sql`, `security invoker` nên RLS của người gọi vẫn áp dụng, dùng chỉ mục `transactions_active_owner_occurred_idx`) và `GET /v1/accounts/balances`. Trang Tổng quan, Ví, Dự báo không còn tải toàn bộ lịch sử chỉ để cộng số dư.
- `GET /v1/transactions` nhận thêm bộ lọc `from`, `to` (mốc thời gian có múi giờ), `kind`, `wallet`, `category`, `ids` (tối đa 100) và `count=exact` (trả `total` từ `Content-Range`). OpenAPI đã cập nhật.
- Web chỉ tải đúng khoảng thời gian cần: Ngân sách, Báo cáo, thông báo chỉ đọc tháng đang xem (kèm giao dịch gốc của các khoản hoàn tiền để chia danh mục đúng); Tổng quan và Dự báo đọc 7 tháng gần nhất (dự báo nhìn lại tối đa 6 tháng), số dư đầu kỳ được "dời gốc" từ số dư thật nên kết quả dự báo không đổi.
- Trang Giao dịch phân trang trong cơ sở dữ liệu (30 dòng, có tổng số) khi không tìm theo chữ; tìm theo chữ vẫn lọc trong web vì cần bỏ dấu tiếng Việt. Trang chi tiết và chia giao dịch đọc đúng một giao dịch theo `ids`.
- Phân trang dùng `offset` có chỉ mục `(user_id, occurred_at desc, id desc)`; keyset chưa cần vì mỗi trang chỉ 30 dòng và người dùng hiếm khi lật quá vài chục trang.
- Tương thích khi triển khai lệch phiên bản: API cũ bỏ qua bộ lọc nên web lọc lại kết quả; thiếu endpoint số dư hoặc RPC (chưa `db push`) thì web tự quay về cộng từ toàn bộ lịch sử như trước; API cũ không trả `total` thì trang Giao dịch lọc trong web như trước. Không có trang nào sai số liệu trong lúc chuyển tiếp.
- Còn đọc toàn bộ lịch sử (ít dùng): đối soát, hộp duyệt, nhập hàng loạt, hoàn tiền, xuất dữ liệu và tìm kiếm theo chữ.
- Thứ tự triển khai khuyến nghị: `db push` → API → web.

**Giai đoạn 3 — khi có số đo cho thấy cần**
- Thử `cacheComponents`/PPR trên nhánh riêng.
- Bảng tổng hợp theo tháng cập nhật bằng trigger nếu RPC tổng hợp chậm.
- Valkey chỉ khi mở rộng nhiều bản sao hoặc Postgres trở thành nút thắt.

## 7. Rủi ro của các thay đổi đã làm

- Đọc song song làm tăng số yêu cầu đồng thời tới API (tối đa 4 cho mỗi lượt dựng trang); tổng số yêu cầu không tăng, lãng phí tối đa 3 yêu cầu ở trang cuối.
- Làm nóng lại sau mỗi lần ghi tạo thêm tải nền (tối đa 11 lượt dựng trang, 2 trang mỗi giây, chỉ khi trình duyệt rảnh, bỏ qua khi tiết kiệm dữ liệu). Hầu hết lượt đọc trùng nhau được bộ nhớ đệm dữ liệu 15 giây theo phiên phục vụ.
- Client HTTP dùng chung: kết nối nhàn rỗi đóng sau 10 giây để tránh dùng lại socket đã bị phía máy chủ đóng.
- Ghi nhớ xác thực trong một yêu cầu không đổi thời điểm phát hiện token bị thu hồi; bộ nhớ đệm token giữa các yêu cầu làm chậm việc này tối đa 30 giây (xem giai đoạn 2a).
