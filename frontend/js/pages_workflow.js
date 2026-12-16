/* FreshFlow AI – Soft Pastel & Glassmorphism Workflow Pages
   Routes: / (Homepage), /workflow/upload, /workflow/review, /workflow/processing
*/

const WF_SESSION = {
  id: sessionStorage.getItem('ff_upload_session_id') || '',
  data: null,
  uploading: false,
  pollTimer: null,
};

function fmtBytes(b) {
  if (!b) return '0 B';
  if (b >= 1048576) return (b / 1048576).toFixed(2) + ' MB';
  if (b >= 1024) return (b / 1024).toFixed(1) + ' KB';
  return b + ' B';
}

async function ensureUploadSession() {
  if (WF_SESSION.id) {
    try {
      const r = await fetch(`/api/sessions/${WF_SESSION.id}`);
      if (r.ok) {
        WF_SESSION.data = await r.json();
        return WF_SESSION.data;
      }
    } catch {}
  }
  const r = await fetch('/api/sessions', { method: 'POST' });
  WF_SESSION.data = await r.json();
  WF_SESSION.id = WF_SESSION.data.session_id;
  sessionStorage.setItem('ff_upload_session_id', WF_SESSION.id);
  return WF_SESSION.data;
}

function renderWorkflowHeader(activeStep) {
  const steps = [
    { n: 1, label: 'Tải dữ liệu' },
    { n: 2, label: 'Xác nhận dữ liệu' },
    { n: 3, label: 'Xử lý & Phân tích' },
    { n: 4, label: 'Dashboard' },
  ];
  return `
    <header class="glass border-b border-[#9D8189]/20 sticky top-0 z-30">
      <div class="max-w-7xl mx-auto px-4 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <button onclick="goRoute('/')" class="flex items-center gap-2.5 text-left group">
          <div class="w-9 h-9 rounded-xl flex items-center justify-center shadow-md transition-transform group-hover:scale-105" style="background: var(--gradient-cta)">
            <i data-lucide="sprout" class="w-5 h-5 text-white"></i>
          </div>
          <div>
            <div class="font-extrabold text-sm text-[#40363A] leading-tight">FreshFlow AI</div>
            <div class="text-[11px] text-[#9D8189] font-semibold">Đặt đúng – Bán hết – Hủy ít</div>
          </div>
        </button>

        <div class="flex items-center gap-2 text-xs overflow-x-auto">
          ${steps.map((s, idx) => `
            <div class="flex items-center gap-1.5 ${s.n === activeStep ? 'text-[#40363A] font-bold' : s.n < activeStep ? 'text-[#9D8189] font-semibold' : 'text-[#806F75]'}">
              <span class="w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${s.n === activeStep ? 'text-white shadow-sm' : s.n < activeStep ? 'bg-[#D8E2DC] text-[#364940]' : 'bg-[#EFEAE9] text-[#806F75]'}" style="${s.n === activeStep ? 'background: var(--gradient-cta)' : ''}">${s.n < activeStep ? '✓' : s.n}</span>
              <span class="whitespace-nowrap">${s.label}</span>
              ${idx < steps.length - 1 ? '<span class="text-[#9D8189]/40 mx-1">→</span>' : ''}
            </div>
          `).join('')}
        </div>

        <button onclick="goRoute('/')" class="btn-sage px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
          <i data-lucide="home" class="w-3.5 h-3.5"></i> Trang chủ
        </button>
      </div>
    </header>
  `;
}

// ── Modal: Kho dữ liệu Đề 2 (7 tệp CSV BHX-SC-DA-02) ───────────────────────
async function openDe2DatasetModal(allowLoadToSession = true) {
  openModal('Kho dữ liệu Đề 2 – 7 tệp CSV chuẩn (BHX-SC-DA-02)', '<div class="skeleton h-52"></div>');
  try {
    const d = await apiGet('/api/dataset-de2');
    const files = d.files || [];
    document.getElementById('modal-body').innerHTML = `
      <div class="space-y-4">
        <div class="p-3.5 rounded-xl border border-[#F4ACB7] flex flex-wrap items-center justify-between gap-3" style="background: linear-gradient(135deg, #FFE5D9, #FFCAD4)">
          <div class="text-xs text-[#40363A]">
            <div class="font-extrabold text-sm">Bộ dữ liệu gốc Đề 2 (${files.length} tệp CSV)</div>
            <div>Bao gồm đầy đủ 50 cửa hàng, 40 SKU hàng tươi, 2,62 triệu dòng (2024–2025).</div>
          </div>
          ${allowLoadToSession ? `
            <button id="btn-load-all-de2" onclick="loadDe2IntoSession()" class="btn-cta px-4 py-2.5 text-xs inline-flex items-center gap-1.5">
              <i data-lucide="sparkles" class="w-4 h-4"></i> Nạp cả 7 tệp Đề 2 vào phiên
            </button>
          ` : ''}
        </div>

        <div class="space-y-2">
          ${files.map((f, i) => `
            <div class="p-3 rounded-xl bg-[#FAF8F7] border border-[#9D8189]/20 flex flex-wrap items-center justify-between gap-2 hover:border-[#F4ACB7] transition">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="w-5 h-5 rounded-md bg-[#D8E2DC] text-[#364940] text-[10px] font-bold flex items-center justify-center">${i + 1}</span>
                  <span class="font-mono font-bold text-xs text-[#40363A]">${f.filename}</span>
                  <span class="badge badge-gray">${fmtBytes(f.size_bytes)}</span>
                </div>
                <div class="text-[11px] text-[#806F75] mt-0.5 pl-7">${f.description}</div>
              </div>
              <div class="flex items-center gap-2">
                ${allowLoadToSession ? `
                  <button onclick="loadDe2IntoSession(['${f.filename}'])" class="btn-pastel px-3 py-1.5 text-xs inline-flex items-center gap-1">
                    <i data-lucide="upload" class="w-3.5 h-3.5"></i> Nạp vào phiên
                  </button>
                ` : ''}
                <a href="/api/dataset-de2/${f.filename}" download class="btn-sage px-3 py-1.5 text-xs inline-flex items-center gap-1">
                  <i data-lucide="download" class="w-3.5 h-3.5"></i> Tải CSV
                </a>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    lucide.createIcons();
  } catch (e) {
    document.getElementById('modal-body').innerHTML = renderError(e);
  }
}

