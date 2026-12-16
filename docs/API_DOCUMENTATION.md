# TÀI LIỆU API (API DOCUMENTATION) – FRESHFLOW AI

**Base URL (Local):** `http://127.0.0.1:8000`  
**Tham số lọc chung (query params):** `start_date` (`YYYY-MM-DD`), `end_date` (`YYYY-MM-DD`), `store_id` (`BHX001`..`BHX050`), `category` (`Rau lá`, `Thịt heo`, ...), `sku_id` (`F001`..`F040`), `dc_id` (`DC_A`, `DC_B`).

| Method | Endpoint | Mô tả chức năng | Tham số chính |
|---|---|---|---|
| `GET` | `/api/health` | Kiểm tra trạng thái máy chủ, số dòng dữ liệu, chế độ AI Agent | – |
| `GET` | `/api/filters` | Danh sách 50 cửa hàng, 7 nhóm hàng, 40 SKU, 2 DC và khoảng ngày | – |
| `GET` | `/api/overview` | 6 KPI tổng quan, xu hướng tháng, cơ cấu nhóm hàng, Top 10 CH, scatter 50 CH, Priority Alerts | Bộ lọc chung |
| `GET` | `/api/waste` | Phân tích hàng hủy theo thứ/mùa & bảng chi tiết cấp CH × SKU × Ngày có phân trang, tìm kiếm, sắp xếp | Bộ lọc chung, `search`, `sort_by`, `sort_dir`, `page`, `page_size` |
| `GET` | `/api/stockout` | Tổng hợp hết hàng theo nhóm hàng & ma trận 4 góc phần tư Hủy vs Hết hàng | Bộ lọc chung |
| `GET` | `/api/root-cause` | Kết quả phân tích Q2 (Thời tiết), Q4 (Giao hàng/DC), Q5 (Khuyến mãi/Ăn mòn), Q6, Tuổi CH, Q3 (7 nhận định) | `category` |
| `GET` | `/api/stores` | Bảng Top 10 cặp ưu tiên (Q8), danh sách 50 cửa hàng, so sánh 2–5 cửa hàng | `compare=BHX026,BHX005,...` |
| `GET` | `/api/stores/{store_id}` | Hồ sơ chi tiết 1 cửa hàng: thông tin, xu hướng tháng, nhóm hàng, top SKU, WAPE dự báo | `store_id` (path) |
| `GET` | `/api/forecasts` | Chuỗi 8 tuần thực tế vs dự báo LightGBM + khoảng tin cậy 80% cho 1 cặp CH × SKU | `store_id`, `sku_id` |
| `GET` | `/api/order-recommendations` | Bảng đề xuất lượng đặt hàng ngày `2026-01-01` kèm trạng thái phê duyệt đã lưu | `store_id`, `category`, `search`, `page`, `page_size` |
| `POST` | `/api/order-recommendations` | Lưu số lượng đặt sau điều chỉnh, lý do và trạng thái duyệt vào SQLite | JSON: `date`, `store_id`, `sku_id`, `recommended_qty`, `adjusted_qty`, `reason`, `status` |
| `GET` | `/api/model-metrics` | So sánh 5 mô hình, WAPE theo nhóm hàng & phân khúc, mô phỏng tiết kiệm 8 tuần/năm, độ nhạy +20% | – |
| `GET` | `/api/data-quality` | 5 chiều chất lượng 7 tệp CSV trước/sau, 21 quy tắc làm sạch, đối chiếu dòng, log pipeline, trạng thái mô hình | – |
| `GET` | `/api/workflow` | Dữ liệu mô phỏng 2 kịch bản thực tế (bình thường & ngoại lệ) + ước tính chi phí vận hành | – |
| `POST` | `/api/agent/chat` | Gửi câu hỏi tiếng Việt tới AI Agent và nhận câu trả lời kèm bằng chứng truy vấn | JSON: `session_id`, `message`, `filters` |
| `GET` | `/api/agent/history` | Lấy danh sách phiên hội thoại hoặc chi tiết tin nhắn của 1 `session_id` | `session_id` (optional) |
| `GET` | `/api/agent/eval` | Lấy kết quả kiểm thử chuẩn 30 câu hỏi AI Agent (Hạng mục G) | – |
| `GET` | `/api/reports/export` | Tải xuống tệp Excel (`.xlsx` kèm sheet Metadata) hoặc `.csv` theo đúng bộ lọc hiện tại | `type` (`waste`, `stockout`, `top10`, `forecasts`, `orders`, `agent_eval`), `format` (`xlsx`/`csv`), bộ lọc chung |
