# BÁO CÁO KHẢO SÁT TÀI SẢN DỰ ÁN (PROJECT ASSET AUDIT)

**Dự án:** FreshFlow AI – Đặt đúng, bán hết, hủy ít (`BHX-SC-DA-02`)  
**Thời điểm khảo sát:** 2026-12-17  
**Workspace:** `c:\Users\ad\Dự án cuối môn DA301`

---

## 1. Danh sách tệp đã tìm thấy

| STT | Tệp / Thư mục | Vị trí | Hạng mục | Quy mô / Ghi chú |
|---|---|---|---|---|
| 1 | `stores.csv` | Root | Nguồn (B, C) | 50 dòng – danh mục cửa hàng thí điểm TP.HCM |
| 2 | `products.csv` | Root | Nguồn (B, C) | 400 dòng (40 SKU hàng tươi thí điểm + 360 hàng khô tham chiếu) |
| 3 | `daily_sales.csv` | Root | Nguồn (B, C) | 1.294.945 dòng thô – bán hàng ngày |
| 4 | `daily_inventory.csv` | Root | Nguồn (B, C) | 1.292.560 dòng thô – tồn đầu, nhập, hủy, tồn cuối |
| 5 | `promotions.csv` | Root | Nguồn (B, C) | 170 dòng – chương trình khuyến mãi |
| 6 | `deliveries.csv` | Root | Nguồn (B, C) | 32.314 dòng – chuyến giao hàng DC → cửa hàng |
| 7 | `weather.csv` | Root | Nguồn (B, C) | 731 dòng – thời tiết TP.HCM 2024–2025 |
| 8 | `data/reference/calendar_holidays_vn.csv` | `data/reference/` | Hạng mục B (dữ liệu ngoài) | 762 dòng – lịch dương, âm lịch, ngày lễ, ngày lương, Tết |
| 9 | `data/processed/fact_daily.parquet` | `data/processed/` | Hạng mục B, C | 1.292.560 dòng × 60 cột – bảng phân tích sạch cấp cửa hàng × SKU × ngày |
| 10 | `data/processed/stores.parquet` | `data/processed/` | Hạng mục C | 50 dòng – đã chuẩn hóa `district` (quy tắc ST1) |
| 11 | `data/processed/products.parquet` | `data/processed/` | Hạng mục C | 400 dòng – bổ sung `cat_group` |
| 12 | `data/processed/promotions.parquet` | `data/processed/` | Hạng mục C | 170 dòng – bổ sung `duration_days` |
| 13 | `data/processed/deliveries.parquet` | `data/processed/` | Hạng mục C | 32.314 dòng – chuẩn hóa giờ đến 2 định dạng (DL1), tính `late_min` |
| 14 | `data/processed/weather.parquet` | `data/processed/` | Hạng mục C | 731 dòng – điền 11 ngày thiếu mưa theo trung vị tháng (WE1), gắn cờ mùa mưa/mưa lớn |
| 15 | `data/processed/calendar.parquet` | `data/processed/` | Hạng mục B, C | 762 dòng – lịch tích hợp |
| 16 | `data/processed/quality/quality_report.json` | `data/processed/quality/` | Hạng mục C | Điểm 5 chiều chất lượng trước & sau làm sạch cho cả 7 bảng |
| 17 | `data/processed/quality/cleaning_rules.json` | `data/processed/quality/` | Hạng mục C | 21 quy tắc làm sạch (ST1–FK2) kèm ví dụ & số dòng ảnh hưởng |
| 18 | `data/processed/quality/profiles.json` | `data/processed/quality/` | Hạng mục B | Hồ sơ hóa chi tiết 7 tệp CSV gốc |
| 19 | `data/processed/quality/row_reconciliation.json` | `data/processed/quality/` | Hạng mục C | Khớp đối chiếu 100% số dòng (`check: true`, tổng 2.621.170 dòng thô → 1.292.560 dòng fact) |
| 20 | `data/processed/quality/pipeline_runs.json` | `data/processed/quality/` | Hạng mục C | Nhật ký chạy pipeline làm sạch |
| 21 | `data/processed/quality/meta.json` | `data/processed/quality/` | Hạng mục C | Metadata bộ dữ liệu (`2024-01-01` → `2025-12-31`, 50 cửa hàng, 40 SKU) |

---

## 2. Dữ liệu và thành phần có thể tái sử dụng ngay