async function loadDe2IntoSession(fileList = null) {
  const sess = await ensureUploadSession();
  const btn = document.getElementById('btn-load-all-de2');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i> Đang kiểm tra & nạp 7 tệp CSV...';
    lucide.createIcons();
  }
  showToast(fileList ? `Đang nạp ${fileList[0]} từ Đề 2...` : 'Đang kiểm tra & nạp cả 7 tệp CSV Đề 2 (vui lòng đợi vài giây)...');
  try {
    const res = await fetch(`/api/sessions/${sess.session_id}/load-de2`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fileList ? { files: fileList } : {}),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Không thể nạp dữ liệu Đề 2.');
    WF_SESSION.data = data.session;
    const okN = (data.loaded || []).filter(x => x.status === 'valid').length;
    closeModal();
    showToast(`Đã xác thực & nạp thành công ${okN} tệp từ Đề 2 vào phiên!`);
    if (location.pathname !== '/workflow/upload') goRoute('/workflow/upload');
    else drawUploadUI(WF_SESSION.data);
  } catch (e) {
    showToast(e.message, true);
    if (btn) { btn.disabled = false; btn.textContent = 'Nạp cả 7 tệp Đề 2 vào phiên'; }
  }
}

// ============================================================================
// 1. HOMEPAGE (/) – Soft Pastel & Glassmorphism + Scroll Reveal + Floating Orbs
// ============================================================================
function renderHomepage() {
  const host = document.getElementById('standalone-root');
  host.innerHTML = `
    <div class="min-h-screen flex flex-col text-[#40363A] fade-in">
      <!-- Top Glass Navbar -->
      <header class="glass border-b border-[#9D8189]/20 sticky top-0 z-30">
        <div class="max-w-7xl mx-auto px-4 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl flex items-center justify-center shadow-md" style="background: var(--gradient-cta)">
              <i data-lucide="sprout" class="w-5 h-5 text-white"></i>
            </div>
            <div>
              <div class="font-extrabold text-base text-[#40363A] leading-tight">FreshFlow AI</div>
              <div class="text-xs text-[#9D8189] font-semibold">Đặt đúng – Bán hết – Hủy ít</div>
            </div>
          </div>
          <div class="hidden md:flex items-center gap-6 text-xs font-semibold text-[#806F75]">
            <a href="#features" class="hover:text-[#40363A] transition">Năng lực cốt lõi</a>
            <a href="#process" class="hover:text-[#40363A] transition">Quy trình 4 bước</a>
            <button onclick="openDe2DatasetModal(true)" class="btn-pastel px-3 py-1.5 text-xs inline-flex items-center gap-1.5">
              <i data-lucide="folder-archive" class="w-3.5 h-3.5"></i> Dữ liệu Đề 2 (7 CSV)
            </button>
          </div>
          <button onclick="goRoute('/workflow/upload')" class="btn-cta px-5 py-2.5 text-xs tracking-wide inline-flex items-center gap-2">
            <span>BẮT ĐẦU QUY TRÌNH</span>
            <i data-lucide="arrow-right" class="w-4 h-4"></i>
          </button>
        </div>
      </header>

      <!-- Hero Section -->
      <section class="relative overflow-hidden" style="background: var(--gradient-hero)">
        <!-- Floating decorative pastel orbs -->
        <div class="float-orb float-orb-a top-10 left-8 hidden lg:block"></div>
        <div class="float-orb float-orb-b bottom-12 right-12 hidden lg:block"></div>

        <div class="relative z-10 max-w-7xl mx-auto px-4 lg:px-8 py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div class="lg:col-span-6 space-y-5">
            <div class="hero-stagger-1 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass text-xs font-bold text-[#40363A] shadow-sm">
              <span class="w-2.5 h-2.5 rounded-full bg-[#F4ACB7] animate-pulse"></span>
              Nền tảng phân tích dữ liệu, dự báo nhu cầu & tối ưu hàng tươi sống bằng AI
            </div>
            <h1 class="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.14] text-[#40363A]">
              <span class="block hero-stagger-1">QUẢN TRỊ HÀNG TƯƠI</span>
              <span class="block hero-stagger-2 bg-clip-text text-transparent" style="background-image: linear-gradient(135deg, #9D8189 0%, #D9798C 55%, #F4ACB7 100%)">THÔNG MINH CÙNG AI</span>
            </h1>
            <p class="hero-stagger-3 text-sm sm:text-base text-[#5C4E54] leading-relaxed max-w-xl">
              Từ dữ liệu bán hàng đến quyết định đặt hàng chính xác hơn. Kiểm soát hàng hủy, hạn chế hết hàng và tối ưu hiệu quả vận hành cho chuỗi bán lẻ thực phẩm tươi sống.
            </p>
            <div class="hero-stagger-4 flex flex-wrap items-center gap-3 pt-2">
              <button id="btn-hero-start" onclick="goRoute('/workflow/upload')" class="btn-cta px-7 py-3.5 text-sm inline-flex items-center gap-2">
                <i data-lucide="play-circle" class="w-5 h-5"></i>
                <span>BẮT ĐẦU QUY TRÌNH</span>
              </button>
              <button onclick="openDe2DatasetModal(true)" class="btn-pastel px-5 py-3.5 text-sm inline-flex items-center gap-2">
                <i data-lucide="database" class="w-4 h-4"></i>
                <span>File dữ liệu Đề 2 (7 CSV)</span>
              </button>
            </div>
            <div class="hero-stagger-4 pt-2 flex flex-wrap items-center gap-5 text-xs font-semibold text-[#5C4E54]">
              <span class="inline-flex items-center gap-1.5"><i data-lucide="shield-check" class="w-4 h-4 text-[#9D8189]"></i> Kiểm tra dữ liệu tự động</span>
              <span class="inline-flex items-center gap-1.5"><i data-lucide="cpu" class="w-4 h-4 text-[#9D8189]"></i> LightGBM Backtest</span>
              <span class="inline-flex items-center gap-1.5"><i data-lucide="bot" class="w-4 h-4 text-[#9D8189]"></i> AI Agent Gemini</span>
            </div>
          </div>

          <!-- Floating Glassmorphic Dashboard Preview Card -->
          <div class="lg:col-span-6 hero-stagger-3">
            <div class="glass float-preview rounded-3xl p-5 shadow-2xl border border-white/80">
              <div class="flex items-center justify-between pb-3 mb-3 border-b border-[#9D8189]/15">
                <div class="flex items-center gap-2">
                  <span class="w-3 h-3 rounded-full bg-[#F4ACB7]"></span>
                  <span class="w-3 h-3 rounded-full bg-[#FFE5D9]"></span>
                  <span class="w-3 h-3 rounded-full bg-[#D8E2DC]"></span>
                  <span class="text-xs font-extrabold text-[#40363A] ml-1">FreshFlow AI – Giao diện phân tích</span>
                </div>
                <span class="badge badge-warn">Hình minh họa giao diện</span>
              </div>

              <div class="grid grid-cols-3 gap-2.5 mb-3">
                <div class="p-3 rounded-2xl bg-white/85 border border-[#FFCAD4]/60 shadow-xs">
                  <div class="text-[10px] text-[#806F75] font-semibold">Tỷ lệ hàng hủy</div>
                  <div class="text-sm font-extrabold text-[#40363A] mt-0.5">Theo dõi thực tế</div>
                  <span class="text-[10px] text-[#9D8189] font-bold">↓ Giảm sau tối ưu</span>
                </div>
                <div class="p-3 rounded-2xl bg-white/85 border border-[#D8E2DC] shadow-xs">
                  <div class="text-[10px] text-[#806F75] font-semibold">WAPE Dự báo</div>
                  <div class="text-sm font-extrabold text-[#40363A] mt-0.5">LightGBM ML</div>
                  <span class="text-[10px] text-[#806F75]">Backtest 8 tuần</span>
                </div>
                <div class="p-3 rounded-2xl bg-white/85 border border-[#FFE5D9] shadow-xs">
                  <div class="text-[10px] text-[#806F75] font-semibold">Cảnh báo sớm</div>
                  <div class="text-sm font-extrabold text-[#9D8189] mt-0.5">Top 10 ưu tiên</div>
                  <span class="text-[10px] text-[#806F75]">CH × Nhóm hàng</span>
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3 mb-3">
                <div class="p-3 rounded-2xl bg-white/80 border border-[#9D8189]/15">
                  <div class="text-[11px] font-bold text-[#40363A] mb-2">Biểu đồ xu hướng hàng hủy</div>
                  <svg viewBox="0 0 200 70" class="w-full h-16">
                    <polyline fill="none" stroke="#F4ACB7" stroke-width="3" stroke-linecap="round" points="8,46 38,32 68,48 98,25 128,34 158,27 190,18"/>
                    <polyline fill="none" stroke="#9D8189" stroke-width="2" stroke-dasharray="4 3" points="8,22 38,28 68,20 98,34 128,26 158,31 190,28"/>
                  </svg>
                </div>
                <div class="p-3 rounded-2xl bg-white/80 border border-[#9D8189]/15">
                  <div class="text-[11px] font-bold text-[#40363A] mb-2">Dự báo nhu cầu vs Thực tế</div>
                  <svg viewBox="0 0 200 70" class="w-full h-16">
                    <polygon fill="rgba(216,226,220,0.65)" points="8,30 45,22 85,28 125,14 165,20 192,12 192,40 165,46 125,42 85,54 45,48 8,55"/>
                    <polyline fill="none" stroke="#40363A" stroke-width="2.2" points="8,42 45,35 85,41 125,28 165,33 192,26"/>
                    <polyline fill="none" stroke="#F4ACB7" stroke-width="2.5" stroke-dasharray="4 2" points="8,40 45,33 85,39 125,26 165,31 192,24"/>
                  </svg>
                </div>
              </div>

              <div class="p-3.5 rounded-2xl border border-[#FFCAD4] flex items-start gap-3" style="background: linear-gradient(135deg, #FFF7F5, #FFE5D9)">
                <div class="w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0 ai-avatar-ring" style="background: var(--gradient-cta)">
                  <i data-lucide="bot" class="w-4 h-4"></i>
                </div>
                <div class="text-[11px] leading-relaxed">
                  <div class="font-extrabold text-[#40363A]">AI Agent – Trợ lý Kế hoạch Hàng tươi</div>
                  <div class="text-[#5C4E54]">“Mọi con số được tính trực tiếp bằng Python/Pandas kèm bằng chứng và diễn giải mượt mà bởi Gemini.”</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 3 Core Pillars (Scroll Reveal with Stagger) -->
      <section id="features" class="max-w-7xl mx-auto px-4 lg:px-8 py-16 w-full">
        <div class="text-center max-w-2xl mx-auto mb-10 reveal">
          <span class="badge badge-danger mb-2">Năng lực cốt lõi</span>
          <h2 class="text-2xl sm:text-3xl font-extrabold text-[#40363A]">Giải quyết trọn vẹn bài toán chuỗi cung ứng hàng tươi</h2>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div class="card card-hover p-6 space-y-3 reveal" data-delay="0">
            <div class="w-12 h-12 rounded-2xl bg-[#D8E2DC] text-[#40363A] flex items-center justify-center shadow-xs">
              <i data-lucide="bar-chart-3" class="w-5 h-5"></i>
            </div>
            <h3 class="font-extrabold text-base text-[#40363A]">1. Phân tích dữ liệu hàng tươi sống</h3>
            <p class="text-sm text-[#806F75] leading-relaxed">
              Kiểm soát đồng thời hàng hủy và hết hàng theo cửa hàng, nhóm hàng, thứ trong tuần, thời tiết, độ trễ giao hàng từ DC và ăn mòn khuyến mãi.
            </p>
          </div>
          <div class="card card-hover p-6 space-y-3 reveal" data-delay="110">
            <div class="w-12 h-12 rounded-2xl bg-[#FFE5D9] text-[#40363A] flex items-center justify-center shadow-xs">
              <i data-lucide="trending-up" class="w-5 h-5"></i>
            </div>
            <h3 class="font-extrabold text-base text-[#40363A]">2. Dự báo nhu cầu & đề xuất đặt hàng</h3>
            <p class="text-sm text-[#806F75] leading-relaxed">
              Dự báo cấp Cửa hàng × Mặt hàng × Ngày bằng LightGBM kết hợp chính sách đặt hàng tối ưu, khoảng tin cậy 80% và luồng phê duyệt minh bạch.
            </p>
          </div>
          <div class="card card-hover p-6 space-y-3 reveal" data-delay="220">
            <div class="w-12 h-12 rounded-2xl bg-[#FFCAD4] text-[#40363A] flex items-center justify-center shadow-xs">
              <i data-lucide="bot" class="w-5 h-5"></i>
            </div>
            <h3 class="font-extrabold text-base text-[#40363A]">3. AI Agent hỗ trợ quyết định</h3>
            <p class="text-sm text-[#806F75] leading-relaxed">
              Đặt câu hỏi bằng tiếng Việt, truy vấn số liệu trực tiếp bằng công cụ tính toán thực tế, trích dẫn công thức/bằng chứng và từ chối câu hỏi ngoài phạm vi.
            </p>
          </div>
        </div>
      </section>

      <!-- 4-Step Workflow Section (Scroll Reveal) -->
      <section id="process" class="glass border-y border-[#9D8189]/15 py-16">
        <div class="max-w-7xl mx-auto px-4 lg:px-8">
          <div class="text-center max-w-2xl mx-auto mb-10 reveal">
            <span class="badge badge-green mb-2">Quy trình vận hành chuẩn</span>
            <h2 class="text-2xl sm:text-3xl font-extrabold text-[#40363A]">4 bước từ dữ liệu thô đến quyết định quản trị</h2>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            ${[
              { n: '01', bg: '#D8E2DC', icon: 'upload-cloud', title: 'Tải dữ liệu', desc: 'Tải lên các tệp CSV/Excel hoặc chọn trực tiếp 7 tệp CSV của Đề 2.' },
              { n: '02', bg: '#FFE5D9', icon: 'file-check-2', title: 'Kiểm tra dữ liệu', desc: 'Tự động phát hiện file rỗng, sai định dạng, trùng tên, trùng SHA-256 và lỗi cột.' },
              { n: '03', bg: '#FFCAD4', icon: 'clipboard-check', title: 'Xác nhận dữ liệu', desc: 'Xem trước 15 dòng đầu, kiểm tra bảng thiếu/trùng và xác nhận phạm vi.' },
              { n: '04', bg: '#F4ACB7', icon: 'layout-dashboard', title: 'Phân tích & Ra quyết định', desc: 'Chạy 9 bước chuẩn hóa, mở Dashboard 10 module, AI Agent và tải báo cáo.' },
            ].map((s, i) => `
              <div class="card card-hover p-5 space-y-2.5 reveal" data-delay="${i * 90}">
                <div class="flex items-center justify-between">
                  <div class="w-11 h-11 rounded-2xl text-[#40363A] flex items-center justify-center shadow-xs" style="background:${s.bg}"><i data-lucide="${s.icon}" class="w-5 h-5"></i></div>
                  <span class="text-2xl font-extrabold text-[#9D8189]/35">${s.n}</span>
                </div>
                <h3 class="font-extrabold text-sm text-[#40363A]">${s.title}</h3>
                <p class="text-xs text-[#806F75] leading-relaxed">${s.desc}</p>
              </div>
            `).join('')}
          </div>
          <div class="text-center mt-10 flex flex-wrap justify-center gap-3 reveal">
            <button onclick="goRoute('/workflow/upload')" class="btn-cta px-8 py-4 text-sm inline-flex items-center gap-2">
              <span>BẮT ĐẦU QUY TRÌNH NGAY</span>
              <i data-lucide="arrow-right" class="w-4 h-4"></i>
            </button>
            <button onclick="openDe2DatasetModal(true)" class="btn-pastel px-6 py-4 text-sm inline-flex items-center gap-2">
              <i data-lucide="folder-archive" class="w-4 h-4"></i>
              <span>Xem & Tải 7 file CSV Đề 2</span>
            </button>
          </div>
        </div>
      </section>

      <!-- Footer -->
      <footer class="py-8 mt-auto border-t border-[#9D8189]/20" style="background: linear-gradient(135deg, #40363A 0%, #5B4B52 100%); color: #FAF8F7;">
        <div class="max-w-7xl mx-auto px-4 lg:px-8 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <div class="font-extrabold text-white text-sm">FreshFlow AI • Phiên bản 2.5 (Soft Pastel UI)</div>
            <div class="mt-1 text-[#FFE5D9]">Dự án DA301 (BHX-SC-DA-02) – Đặt đúng, bán hết, hủy ít: Dự báo nhu cầu & giảm hàng hủy nhóm hàng tươi sống.</div>
          </div>
          <div class="text-[11px] text-[#D8E2DC]">
            Tình huống học tập mô phỏng. Không phản ánh số liệu kinh doanh chính thức của Bách Hóa Xanh.
          </div>
        </div>
      </footer>
    </div>
  `;
  lucide.createIcons();
  initScrollReveal();
}

