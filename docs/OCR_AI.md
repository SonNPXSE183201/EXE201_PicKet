# OCR hóa đơn hai tầng (ML Kit + Gemini)

Cập nhật **07/12/2026**. Tài liệu này mô tả luồng đọc hóa đơn tự động hai tầng trên nhánh `feat/ocr-gemini-auto`, thay thế hàng đợi PaddleOCR cũ (`services/ocr-provider`, `ocr-worker` và nút "OCR nâng cao").

> **Trạng thái triển khai (07/12/2026):** Backend và cơ sở dữ liệu **đã triển khai lên production**: migration `20261207125644_receipt_ai_scans` đã áp qua Supabase MCP (production có **96 migration**); VPS đã deploy release `ocr-gemini-202612071957-34ba744b` qua `deploy/release.sh` lúc ~20:08 (`api`, `web`, `admin-worker`; `DEPLOY_OK`); hai container orphan `picket-ocr-worker-1` và `picket-ocr-provider-1` đã dừng và gỡ bỏ thủ công. Smoke test xác nhận `POST /v1/ocr/receipt` trả `401` khi không có auth, `GET /v1/ocr/jobs` trả `401`, `/health` trả `200`; `learning-worker` vẫn chạy tag `admin-ai-keys-202612071742-7bc07459`. Bản mobile mới (tự động gọi Gemini) **chưa phát hành** lên Google Play/landing; mới build QA APK `com.picket.mobile.bugqa` `1.6.0 (9000)`.

---

## 1. Luồng xử lý hai tầng

### Tầng 1: ML Kit trên thiết bị (mặc định, không giới hạn)

1. Người dùng chụp ảnh hoặc chọn ảnh từ thư viện tại màn quét (`apps/mobile/src/app/capture/index.tsx`).
2. Ứng dụng chạy ML Kit và parser hóa đơn trực tiếp trên máy: hoạt động offline, không tốn lượt, không gửi ảnh ra ngoài.
3. Kết quả tầng 1 được đánh giá bằng `needsAiReading()` (`apps/mobile/src/core/ocr/receipt-ai.ts`). Tầng 1 được coi là **đạt** khi đồng thời thỏa mãn:
   - không vượt ngân sách thời gian đọc trên máy (`budgetExceeded = false`);
   - không có cờ `needsReview`;
   - có tên cửa hàng (`merchant`), có tổng tiền (`amount`), có ngày (`date`) và có ít nhất 1 món (`lineItems.length > 0`);
   - mọi dòng món đều có độ tin cậy `>= 0,7` và `quantity × unitPrice` khớp `total` (sai số tối đa `max(1, 1%)`).

### Tầng 2: Tự động đọc lại bằng Gemini

1. Khi tầng 1 chưa đạt (hoặc gặp lỗi đọc / chưa qua cổng `canAttachReceipt`), ứng dụng **tự động** kích hoạt tầng 2 mà không cần người dùng bấm nút "OCR nâng cao" (nút này đã được gỡ bỏ), nếu đủ các điều kiện:
   - cờ build `EXPO_PUBLIC_OCR_AI_ENABLED` không đặt `false`;
   - người dùng đã đăng nhập, có kết nối mạng, thuộc gói có hạn mức > 0 (`Plus` hoặc `Pro`) và còn lượt trong tháng;
   - người dùng đã đồng ý gửi ảnh đọc bằng AI.
