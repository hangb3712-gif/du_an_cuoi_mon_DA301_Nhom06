"""
Bộ kiểm thử bắt buộc 20 Test Cases cho chức năng Tải file, Kiểm tra tự động, Phiên làm việc & Xử lý dữ liệu.
Chạy trực tiếp qua HTTP trên máy chủ Uvicorn thực tế và xuất báo cáo `docs/UPLOAD_VALIDATION_TEST_REPORT.md`.
"""
import io
import sys
import threading
import time
from pathlib import Path
import openpyxl
import requests
import uvicorn
import xlwt

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))

from backend.app import app
import backend.upload_manager as um


def make_xlsx_bytes(rows, sheet_name="Sheet1"):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = sheet_name
    for r in rows:
        ws.append(r)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def make_xls_bytes(rows, sheet_name="Weather"):
    wb = xlwt.Workbook()
    ws = wb.add_sheet(sheet_name)
    for r_i, row in enumerate(rows):
        for c_i, val in enumerate(row):
            ws.write(r_i, c_i, val)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def run_20_tests():
    config = uvicorn.Config(app, host="127.0.0.1", port=8766, log_level="error")
    server = uvicorn.Server(config)
    t = threading.Thread(target=server.run, daemon=True)
    t.start()

    base = "http://127.0.0.1:8766"
    sess_http = requests.Session()
    sess_http.trust_env = False
    for _ in range(50):
        try:
            if sess_http.get(f"{base}/api/health", timeout=1).status_code == 200:
                break
        except Exception:
            time.sleep(0.2)

    results = []

    def upload_one(sid, filename, data, mime="text/csv", replace_id=None):
        files = [("files", (filename, data, mime))]
        form = {"replace_file_id": replace_id} if replace_id else {}
        r = sess_http.post(f"{base}/api/sessions/{sid}/upload", files=files, data=form, timeout=15)
        return r.status_code, r.json()

    def rec(tc_id, title, inp, expected, actual, passed):
        results.append({
            "id": tc_id, "title": title, "input": inp,
            "expected": expected, "actual": actual,
            "status": "PASS" if passed else "FAIL",
        })

    try:
        sid = sess_http.post(f"{base}/api/sessions", timeout=10).json()["session_id"]

        stores_csv = (
            "store_id,store_name,district,open_date,area_m2,dc_id\n"
            "BHX001,BHX Nguyen Huu Tho Q7,Quận 7,2022-09-14,270,DC_A\n"
            "BHX002,BHX Hau Giang Q8,Quận 8,2020-04-05,244,DC_B\n"
        ).encode("utf-8")

        products_xlsx = make_xlsx_bytes([
            ["sku_id", "sku_name", "category", "unit", "is_fresh", "shelf_life_days", "list_price", "unit_cost"],
            ["F001", "Rau muống", "Rau lá", "bó 500g", 1, 1, 14000, 10900],
            ["F002", "Cải ngọt", "Rau lá", "bó 500g", 1, 1, 16000, 12100],
        ], "Products")

        weather_xls = make_xls_bytes([
            ["date", "rain_mm", "temp_max_c", "humidity_pct"],
            ["2025-12-30", 0.0, 31.5, 72],
            ["2025-12-31", 12.4, 30.1, 78],
        ], "Weather")

        # TC01: Valid CSV
        sc, body = upload_one(sid, "stores.csv", stores_csv)
        u = body["uploaded"][0]
        rec("TC01", "Upload file CSV hợp lệ", "stores.csv (2 dòng)", "status=valid, dataset_type=stores, row_count=2",
            f"status={u['status']}, type={u.get('dataset_type')}, rows={u.get('row_count')}",
            u["status"] == "valid" and u.get("dataset_type") == "stores" and u.get("row_count") == 2)

        # TC02: Valid XLSX
        sc, body = upload_one(sid, "products.xlsx", products_xlsx, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        u = body["uploaded"][0]
        rec("TC02", "Upload file XLSX hợp lệ", "products.xlsx (sheet Products, 2 dòng)", "status=valid, dataset_type=products, sheet_name=Products",
            f"status={u['status']}, type={u.get('dataset_type')}, sheet={u.get('sheet_name')}, rows={u.get('row_count')}",
            u["status"] == "valid" and u.get("dataset_type") == "products" and u.get("sheet_name") == "Products")

        # TC03: Valid XLS
        sc, body = upload_one(sid, "weather.xls", weather_xls, "application/vnd.ms-excel")
        u = body["uploaded"][0]
        rec("TC03", "Upload file XLS hợp lệ", "weather.xls (sheet Weather, 2 dòng)", "status=valid, dataset_type=weather, sheet_name=Weather",
            f"status={u['status']}, type={u.get('dataset_type')}, sheet={u.get('sheet_name')}, rows={u.get('row_count')}",
            u["status"] == "valid" and u.get("dataset_type") == "weather" and u.get("sheet_name") == "Weather")

        # TC04: 0-byte file
        sc, body = upload_one(sid, "zero.csv", b"")
        u = body["uploaded"][0]
        rec("TC04", "Upload file 0 byte", "zero.csv (0 byte)", "status=invalid, error_code=EMPTY_FILE",
            f"status={u['status']}, code={u.get('error_code')}, msg={u.get('error_message')}",
            u["status"] == "invalid" and u.get("error_code") == "EMPTY_FILE")

        # TC05: CSV whitespace/commas only
        sc, body = upload_one(sid, "spaces.csv", b"   ,,,  \n  , , \n\n")
        u = body["uploaded"][0]
        rec("TC05", "Upload CSV chỉ chứa khoảng trắng/dấu phẩy", "spaces.csv", "status=invalid, error_code=EMPTY_FILE",
            f"status={u['status']}, code={u.get('error_code')}",
            u["status"] == "invalid" and u.get("error_code") == "EMPTY_FILE")

        # TC06: CSV header only
        sc, body = upload_one(sid, "header_only.csv", b"store_id,store_name,district,open_date,area_m2,dc_id\n")
        u = body["uploaded"][0]
        rec("TC06", "Upload CSV chỉ có header", "header_only.csv (1 dòng tiêu đề, 0 dòng dữ liệu)", "status=invalid, error_code=HEADER_ONLY",
            f"status={u['status']}, code={u.get('error_code')}, msg={u.get('error_message')}",
            u["status"] == "invalid" and u.get("error_code") == "HEADER_ONLY")

        # TC07: Empty Excel (no data sheet)
        empty_xlsx = make_xlsx_bytes([], "EmptySheet")
        sc, body = upload_one(sid, "empty_excel.xlsx", empty_xlsx)
        u = body["uploaded"][0]
        rec("TC07", "Upload Excel không có sheet dữ liệu", "empty_excel.xlsx (sheet trống hoàn toàn)", "status=invalid, error_code=EMPTY_FILE",
            f"status={u['status']}, code={u.get('error_code')}",
            u["status"] == "invalid" and u.get("error_code") == "EMPTY_FILE")

        # TC08: PDF file
        sc, body = upload_one(sid, "report.pdf", b"%PDF-1.4\n%fake pdf content\n", "application/pdf")
        u = body["uploaded"][0]
        rec("TC08", "Upload file PDF", "report.pdf", "status=invalid, error_code=UNSUPPORTED_FORMAT",
            f"status={u['status']}, code={u.get('error_code')}, msg={u.get('error_message')}",
            u["status"] == "invalid" and u.get("error_code") == "UNSUPPORTED_FORMAT")

        # TC09: PDF renamed to .csv
        sc, body = upload_one(sid, "fake_pdf.csv", b"%PDF-1.4\n%spoofed as csv\n")
        u = body["uploaded"][0]
        rec("TC09", "Upload file PDF đổi đuôi thành .csv", "fake_pdf.csv (magic bytes %PDF-1.4)", "status=invalid, error_code=SPOOFED_FORMAT",
            f"status={u['status']}, code={u.get('error_code')}, msg={u.get('error_message')}",
            u["status"] == "invalid" and u.get("error_code") == "SPOOFED_FORMAT")

        # TC10: Duplicate filename
        sc, body = upload_one(sid, "stores.csv", stores_csv + "BHX003,BHX Q1,Quận 1,2021-01-01,200,DC_A\n".encode("utf-8"))
        u = body["uploaded"][0]
        rec("TC10", "Upload hai file trùng tên", "stores.csv (tải lần 2 trong cùng phiên)", "status=duplicate, error_code=DUPLICATE_NAME",
            f"status={u['status']}, code={u.get('error_code')}, msg={u.get('error_message')}",
            u["status"] == "duplicate" and u.get("error_code") == "DUPLICATE_NAME")

        # TC11: Different filename, identical content (SHA-256)
        sc, body = upload_one(sid, "stores_copy.csv", stores_csv)
        u = body["uploaded"][0]
        rec("TC11", "Upload hai file khác tên nhưng cùng nội dung (SHA-256)", "stores_copy.csv (cùng SHA-256 với stores.csv)", "status=duplicate, error_code=DUPLICATE_CONTENT",
            f"status={u['status']}, code={u.get('error_code')}, msg={u.get('error_message')}",
            u["status"] == "duplicate" and u.get("error_code") == "DUPLICATE_CONTENT")

        # TC12: Duplicate header inside file
        dup_hdr = b"store_id,store_id,district,open_date,area_m2,dc_id\nBHX001,BHX001,Q7,2022-01-01,250,DC_A\n"
        sc, body = upload_one(sid, "dup_header.csv", dup_hdr)
        u = body["uploaded"][0]
        rec("TC12", "Upload file có header trùng", "dup_header.csv (trùng cột store_id)", "status=invalid, error_code=DUPLICATE_HEADER",
            f"status={u['status']}, code={u.get('error_code')}, msg={u.get('error_message')}",
            u["status"] == "invalid" and u.get("error_code") == "DUPLICATE_HEADER")

        # TC13: Missing required columns
        miss_col = "store_id,store_name,district\nBHX001,BHX Q7,Quận 7\n".encode("utf-8")
        sc, body = upload_one(sid, "stores_missing.csv", miss_col)
        u = body["uploaded"][0]
        rec("TC13", "Upload file thiếu cột bắt buộc", "stores_missing.csv (thiếu open_date, area_m2, dc_id)", "status=invalid, error_code=MISSING_COLUMNS",
            f"status={u['status']}, code={u.get('error_code')}, msg={u.get('error_message')}",
            u["status"] == "invalid" and u.get("error_code") == "MISSING_COLUMNS")

        # TC14: In-file duplicate records (must detect & warn, separate from duplicate file)
        sales_dups = (
            "date,store_id,sku_id,units_sold,unit_price,revenue,promo_id\n"
            "2025-12-30,BHX001,F001,10,14000,140000,\n"
            "2025-12-30,BHX001,F001,10,14000,140000,\n"
            "2025-12-31,BHX001,F001,12,14000,168000,\n"
        ).encode("utf-8")
        sc, body = upload_one(sid, "daily_sales.csv", sales_dups)
        u = body["uploaded"][0]
        rec("TC14", "Upload file có bản ghi trùng bên trong", "daily_sales.csv (3 dòng, 1 dòng trùng hoàn toàn)", "status=valid, in_file_full_dups=1, có cảnh báo rõ",
            f"status={u['status']}, full_dups={u.get('in_file_full_dups')}, key_dups={u.get('in_file_key_dups')}, warnings={len(u.get('warnings',[]))}",
            u["status"] == "valid" and u.get("in_file_full_dups") == 1 and len(u.get("warnings", [])) >= 1)

        # TC15: Exceed file size limit (temporarily set MAX_FILE_BYTES=1024 to test cleanly without allocating 105MB)
        orig_max = um.MAX_FILE_BYTES
        um.MAX_FILE_BYTES = 1024
        try:
            big_csv = b"date,rain_mm,temp_max_c,humidity_pct\n" + (b"2025-01-01,0.0,32.0,70\n" * 60)
            sc, body = upload_one(sid, "too_big.csv", big_csv)
            u = body["uploaded"][0]
        finally:
            um.MAX_FILE_BYTES = orig_max
        rec("TC15", "Upload file vượt giới hạn dung lượng", "too_big.csv (> giới hạn cấu hình)", "status=invalid, error_code=FILE_TOO_LARGE",
            f"status={u['status']}, code={u.get('error_code')}",
            u["status"] == "invalid" and u.get("error_code") == "FILE_TOO_LARGE")

        # TC16: Corrupted / unreadable Excel file
        sc, body = upload_one(sid, "corrupted.xlsx", b"PK\x03\x04corrupted_not_a_real_zip_workbook_data")
        u = body["uploaded"][0]
        rec("TC16", "Upload file bị lỗi / không thể đọc", "corrupted.xlsx (header PK nhưng hỏng cấu trúc)", "status=invalid, error_code=UNREADABLE_FILE",
            f"status={u['status']}, code={u.get('error_code')}",
            u["status"] == "invalid" and u.get("error_code") == "UNREADABLE_FILE")

        # TC17: Delete file & upload replacement
        s_now = sess_http.get(f"{base}/api/sessions/{sid}", timeout=10).json()
        old_store_fid = next(f["file_id"] for f in s_now["files"] if f["original_name"] == "stores.csv" and f["status"] == "valid")
        new_stores = stores_csv + "BHX003,BHX Le Loi Q1,Quận 1,2021-06-01,250,DC_A\n".encode("utf-8")
        sc, body = upload_one(sid, "stores.csv", new_stores, replace_id=old_store_fid)
        u = body["uploaded"][0]
        rec("TC17", "Xóa file và tải file thay thế", "Thay stores.csv (2 dòng) bằng bản mới (3 dòng)", "status=valid, row_count=3",
            f"status={u['status']}, rows={u.get('row_count')}",
            u["status"] == "valid" and u.get("row_count") == 3)

        # TC18: Navigate away & return -> session files persist
        s_reloaded = sess_http.get(f"{base}/api/sessions/{sid}", timeout=10).json()
        valid_names = sorted([f["original_name"] for f in s_reloaded["files"] if f["status"] == "valid"])
        rec("TC18", "Chuyển trang rồi quay lại danh sách file", f"GET /api/sessions/{sid}", "Giữ nguyên các tệp hợp lệ đã tải lên",
            f"valid_files={valid_names}",
            valid_names == ["daily_sales.csv", "products.xlsx", "stores.csv", "weather.xls"])

        # TC20 (part A - before inventory uploaded): Try to start processing / access dashboard without all required files
        r_block = sess_http.post(f"{base}/api/sessions/{sid}/process", timeout=10)
        # Now upload daily_inventory.csv -> run real 9-step processing -> verify status=completed!
        inv_csv = (
            "date,store_id,sku_id,opening_qty,received_qty,waste_qty,closing_qty\n"
            "2025-12-30,BHX001,F001,0,12,2,0\n"
            "2025-12-31,BHX001,F001,0,12,0,0\n"
        ).encode("utf-8")
        upload_one(sid, "daily_inventory.csv", inv_csv)
        r_proc = sess_http.post(f"{base}/api/sessions/{sid}/process", timeout=10)
        final_st = None
        for _ in range(40):
            st = sess_http.get(f"{base}/api/sessions/{sid}/status", timeout=10).json()
            if st["status"] in ("completed", "failed"):
                final_st = st
                break
            time.sleep(0.2)
        rec("TC20", "Chặn Dashboard/Xử lý khi chưa đủ dữ liệu & cho phép khi đủ", "POST /process khi thiếu daily_inventory -> sau đó nạp đủ 4 file bắt buộc",
            "Chặn 400 khi thiếu file; completed (100%) sau khi nạp đủ",
            f"when_missing={r_block.status_code}, after_complete={final_st['status']} ({final_st['processing']['progress_pct']}%)",
            r_block.status_code == 400 and final_st is not None and final_st["status"] == "completed")

        # TC19: Cancel upload session
        r_del = sess_http.delete(f"{base}/api/sessions/{sid}", timeout=10)
        r_after = sess_http.get(f"{base}/api/sessions/{sid}", timeout=10)
        rec("TC19", "Hủy phiên tải file", f"DELETE /api/sessions/{sid}", "Xóa phiên 200 OK; GET lại trả 404",
            f"delete={r_del.status_code}, get_after={r_after.status_code}",
            r_del.status_code == 200 and r_after.status_code == 404)

    finally:
        server.should_exit = True
        t.join(timeout=3)

    # Sort TC01..TC20
    results.sort(key=lambda x: int(x["id"][2:]))
    passed_n = sum(1 for r in results if r["status"] == "PASS")

    # Write docs/UPLOAD_VALIDATION_TEST_REPORT.md
    md = [
        "# BÁO CÁO KIỂM THỬ UPLOAD & KIỂM TRA DỮ LIỆU ĐẦU VÀO (20 TEST CASES)",
        "",
        f"**Thời điểm chạy kiểm thử:** {time.strftime('%Y-%m-%d %H:%M:%S')}  ",
        f"**Kết quả tổng hợp:** **{passed_n} / {len(results)} PASS ({passed_n/len(results)*100:.1f}%)**  ",
        "**Cấu hình giới hạn:** Tối đa `100 MB / file`, `250 MB / phiên`. Định dạng hỗ trợ: `.csv`, `.xlsx`, `.xls`.",
        "",
        "| Mã | Kịch bản kiểm thử | Dữ liệu đầu vào | Kết quả mong đợi | Kết quả thực tế | Kết luận |",
        "|---|---|---|---|---|---|",
    ]
    for r in results:
        md.append(f"| **{r['id']}** | {r['title']} | {r['input']} | {r['expected']} | {r['actual']} | **{r['status']}** |")

    report_path = ROOT / "docs" / "UPLOAD_VALIDATION_TEST_REPORT.md"
    report_path.write_text("\n".join(md), encoding="utf-8")

    print(f"\n=== UPLOAD VALIDATION SUITE: {passed_n}/{len(results)} PASSED ===")
    for r in results:
        print(f"  {r['id']} [{r['status']}] {r['title']} -> {r['actual']}")
    assert passed_n == len(results), "Some test cases failed!"


if __name__ == "__main__":
    run_20_tests()