// ============================================================================
// 2. DATA UPLOAD PAGE (/workflow/upload)
// ============================================================================
async function renderUploadPage() {
  const host = document.getElementById('standalone-root');
  host.innerHTML = `<div class="min-h-screen">${renderWorkflowHeader(1)}<div class="max-w-7xl mx-auto p-6">${renderSkeleton()}</div></div>`;
  lucide.createIcons();
  const sess = await ensureUploadSession();
  drawUploadUI(sess);
}

function drawUploadUI(sess) {
  const host = document.getElementById('standalone-root');
  const c = sess.counts || { total: 0, valid: 0, invalid: 0, duplicate: 0, pending: 0 };

  host.innerHTML = `
    <div class="min-h-screen flex flex-col fade-in">
      ${renderWorkflowHeader(1)}

      <main class="max-w-7xl mx-auto w-full px-4 lg:px-8 py-7 space-y-6 flex-1">
        <!-- Title & Session info -->
        <div class="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div class="text-xs font-bold text-[#9D8189] uppercase tracking-wider">Bước 1 / 4 • Phiên làm việc: <span class="font-mono text-[#40363A]">${sess.session_id}</span></div>
            <h1 class="text-2xl sm:text-3xl font-extrabold text-[#40363A] mt-1">KHỞI TẠO QUY TRÌNH PHÂN TÍCH</h1>
            <p class="text-sm text-[#806F75] mt-0.5">Tải lên các tệp dữ liệu đầu vào để FreshFlow AI kiểm tra, xử lý và phân tích.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            <button onclick="openDe2DatasetModal(true)" class="btn-cta px-4 py-2.5 text-xs inline-flex items-center gap-2">
              <i data-lucide="folder-archive" class="w-4 h-4"></i>
              <span>File dữ liệu Đề 2 (7 tệp CSV)</span>
            </button>
            <div class="text-xs text-[#806F75] glass rounded-xl px-3.5 py-2.5 font-medium">
              Giới hạn: <strong class="text-[#40363A]">${Math.round(sess.max_file_bytes/1048576)} MB/file</strong> • Phiên: <strong class="text-[#40363A]">${fmtBytes(sess.total_bytes)} / ${Math.round(sess.max_session_bytes/1048576)} MB</strong>
            </div>
          </div>
        </div>

        <!-- Summary Status Bar -->
        <div class="card p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <span class="font-extrabold text-[#40363A]">Tổng kết tải lên:</span>
            <span class="badge badge-gray">Đã chọn: ${c.total}</span>
            <span class="badge badge-green">Hợp lệ: ${c.valid}</span>
            <span class="badge badge-danger">Không hợp lệ: ${c.invalid}</span>
            <span class="badge badge-warn">Trùng lặp: ${c.duplicate}</span>
            <span class="badge badge-gray">Chờ kiểm tra: ${WF_SESSION.uploading ? 'Đang xử lý...' : c.pending}</span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button onclick="document.getElementById('file-input').click()" class="btn-pastel px-3.5 py-2 text-xs inline-flex items-center gap-1.5"><i data-lucide="file-plus" class="w-3.5 h-3.5"></i> Chọn tệp</button>
            <button onclick="revalidateSession()" class="btn-sage px-3.5 py-2 text-xs inline-flex items-center gap-1.5"><i data-lucide="check-check" class="w-3.5 h-3.5"></i> Kiểm tra dữ liệu</button>
            <button onclick="clearAllUploadedFiles()" ${c.total===0?'disabled':''} class="px-3.5 py-2 rounded-xl border border-[#9D8189]/30 bg-white hover:bg-[#FFE5D9]/50 text-xs font-bold text-[#40363A] disabled:opacity-40 transition">Xóa toàn bộ</button>
            <button onclick="cancelCurrentSession()" class="px-3.5 py-2 rounded-xl border border-[#F4ACB7] bg-[#FFCAD4]/35 hover:bg-[#FFCAD4]/70 text-xs font-bold text-[#7C293B] transition">Hủy phiên</button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <!-- Left: Animated Dropzone + Uploaded File Cards -->
          <div class="lg:col-span-7 space-y-5">
            <div id="dropzone"
              class="card dropzone-pastel p-8 text-center cursor-pointer"
              onclick="document.getElementById('file-input').click()"
              ondragover="event.preventDefault(); this.classList.add('dropzone-active')"
              ondragleave="this.classList.remove('dropzone-active')"
              ondrop="handleDropFiles(event)">
              <input id="file-input" type="file" multiple accept=".csv,.xlsx,.xls" class="hidden" onchange="handleSelectedFiles(this.files)" />
              <div class="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-md" style="background: var(--gradient-soft)">
                <i data-lucide="upload-cloud" class="w-8 h-8 text-[#40363A]"></i>
              </div>
              <div class="text-base font-extrabold text-[#40363A]">Kéo và thả tệp vào đây</div>
              <div class="text-xs text-[#806F75] mt-1">Hoặc nhấn để chọn nhiều tệp từ máy tính — hoặc nhấn nút <strong>File dữ liệu Đề 2 (7 tệp CSV)</strong> ở trên</div>
              <div class="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-[11px]">
                <span class="badge badge-green">Chấp nhận: .csv, .xlsx, .xls</span>
                <span class="badge badge-danger">Từ chối: PDF, DOCX, TXT, ảnh, video, file rỗng</span>
              </div>
              ${WF_SESSION.uploading ? '<div class="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#FFE5D9] text-xs font-bold text-[#40363A]"><i data-lucide="loader-2" class="w-4 h-4 animate-spin text-[#9D8189]"></i> Đang tải lên & kiểm tra cấu trúc, định dạng, SHA-256 ở máy chủ...</div>' : ''}
            </div>

            <div class="space-y-3">
              <h2 class="font-extrabold text-sm text-[#40363A]">Danh sách tệp đã tải lên (${sess.files.length})</h2>
              ${sess.files.length === 0 ? `
                <div class="card p-6 text-center text-xs text-[#806F75]">Chưa có tệp nào trong phiên. Hãy kéo thả, nhấn <strong>Chọn tệp</strong> hoặc mở <strong>File dữ liệu Đề 2 (7 tệp CSV)</strong>.</div>
              ` : sess.files.map(f => renderFileCard(f)).join('')}
            </div>
          </div>

          <!-- Right: Expected 7 Files Checklist & Prominent Continue Button -->
          <div class="lg:col-span-5 space-y-4">
            <div class="card p-5">
              <div class="flex items-center justify-between gap-2 mb-1">
                <h2 class="font-extrabold text-sm text-[#40363A]">Danh sách dữ liệu cần có (Hạng mục A–C)</h2>
              </div>
              <p class="text-xs text-[#806F75] mb-3">4 tệp cốt lõi là <strong>bắt buộc</strong>; 3 tệp mở rộng là <strong>tùy chọn</strong>. Tự nhận diện cấu trúc cột.</p>
              <div class="space-y-2">
                ${sess.checklist.map(item => `
                  <div class="p-3 rounded-xl border transition ${item.status==='Hợp lệ'?'border-[#9D8189]/40 bg-[#D8E2DC]/45':item.status==='Có lỗi'?'border-[#F4ACB7] bg-[#FFCAD4]/35':'border-[#9D8189]/15 bg-[#FAF8F7]'} flex items-center justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5">
                        <span class="font-mono text-xs font-extrabold text-[#40363A]">${item.expected_filename}</span>
                        <span class="text-[10px] px-1.5 py-0.5 rounded font-bold ${item.required?'bg-[#9D8189] text-white':'bg-[#FFE5D9] text-[#40363A]'}">${item.required?'Bắt buộc':'Tùy chọn'}</span>
                      </div>
                      <div class="text-[11px] text-[#806F75] truncate">${item.label}${item.matched_file ? ` • ${fmtBytes(item.size_bytes)} • ${fmtNum(item.row_count)} dòng` : ''}</div>
                    </div>
                    <span class="badge ${item.status==='Hợp lệ'?'badge-green':item.status==='Có lỗi'?'badge-danger':'badge-gray'}">${item.status}</span>
                  </div>
                `).join('')}
              </div>

              <div class="mt-5 pt-4 border-t border-[#9D8189]/15 space-y-3">
                ${!sess.can_proceed ? `
                  <div class="p-3 rounded-xl bg-[#FFE5D9]/75 border border-[#F4ACB7] text-xs text-[#40363A]">
                    Cần tải lên đầy đủ & hợp lệ 4 tệp bắt buộc còn thiếu: <strong>${sess.missing_required.join(', ')}</strong> để tiếp tục.
                  </div>
                ` : `
                  <div class="p-3 rounded-xl bg-[#D8E2DC]/75 text-xs text-[#364940] font-bold">
                    ✓ Đã đáp ứng đủ dữ liệu bắt buộc. Bạn có thể chuyển sang bước Xác nhận dữ liệu.
                  </div>
                `}
                <button id="btn-upload-continue" onclick="goRoute('/workflow/review')" ${sess.can_proceed ? '' : 'disabled'}
                  class="btn-cta w-full py-3.5 text-sm inline-flex items-center justify-center gap-2">
                  <span>Tiếp tục sang Xác nhận dữ liệu</span>
                  <i data-lucide="arrow-right" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  `;
  lucide.createIcons();
}