2. **Đồng ý một lần (One-time consent):** Trước lần gửi ảnh đầu tiên của mỗi tài khoản, ứng dụng hiện hộp thoại giải thích rõ ảnh sẽ được gửi lên máy chủ để AI đọc lại, không lưu ảnh ở bước này và trừ 1 lượt/tháng. Lựa chọn được lưu cục bộ trong `SecureStore` theo từng tài khoản và có thể bật/tắt lại trong tab **Hồ sơ** (`apps/mobile/src/app/(tabs)/profile.tsx`).
3. **Chuẩn hóa ảnh phía app:** Ảnh gốc được thu nhỏ (cạnh dài tối đa `3072 px`, tổng điểm ảnh tối đa `4.200.000 px`, định dạng JPEG chất lượng `0,8`), mã hóa base64 gửi tới `POST /v1/ocr/receipt`, sau đó xóa tệp tạm trên máy.
4. **Hợp nhất và hậu kiểm:**
   - Kết quả Gemini thay thế tầng 1 theo từng trường; trường nào Gemini trả `null` thì giữ giá trị tầng 1 (nếu có). Tổng thanh toán không bao giờ được tự suy bằng cách cộng các món.
   - Bỏ các dòng tùy chọn không có giá (ví dụ `- Ít đường`, đơn giá và thành tiền đều `0` hoặc `null`).
   - Nếu hóa đơn không in đơn giá hoặc số lượng, app chỉ suy ra từ hai trường còn lại để hiển thị và hạ độ tin cậy dòng để người dùng kiểm tra; nếu `số lượng × đơn giá ≠ thành tiền` thì gắn cờ cảnh báo, không tự sửa.
   - Gắn cảnh báo nếu tổng các món lệch tổng thanh toán (sau khi tính chiết khấu, thuế, phí) hoặc hóa đơn dùng ngoại tệ khác `VND` (Picket chỉ lưu `VND`).
5. **Màn kiểm tra trước khi lưu:** Người dùng kiểm tra và sửa trực tiếp tên cửa hàng, ngày, tổng tiền, cũng như **từng ô của từng dòng món** (tên, số lượng, đơn giá, thành tiền), thêm hoặc xóa món trước khi tiếp tục sang tạo giao dịch. Ứng dụng không bao giờ tự lưu.
   - Giao diện (cập nhật 07/12/2026): mỗi món hiện như một dòng hoá đơn in (tên, `số lượng × đơn giá`, thành tiền); chạm vào dòng để mở khung sửa, bấm **Xong** để thu gọn. Dòng có `số lượng × đơn giá ≠ thành tiền` hoặc độ tin cậy thấp tự mở sẵn. Cuối danh sách so **Cộng các món** với tổng tiền in trên hoá đơn và báo "Khớp" hoặc "Lệch X đ" theo thời gian thực (chỉ cảnh báo, không thay tổng tiền). Thông báo đã đọc bằng AI và số lượt còn lại hiện ở đầu màn.

---

## 2. Hạn mức và quy tắc tính lượt (Quota)

Triển khai trong migration `supabase/migrations/20261207125644_receipt_ai_scans.sql` (migration thứ 96 trong source).

| Gói | ML Kit trên máy | Gemini tự động / tháng |
| --- | --- | --- |
| **Free** | Không giới hạn | **0 lượt/tháng** (chỉ đọc trên máy) |
| **Plus** | Không giới hạn | **30 lượt/tháng** |
| **Pro** | Không giới hạn | **100 lượt/tháng** |

- **Chu kỳ:** Tính theo **tháng dương lịch giờ Việt Nam** (`Asia/Ho_Chi_Minh`), làm mới từ 00:00 ngày 1 hằng tháng (`picket_private.ocr_month_start()`).
- **Cột cấu hình:** Bảng `public.plan_limits` giữ nguyên tên cột `ocr_fallback_daily_limit` để tương thích ngược, nhưng từ migration này giá trị được hiểu là hạn mức theo tháng và bị giới hạn trên bởi trần gói `0 / 30 / 100` trong `picket_private.plan_ocr_limit()`. Migration tự đặt lại gói `free` về `0` và ghi log vào `public.plan_limits_audit`.
- **Giữ lượt và chốt lượt:**
  1. Trước khi gọi Gemini, API dùng JWT người dùng gọi `public.reserve_receipt_ai_scan(p_idempotency_key)` để khóa giao dịch theo user (`pg_advisory_xact_lock`), kiểm tra gói/hạn mức/trùng lặp và ghi bản ghi `reserved` vào `public.receipt_ai_scans`.
  2. Sau khi Gemini trả kết quả (hoặc lỗi), API dùng `service_role` gọi `public.finish_receipt_ai_scan(...)` để cập nhật trạng thái `succeeded` hoặc `failed`.
