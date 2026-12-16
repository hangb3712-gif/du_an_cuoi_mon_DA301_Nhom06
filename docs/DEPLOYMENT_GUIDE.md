# HƯỚNG DẪN CÀI ĐẶT & TRIỂN KHAI (DEPLOYMENT GUIDE) – FRESHFLOW AI

## 1. Yêu cầu môi trường
- **Python:** 3.12+
- **Thư viện Python:** `starlette`, `uvicorn`, `pandas`, `numpy`, `pyarrow`, `lightgbm`, `scikit-learn`, `scipy`, `openpyxl`, `requests` (đã cài sẵn đầy đủ trong môi trường hiện tại).
- **Trình duyệt:** Chrome, Edge, Firefox hoặc Safari phiên bản hiện đại. Không yêu cầu cài đặt Node.js để chạy local.

## 2. Chạy ứng dụng Local

1. Mở terminal tại thư mục gốc dự án:
   ```powershell
   cd "c:\Users\ad\Dự án cuối môn DA301"
   ```
2. (Tùy chọn) Sao chép `.env.example` thành `.env` nếu muốn cấu hình thêm `GEMINI_API_KEY` hoặc `OPENAI_API_KEY`.
3. Khởi động máy chủ FreshFlow AI:
   ```powershell
   python3.12 -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
   ```
4. Mở trình duyệt truy cập: **http://127.0.0.1:8000**

## 3. Chạy lại Pipeline dữ liệu & Mô hình định kỳ (Batch Schedule)
Trong vận hành định kỳ hằng ngày (ví dụ 15:30 chiều trước giờ chốt đơn):
1. Cập nhật 7 tệp CSV mới → chạy pipeline làm sạch tạo `data/processed/fact_daily.parquet`.
2. Chạy phân tích chẩn đoán & cập nhật Top 10 ưu tiên:
   ```powershell
   python3.12 pipeline/run_analytics.py
   ```
3. Chạy dự báo LightGBM & tạo bảng đề xuất đặt hàng ngày kế tiếp:
   ```powershell
   python3.12 pipeline/run_forecasting.py
   ```
4. Chạy kiểm thử hồi quy tự động (API + 30 câu AI Agent + đối chiếu KPI):
   ```powershell
   python3.12 backend/tests/test_system_and_agent.py
   ```

## 4. Hướng dẫn triển khai Production (Gợi ý cho bộ phận IT)
- **Đóng gói Container:** Tạo Dockerfile dựa trên `python:3.12-slim`, chạy `uvicorn backend.app:app --host 0.0.0.0 --port 8000 --workers 2`.
- **Cơ sở dữ liệu:** Thay SQLite (`freshflow_state.db`) bằng PostgreSQL để hỗ trợ đa người dùng duyệt đơn hàng đồng thời.
- **Xác thực & Phân quyền (RBAC):** Đặt sau Reverse Proxy (Nginx/Traefik) tích hợp SSO nội bộ (Azure AD / Google Workspace) phân tách 4 vai trò: Ban quản lý, Nhân viên kế hoạch, Quản lý cửa hàng, Quản trị hệ thống.
- **Bảo mật dữ liệu:** Bật HTTPS, không expose thư mục `data/` thô ra Internet, thiết lập sao lưu định kỳ và giám sát WAPE hằng tuần.