function renderFileCard(f) {
  const isOk = f.status === 'valid';
  const isDup = f.error_code === 'DUPLICATE_NAME' || f.error_code === 'DUPLICATE_CONTENT';
  const borderCls = isOk ? 'border-[#9D8189]/30 bg-white' : (isDup ? 'border-[#F4ACB7] bg-[#FFE5D9]/55' : 'border-[#D96C7E] bg-[#FFCAD4]/40');
  const iconName = isOk ? 'check-circle-2' : (isDup ? 'copy-x' : 'alert-octagon');
  const iconColor = isOk ? 'text-[#5A8573]' : (isDup ? 'text-[#9D8189]' : 'text-[#A63A4E]');

  return `
    <div class="card card-hover p-4 border fade-in ${borderCls}">
      <div class="flex items-start justify-between gap-3">
        <div class="flex items-start gap-3 min-w-0">
          <i data-lucide="${iconName}" class="w-5 h-5 ${iconColor} shrink-0 mt-0.5"></i>
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-extrabold text-sm text-[#40363A] break-all">${f.original_name}</span>
              <span class="badge ${isOk?'badge-green':isDup?'badge-warn':'badge-danger'}">${isOk ? 'Đã đọc thành công' : isDup ? 'Trùng lặp' : 'Không hợp lệ'}</span>
              ${f.dataset_type ? `<span class="badge badge-gray">${f.dataset_type}</span>` : ''}
            </div>
            ${isOk ? `
              <div class="text-xs text-[#806F75]">
                Dung lượng: <strong class="text-[#40363A]">${fmtBytes(f.size_bytes)}</strong> • Số dòng: <strong class="text-[#40363A]">${fmtNum(f.row_count)}</strong> • Số cột: <strong class="text-[#40363A]">${f.col_count}</strong>${f.sheet_name ? ` • Sheet: <strong>${f.sheet_name}</strong>` : ''}
              </div>
              ${f.warnings && f.warnings.length ? `
                <div class="mt-1.5 p-2 rounded-lg bg-[#FFE5D9]/75 text-[11px] text-[#7C4428]">
                  ${f.warnings.map(w => `<div>⚠ ${w}</div>`).join('')}
                </div>
              ` : ''}
            ` : `
              <div class="text-xs font-bold text-[#7C293B]">Lý do: ${f.error_message}</div>
              ${f.guidance ? `<div class="text-[11px] text-[#5C4E54]">Hướng dẫn: ${f.guidance}</div>` : ''}
            `}
          </div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          ${isOk ? `<button onclick="openFilePreviewModal('${f.file_id}')" class="btn-pastel px-2.5 py-1.5 text-xs">Xem chi tiết</button>` : ''}
          <button onclick="removeUploadedFile('${f.file_id}')" class="p-1.5 rounded-lg hover:bg-[#FFCAD4] text-[#7C293B] transition" title="Xóa tệp khỏi danh sách">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
    </div>
  `;
}

