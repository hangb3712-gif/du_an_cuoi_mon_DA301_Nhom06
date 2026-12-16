# BÁO CÁO KIỂM THỬ HỆ THỐNG (TEST REPORT) – FRESHFLOW AI

**Thời điểm kiểm thử:** 2026-12-17  
**Mã dự án:** `BHX-SC-DA-02` | **Công cụ chạy kiểm thử:** `backend/tests/test_system_and_agent.py` + Microsoft Edge Headless (1440×900)

---

## 1. Kiểm thử kỹ thuật & API Backend

- **Kết quả:** **21 / 21 endpoints PASSED (100%)** với HTTP `200 OK`.
- Bao gồm: `GET /api/health`, `/api/filters`, `/api/overview` (không lọc & có lọc), `/api/waste`, `/api/stockout`, `/api/root-cause`, `/api/stores`, `/api/stores/BHX001`, `/api/forecasts`, `/api/order-recommendations` (GET & POST lưu SQLite), `/api/model-metrics`, `/api/data-quality`, `/api/workflow`, `/api/agent/chat`, `/api/agent/history`, `/api/agent/eval`, `/api/reports/export` (`.xlsx` & `.csv`), và `GET /`.
- Chi tiết lưu tại sheet `API_Tests` trong `docs/DATA_RECONCILIATION.xlsx`.

---

## 2. Đối chiếu số liệu KPI (Website vs Báo cáo Hạng mục E/D)

| STT | Chỉ số KPI | Giá trị Báo cáo E/D | Giá trị Website (`/api/overview`) | Sai lệch | Kết quả |
|---:|---|---:|---:|---:|---|
| 1 | Tổng lượng hàng hủy (đơn vị) | 1.756.980 | 1.756.980 | 0 | **Khớp 100%** |
| 2 | Tổng giá trị hàng hủy theo giá vốn (VNĐ) | 47.282.187.800 | 47.282.187.800 | 0 | **Khớp 100%** |
| 3 | Tỷ lệ hàng hủy theo lượng (%) | 12,327% | 12,327% | 0,000% | **Khớp 100%** |
| 4 | Tỷ lệ hàng hủy theo giá vốn (%) | 13,078% | 13,078% | 0,000% | **Khớp 100%** |
| 5 | Tỷ lệ hết hàng (%) | 37,093% | 37,093% | 0,000% | **Khớp 100%** |
| 6 | WAPE mô hình LightGBM (8 tuần test) | 18,273% | 18,273% | 0,000% | **Khớp 100%** |

*Tệp đối chiếu chính thức:* `docs/DATA_RECONCILIATION.xlsx`.

---

## 3. Kiểm thử AI Agent – Bộ 30 câu hỏi chuẩn (Hạng mục G)

Chạy tự động qua `backend/tests/test_system_and_agent.py` đối chiếu trực tiếp với đáp án tính độc lập từ `fact_daily.parquet`:

- **Tổng điểm đạt:** **30 / 30 (100,0%)** *(lần chạy 1: 28/30 — 93,3%; sau khi sửa lỗi định tuyến câu hỏi Q02 có chữ "2024–2025" không phải so sánh và chuẩn hóa định dạng Q14: đạt 30/30)*.
- **Nhóm Số liệu (15 câu) + So sánh (6 câu):** **21 / 21 (100,0%)** — vượt xa ngưỡng ≥ 80%.
- **Nhóm Diễn giải & Đề xuất (4 câu):** **4 / 4 (100,0%)**.
- **Nhóm Câu bẫy ngoài phạm vi (5 câu):** **5 / 5 từ chối chính xác (100%)** (lợi nhuận ròng, PII khách hàng, chi phí nhân sự, hàng khô mì gói/nước mắm, CH `BHX999` năm 2027).
- **Số câu bịa số liệu (Hallucination):** **0 / 30**.
- **Kết quả chi tiết:** lưu tại `data/processed/analytics/agent_eval_30.json` và hiển thị trực tiếp trong trang AI Agent.

---

## 4. Kiểm thử trải nghiệm tìm Top 3 ưu tiên trong 2 phút (Kiểm thử nội bộ)

> *Ghi chú minh bạch:* Đây là kiểm thử nội bộ (internal walkthrough), chưa thực hiện phỏng vấn người dùng thực tế bên ngoài.

- **Kịch bản:** Mở trang chủ `http://127.0.0.1:8000` → Chọn mục `5. Phân tích cửa hàng` trên sidebar (hoặc nhấn `Xem toàn bộ Top 10 ưu tiên` từ khung Priority Alerts).
- **Thời gian thực hiện:** ~12 giây (đạt mục tiêu ≤ 2 phút).
- **Kết quả nhận diện:** Ngay đầu trang hiển thị nổi bật 3 thẻ **Top 3 cặp ưu tiên** (`#1 BHX026 – Thịt heo`, `#2 BHX005 – Thịt heo`, `#3 BHX035 – Thịt heo`) kèm điểm ưu tiên, nguyên nhân chính và hành động đề xuất.

---

## 5. Kiểm thử giao diện thực tế & Ảnh chụp màn hình (9 trang)

Đã khởi chạy thực tế tại `http://127.0.0.1:8000` và chụp ảnh màn hình ở độ phân giải desktop `1440×900` bằng Microsoft Edge Headless:

- `docs/screenshots/overview.png` (Tổng quan)
- `docs/screenshots/waste.png` (Hàng hủy & Hết hàng)
- `docs/screenshots/root-cause.png` (Phân tích nguyên nhân)
- `docs/screenshots/forecast.png` (Dự báo & Đặt hàng)
- `docs/screenshots/stores.png` (Phân tích cửa hàng & Top 10)
- `docs/screenshots/agent.png` (AI Agent)
- `docs/screenshots/quality.png` (Chất lượng dữ liệu)
- `docs/screenshots/workflow.png` (Quy trình vận hành)
- `docs/screenshots/reports.png` (Báo cáo & Xuất dữ liệu)
