# BÁO CÁO TRIỂN KHAI GIAO DIỆN SOFT PASTEL & HIỆU ỨNG CHUYỂN ĐỘNG (UI/ANIMATION REPORT)

**Sản phẩm:** FreshFlow AI (`BHX-SC-DA-02`)  
**Phong cách:** Modern SaaS Dashboard kết hợp Soft Pastel & Glassmorphism  
**Ngày hoàn thiện:** 2026-12-17

---

## 1. Hệ thống màu sắc 5 mã màu bắt buộc (Design System)

Toàn bộ website đã được đồng bộ hóa sang đúng 5 mã màu pastel cùng bộ biến CSS trong `frontend/styles.css`:

| Biến CSS | Mã màu | Vai trò áp dụng |
|---|---|---|
| `--color-sage` | `#D8E2DC` | Nền xanh xám pastel, badge trạng thái tốt, nút phụ `btn-sage`, tiêu đề bảng |
| `--color-peach` | `#FFE5D9` | Nền kem đào dịu mắt, vùng highlight, gradient hero & modal header |
| `--color-pink-light` | `#FFCAD4` | Hồng pastel cho điểm nhấn tương tác, nút `btn-pastel`, hover menu, đốm nền |
| `--color-pink-primary` | `#F4ACB7` | Màu nhấn chính cho nút CTA `btn-cta`, đường/cột biểu đồ, viền dropzone & focus |
| `--color-mauve` | `#9D8189` | Tương phản chữ phụ, thanh chỉ báo sidebar active, nút `btn-primary`, đổ bóng mềm |

Màu chữ chính `#40363A` và chữ phụ `#806F75` trên nền `#FAF8F7` / `#FFFFFF` đảm bảo độ tương phản cao, dịu mắt và dễ đọc.

---

## 2. Danh sách hiệu ứng chuyển động đã triển khai thực tế

| Khu vực | Hiệu ứng đã triển khai | Công nghệ / Cơ chế | File mã nguồn |
|---|---|---|---|
| **Nền toàn trang** | 3 khối gradient pastel (`blob-1`, `blob-2`, `blob-3`) trôi chậm liên tục + 2 quả cầu nổi trên Hero + Parallax nhẹ theo cuộn trang | CSS `@keyframes blobDrift1/2/3`, `orbFloat` + JS `scroll` listener (`translate3d`, passive) | `frontend/styles.css`, `frontend/index.html`, `frontend/js/api.js` |
| **Trang chủ Hero** | Fade In + Slide Up theo từng dòng tiêu đề (`hero-stagger-1..4`), thẻ Dashboard Preview nổi lơ lửng (`float-preview`), nút CTA `BẮT ĐẦU QUY TRÌNH` có gradient chuyển động (`gradientMove`), nâng lên khi hover & phản hồi nhấn | CSS Keyframes + Transitions | `frontend/styles.css`, `frontend/js/pages_workflow.js` |
| **Cuộn trang (Scroll Reveal)** | Các khối tính năng & quy trình 4 bước xuất hiện lần lượt theo Stagger (`0ms`, `90ms`, `110ms`, `220ms`), chỉ chạy 1 lần | `IntersectionObserver` (`initScrollReveal()`) | `frontend/js/api.js`, `frontend/js/pages_workflow.js` |
| **Thẻ Card & KPI** | Hover nâng lên `-4px`, đổi shadow mauve mềm & viền `#F4ACB7`, phản hồi `:active` khi nhấn | CSS Transform & Box-Shadow Transitions | `frontend/styles.css`, `frontend/js/pages_core.js` |
| **Sidebar & Điều hướng** | Thu gọn/mở rộng mượt mà trên Desktop (`w-64 ↔ 78px`), drawer trượt trên Mobile, thanh chỉ báo menu đang chọn, chuyển trang mượt (`pageEnter`) | CSS Transitions + `toggleDesktopSidebar()` / `toggleMobileSidebar()` | `frontend/index.html`, `frontend/styles.css`, `frontend/js/app.js` |
| **Số liệu KPI & Biểu đồ** | Hiệu ứng **đếm số KPI Count-Up** từ 0 đến giá trị thực (không làm sai lệch số liệu gốc); Chart.js vẽ mượt `850ms easeOutQuart` với bảng màu Pastel | `requestAnimationFrame` (`animateKpiNumbers()`) + Chart.js Animation API | `frontend/js/api.js`, `frontend/js/pages_core.js` |
| **AI Agent** | Vòng sáng pastel chuyển động quanh avatar (`ai-avatar-ring`), hiệu ứng **3 dấu chấm nhảy** (`typing-dots`) CHỈ hiển thị khi request `/api/agent/chat` đang thực sự chạy, gợi ý câu hỏi có hover/click | CSS Keyframes `aiRingPulse`, `typingBounce` + `AGENT_STATE.loading` | `frontend/styles.css`, `frontend/js/pages_ops.js` |
| **Trang Upload & Kho Đề 2** | Vùng kéo thả `dropzone-pastel` đổi màu & phát sáng viền khi kéo file vào (`dropzone-active`), thẻ file mới Fade In, tích hợp nút nổi **File dữ liệu Đề 2 (7 tệp CSV)** mở danh sách tải/nạp trực tiếp 7 file CSV | CSS Keyframes `dropBorderGlow` + Backend API `/api/dataset-de2` & `/api/sessions/{sid}/load-de2` | `frontend/js/pages_workflow.js`, `backend/app.py` |
| **Khả năng truy cập** | Tự động vô hiệu hóa animation nếu người dùng bật `prefers-reduced-motion: reduce`; các lớp nền dùng `pointer-events: none` không bao giờ chặn click | CSS Media Query `@media (prefers-reduced-motion: reduce)` | `frontend/styles.css`, `frontend/js/api.js` |