function handleDropFiles(ev) {
  ev.preventDefault();
  ev.currentTarget.classList.remove('dropzone-active');
  if (ev.dataTransfer && ev.dataTransfer.files) handleSelectedFiles(ev.dataTransfer.files);
}

async function handleSelectedFiles(fileList, replaceFileId = null) {
  if (!fileList || fileList.length === 0) return;
  const sess = await ensureUploadSession();
  WF_SESSION.uploading = true;
  if (location.pathname === '/workflow/upload') drawUploadUI(sess);

  const form = new FormData();
  if (replaceFileId) form.append('replace_file_id', replaceFileId);
  for (const f of fileList) form.append('files', f);

  try {
    const res = await fetch(`/api/sessions/${sess.session_id}/upload`, { method: 'POST', body: form });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Lỗi tải tệp lên máy chủ.');
    WF_SESSION.data = data.session;
    const okN = (data.uploaded || []).filter(x => x.status === 'valid').length;
    const errN = (data.uploaded || []).length - okN;
    if (errN > 0) showToast(`Đã kiểm tra: ${okN} tệp hợp lệ, ${errN} tệp lỗi/trùng.`, true);
    else showToast(`Đã tải lên & xác thực thành công ${okN} tệp!`);
  } catch (e) {
    showToast(e.message, true);
  } finally {
    WF_SESSION.uploading = false;
    if (location.pathname === '/workflow/review') renderReviewPage();
    else drawUploadUI(WF_SESSION.data);
  }
}

