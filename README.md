# FreshFlow AI – Nền tảng quản trị & tối ưu hàng tươi sống (`BHX-SC-DA-02`)

**Đề tài DA301:** *Đặt đúng, bán hết, hủy ít: Dự báo nhu cầu và giảm hàng hủy nhóm rau, thịt, cá tươi sống tại 50 cửa hàng thí điểm TP.HCM, với sự hỗ trợ của AI.*

> **Lưu ý học tập:** Đây là sản phẩm mô phỏng phục vụ học tập trên bộ dữ liệu giả định `BHX-SC-DA-02`, không phản ánh số liệu kinh doanh chính thức của chuỗi Bách Hóa Xanh.

## 1. Cấu trúc dự án

```text
Dự án cuối môn DA301/
├── backend/                  # Starlette ASGI API + DataStore + AI Agent Engine
│   ├── app.py                # 17 API endpoints + xuất Excel/CSV động + phục vụ Frontend
│   ├── data_store.py         # Nguồn dữ liệu thống nhất + SQLite lưu duyệt đặt hàng & lịch sử chat
│   ├── agent/engine.py       # AI Agent Tool-Calling Python/Pandas + Guardrail từ chối
│   └── tests/                # Bộ kiểm thử tự động API, KPI và 30 câu AI Agent
├── frontend/                 # Giao diện Enterprise SaaS SPA (10 module)
│   ├── index.html
│   ├── styles.css
│   └── js/ (api.js, pages_core.js, pages_ops.js, app.js)
├── pipeline/                 # Pipeline phân tích (E) & dự báo LightGBM (D)
│   ├── run_analytics.py
│   └── run_forecasting.py
├── data/processed/           # Dữ liệu sạch Parquet, kết quả phân tích, mô hình, chất lượng
├── docs/                     # Tài liệu dự án, kiểm thử, đối chiếu KPI & ảnh chụp màn hình
└── .env.example
```

## 2. Hướng dẫn chạy nhanh (Local)

```powershell
# Khởi động máy chủ FreshFlow AI (Backend + Frontend + AI Agent)
python3.12 -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Sau khi chạy, mở trình duyệt tại: **http://127.0.0.1:8000**

## 3. Chạy lại toàn bộ pipeline & kiểm thử (tùy chọn)

```powershell
python3.12 pipeline/run_analytics.py
python3.12 pipeline/run_forecasting.py
python3.12 backend/tests/test_system_and_agent.py
```
