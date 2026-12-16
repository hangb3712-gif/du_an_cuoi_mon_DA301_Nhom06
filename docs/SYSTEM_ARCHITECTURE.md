# KIẾN TRÚC HỆ THỐNG (SYSTEM ARCHITECTURE) – FRESHFLOW AI

**Mã dự án:** `BHX-SC-DA-02` | **Tên sản phẩm:** FreshFlow AI – Nền tảng quản trị & tối ưu hàng tươi sống

## 1. Tổng quan kiến trúc

FreshFlow AI áp dụng kiến trúc **Single Source of Truth** gồm 4 tầng rõ ràng:

```text
[7 CSV Nguồn + Lịch âm dương VN]
        │
        ▼ (ETL & 21 Quy tắc làm sạch ST1–FK2)
[data/processed/*.parquet + quality/*.json]   <-- Nguồn dữ liệu sạch thống nhất
        │
        ├──▶ pipeline/run_analytics.py    --> analytics/diagnostics.json (Q1–Q8, 7 nhận định, Top 10)
        └──▶ pipeline/run_forecasting.py  --> models/forecast_summary.json, test_predictions.parquet,
                                              next_day_recommendations.parquet (LightGBM)
        │
        ▼
[Backend ASGI: Python 3.12 + Starlette + Uvicorn + Pandas + SQLite]
  ├── DataStore (In-memory Parquet cache ~85MB RAM + SQLite freshflow_state.db)
  ├── REST API (17 endpoints JSON + xuất Excel/CSV động)
  └── AI Agent Engine (Guardrail → Entity Parser → Python/Pandas Tools → Evidence Builder)
        │
        ▼
[Frontend Enterprise SaaS SPA: Tailwind CSS + Chart.js + Lucide Icons]
  └── 10 Module tương tác, Responsive Desktop/Tablet/Mobile, Bộ lọc đồng bộ
```

## 2. Nguồn dữ liệu & Tối ưu hiệu năng
- `fact_daily.parquet`: 1.292.560 dòng × 60 cột (50 cửa hàng × 40 SKU hàng tươi × 2 năm 2024–2025).
- Tải một lần vào bộ nhớ RAM khi khởi động (`~0.85s`), sử dụng kiểu dữ liệu `category` và `int32`/`float32` giúp các truy vấn lọc đa chiều phản hồi dưới 150ms.
- Các thao tác điều chỉnh/phê duyệt đặt hàng và lịch sử hội thoại AI Agent được lưu bền vững trong SQLite (`data/processed/freshflow_state.db`).

## 3. Kiến trúc AI Agent (Chống bịa số liệu)
1. **Lớp Guardrail phạm vi:** Chặn ngay câu hỏi về lợi nhuận ròng, chi phí nhân sự, PII khách hàng, SKU hàng khô ngoài 40 SKU thí điểm, cửa hàng không tồn tại (`BHX999`), thời gian ngoài 2024–2025.
2. **Lớp trích xuất thực thể & ý định:** Nhận diện mã cửa hàng, SKU, nhóm hàng, DC, thứ trong tuần, tháng/quý/năm.
3. **Lớp công cụ tính toán thực tế:** 10 hàm Python/Pandas chuyên biệt (`tool_kpi_lookup`, `tool_compare_stores`, `tool_compare_dc`, `tool_compare_weather`, `tool_promo_analysis`, `tool_root_cause`, `tool_order_recommendation`, `tool_priority_list`, `tool_ranking`, `tool_model_metrics`).
4. **Lớp đóng gói bằng chứng:** Mọi câu trả lời định lượng đều đính kèm công thức, phạm vi lọc, nguồn bảng, số dòng quét và bảng bằng chứng gốc.
5. **Lớp diễn giải:** Mặc định chạy bộ tổng hợp tiếng Việt chuẩn xác (`deterministic_tool_engine`, 0% nguy cơ bịa số); hỗ trợ tự động kết nối `GEMINI_API_KEY` hoặc `OPENAI_API_KEY` khi cấu hình trong `.env`.

## 4. Bảo mật & Minh bạch
- Không lưu API key ở frontend; không commit `.env`.
- Không công khai dữ liệu thô; không khôi phục mã định danh cá nhân.
- Ghi rõ chế độ dữ liệu là **Batch Snapshot (2024–2025)**, không tuyên bố Real-time.
- Không tạo đăng nhập giả; ghi rõ vai trò dự kiến (Ban quản lý, Kế hoạch, Cửa hàng trưởng, Quản trị) để tích hợp SSO/RBAC khi triển khai thực tế.