async function removeUploadedFile(fileId) {
  const res = await fetch(`/api/sessions/${WF_SESSION.id}/files/${fileId}`, { method: 'DELETE' });
  if (res.ok) {
    const d = await res.json();
    WF_SESSION.data = d.session;
    showToast('Đã xóa tệp khỏi danh sách.');
    if (location.pathname === '/workflow/review') renderReviewPage();
    else drawUploadUI(WF_SESSION.data);
  }
}

async function revalidateSession() {
  const sess = await ensureUploadSession();
  drawUploadUI(sess);
  showToast(`Đã kiểm tra lại: ${sess.counts.valid} hợp lệ, ${sess.counts.invalid} lỗi, ${sess.counts.duplicate} trùng.`);
}

async function clearAllUploadedFiles() {
  const res = await fetch(`/api/sessions/${WF_SESSION.id}/files`, { method: 'DELETE' });
  if (res.ok) {
    WF_SESSION.data = await res.json();
    showToast('Đã xóa toàn bộ danh sách tệp trong phiên.');
    drawUploadUI(WF_SESSION.data);
  }
}

async function cancelCurrentSession() {
  if (WF_SESSION.id) await fetch(`/api/sessions/${WF_SESSION.id}`, { method: 'DELETE' });
  WF_SESSION.id = '';
  WF_SESSION.data = null;
  sessionStorage.removeItem('ff_upload_session_id');
  showToast('Đã hủy phiên tải dữ liệu.');
  goRoute('/');
}

