# Đo tải API và OCR trên production — 07/12/2026

Chạy trên production theo yêu cầu của chủ dự án. VPS OVH Singapore: 4 vCPU, 8 GB RAM; release `admin-backup-ui-202612070133-546ef6fd`. Máy đo là một máy Windows ở Việt Nam, đi qua Cloudflare (HKG) tới VPS.

## OCR (PP-OCRv5 mobile trên VPS)

Gửi trực tiếp tới `ocr-provider` bên trong container, dùng 14 ảnh hoá đơn thật trong `Bill/`. Không đi qua Gemini.

| Kịch bản | Kết quả |
| --- | --- |
| Tuần tự 14 ảnh | 14/14 thành công; trung bình 10,5 s/ảnh, p50 10,7 s, chậm nhất 16 s |
| 10 ảnh gửi cùng lúc | 10/10 thành công; xong sau 116 s, tức **5,2 ảnh/phút**; người chờ lâu nhất 116 s |
| CPU | Khoảng 200% (dùng hết 2 luồng `OCR_CPU_THREADS=2` trong giới hạn 2,25 vCPU) |
| RAM | Lúc rảnh 560 MB; 10 ảnh cùng lúc lên **3,36 GB trên giới hạn 4 GB** |

- Provider xử lý một ảnh mỗi lần (`asyncio.Semaphore(1)`), nên thông lượng chỉ khoảng 1/(thời gian mỗi ảnh).
- Ảnh được giải nén vào bộ nhớ trước khi xếp hàng. Khoảng 12–15 ảnh gửi cùng lúc có thể làm container hết bộ nhớ (OOM) và khởi động lại.

## API (Dart Frog qua Cloudflare → Caddy)

Đo bằng autocannon, mỗi mức 30 s. Mỗi kết nối lặp lại 4 đường dẫn: `/health`, `/v1/forecast/settings` và `/v1/releases/landing` (cả hai đọc Supabase), và `/v1/me` không có token (trả 401 có chủ đích, chiếm khoảng 25% phản hồi không phải 2xx).

| Kết nối đồng thời | req/s | p50 | p90 | p99 | Lỗi |
| --- | --- | --- | --- | --- | --- |
| 100 | 940 | 97 ms | 134 ms | 251 ms | 0 |
| 500 | 310 | 675 ms | 4,7 s | 6,3 s | 0 lỗi kết nối, 0 timeout |
| 1000 | 470 | 2,2 s | 3,6 s | 4,6 s | 0 lỗi kết nối, 0 timeout |

Đo tách ở 500 kết nối, 20 s:

| Endpoint | req/s | p50 | p90 | p99 |
| --- | --- | --- | --- | --- |
| `/health` (không gọi Supabase) | 417 | 604 ms | 3,3 s | 5,3 s |
| `/v1/forecast/settings` (gọi Supabase) | 465 | 697 ms | 2,2 s | 3,5 s |

Mức dùng tài nguyên lúc tải cao nhất:
- API: tối đa 55% CPU (giới hạn 3 vCPU), 74 MB RAM.
- Caddy: luôn ở 25% CPU, **đúng giới hạn `cpus: 0.25`**; RAM tối đa 126/160 MB.
- Load average của VPS khoảng 1.

Có **322 phản hồi 502** do Caddy báo `dial tcp …:8080: i/o timeout`: Caddy không mở kịp kết nối mới tới API.

## Kết luận

1. **Điểm nghẽn HTTP là Caddy**, không phải API hay Supabase. Caddy bị giới hạn 0,25 vCPU nhưng phải tự mã hoá TLS cho mọi kết nối, và mở kết nối mới tới API khi có đột biến. Vì `/health` chậm ngang endpoint gọi Supabase, Supabase không phải nút cổ chai ở mức tải này.
2. **Năng lực hiện tại:** khoảng 900 req/s với độ trễ dưới 250 ms ở 100 kết nối. Một người dùng thật gửi khoảng 1 request mỗi 5–10 s, nên 1000 người cùng thao tác (khoảng 100–200 req/s) vẫn nằm trong vùng này. 500–1000 kết nối dồn cùng một giây thì chậm 2–6 s và có lỗi 502.
3. **OCR trên server là giới hạn thật:** khoảng 5 ảnh/phút. OCR trên điện thoại (ML Kit) vẫn là đường chính; OCR server chỉ dành cho hoá đơn khó đọc của gói Plus/Pro.

## Tối ưu cho 10.000 người dùng / 1.000 người trả phí (đề xuất, chưa áp dụng)

| Hạng mục | Thay đổi | Lý do |
| --- | --- | --- |
| Caddy | `cpus: 0.25 → 1.0`, `mem_limit: 160m → 256m`; `reverse_proxy` giữ kết nối sẵn (keepalive) tới api/web | Bỏ điểm nghẽn TLS và lỗi 502 khi đột biến |
| OCR | Thu nhỏ ảnh (cạnh dài khoảng 1600 px) trước khi nhận dạng; giải nén ảnh **sau** khi qua hàng đợi; giới hạn số yêu cầu đang chờ (trả 429 khi đầy); `OCR_CPU_THREADS` 2 → 3 | Giảm 10 s/ảnh, tránh OOM, tăng thông lượng |
| Dữ liệu | Đặt thời hạn giữ cho `admin_health_samples` (đang 20 MB, bảng lớn nhất) | Supabase Free chỉ có 500 MB |
| Supabase | Lên Pro ($25/tháng) khi DB vượt khoảng 400 MB hoặc egress gần 5 GB/tháng | 10.000 người dùng sẽ vượt gói Free sau vài tháng |
| VPS | Giữ 4 vCPU / 8 GB; không hạ gói | OCR cần CPU; RAM đỉnh của OCR 3,4 GB |
