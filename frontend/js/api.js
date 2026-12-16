/* FreshFlow AI – API Client, Formatters & Chart Lifecycle Manager */
const STATE = {
  page: 'overview',
  filters: {
    period: 'ALL',
    start_date: '',
    end_date: '',
    store_id: 'ALL',
    category: 'ALL',
  },
  meta: {
    stores: [],
    categories: [],
    skus: [],
  },
  charts: {},
  chatSessionId: 'sess_' + Date.now(),
};

function periodToDates(p) {
  switch (p) {
    case '2025': return ['2025-01-01', '2025-12-31'];
    case '2024': return ['2024-01-01', '2024-12-31'];
    case '2025-Q4': return ['2025-10-01', '2025-12-31'];
    case '2025-Q3': return ['2025-07-01', '2025-09-30'];
    case '2025-12': return ['2025-12-01', '2025-12-31'];
    case '2025-09': return ['2025-09-01', '2025-09-30'];
    default: return ['', ''];
  }
}

function buildFilterQS(extra = {}) {
  const params = new URLSearchParams();
  if (STATE.filters.start_date) params.set('start_date', STATE.filters.start_date);
  if (STATE.filters.end_date) params.set('end_date', STATE.filters.end_date);
  if (STATE.filters.store_id && STATE.filters.store_id !== 'ALL') params.set('store_id', STATE.filters.store_id);
  if (STATE.filters.category && STATE.filters.category !== 'ALL') params.set('category', STATE.filters.category);
  Object.entries(extra).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') params.set(k, v);
  });
  return params.toString();
}

async function apiGet(path, extra = {}) {
  const qs = buildFilterQS(extra);
  const url = qs ? `${path}?${qs}` : path;
  const res = await fetch(url);
  if (!res.ok) {
    let msg = `Lỗi máy chủ (${res.status})`;
    try { const d = await res.json(); if (d.error) msg = d.error; } catch {}
    throw new Error(msg);
  }
  return res.json();
}

async function apiPost(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `Lỗi gửi dữ liệu (${res.status})`;
    try { const d = await res.json(); if (d.error) msg = d.error; } catch {}
    throw new Error(msg);
  }
  return res.json();
}

function fmtNum(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return 'Chưa đủ dữ liệu';
  return Number(n).toLocaleString('vi-VN');
}

function fmtVnd(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return 'Chưa đủ dữ liệu';
  const v = Number(n);
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(2).replace('.', ',') + ' tỷ ₫';
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1).replace('.', ',') + ' tr ₫';
  return v.toLocaleString('vi-VN') + ' ₫';
}

function fmtPct(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(n)) return 'Chưa đủ dữ liệu';
  return Number(n).toFixed(digits) + '%';
}

function tipIcon(text) {
  return `<span class="tip-wrap ml-1 text-[#77827C] hover:text-[#173F32]" onclick="event.stopPropagation()">
    <i data-lucide="info" class="w-3.5 h-3.5"></i>
    <span class="tip-box">${text}</span>
  </span>`;
}

function destroyAllCharts() {
  Object.values(STATE.charts).forEach(ch => { try { ch.destroy(); } catch {} });
  STATE.charts = {};
}

function makeChart(canvasId, config) {
  const el = document.getElementById(canvasId);
  if (!el) return null;
  if (STATE.charts[canvasId]) {
    try { STATE.charts[canvasId].destroy(); } catch {}
  }
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  config.options = config.options || {};
  config.options.animation = reduced ? false : { duration: 850, easing: 'easeOutQuart' };
  const ch = new Chart(el.getContext('2d'), config);
  STATE.charts[canvasId] = ch;
  return ch;
}