- **Chỉ tính lượt khi đọc ra chứng từ mua hàng:** Một lượt chỉ bị trừ (`counts_quota = true`) khi `isPurchaseDocument = true` **và** có `total != null` hoặc có ít nhất 1 món (`items` không rỗng).
- **Hoàn lượt tự động:** Lỗi mạng, timeout, lỗi nhà cung cấp, chưa cấu hình khóa AI, JSON trả về không hợp lệ hoặc ảnh không phải chứng từ mua hàng đều đặt `counts_quota = false` (hoàn lượt). Nếu tiến trình API dừng đột ngột khi đang ở trạng thái `reserved`, lượt giữ tạm tự hết hiệu lực tính sau **2 phút**.
- **Tương thích `current_entitlements()`:** Trả thêm `ocr_ai_monthly_limit`, `ocr_ai_used`, `ocr_ai_remaining`, đồng thời giữ các khóa cũ `ocr_fallback_daily_limit`, `ocr_fallback_used`, `ocr_fallback_remaining` với cùng giá trị theo tháng cho bản app cũ.

---

## 3. Hợp đồng API

Triển khai tại `apps/api/routes/v1/ocr/receipt/index.dart` và `apps/api/lib/src/receipt_ai_ocr.dart`.

### `POST /v1/ocr/receipt`

- **Xác thực:** Header `Authorization: Bearer <Supabase access token>`.
- **Giới hạn body:** Tối đa `3.337.432` byte (base64 của ảnh 2.500.000 byte cộng 4.096 byte vỏ JSON).
- **Request JSON** (chấp nhận đúng 3 trường):

```json
{
  "idempotencyKey": "550e8400-e29b-41d4-a716-446655440000",
  "mimeType": "image/jpeg",
  "imageBase64": "<base64>"
}
```

  - `idempotencyKey`: chuỗi UUID hợp lệ. Mỗi lần chụp dùng một UUID riêng; gửi lại cùng khóa không gọi lại Gemini và không trừ thêm lượt.
  - `mimeType`: một trong `image/jpeg`, `image/png`, `image/webp`.
  - `imageBase64`: ảnh sau giải mã có kích thước từ `1.000` đến `2.500.000` byte và chữ ký đầu tệp (magic bytes) phải khớp `mimeType`.

- **Cấu hình và gọi Gemini phía server:**
  - Lấy khóa và model từ cấu hình AI của trang quản trị (`ai_provider_runtime('gemini')`, cache trong bộ nhớ `60 giây`); dự phòng bằng biến môi trường `GEMINI_API_KEY` và `GEMINI_MODEL` của API.
  - Gọi `generativelanguage.googleapis.com/v1beta/models/<model>:generateContent` với `temperature: 0`, `maxOutputTokens: 4096`, `responseMimeType: application/json`, `responseJsonSchema`, `mediaResolution: MEDIA_RESOLUTION_HIGH`, `thinkingConfig.thinkingLevel: minimal`.
  - Ngân sách tổng **15 giây**; retry tối đa 1 lần sau `1 giây` với mã HTTP `429`, `500`, `503` nếu thời gian còn lại tối thiểu `6 giây`.

- **Response `200 OK`:**

```json
{
  "result": {
    "documentType": "receipt",
    "isPurchaseDocument": true,
    "merchant": "7-Eleven",
    "date": "2026-12-07",
    "currency": "VND",
    "items": [
      { "name": "Nước suối", "quantity": 1, "unitPrice": null, "lineTotal": 10000 }
    ],
    "subtotal": 10000,
    "discount": null,
    "tax": null,
    "fee": null,
    "total": 10000,
    "unreadable": null,
    "model": "gemini-3.5-flash-lite"
  },
  "quota": { "limit": 30, "used": 1, "remaining": 29 },
  "counted": true
}
```

### Route cũ đã ngừng hỗ trợ

