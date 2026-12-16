# BÁO CÁO KIỂM THỬ UPLOAD & KIỂM TRA DỮ LIỆU ĐẦU VÀO (20 TEST CASES)

**Thời điểm chạy kiểm thử:** 2026-12-17 02:40:16  
**Kết quả tổng hợp:** **20 / 20 PASS (100.0%)**  
**Cấu hình giới hạn:** Tối đa `100 MB / file`, `250 MB / phiên`. Định dạng hỗ trợ: `.csv`, `.xlsx`, `.xls`.

| Mã | Kịch bản kiểm thử | Dữ liệu đầu vào | Kết quả mong đợi | Kết quả thực tế | Kết luận |
|---|---|---|---|---|---|
| **TC01** | Upload file CSV hợp lệ | stores.csv (2 dòng) | status=valid, dataset_type=stores, row_count=2 | status=valid, type=stores, rows=2 | **PASS** |
| **TC02** | Upload file XLSX hợp lệ | products.xlsx (sheet Products, 2 dòng) | status=valid, dataset_type=products, sheet_name=Products | status=valid, type=products, sheet=Products, rows=2 | **PASS** |
| **TC03** | Upload file XLS hợp lệ | weather.xls (sheet Weather, 2 dòng) | status=valid, dataset_type=weather, sheet_name=Weather | status=valid, type=weather, sheet=Weather, rows=2 | **PASS** |
| **TC04** | Upload file 0 byte | zero.csv (0 byte) | status=invalid, error_code=EMPTY_FILE | status=invalid, code=EMPTY_FILE, msg=File rỗng hoặc không có dữ liệu hợp lệ. Vui lòng kiểm tra lại file trước khi tải lên. | **PASS** |
| **TC05** | Upload CSV chỉ chứa khoảng trắng/dấu phẩy | spaces.csv | status=invalid, error_code=EMPTY_FILE | status=invalid, code=EMPTY_FILE | **PASS** |
| **TC06** | Upload CSV chỉ có header | header_only.csv (1 dòng tiêu đề, 0 dòng dữ liệu) | status=invalid, error_code=HEADER_ONLY | status=invalid, code=HEADER_ONLY, msg=File có tiêu đề cột nhưng chưa có dữ liệu. Vui lòng bổ sung dữ liệu. | **PASS** |
| **TC07** | Upload Excel không có sheet dữ liệu | empty_excel.xlsx (sheet trống hoàn toàn) | status=invalid, error_code=EMPTY_FILE | status=invalid, code=EMPTY_FILE | **PASS** |
| **TC08** | Upload file PDF | report.pdf | status=invalid, error_code=UNSUPPORTED_FORMAT | status=invalid, code=UNSUPPORTED_FORMAT, msg=File không được hỗ trợ. Vui lòng tải lên file CSV hoặc Excel (.xlsx, .xls). | **PASS** |
| **TC09** | Upload file PDF đổi đuôi thành .csv | fake_pdf.csv (magic bytes %PDF-1.4) | status=invalid, error_code=SPOOFED_FORMAT | status=invalid, code=SPOOFED_FORMAT, msg=File không được hỗ trợ. Vui lòng tải lên file CSV hoặc Excel (.xlsx, .xls). | **PASS** |
| **TC10** | Upload hai file trùng tên | stores.csv (tải lần 2 trong cùng phiên) | status=duplicate, error_code=DUPLICATE_NAME | status=duplicate, code=DUPLICATE_NAME, msg=File này đã được tải lên. Vui lòng kiểm tra danh sách hoặc đổi file cần tải. | **PASS** |
| **TC11** | Upload hai file khác tên nhưng cùng nội dung (SHA-256) | stores_copy.csv (cùng SHA-256 với stores.csv) | status=duplicate, error_code=DUPLICATE_CONTENT | status=duplicate, code=DUPLICATE_CONTENT, msg=Phát hiện file trùng nội dung với stores.csv. Hệ thống không nhận thêm bản sao này. | **PASS** |
| **TC12** | Upload file có header trùng | dup_header.csv (trùng cột store_id) | status=invalid, error_code=DUPLICATE_HEADER | status=invalid, code=DUPLICATE_HEADER, msg=Phát hiện tên cột trùng lặp trong tiêu đề: store_id. | **PASS** |
| **TC13** | Upload file thiếu cột bắt buộc | stores_missing.csv (thiếu open_date, area_m2, dc_id) | status=invalid, error_code=MISSING_COLUMNS | status=invalid, code=MISSING_COLUMNS, msg=Không tìm thấy các cột dữ liệu bắt buộc của bảng 'stores': open_date, area_m2, dc_id. | **PASS** |
| **TC14** | Upload file có bản ghi trùng bên trong | daily_sales.csv (3 dòng, 1 dòng trùng hoàn toàn) | status=valid, in_file_full_dups=1, có cảnh báo rõ | status=valid, full_dups=1, key_dups=1, warnings=1 | **PASS** |
| **TC15** | Upload file vượt giới hạn dung lượng | too_big.csv (> giới hạn cấu hình) | status=invalid, error_code=FILE_TOO_LARGE | status=invalid, code=FILE_TOO_LARGE | **PASS** |
| **TC16** | Upload file bị lỗi / không thể đọc | corrupted.xlsx (header PK nhưng hỏng cấu trúc) | status=invalid, error_code=UNREADABLE_FILE | status=invalid, code=UNREADABLE_FILE | **PASS** |
| **TC17** | Xóa file và tải file thay thế | Thay stores.csv (2 dòng) bằng bản mới (3 dòng) | status=valid, row_count=3 | status=valid, rows=3 | **PASS** |
| **TC18** | Chuyển trang rồi quay lại danh sách file | GET /api/sessions/ff_39d53f9526dc900457449a7f | Giữ nguyên các tệp hợp lệ đã tải lên | valid_files=['daily_sales.csv', 'products.xlsx', 'stores.csv', 'weather.xls'] | **PASS** |
| **TC19** | Hủy phiên tải file | DELETE /api/sessions/ff_39d53f9526dc900457449a7f | Xóa phiên 200 OK; GET lại trả 404 | delete=200, get_after=404 | **PASS** |
| **TC20** | Chặn Dashboard/Xử lý khi chưa đủ dữ liệu & cho phép khi đủ | POST /process khi thiếu daily_inventory -> sau đó nạp đủ 4 file bắt buộc | Chặn 400 khi thiếu file; completed (100%) sau khi nạp đủ | when_missing=400, after_complete=completed (100%) | **PASS** |