function openFilePreviewModal(fileId) {
  const f = (WF_SESSION.data?.files || []).find(x => x.file_id === fileId);
  if (!f) return;
  const cols = f.columns || [];
  const rows = f.preview || [];
  openModal(`Xem trước dữ liệu: ${f.original_name} (${f.dataset_type})`, `
    <div class="space-y-4">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
        <div class="p-2.5 rounded-xl bg-[#D8E2DC]/45"><div class="text-[#806F75]">Số dòng</div><div class="font-extrabold text-[#40363A]">${fmtNum(f.row_count)}</div></div>
        <div class="p-2.5 rounded-xl bg-[#FFE5D9]/55"><div class="text-[#806F75]">Số cột</div><div class="font-extrabold text-[#40363A]">${f.col_count}</div></div>
        <div class="p-2.5 rounded-xl bg-[#FFCAD4]/40"><div class="text-[#806F75]">Trùng hoàn toàn</div><div class="font-extrabold text-[#40363A]">${fmtNum(f.in_file_full_dups)}</div></div>
        <div class="p-2.5 rounded-xl bg-[#FAF8F7] border"><div class="text-[#806F75]">Trùng khóa</div><div class="font-extrabold text-[#40363A]">${fmtNum(f.in_file_key_dups)}</div></div>
      </div>
      <div>
        <div class="text-xs font-bold text-[#806F75] mb-1.5">Danh sách cột (${cols.length}):</div>
        <div class="flex flex-wrap gap-1.5">${cols.map(c => `<span class="badge badge-gray font-mono">${c}</span>`).join('')}</div>
      </div>
      ${f.warnings && f.warnings.length ? `<div class="p-3 rounded-xl bg-[#FFE5D9]/75 text-xs text-[#7C4428]">${f.warnings.map(w => `<div>⚠ ${w}</div>`).join('')}</div>` : ''}
      <div>
        <div class="text-xs font-bold text-[#806F75] mb-1.5">Xem trước ${rows.length} dòng đầu tiên:</div>
        <div class="overflow-x-auto max-h-72 border border-[#9D8189]/20 rounded-xl">
          <table class="w-full data-table text-left text-xs">
            <thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead>
            <tbody>
              ${rows.map(r => `<tr>${cols.map(c => `<td class="whitespace-nowrap">${r[c.toLowerCase()] ?? r[c] ?? ''}</td>`).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `);
}

// ============================================================================
// 3. DATA REVIEW & CONFIRMATION PAGE (/workflow/review)
// ============================================================================
async function renderReviewPage() {
  const host = document.getElementById('standalone-root');
  const sess = await ensureUploadSession();
  const validFiles = (sess.files || []).filter(f => f.status === 'valid');

  host.innerHTML = `
    <div class="min-h-screen flex flex-col fade-in">
      ${renderWorkflowHeader(2)}
      <main class="max-w-6xl mx-auto w-full px-4 lg:px-8 py-7 space-y-5 flex-1">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="text-xs font-bold text-[#9D8189] uppercase">Bước 2 / 4 • Xác nhận dữ liệu đầu vào</div>
            <h1 class="text-2xl font-extrabold text-[#40363A] mt-1">XÁC NHẬN DỮ LIỆU TRƯỚC KHI PHÂN TÍCH</h1>
            <p class="text-sm text-[#806F75]">Kiểm tra lại các tệp đã tải lên, xem trước dữ liệu mẫu hoặc thay thế tệp trước khi chạy quy trình.</p>
          </div>
          <button onclick="goRoute('/workflow/upload')" class="btn-sage px-4 py-2.5 text-xs">← Quay lại trang tải file</button>
        </div>

        ${sess.missing_optional && sess.missing_optional.length ? `
          <div class="card p-4 bg-[#FFE5D9]/65 border-[#F4ACB7] text-xs text-[#40363A] space-y-1">
            <div class="font-extrabold">Lưu ý: Một số tệp tùy chọn chưa được tải lên (vẫn cho phép tiếp tục phân tích cốt lõi):</div>
            ${sess.missing_optional.map(m => `<div>• <strong>${m.label} (${m.type}):</strong> ${m.limitation}</div>`).join('')}
          </div>
        ` : ''}

        ${!sess.can_proceed ? `
          <div class="card p-4 bg-[#FFCAD4]/55 border-[#D96C7E] text-xs text-[#7C293B]">
            <strong>Không thể chạy phân tích:</strong> Thiếu tệp bắt buộc (${sess.missing_required.join(', ')}). Vui lòng quay lại trang tải file để bổ sung.
          </div>
        ` : ''}

        <div class="card p-5">
          <input id="replace-input" type="file" accept=".csv,.xlsx,.xls" class="hidden" onchange="if(this.files.length) handleSelectedFiles(this.files, window._replaceTargetId)" />
          <div class="overflow-x-auto">
            <table class="w-full data-table text-left">
              <thead>
                <tr>
                  <th>Tên file</th><th>Loại dữ liệu</th><th class="text-right">Số dòng</th><th class="text-right">Số cột</th>
                  <th>Cảnh báo trùng lặp</th><th>Trạng thái</th><th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${validFiles.length === 0 ? '<tr><td colspan="7" class="text-center py-8 text-[#806F75]">Chưa có tệp hợp lệ nào.</td></tr>' :
                  validFiles.map(f => `
                    <tr>
                      <td class="font-extrabold text-[#40363A]">${f.original_name}</td>
                      <td><span class="badge badge-gray">${f.dataset_type}</span></td>
                      <td class="text-right font-mono">${fmtNum(f.row_count)}</td>
                      <td class="text-right font-mono">${f.col_count}</td>
                      <td class="text-xs">${f.in_file_full_dups > 0 || f.in_file_key_dups > 0 ? `<span class="text-[#8A4F32] font-semibold">${fmtNum(f.in_file_full_dups)} trùng hoàn toàn / ${fmtNum(f.in_file_key_dups)} trùng khóa</span>` : '<span class="text-[#364940] font-semibold">Không có</span>'}</td>
                      <td><span class="badge badge-green">Hợp lệ</span></td>
                      <td class="whitespace-nowrap space-x-1.5">
                        <button onclick="openFilePreviewModal('${f.file_id}')" class="btn-pastel px-2.5 py-1 text-xs">Xem trước</button>
                        <button onclick="window._replaceTargetId='${f.file_id}'; document.getElementById('replace-input').click()" class="btn-sage px-2.5 py-1 text-xs">Thay thế</button>
                        <button onclick="removeUploadedFile('${f.file_id}')" class="px-2.5 py-1 rounded-lg text-xs font-bold text-[#7C293B] hover:bg-[#FFCAD4]/60">Xóa</button>
                      </td>
                    </tr>
                  `).join('')}
              </tbody>
            </table>
          </div>

          <div class="mt-6 pt-4 border-t border-[#9D8189]/15 flex flex-wrap items-center justify-between gap-3">
            <button onclick="goRoute('/workflow/upload')" class="btn-sage px-4 py-2.5 text-xs">← Quay lại chỉnh sửa</button>
            <button id="btn-confirm-analyze" onclick="startBackendProcessing()" ${sess.can_proceed ? '' : 'disabled'}
              class="btn-cta px-7 py-3.5 text-sm inline-flex items-center gap-2">
              <i data-lucide="cpu" class="w-4 h-4"></i>
              <span>XÁC NHẬN VÀ BẮT ĐẦU PHÂN TÍCH</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  `;
  lucide.createIcons();
}

async function startBackendProcessing() {
  const res = await fetch(`/api/sessions/${WF_SESSION.id}/process`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) {
    showToast(data.error || 'Không thể khởi chạy quy trình xử lý.', true);
    return;
  }
  goRoute('/workflow/processing');
}

// ============================================================================
// 4. REAL-TIME BACKEND PROCESSING PAGE (/workflow/processing)
// ============================================================================
async function renderProcessingPage() {
  clearInterval(WF_SESSION.pollTimer);
  const host = document.getElementById('standalone-root');
  if (!WF_SESSION.id) { goRoute('/workflow/upload'); return; }

  const drawStatus = (data) => {
    const proc = data.processing || {};
    const steps = proc.steps || [];
    const pct = proc.progress_pct || 0;
    const isFailed = proc.status === 'failed';
    const isDone = proc.status === 'completed';

    host.innerHTML = `
      <div class="min-h-screen flex flex-col fade-in">
        ${renderWorkflowHeader(3)}
        <main class="max-w-3xl mx-auto w-full px-4 py-10 flex-1">
          <div class="card p-7 space-y-6">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-xs font-bold text-[#9D8189] uppercase">Bước 3 / 4 • Xử lý dữ liệu thực tế trên Backend</div>
                <h1 class="text-xl font-extrabold text-[#40363A] mt-1">${isDone ? 'Hoàn tất xử lý dữ liệu!' : isFailed ? 'Xử lý thất bại' : 'Đang chạy quy trình chuẩn hóa & phân tích...'}</h1>
              </div>
              <span class="text-3xl font-extrabold text-[#9D8189]">${pct}%</span>
            </div>

            <div class="w-full h-3.5 rounded-full bg-[#EFEAE9] overflow-hidden p-0.5">
              <div class="h-full rounded-full transition-all duration-300" style="width:${pct}%; background: ${isFailed ? '#D96C7E' : 'var(--gradient-cta)'}"></div>
            </div>

            <div class="space-y-2.5">
              ${steps.map(st => `
                <div class="p-3 rounded-xl border transition ${st.status==='done'?'border-[#9D8189]/30 bg-[#D8E2DC]/40':st.status==='running'?'border-[#F4ACB7] bg-[#FFE5D9]/55 shadow-sm':st.status==='error'?'border-[#D96C7E] bg-[#FFCAD4]/45':'border-[#9D8189]/10 bg-[#FAF8F7]'} flex items-start gap-3">
                  <div class="mt-0.5">
                    ${st.status==='done' ? '<i data-lucide="check-circle-2" class="w-4 h-4 text-[#4B7A67]"></i>'
                      : st.status==='running' ? '<i data-lucide="loader-2" class="w-4 h-4 text-[#9D8189] animate-spin"></i>'
                      : st.status==='error' ? '<i data-lucide="x-circle" class="w-4 h-4 text-[#A63A4E]"></i>'
                      : '<i data-lucide="circle" class="w-4 h-4 text-[#9D8189]/40"></i>'}
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-xs font-bold text-[#40363A]">Bước ${st.id}: ${st.label}</div>
                    ${st.detail ? `<div class="text-[11px] text-[#806F75] mt-0.5">${st.detail}</div>` : ''}
                  </div>
                </div>
              `).join('')}
            </div>

            ${isFailed ? `
              <div class="p-4 rounded-xl bg-[#FFCAD4]/45 text-xs text-[#7C293B] space-y-2">
                <div class="font-bold">Chi tiết lỗi: ${proc.error}</div>
                <button onclick="goRoute('/workflow/review')" class="btn-primary px-4 py-2 text-xs">Quay lại trang Xác nhận dữ liệu</button>
              </div>
            ` : ''}

            ${isDone ? `
              <div class="flex justify-end">
                <button onclick="goRoute('/dashboard')" class="btn-cta px-6 py-3 text-sm inline-flex items-center gap-2">
                  <span>Mở Dashboard ngay</span>
                  <i data-lucide="arrow-right" class="w-4 h-4"></i>
                </button>
              </div>
            ` : ''}
          </div>
        </main>
      </div>
    `;
    lucide.createIcons();
  };

  const poll = async () => {
    try {
      const r = await fetch(`/api/sessions/${WF_SESSION.id}/status`);
      if (!r.ok) return;
      const d = await r.json();
      drawStatus(d);
      if (d.status === 'completed') {
        clearInterval(WF_SESSION.pollTimer);
        sessionStorage.setItem('ff_active_dashboard_session', WF_SESSION.id);
        setTimeout(() => {
          if (location.pathname === '/workflow/processing') goRoute('/dashboard');
        }, 900);
      } else if (d.status === 'failed') {
        clearInterval(WF_SESSION.pollTimer);
      }
    } catch {}
  };

  await poll();
  WF_SESSION.pollTimer = setInterval(poll, 700);
}

// ============================================================================
// 5. DASHBOARD SESSION GATE
// ============================================================================
function renderDashboardGate() {
  const host = document.getElementById('standalone-root');
  host.innerHTML = `
    <div class="min-h-screen flex flex-col fade-in">
      ${renderWorkflowHeader(1)}
      <main class="max-w-xl mx-auto px-4 py-16 flex-1 flex items-center">
        <div class="card p-8 text-center space-y-4 w-full">
          <div class="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto shadow-md" style="background: var(--gradient-soft)">
            <i data-lucide="lock" class="w-7 h-7 text-[#40363A]"></i>
          </div>
          <h1 class="text-xl font-extrabold text-[#40363A]">Chưa có phiên dữ liệu hợp lệ</h1>
          <p class="text-sm text-[#806F75] leading-relaxed">
            Để đảm bảo mọi chỉ số trên Dashboard phản ánh đúng dữ liệu thực tế đã qua kiểm định, bạn cần khởi tạo phiên tải lên và xác nhận dữ liệu trước khi truy cập Dashboard.
          </p>
          <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button onclick="goRoute('/workflow/upload')" class="btn-cta px-6 py-3 text-xs inline-flex items-center gap-2">
              <i data-lucide="upload-cloud" class="w-4 h-4"></i> Khởi tạo phiên tải dữ liệu
            </button>
            <button onclick="goRoute('/')" class="btn-sage px-5 py-3 text-xs">Về Trang chủ</button>
          </div>
        </div>
      </main>
    </div>
  `;
  lucide.createIcons();
}