- `apps/api/routes/v1/ocr/jobs/index.dart` và `apps/api/routes/v1/ocr/jobs/[id]/index.dart` trả HTTP `410` với `{"error": "OCR_FALLBACK_RETIRED"}` cho client đã đăng nhập (bản app cũ còn gọi hàng đợi PaddleOCR).
- RPC `public.create_ocr_fallback_job` ném ngoại lệ `OCR_FALLBACK_RETIRED`. Bảng `public.ocr_fallback_jobs` được giữ nguyên để đọc lịch sử.
- `public.receipts.ocr_provider` chấp nhận `'ml-kit'`, `'pp-ocr'` (dữ liệu cũ), `'gemini'`, `'manual'`.

---

## 4. Mã lỗi

| HTTP | Mã `error` | Nguyên nhân | Ảnh hưởng hạn mức |
| --- | --- | --- | --- |
| `400` | `INVALID_OCR_REQUEST` | JSON sai định dạng, thiếu/thừa trường, UUID không hợp lệ, `mimeType` không hỗ trợ, kích thước ảnh ngoài `1.000–2.500.000` byte hoặc magic bytes không khớp | Không trừ lượt |
| `401` | `Unauthorized` | Thiếu hoặc không hợp lệ Bearer token | Không trừ lượt |
| `403` | `OCR_PLAN_REQUIRED` | Tài khoản gói Free (hạn mức tháng = `0`) | Không trừ lượt |
| `405` | `Method not allowed` | Gọi phương thức khác `POST` | Không trừ lượt |
| `409` | `OCR_SCAN_FINISHED` | `idempotencyKey` đã tồn tại cho tài khoản này | Không gọi lại Gemini, không trừ thêm lượt |
| `410` | `OCR_FALLBACK_RETIRED` | Gọi route cũ `/v1/ocr/jobs` hoặc `/v1/ocr/jobs/{id}` | Không trừ lượt |
| `413` | `Request too large` | Payload vượt giới hạn byte cho phép | Không trừ lượt |
| `429` | `OCR_QUOTA_EXCEEDED` | Đã dùng hết hạn mức tháng của gói | Không trừ lượt |
| `502` | `OCR_PROVIDER_UNAVAILABLE` | Lỗi mạng, timeout 15 s, lỗi HTTP từ Gemini hoặc kết quả không hợp lệ (kèm `quota`; mã chi tiết lưu nội bộ: `PROVIDER_TIMEOUT`, `PROVIDER_NETWORK`, `PROVIDER_HTTP_<status>`, `PROVIDER_INVALID_RESULT`) | Hoàn lượt |
| `503` | `OCR_PROVIDER_NOT_CONFIGURED` | Chưa cấu hình khóa/model Gemini hợp lệ ở admin lẫn biến môi trường (kèm `quota`) | Hoàn lượt |

---

## 5. Quyền riêng tư và bảo mật

- **Không lưu ảnh ở bước OCR:** Ảnh gửi đến `POST /v1/ocr/receipt` chỉ được xử lý trong bộ nhớ của Dart API để chuyển sang Gemini, không ghi vào Supabase Storage hay ổ đĩa VPS. Việc đính kèm ảnh hóa đơn vào giao dịch là bước riêng sau khi người dùng bấm lưu.
- **Đồng ý tường minh:** Chỉ gửi ảnh lên máy chủ khi người dùng đã chấp thuận ở hộp thoại một lần; người dùng có thể tắt lại bất cứ lúc nào trong tab **Hồ sơ**.
- **Metadata tối thiểu:** Bảng `public.receipt_ai_scans` bật RLS, thu hồi toàn bộ quyền từ `anon`/`authenticated`, và chỉ ghi nhận `user_id`, `idempotency_key`, `status`, `counts_quota`, `model`, `input_tokens`, `output_tokens`, `error_code` và mốc thời gian — không lưu ảnh, prompt, văn bản hóa đơn hay thông báo lỗi thô từ nhà cung cấp.
- **Bảo vệ khóa AI:** Khóa API Gemini chỉ đọc phía server (Vault qua quản trị AI hoặc biến môi trường backend), không nằm trong bundle mobile/web.

