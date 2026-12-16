/* FreshFlow AI – Full Journey Router (Homepage -> Upload -> Review -> Processing -> Protected Dashboard) */

const PAGE_META = {
  'overview':   { title: 'Tổng quan hoạt động hàng tươi sống', crumb: 'Tổng quan', fn: renderOverview, showFilters: true },
  'waste':      { title: 'Hàng hủy & Hết hàng (Waste & Stockout)', crumb: 'Hàng hủy & hết hàng', fn: renderWaste, showFilters: true },
  'root-cause': { title: 'Phân tích nguyên nhân gốc (Root Cause Analysis)', crumb: 'Phân tích nguyên nhân', fn: renderRootCause, showFilters: false },
  'forecast':   { title: 'Dự báo nhu cầu & Đề xuất đặt hàng', crumb: 'Dự báo & đặt hàng', fn: renderForecast, showFilters: true },
  'stores':     { title: 'Phân tích cửa hàng & Top 10 ưu tiên', crumb: 'Phân tích cửa hàng', fn: renderStores, showFilters: false },
  'agent':      { title: 'AI Agent – Trợ lý Kế hoạch Hàng tươi', crumb: 'AI Agent', fn: renderAgent, showFilters: true },
  'quality':    { title: 'Chất lượng dữ liệu & Giám sát hệ thống', crumb: 'Chất lượng dữ liệu', fn: renderQuality, showFilters: false },
  'workflow':   { title: 'Quy trình vận hành & Mô phỏng kịch bản', crumb: 'Quy trình vận hành', fn: renderWorkflow, showFilters: false },
  'reports':    { title: 'Báo cáo & Xuất dữ liệu thực tế', crumb: 'Báo cáo', fn: renderReports, showFilters: true },
  'settings':   { title: 'Cài đặt & Từ điển chỉ số KPI', crumb: 'Cài đặt', fn: renderSettings, showFilters: false },
};

let FILTERS_LOADED = false;

function toggleDesktopSidebar() {
  document.body.classList.toggle('sidebar-collapsed');
  const icon = document.querySelector('#sidebar [data-lucide="panel-left-close"], #sidebar [data-lucide="panel-left-open"]');
  if (icon) {
    icon.setAttribute('data-lucide', document.body.classList.contains('sidebar-collapsed') ? 'panel-left-open' : 'panel-left-close');
    lucide.createIcons();
  }
}

function toggleMobileSidebar(open) {
  const sb = document.getElementById('sidebar');
  const bd = document.getElementById('sidebar-backdrop');
  if (open) {
    sb.classList.remove('-translate-x-full');
    bd.classList.remove('hidden');
  } else {
    sb.classList.add('-translate-x-full');
    bd.classList.add('hidden');
  }
}

function showShell(mode) {
  const standalone = document.getElementById('standalone-root');
  const dash = document.getElementById('dashboard-shell');
  if (mode === 'dashboard') {
    standalone.classList.add('hidden');
    dash.classList.remove('hidden');
  } else {
    dash.classList.add('hidden');
    standalone.classList.remove('hidden');
  }
}

function goRoute(path, push = true) {
  clearInterval(WF_SESSION.pollTimer);
  destroyAllCharts();
  if (push && location.pathname + location.hash !== path) {
    history.pushState({}, '', path);
  }
  handleRoute();
}

async function verifyDashboardSession() {
  const activeSid = sessionStorage.getItem('ff_active_dashboard_session') || WF_SESSION.id;
  if (!activeSid) return null;
  try {
    const r = await fetch(`/api/sessions/${activeSid}`);
    if (!r.ok) return null;
    const sess = await r.json();
    if (sess.status === 'completed') {
      sessionStorage.setItem('ff_active_dashboard_session', activeSid);
      return sess;
    }
  } catch {}
  return null;
}

