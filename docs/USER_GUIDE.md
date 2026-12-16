# HƯỚNG DẪN SỬ DỤNG (USER GUIDE) – FRESHFLOW AI

**FreshFlow AI** là nền tảng hỗ trợ ra quyết định cho đội Kế hoạch Cung ứng, Quản lý Vùng và Cửa hàng trưởng theo dõi hàng hủy, hết hàng, dự báo nhu cầu và lập kế hoạch đặt hàng tươi sống (50 cửa hàng TP.HCM, 40 SKU thí điểm).

---

## 0. Luồng khởi tạo quy trình 4 bước (Bắt buộc trước khi vào Dashboard)
1. **Trang chủ (`/`):** Xem giới thiệu nền tảng FreshFlow AI và nhấn nút **"BẮT ĐẦU QUY TRÌNH"** để khởi tạo phiên tải dữ liệu.
2. **Tải & Kiểm tra dữ liệu (`/workflow/upload`):**
   - Kéo thả hoặc chọn nhiều tệp `.csv`, `.xlsx`, `.xls` từ máy tính (tối đa `100 MB/file`, `250 MB/phiên`).
   - 4 tệp cốt lõi là **bắt buộc** (`stores`, `products`, `daily_sales`, `daily_inventory`); 3 tệp mở rộng là **tùy chọn** (`promotions`, `deliveries`, `weather`).
   - Hệ thống tự động kiểm tra định dạng thực tế (chống đổi đuôi PDF/nhị phân), file rỗng (7 trường hợp), trùng tên, trùng nội dung (SHA-256), cấu trúc cột và bản ghi trùng bên trong file.
3. **Xác nhận dữ liệu (`/workflow/review`):** Xem trước 15 dòng đầu, kiểm tra tên cột, xóa hoặc tải file thay thế, xem các giới hạn nếu thiếu file tùy chọn, rồi nhấn **"XÁC NHẬN VÀ BẮT ĐẦU PHÂN TÍCH"**.
4. **Xử lý dữ liệu (`/workflow/processing`):** Theo dõi tiến trình 9 bước xử lý thực tế từ backend. Khi hoàn tất (`100%`), hệ thống tự động mở **Dashboard (`/dashboard`)**. Nếu truy cập thẳng `/dashboard` khi chưa hoàn tất phiên, hệ thống sẽ hiển thị trang hướng dẫn khởi tạo phiên dữ liệu.

## 1. Tổng quan giao diện & Bộ lọc toàn cục
- **Sidebar bên trái:** Điều hướng nhanh giữa 10 module chức năng. Trên thiết bị di động/tablet, nhấn nút menu (`☰`) ở góc trên bên trái.
- **Thanh lọc phía trên:** Lọc theo Khoảng thời gian (Toàn kỳ 2024–2025, Năm, Quý, Tháng), Cửa hàng (`BHX001`–`BHX050`) và Nhóm hàng (7 nhóm). Mọi KPI và biểu đồ sẽ đồng bộ ngay khi đổi bộ lọc.
- **Tooltip giải thích:** Di chuột vào biểu tượng chữ `i` bên cạnh mỗi thẻ KPI để xem công thức và ý nghĩa nghiệp vụ.

## 2. Hướng dẫn từng Module

1. **Tổng quan (Executive Overview):** Xem 6 thẻ KPI cốt lõi trong 30 giây, biểu đồ xu hướng hủy/hết hàng theo tháng, cơ cấu nhóm hàng, Top 10 cửa hàng hủy cao và khu vực **Priority Alerts**. Nhấn trực tiếp vào thẻ KPI để mở trang phân tích chi tiết.
2. **Hàng hủy & Hết hàng:**
   - *Tab 1 (Hàng hủy):* Xem hủy theo thứ trong tuần, mùa mưa vs mùa khô.
   - *Tab 2 (Hết hàng):* Xem ma trận 4 góc phần tư (Hủy cao & Hết hàng cao) giúp phát hiện cửa hàng đặt lệch nhịp.
   - *Bảng chi tiết:* Tìm kiếm theo mã CH/SKU/tên hàng, sắp xếp, phân trang, nhấn mã CH để mở hồ sơ drill-down hoặc tải Excel.
3. **Phân tích nguyên nhân (Root Cause Analysis):** 5 tab tương ứng Thời tiết (Q2), Giao hàng & DC_A/DC_B (Q4), Khuyến mãi & Ăn mòn (Q5), Tuổi cửa hàng & Quy tắc đặt hàng (Q6), và **Kiểm chứng 7 nhận định nội bộ (Q3)** kèm bằng chứng thống kê và giới hạn kết luận.
4. **Dự báo & Đặt hàng:**
   - Chọn Cửa hàng và SKU để xem biểu đồ 8 tuần Thực tế vs Dự báo LightGBM + khoảng tin cậy 80%.
   - Xem **Bảng đề xuất đặt hàng ngày 01/01/2026**, nhấn nút **Điều chỉnh** để cập nhật số lượng đặt, ghi lý do và chuyển trạng thái duyệt (lưu bền vững trong SQLite).
   - Xem bảng so sánh 5 mô hình (WAPE, Bias) và mô phỏng tiết kiệm hàng hủy.
5. **Phân tích cửa hàng (Tìm Top 3 ưu tiên trong < 2 phút):**
   - Ngay đầu trang là banner **Top 3 cặp Cửa hàng – Nhóm hàng ưu tiên nhất** kèm nguyên nhân chính và hành động đề xuất.
   - Bên dưới là bảng **Top 10 ưu tiên (Q8)** và công cụ **So sánh 2–5 cửa hàng**; nhấn mã cửa hàng để mở hồ sơ chi tiết.
6. **AI Agent – Trợ lý Kế hoạch Hàng tươi:**
   - Nhập câu hỏi bằng tiếng Việt hoặc nhấn các nút gợi ý (Số liệu, So sánh, Giải thích, Đề xuất, Bẫy).
   - Nhấn **Xem bằng chứng truy vấn** dưới câu trả lời để kiểm tra công thức, phạm vi lọc và bảng số liệu gốc.
   - Nhấn **Xem bảng 30 câu kiểm thử** ở cột trái để kiểm tra độ chính xác của Agent.
7. **Chất lượng dữ liệu & Hệ thống:** Theo dõi 7 nguồn CSV theo 5 chiều chất lượng trước/sau, 21 quy tắc làm sạch, đối chiếu số dòng, trạng thái mô hình và nhật ký pipeline.
8. **Quy trình vận hành:** Chuyển đổi giữa 4 sơ đồ chuẩn (Luồng dữ liệu, Flowchart Dự báo/Đặt hàng, Flowchart AI Agent, Swimlane) và xem mô phỏng 2 kịch bản thực tế (Bình thường vs Ngoại lệ).
9. **Báo cáo & Xuất dữ liệu:** Tải tệp `.xlsx` (kèm sheet Metadata) hoặc `.csv` theo đúng phạm vi bộ lọc hiện tại.
10. **Cài đặt:** Tra cứu từ điển công thức KPI và hướng dẫn cấu hình LLM API key trong `.env`.