---

## 3. Các tệp mã nguồn đã chỉnh sửa

1. `backend/app.py` — Thêm 3 API mới cho Kho dữ liệu Đề 2: `GET /api/dataset-de2`, `GET /api/dataset-de2/{filename}`, `POST /api/sessions/{sid}/load-de2`.
2. `frontend/styles.css` — Xây dựng mới toàn bộ Design System Pastel 5 màu, nút bấm nổi bật (`btn-cta`, `btn-primary`, `btn-pastel`, `btn-sage`), glassmorphism, keyframes & reduced-motion.
3. `frontend/index.html` — Tích hợp lớp nền blob chuyển động, sidebar thu gọn được trên desktop, modal kính mờ & Tailwind config 5 màu pastel.
4. `frontend/js/api.js` — Thêm `initScrollReveal()`, parallax cuộn trang, `animateKpiNumbers()`, cấu hình Chart.js animation.
5. `frontend/js/pages_workflow.js` — Nâng cấp Homepage, Upload, Review, Processing, Dashboard Gate theo Soft Pastel + tích hợp modal **Kho dữ liệu Đề 2 (7 tệp CSV)**.
6. `frontend/js/pages_core.js` — Đồng bộ bảng màu pastel cho tất cả biểu đồ, thẻ KPI Count-Up & banner Top 3 ưu tiên.
7. `frontend/js/pages_ops.js` — Nâng cấp AI Agent (vòng sáng avatar, 3 dấu chấm loading thực tế), đồng bộ pastel cho Data Quality, Workflow, Reports (thêm nút Kho dữ liệu Đề 2).
8. `frontend/js/app.js` — Thêm `toggleDesktopSidebar()` và đồng bộ màu breadcrumb.

---

## 4. Kết quả kiểm thử thực tế

- **Trang chủ Desktop (`1440×900`) & Mobile (`390×844`):** Nền pastel, hero stagger, floating preview, nút CTA `BẮT ĐẦU QUY TRÌNH` và nút `File dữ liệu Đề 2 (7 CSV)` hiển thị sắc nét, không tràn khung (`docs/screenshots/homepage_pastel.png`, `docs/screenshots/homepage_mobile.png`).
- **Trang Upload (`1440×900`):** Hiển thị dropzone pastel, nút nổi `File dữ liệu Đề 2 (7 tệp CSV)`, 7 mục checklist (`docs/screenshots/upload_pastel.png`).
- **API Kho dữ liệu Đề 2:** Kiểm thử thực tế trả đủ **7 tệp CSV** (`stores.csv` → `weather.csv`), tải `stores.csv` trả `200 OK` (4.096 bytes), nạp trực tiếp vào phiên upload trả `status=valid` với đúng số dòng (`50`, `400`, `731`).
- **Hiệu ứng chưa triển khai:** Không có hiệu ứng bắt buộc nào bị bỏ sót.