async function ensureFiltersLoaded() {
  if (FILTERS_LOADED) return;
  try {
    const f = await apiGet('/api/filters');
    STATE.meta.stores = f.stores || [];
    STATE.meta.categories = f.categories || [];
    STATE.meta.skus = f.skus || [];

    const sSel = document.getElementById('flt-store');
    sSel.innerHTML = '<option value="ALL">Tất cả 50 cửa hàng</option>';
    STATE.meta.stores.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s.store_id;
      opt.textContent = `${s.store_id} – ${s.district}`;
      sSel.appendChild(opt);
    });

    const cSel = document.getElementById('flt-category');
    cSel.innerHTML = '<option value="ALL">Tất cả 7 nhóm hàng</option>';
    STATE.meta.categories.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      cSel.appendChild(opt);
    });
    FILTERS_LOADED = true;
  } catch (e) {
    showToast('Không thể kết nối API bộ lọc: ' + e.message, true);
  }
}

async function handleRoute() {
  const path = location.pathname || '/';
  const hash = (location.hash || '').replace('#', '');

  if (path === '/' || path === '') {
    showShell('standalone');
    renderHomepage();
    return;
  }
  if (path === '/workflow/upload') {
    showShell('standalone');
    await renderUploadPage();
    return;
  }
  if (path === '/workflow/review') {
    showShell('standalone');
    await renderReviewPage();
    return;
  }
  if (path === '/workflow/processing') {
    showShell('standalone');
    await renderProcessingPage();
    return;
  }
  if (path.startsWith('/dashboard')) {
    const validSess = await verifyDashboardSession();
    if (!validSess) {
      showShell('standalone');
      renderDashboardGate();
      return;
    }
    showShell('dashboard');
    const badge = document.getElementById('sidebar-session-badge');
    if (badge) badge.textContent = `Phiên: ${validSess.session_id.slice(0, 12)}…`;
    await ensureFiltersLoaded();

    const sub = path.replace(/^\/dashboard\/?/, '') || hash || 'overview';
    navigate(PAGE_META[sub] ? sub : 'overview', false);
    return;
  }

  // Fallback -> Homepage
  showShell('standalone');
  renderHomepage();
}

function navigate(page, pushUrl = true) {
  if (!PAGE_META[page]) page = 'overview';
  STATE.page = page;
  destroyAllCharts();
  toggleMobileSidebar(false);

  if (pushUrl) {
    const target = page === 'overview' ? '/dashboard' : `/dashboard/${page}`;
    if (location.pathname !== target) history.pushState({}, '', target);
  }

  document.querySelectorAll('#sidebar-nav .nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === page);
  });

  const meta = PAGE_META[page];
  document.getElementById('page-title').textContent = meta.title;
  document.getElementById('breadcrumb').innerHTML = `<span>FreshFlow AI</span><span>/</span><span class="text-[#9D8189] font-bold">${meta.crumb}</span>`;
  document.getElementById('global-filters').style.display = meta.showFilters ? 'flex' : 'none';

  meta.fn();
}

function refreshCurrentPage() {
  showToast('Đang làm mới dữ liệu...');
  navigate(STATE.page, false);
}

function initApp() {
  lucide.createIcons();

  document.querySelectorAll('#sidebar-nav .nav-item').forEach(btn => {
    btn.addEventListener('click', () => navigate(btn.dataset.page, true));
  });

  document.getElementById('flt-period').addEventListener('change', e => {
    STATE.filters.period = e.target.value;
    const [sd, ed] = periodToDates(e.target.value);
    STATE.filters.start_date = sd;
    STATE.filters.end_date = ed;
    navigate(STATE.page, false);
  });
  document.getElementById('flt-store').addEventListener('change', e => {
    STATE.filters.store_id = e.target.value;
    navigate(STATE.page, false);
  });
  document.getElementById('flt-category').addEventListener('change', e => {
    STATE.filters.category = e.target.value;
    navigate(STATE.page, false);
  });

  window.addEventListener('popstate', () => handleRoute());
  handleRoute();
}

window.addEventListener('DOMContentLoaded', initApp);