- **Bảng dữ liệu sạch thống nhất (`fact_daily.parquet`):** Đã được làm sạch, chuẩn hóa mã (`BHX001`–`BHX050`, `F001`–`F040`), xử lý 2.585 dòng trùng lặp, khôi phục 200 dòng thiếu bán hàng từ cân đối tồn kho, sửa 673 dòng hủy âm (`waste_fixed`), điền 532 dòng giá = 0 (`price_imputed`), chuẩn hóa 6.397 dòng giờ giao hàng (`dd/mm/yyyy` → ISO), nối đủ thời tiết & lịch âm dương. Khớp cân đối tồn kho 100% (`opening + received - units_sold - waste == closing`).
- **Metadata chất lượng dữ liệu (`data/processed/quality/*.json`):** Dùng trực tiếp cho Module 7 (Data Quality & Monitoring) mà không cần tính lại hay bịa số.

---

## 3. Các thành phần còn thiếu (so với Hạng mục A–H)

1. **Hạng mục A (Kế hoạch phân tích & Định nghĩa KPI):** Chưa có tệp tài liệu riêng trong workspace; sử dụng bộ công thức chuẩn từ Phụ lục A của hồ sơ `BHX-SC-DA-02` và chuẩn hóa thống nhất trong `backend/analytics/kpi.py`.
2. **Hạng mục D (Mô hình dự báo & mô phỏng đặt hàng):** Chưa có tệp kết quả mô hình, backtest và mô phỏng đặt hàng trong workspace → **Cần trực tiếp xây dựng, huấn luyện, backtest (8 tuần cuối 2025) và lưu kết quả thực tế** vào `data/processed/analytics/` & `data/processed/models/`.
3. **Hạng mục E (Báo cáo phân tích & chẩn đoán Q1–Q8, 7 nhận định, Top 10 ưu tiên):** Chưa có tệp kết quả phân tích → **Cần trực tiếp chạy pipeline phân tích thống kê thực tế** (kiểm định Mann-Whitney / Welch t-test / hồi quy / đối chứng khuyến mãi / chỉ số ưu tiên Top 10) trên `fact_daily.parquet` và lưu thành artifact JSON/Markdown làm nguồn chuẩn duy nhất để đối chiếu với website.
4. **Hạng mục F (Dashboard):** Chưa có → **Xây dựng mới hoàn chỉnh 10 module trong FreshFlow AI**.
5. **Hạng mục G (AI Agent & Bộ kiểm thử 30 câu):** Chưa có → **Xây dựng AI Agent thực tế dùng công cụ truy vấn Pandas/Python trên `fact_daily.parquet` + bộ 30 câu kiểm thử (15 số liệu, 6 so sánh, 4 diễn giải/đề xuất, 5 câu bẫy) có đáp án chuẩn tính độc lập**.
6. **Hạng mục H (4 sơ đồ vận hành & mô phỏng kịch bản):** Chưa có → **Xây dựng trực quan tương tác trong Module 8 kèm 2 kịch bản mô phỏng từ dữ liệu thật**.

---

## 4. Các vấn đề kỹ thuật ảnh hưởng tích hợp & phương án xử lý

| Vấn đề | Ảnh hưởng | Phương án xử lý |
|---|---|---|
| **Không có Node.js/npm trong môi trường** | Không thể chạy `vite build` / `npm install` React CLI | Dùng **Python 3.12 + Starlette/Uvicorn** làm backend API + phục vụ ứng dụng web SPA hiện đại (Tailwind CSS + Lucide Icons + Chart.js + kiến trúc module JS chuẩn Enterprise SaaS, responsive, hỗ trợ đầy đủ 10 trang, không cần bước build Node). |
| **Không có biến môi trường LLM API Key (`OPENAI_API_KEY` / `GEMINI_API_KEY`)** | Không thể gọi LLM ngoài mặc định | Kiến trúc AI Agent tách 2 tầng: (1) **Tool-Calling & Deterministic Analytical Engine (Python/Pandas)** luôn chạy thực tế, tính đúng 100% số liệu, trích bằng chứng và từ chối ngoài phạm vi; (2) **Optional LLM NLG Layer** tự động kích hoạt khi cấu hình `GEMINI_API_KEY` hoặc `OPENAI_API_KEY` trong `.env`, nếu không có key thì dùng bộ diễn giải có cấu trúc chuẩn xác (hiển thị rõ trạng thái LLM trên giao diện, không giả mạo). |
| **Quy mô 1,29 triệu dòng `fact_daily.parquet`** | Truy vấn thô mỗi request có thể chậm | Tải `fact_daily.parquet` vào bộ nhớ RAM tối ưu (categorical + int32/float32, ~85MB RAM) + pre-compute các bảng tổng hợp phân tích, kết quả backtest và dự báo vào `data/processed/analytics/` để API phản hồi < 150ms. |
| **Lưu ý học tập** | Dữ liệu mô phỏng, không phải số liệu chính thức của Bách Hóa Xanh | Gắn banner/footer minh bạch về nguồn dữ liệu mô phỏng `BHX-SC-DA-02`, không tuyên bố real-time (ghi rõ batch snapshot `2024-01-01` → `2025-12-31`). |
