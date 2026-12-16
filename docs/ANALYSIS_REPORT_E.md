# BÁO CÁO PHÂN TÍCH & CHẨN ĐOÁN (HẠNG MỤC E – BHX-SC-DA-02)

*Tính trực tiếp từ `data/processed/fact_daily.parquet` (1,292,560 dòng, giai đoạn 2024-01-01 → 2025-12-31). Dữ liệu mô phỏng phục vụ học tập.*

## 1. Chỉ số tổng quan chuẩn (Nguồn đối chiếu KPI Website)

| Chỉ số (KPI) | Giá trị chuẩn (Hạng mục E) | Công thức |
|---|---:|---|
| Tổng lượng hàng hủy | **1,756,980 đơn vị** | `Σ waste_qty` |
| Tổng giá trị hàng hủy (giá vốn) | **47,282,187,800 VNĐ** | `Σ (waste_qty × unit_cost)` |
| Tỷ lệ hàng hủy (theo lượng) | **12.33%** | `Σ waste_qty / Σ received_qty` |
| Tỷ lệ hàng hủy (theo giá vốn) | **13.08%** | `Σ waste_value / Σ received_value` |
| Tỷ lệ hết hàng | **37.09%** | `Số dòng stockout / Tổng dòng mở bán` |
| Tổng doanh thu hàng tươi | **421,066,420,700 VNĐ** | `Σ revenue` |

## 2. Kết luận 7 nhận định (Q3)

- **C1 – Trưởng phòng Kế hoạch Cung ứng:** *Đúng một phần (Bác bỏ vế 'không làm gì được')*. Ngày mưa lớn (≥15mm) có tỷ lệ hủy 14.96% vs ngày khô 11.86% (Welch t=5.37, p=2.57e-07). Tuy nhiên lượng bán giảm 6.9% trong khi lượng nhập chỉ điều chỉnh 1.9% → phần lớn hàng hủy tăng thêm đến từ việc đặt hàng không thích ứng theo dự báo thời tiết.
- **C2 – Giám đốc Vận hành vùng:** *Bị bác bỏ*. DC_A giao trễ trung bình 33.5 phút (5.7% trễ >90p) so với DC_B 83.3 phút (36.4% trễ >90p; Welch t=-85.43, p=0.00e+00). Kiểm định cố định theo cửa hàng cho thấy tương quan nội bộ giữa phút trễ và tỷ lệ hủy r=0.198 (p=5.77e-281).
- **C3 – Trưởng phòng Marketing:** *Bị bác bỏ*. Khuyến mãi làm tăng 53,811 đv cho SKU chạy KM nhưng ăn mòn 277,022 đv từ SKU cùng nhóm (tỷ lệ ăn mòn theo lượng 514.8%, theo doanh thu 0.0%). Doanh thu ròng cả nhóm thay đổi -9,239.6 triệu VNĐ. Giảm giá sâu làm tăng mạnh ăn mòn và rủi ro hủy.
- **C4 – Cửa hàng trưởng có thâm niên:** *Bị bác bỏ*. Lượng nhập bám sát trung bình bán 7 ngày trước (r=0.959) nhưng thiếu hệ số thứ trong tuần: Thứ 7 & CN hết hàng lần lượt 55.4% và 59.7%, trong khi Thứ 2 hủy vọt lên 17.0% do quán tính lấy số bán cuối tuần áp cho đầu tuần. Đây là quy luật lặp lại hoàn toàn dự báo được.
- **C5 – Trưởng phòng Phát triển cửa hàng:** *Bị bác bỏ (về giả định 'tự hết nhanh')*. Cửa hàng mới (mở 2025) có tỷ lệ hủy 35.69% so với cửa hàng cũ 11.52%, chênh lệch +24.16 điểm %. Theo dõi theo tháng sau khai trương cho thấy tỷ lệ hủy duy trì ở mức cao kéo dài nhiều tháng nếu không điều chỉnh chính sách cấp hàng.
- **C6 – Giám đốc Tài chính:** *Bị bác bỏ*. Ngay cả với dự báo chính xác cao, nhu cầu hàng tươi vẫn có độ biến động ngẫu nhiên hàng ngày và hạn sử dụng 1 ngày. Quan trọng hơn, hàng hủy phụ thuộc trực tiếp vào chính sách đặt hàng (mức tồn an toàn / tỷ lệ đánh đổi giữa chi phí hủy và chi phí mất khách) và độ trễ giao hàng từ DC.
- **C7 – Trưởng phòng Chất lượng:** *Được ủng hộ (Chuyển hóa thành hành động)*. Đã xây dựng chỉ số ưu tiên tổng hợp (hiệu chỉnh Empirical Bayes cho cửa hàng nhỏ/mới) xác định rõ Top 10 cặp cửa hàng – nhóm hàng cần can thiệp trước (đứng đầu: BHX026 – Thịt heo, điểm 58.13/100) và tích hợp trực tiếp trên Dashboard & AI Agent.

## 3. Top 10 cặp Cửa hàng – Nhóm hàng ưu tiên can thiệp (Q8)

| Hạng | Cửa hàng | Quận | Nhóm hàng | Giá trị hủy (VNĐ) | Tỷ lệ hủy | Tỷ lệ hết hàng | Điểm ưu tiên |
|---:|---|---|---|---:|---:|---:|---:|
| 1 | BHX026 | Hóc Môn | Thịt heo | 616,442,100 | 17.22% | 32.11% | 58.1 |
| 2 | BHX005 | Gò Vấp | Thịt heo | 583,099,100 | 17.04% | 39.26% | 57.1 |
| 3 | BHX035 | Thủ Đức | Thịt heo | 535,567,000 | 17.21% | 40.38% | 53.8 |
| 4 | BHX013 | Bình Chánh | Thịt heo | 534,378,800 | 17.18% | 40.11% | 53.7 |
| 5 | BHX005 | Gò Vấp | Thịt gà | 311,356,800 | 17.01% | 47.77% | 53.5 |
| 6 | BHX011 | Nhà Bè | Thịt heo | 517,624,400 | 17.27% | 40.03% | 52.5 |
| 7 | BHX027 | Bình Chánh | Thịt heo | 506,481,100 | 16.98% | 41.74% | 52.4 |
| 8 | BHX015 | Quận 7 | Thịt heo | 482,721,000 | 17.29% | 42.25% | 50.4 |
| 9 | BHX023 | Tân Bình | Thịt heo | 478,234,000 | 17.13% | 42.19% | 50.0 |
| 10 | BHX021 | Thủ Đức | Thịt heo | 466,324,900 | 17.27% | 42.56% | 49.2 |