---

## 6. Tóm tắt kết quả benchmark (07/12/2026)

Nguồn: `.artifacts/ocr-research-20261207/BAO-CAO-VA-PHUONG-AN-OCR-20261207.md`. Thử nghiệm trên thư mục `Bill/` gồm **47 ảnh** (**33 ảnh** có nhãn chuẩn; trong đó 30 ảnh có tổng tiền, 25 ảnh có ngày, 28 ảnh có tên cửa hàng, 112 món).

| Chỉ số | Tầng 1: ML Kit trên máy | Gemini 3.5 Flash-Lite | Gemini 3.1 Flash-Lite |
| --- | --- | --- | --- |
| Tổng tiền đúng / sai / thiếu (30 ảnh có tổng) | 28 / 0 / 5 ¹ | **30 / 0 / 0** | 30 / 0 / 0 |
| Ngày đúng (25 ảnh có ngày) | — | **25/25** | 24/25 |
| Tên cửa hàng đúng (28 ảnh) | — | 27/28 | 28/28 |
| Món tìm được theo thành tiền (112 món) | 56 (50%) | **111 (99,1%)** | 111 (99,1%) |
| Món đúng cả tên | 50 | 110 | 110 |
| Số lượng đúng | — | 109 | 109 |
| Đơn giá đúng | — | **103** | 95 |
| Thời gian (trung vị / p95) | 0,69 s (p95) | 2,34 s / 3,58 s | 2,04 s / 3,77 s |
| Chi phí mỗi ảnh | 0 | **$0,00153 (~40 đ)** | $0,00103 |

¹ ML Kit tính trên 33 ảnh có nhãn, gồm cả 3 ảnh không có tổng.

- Với gói Pro dùng hết 100 lượt/tháng trên Gemini 3.5 Flash-Lite, chi phí ước tính khoảng **4.000 đ/người/tháng**.
- Chọn giữ model mặc định đang cấu hình là `Gemini 3.5 Flash-Lite` (nhận diện đơn giá tốt hơn 3.1); admin có thể đổi model trong thẻ **Khoá & model AI** (mục **AI & chi phí Gemini**, `/admin/ai`, từ 08/12/2026; mục này cũng hiện chi phí ước tính và ngân sách tháng).

---

## 7. Thứ tự triển khai (Rollout)

1. **Chuẩn bị cấu hình & kiểm tra hàng đợi cũ:** Xác nhận khóa và model Gemini đã cấu hình hợp lệ trong trang quản trị AI (hoặc dự phòng `GEMINI_API_KEY`/`GEMINI_MODEL` trên VPS); kiểm tra không còn job PaddleOCR đang xử lý hoặc ảnh tạm chờ dọn.
2. **Áp dụng migration Supabase:** Chạy `npx supabase db push --linked --skip-vault` để áp `20261207125644_receipt_ai_scans.sql` (nâng production từ 95 lên 96 migration).
3. **Triển khai API/Web mới:** Deploy qua `deploy/release.sh` (hoặc workflow `Deploy production` khi merge `main`). API mới phục vụ `POST /v1/ocr/receipt` đồng thời trả `410 OCR_FALLBACK_RETIRED` cho `/v1/ocr/jobs` từ bản app cũ.
4. **Phát hành bản Android mới:** Kiểm thử thiết bị thật bằng package QA `com.picket.mobile.bugqa`, sau đó tăng version/versionCode và phát hành lên Google Play cùng landing R2.
5. **Tắt dịch vụ PaddleOCR cũ:** Sau khi job/ảnh tạm cũ đã xử lý xong và bản app cũ không còn dùng hàng đợi, dừng riêng `ocr-provider` và `ocr-worker` bằng file `compose.production.yml` trong thư mục backup của release trước (`services/ocr-provider` và cấu hình hai container này đã được xóa khỏi `compose.production.yml` mới). Giữ image cũ trong cửa sổ rollback.