/* Real Scroll Reveal via IntersectionObserver (triggers once per element) */
function initScrollReveal() {
  const els = document.querySelectorAll('.reveal:not(.revealed)');
  if (!els.length) return;
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    els.forEach(e => e.classList.add('revealed'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        const delay = Number(entry.target.dataset.delay || 0);
        setTimeout(() => entry.target.classList.add('revealed'), delay);
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  els.forEach(el => io.observe(el));
}

/* Subtle GPU Parallax for ambient pastel blobs */
window.addEventListener('scroll', () => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const y = window.scrollY || 0;
  document.querySelectorAll('[data-parallax]').forEach(el => {
    const f = parseFloat(el.dataset.parallax || '0');
    el.style.transform = `translate3d(0, ${(y * f).toFixed(1)}px, 0)`;
  });
}, { passive: true });

/* Real KPI Count-Up Animation (never alters exact final value) */
function animateKpiNumbers() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.querySelectorAll('[data-countup]').forEach(el => {
    const target = parseFloat(el.dataset.countup);
    const fmt = el.dataset.fmt || 'num';
    const finalDisplay = el.dataset.final || el.textContent;
    if (reduced || Number.isNaN(target)) {
      el.textContent = finalDisplay;
      return;
    }
    const start = performance.now();
    const dur = 750;
    function step(now) {
      const p = Math.min(1, (now - start) / dur);
      const ease = 1 - Math.pow(1 - p, 3);
      const cur = target * ease;
      if (p >= 1) {
        el.textContent = finalDisplay;
        return;
      }
      if (fmt === 'num') el.textContent = Math.round(cur).toLocaleString('vi-VN');
      else if (fmt === 'vnd') el.textContent = fmtVnd(cur);
      else if (fmt === 'pct') el.textContent = cur.toFixed(2) + '%';
      else if (fmt === 'signed_pct') el.textContent = (cur >= 0 ? '+' : '') + cur.toFixed(2) + '%';
      requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });
}

function renderSkeleton() {
  return `<div class="space-y-4">
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
      ${Array(6).fill('<div class="skeleton h-28"></div>').join('')}
    </div>
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="skeleton h-72"></div>
      <div class="skeleton h-72"></div>
    </div>
  </div>`;
}

function renderEmpty(msg = 'Không có dữ liệu phù hợp với bộ lọc hiện tại.') {
  return `<div class="card p-10 text-center space-y-2">
    <div class="w-12 h-12 rounded-2xl bg-[#E5F0E8] text-[#2F7657] flex items-center justify-center mx-auto">
      <i data-lucide="inbox" class="w-6 h-6"></i>
    </div>
    <div class="font-semibold text-[#25332D]">Không có dữ liệu</div>
    <p class="text-xs text-[#77827C]">${msg}</p>
  </div>`;
}

function renderError(err) {
  return `<div class="card p-6 border-[#D96C5F]/40 bg-[#FBE9E7]/40 text-[#A63A2E] space-y-2">
    <div class="font-semibold flex items-center gap-2"><i data-lucide="alert-triangle" class="w-4 h-4"></i> Không thể tải dữ liệu</div>
    <p class="text-xs">${err.message || err}</p>
  </div>`;
}

function showToast(msg, isError = false) {
  const el = document.getElementById('toast');
  el.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-sm shadow-xl flex items-center gap-2 font-semibold fade-in ${isError ? 'bg-[#D96C7E] text-white' : 'bg-[#40363A] text-white'}`;
  el.innerHTML = `<i data-lucide="${isError ? 'alert-circle' : 'check-circle-2'}" class="w-4 h-4 text-[#FFCAD4]"></i><span>${msg}</span>`;
  el.classList.remove('hidden');
  lucide.createIcons();
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => el.classList.add('hidden'), 3400);
}

function openModal(title, html) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = html;
  const ov = document.getElementById('modal-overlay');
  ov.classList.remove('hidden');
  ov.classList.add('flex');
  lucide.createIcons();
}

function closeModal() {
  const ov = document.getElementById('modal-overlay');
  ov.classList.add('hidden');
  ov.classList.remove('flex');
}

function mdToHtml(text) {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong class="font-semibold text-[#173F32]">$1</strong>')
    .replace(/\*(.+?)\*/g, '<em class="text-[#77827C]">$1</em>')
    .replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-[#E5F0E8] text-[#173F32] text-xs font-mono">$1</code>')
    .replace(/\n/g, '<br/>');
}

function exportReport(type, format = 'xlsx') {
  const qs = buildFilterQS({ type, format });
  window.location.href = `/api/reports/export?${qs}`;
  showToast(`Đang tải xuống báo cáo ${type.toUpperCase()} (${format.toUpperCase()})...`);
}
