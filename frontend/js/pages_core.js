/* FreshFlow AI – Modules 1 to 5 (Overview, Waste & Stockout, Root Cause, Forecast & Order, Store Analysis) */

// ============================================================================
// MODULE 1: EXECUTIVE OVERVIEW
// ============================================================================
async function renderOverview() {
  const root = document.getElementById('app-content');
  root.innerHTML = renderSkeleton();
  try {
    const d = await apiGet('/api/overview');
    if (d.empty) { root.innerHTML = renderEmpty(d.message); lucide.createIcons(); return; }
    const k = d.kpis;
    const dl = k.delta || {};

    const kpiCards = [
      {
        title: 'Tổng lượng hàng hủy',
        value: fmtNum(k.total_waste_qty),
        raw: k.total_waste_qty,
        fmt: 'num',
        unit: 'đơn vị',
        badge: 'Theo lượng',
        badgeClass: 'badge-gray',
        tip: 'Tổng số đơn vị hàng tươi bị hủy cuối ngày: Σ waste_qty trong phạm vi lọc.',
        page: 'waste',
      },
      {
        title: 'Tổng giá trị hàng hủy',
        value: fmtVnd(k.total_waste_value),
        raw: k.total_waste_value,
        fmt: 'vnd',
        unit: 'theo giá vốn',
        badge: dl.waste_value_pct !== undefined ? `${dl.waste_value_pct > 0 ? '+' : ''}${dl.waste_value_pct}%` : 'Giá vốn',
        badgeClass: dl.waste_value_pct > 0 ? 'badge-danger' : 'badge-warn',
        tip: 'Tính theo giá vốn: Σ (waste_qty × unit_cost). Phản ánh trực tiếp chi phí hàng hủy thực tế.',
        page: 'waste',
      },
      {
        title: 'Tỷ lệ hàng hủy',
        value: fmtPct(k.waste_rate_qty * 100, 2),
        raw: k.waste_rate_qty * 100,
        fmt: 'pct',
        unit: `Giá vốn: ${fmtPct(k.waste_rate_val * 100, 2)}`,
        badge: dl.waste_rate_pp !== undefined ? `${dl.waste_rate_pp > 0 ? '+' : ''}${dl.waste_rate_pp} đ% (${dl.label})` : (k.waste_rate_qty > 0.12 ? 'Cần giảm' : 'Trong ngưỡng'),
        badgeClass: k.waste_rate_qty > 0.12 ? 'badge-danger' : 'badge-green',
        tip: 'Tỷ lệ hủy = Σ waste_qty / Σ received_qty. Dùng tỷ lệ để so sánh công bằng giữa cửa hàng lớn và nhỏ.',
        page: 'waste',
      },
      {
        title: 'Tỷ lệ hết hàng',
        value: fmtPct(k.stockout_rate * 100, 2),
        raw: k.stockout_rate * 100,
        fmt: 'pct',
        unit: 'lượt mở bán hết hàng',
        badge: dl.stockout_rate_pp !== undefined ? `${dl.stockout_rate_pp > 0 ? '+' : ''}${dl.stockout_rate_pp} đ%` : 'Cảnh báo',
        badgeClass: k.stockout_rate > 0.30 ? 'badge-danger' : 'badge-warn',
        tip: 'Tỷ lệ dòng có bán hết toàn bộ hàng sẵn có (closing_qty = 0 & units_sold = available_qty). Hết hàng làm cầu lịch sử bị chặn.',
        page: 'waste',
      },
      {
        title: 'WAPE mô hình LightGBM',
        value: k.wape !== null ? fmtPct(k.wape * 100, 2) : 'Chưa đủ dữ liệu',
        raw: k.wape !== null ? k.wape * 100 : null,
        fmt: 'pct',
        unit: k.wape_reduction_pct ? `Giảm ${k.wape_reduction_pct}% vs quy tắc cũ` : 'Tập test 8 tuần',
        badge: 'Đạt ngưỡng >15%',
        badgeClass: 'badge-green',
        tip: 'WAPE = Σ|thực tế − dự báo| / Σ thực tế trên 8 tuần cuối 2025 chưa từng thấy. Ổn định hơn MAPE với SKU bán ít.',
        page: 'forecast',
      },
      {
        title: 'Độ lệch dự báo (Bias)',
        value: k.bias !== null ? `${k.bias > 0 ? '+' : ''}${(k.bias * 100).toFixed(2)}%` : 'Chưa đủ dữ liệu',
        raw: k.bias !== null ? k.bias * 100 : null,
        fmt: 'signed_pct',
        unit: 'Dương = đặt dư, Âm = thiếu',
        badge: k.bias !== null && Math.abs(k.bias) <= 0.05 ? 'Cân bằng tốt' : 'Cần theo dõi',
        badgeClass: k.bias !== null && Math.abs(k.bias) <= 0.05 ? 'badge-green' : 'badge-warn',
        tip: 'Bias = Σ(dự báo − thực tế) / Σ thực tế. Bias dương lớn gây hủy nhiều; bias âm lớn gây hết hàng.',
        page: 'forecast',
      },
    ];

    root.innerHTML = `
      <div class="space-y-5 fade-in">
        <!-- Context strip -->
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[#806F75] bg-white border border-[#E9DFE2] rounded-xl px-4 py-2.5">
          <div class="flex flex-wrap items-center gap-3">
            <span class="font-medium text-[#40363A]"><i data-lucide="calendar" class="w-3.5 h-3.5 inline mr-1"></i>Dữ liệu: ${d.meta.date_start} → ${d.meta.date_end}</span>
            <span>•</span>
            <span>Bản ghi phân tích: <strong class="text-[#40363A]">${fmtNum(d.meta.rows)}</strong></span>
            <span>•</span>
            <span>Cập nhật gần nhất: ${d.meta.updated_at ? d.meta.updated_at.replace('T', ' ') : 'N/A'}</span>
          </div>
          <span class="badge badge-green"><i data-lucide="database" class="w-3 h-3"></i>${d.meta.data_mode}</span>
        </div>

        <!-- 6 KPI Cards with Count-Up Animation -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          ${kpiCards.map(c => `
            <div class="kpi-card" onclick="navigate('${c.page}')">
              <div class="flex items-center justify-between text-xs text-[#806F75] mb-1.5">
                <span class="font-semibold truncate">${c.title}</span>
                ${tipIcon(c.tip)}
              </div>
              <div class="text-2xl font-extrabold text-[#40363A] tracking-tight" ${c.raw !== null ? `data-countup="${c.raw}" data-fmt="${c.fmt}" data-final="${c.value}"` : ''}>${c.value}</div>
              <div class="text-[11px] text-[#806F75] mt-0.5">${c.unit}</div>
              <div class="mt-2.5"><span class="badge ${c.badgeClass}">${c.badge}</span></div>
            </div>
          `).join('')}
        </div>

        <!-- Row 1 Charts: Monthly Trend + Category Waste -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div class="card p-5 lg:col-span-2">
            <div class="flex items-center justify-between mb-3">
              <div>
                <h2 class="font-bold text-sm text-[#40363A]">Xu hướng Tỷ lệ hàng hủy & Tỷ lệ hết hàng theo tháng</h2>
                <p class="text-xs text-[#806F75]">Theo dõi biến động đồng thời giữa dư hàng (hủy) và thiếu hàng (stockout)</p>
              </div>
            </div>
            <div class="h-64"><canvas id="ch-ov-trend"></canvas></div>
          </div>
          <div class="card p-5">
            <div class="mb-3">
              <h2 class="font-bold text-sm text-[#40363A]">Cơ cấu giá trị hủy theo nhóm lớn</h2>
              <p class="text-xs text-[#806F75]">Rau, Thịt, Cá & hải sản, Trái cây, Trứng</p>
            </div>
            <div class="h-64"><canvas id="ch-ov-donut"></canvas></div>
          </div>
        </div>

        <!-- Row 2 Charts: Category Value + Top 10 Stores + Scatter -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div class="card p-5">
            <h2 class="font-bold text-sm text-[#40363A] mb-1">Giá trị hàng hủy theo nhóm hàng</h2>
            <p class="text-xs text-[#806F75] mb-3">Đơn vị: tỷ VNĐ (theo giá vốn)</p>
            <div class="h-60"><canvas id="ch-ov-cat"></canvas></div>
          </div>
          <div class="card p-5">
            <h2 class="font-bold text-sm text-[#40363A] mb-1">Top 10 cửa hàng có tỷ lệ hủy cao nhất</h2>
            <p class="text-xs text-[#806F75] mb-3">Nhấn vào bảng Phân tích cửa hàng để xem chi tiết</p>
            <div class="h-60"><canvas id="ch-ov-top10"></canvas></div>
          </div>
          <div class="card p-5">
            <h2 class="font-bold text-sm text-[#40363A] mb-1">Tương quan Hủy vs Hết hàng (50 CH)</h2>
            <p class="text-xs text-[#806F75] mb-3">Mỗi điểm là một cửa hàng thí điểm</p>
            <div class="h-60"><canvas id="ch-ov-scatter"></canvas></div>
          </div>
        </div>

        <!-- Priority Alerts -->
        <div class="card p-5">
          <div class="flex items-center justify-between mb-4">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-[#D96C7E]"></span>
              <h2 class="font-bold text-sm text-[#40363A]">Priority Alerts – Cảnh báo cần chú ý</h2>
            </div>
            <button onclick="navigate('stores')" class="text-xs font-semibold text-[#9D8189] hover:underline">Xem toàn bộ Top 10 ưu tiên →</button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            ${d.alerts.map(a => `
              <div class="p-3.5 rounded-xl border ${a.severity === 'high' ? 'border-[#D96C7E]/40 bg-[#FBE9E7]/25' : 'border-[#E39A7E]/40 bg-[#FDF3E2]/30'} flex flex-col justify-between gap-2">
                <div>
                  <div class="flex items-center justify-between gap-2 mb-1">
                    <span class="badge ${a.severity === 'high' ? 'badge-danger' : 'badge-warn'}">${a.severity === 'high' ? 'Ưu tiên cao' : 'Cần chú ý'}</span>
                    <span class="text-[11px] text-[#806F75]">${a.detected_at}</span>
                  </div>
                  <div class="font-semibold text-sm text-[#40363A]">${a.store_id} • ${a.category}</div>
                  <div class="text-xs font-semibold text-[#40363A] mt-0.5">${a.metric}</div>
                  <p class="text-xs text-[#806F75] mt-1 leading-relaxed">${a.reason}</p>
                </div>
                <div class="pt-1">
                  <button onclick="navigate('${a.target_page}')" class="text-xs font-semibold text-[#9D8189] hover:text-[#40363A] inline-flex items-center gap-1">
                    Xem chi tiết <i data-lucide="arrow-right" class="w-3 h-3"></i>
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    lucide.createIcons();
    animateKpiNumbers();

    // Render charts with Soft Pastel 5-color palette
    makeChart('ch-ov-trend', {
      type: 'line',
      data: {
        labels: d.monthly_trend.map(x => x.month),
        datasets: [
          { label: 'Tỷ lệ hủy (%)', data: d.monthly_trend.map(x => x.waste_rate), borderColor: '#F4ACB7', backgroundColor: 'rgba(244,172,183,0.22)', fill: true, tension: 0.35, borderWidth: 2.5 },
          { label: 'Tỷ lệ hết hàng (%)', data: d.monthly_trend.map(x => x.stockout_rate), borderColor: '#9D8189', backgroundColor: 'rgba(157,129,137,0.08)', fill: false, tension: 0.35, borderWidth: 2.2, borderDash: [5, 3] },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top' } }, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
    });

    makeChart('ch-ov-donut', {
      type: 'doughnut',
      data: {
        labels: d.by_cat_group.map(x => x.cat_group),
        datasets: [{ data: d.by_cat_group.map(x => +(x.waste_value / 1e9).toFixed(2)), backgroundColor: ['#9D8189', '#F4ACB7', '#FFCAD4', '#FFE5D9', '#D8E2DC'], borderColor: '#FFFFFF', borderWidth: 2 }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } } },
    });

    makeChart('ch-ov-cat', {
      type: 'bar',
      data: {
        labels: d.by_category.map(x => x.category),
        datasets: [{ label: 'Giá trị hủy (tỷ ₫)', data: d.by_category.map(x => +(x.waste_value / 1e9).toFixed(2)), backgroundColor: '#F4ACB7', hoverBackgroundColor: '#9D8189', borderRadius: 8 }],
      },
      options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
    });

    makeChart('ch-ov-top10', {
      type: 'bar',
      data: {
        labels: d.top10_stores.map(x => x.store_id),
        datasets: [{ label: 'Tỷ lệ hủy (%)', data: d.top10_stores.map(x => x.waste_rate), backgroundColor: '#9D8189', hoverBackgroundColor: '#F4ACB7', borderRadius: 8 }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
    });

    makeChart('ch-ov-scatter', {
      type: 'scatter',
      data: {
        datasets: [{
          label: 'Cửa hàng (Hủy % vs Hết hàng %)',
          data: d.store_scatter.map(x => ({ x: x.waste_rate, y: x.stockout_rate, store: x.store_id, district: x.district })),
          backgroundColor: 'rgba(157, 129, 137, 0.78)',
          borderColor: '#F4ACB7',
          pointRadius: 5.5,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: ctx => `${ctx.raw.store} (${ctx.raw.district}): Hủy ${ctx.raw.x}%, Hết hàng ${ctx.raw.y}%` } },
        },
        scales: {
          x: { title: { display: true, text: 'Tỷ lệ hủy (%)' } },
          y: { title: { display: true, text: 'Tỷ lệ hết hàng (%)' } },
        },
      },
    });
  } catch (e) {
    root.innerHTML = renderError(e);
    lucide.createIcons();
  }
}

// ============================================================================
// MODULE 2: WASTE & STOCKOUT ANALYTICS
// ============================================================================
const WASTE_STATE = { tab: 'waste', page: 1, search: '', sort_by: 'waste_value', sort_dir: 'desc' };

async function renderWaste() {
  const root = document.getElementById('app-content');
  root.innerHTML = renderSkeleton();
  try {
    const [w, s] = await Promise.all([
      apiGet('/api/waste', { page: WASTE_STATE.page, search: WASTE_STATE.search, sort_by: WASTE_STATE.sort_by, sort_dir: WASTE_STATE.sort_dir }),
      apiGet('/api/stockout'),
    ]);
    if (w.empty) { root.innerHTML = renderEmpty(); lucide.createIcons(); return; }

    root.innerHTML = `
      <div class="space-y-5 fade-in">
        <!-- Sub-tabs & Export -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2 bg-white p-1.5 rounded-xl border border-[#E9DFE2]">
            <button class="tab-btn ${WASTE_STATE.tab === 'waste' ? 'active' : ''}" onclick="WASTE_STATE.tab='waste'; renderWaste()">Tab 1: Phân tích Hàng hủy</button>
            <button class="tab-btn ${WASTE_STATE.tab === 'stockout' ? 'active' : ''}" onclick="WASTE_STATE.tab='stockout'; renderWaste()">Tab 2: Hết hàng & Ma trận 4 góc phần tư</button>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="exportReport('waste','xlsx')" class="px-3 py-2 rounded-xl bg-white border border-[#DFD3D7] hover:border-[#9D8189] text-xs font-semibold text-[#40363A] inline-flex items-center gap-1.5">
              <i data-lucide="download" class="w-3.5 h-3.5"></i> Xuất Excel Hàng hủy
            </button>
            <button onclick="exportReport('stockout','xlsx')" class="px-3 py-2 rounded-xl bg-white border border-[#DFD3D7] hover:border-[#9D8189] text-xs font-semibold text-[#40363A] inline-flex items-center gap-1.5">
              <i data-lucide="download" class="w-3.5 h-3.5"></i> Xuất Excel Hết hàng
            </button>
          </div>
        </div>

        ${WASTE_STATE.tab === 'waste' ? `
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="card p-4"><div class="text-xs text-[#806F75]">Tổng lượng hủy</div><div class="text-xl font-bold text-[#40363A] mt-1">${fmtNum(w.summary.waste_qty)} đv</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Giá trị hủy (giá vốn)</div><div class="text-xl font-bold text-[#D96C7E] mt-1">${fmtVnd(w.summary.waste_value)}</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Tỷ lệ hủy theo lượng</div><div class="text-xl font-bold text-[#40363A] mt-1">${fmtPct(w.summary.waste_rate_qty, 2)}</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Tỷ lệ hủy theo giá vốn</div><div class="text-xl font-bold text-[#40363A] mt-1">${fmtPct(w.summary.waste_rate_val, 2)}</div></div>
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-1">Hàng hủy & Hết hàng theo thứ trong tuần</h3>
              <p class="text-xs text-[#806F75] mb-3">Thứ 2 hủy cao do dư quán tính sau cuối tuần; Thứ 7–CN hết hàng tăng vọt</p>
              <div class="h-60"><canvas id="ch-w-dow"></canvas></div>
            </div>
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-1">So sánh Mùa mưa vs Mùa khô</h3>
              <p class="text-xs text-[#806F75] mb-3">Mùa mưa TP.HCM (Tháng 5–11) vs Mùa khô (Tháng 12–4)</p>
              <div class="h-60"><canvas id="ch-w-season"></canvas></div>
            </div>
          </div>
        ` : `
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="card p-4"><div class="text-xs text-[#806F75]">Số dòng hết hàng</div><div class="text-xl font-bold text-[#E39A7E] mt-1">${fmtNum(s.summary.stockout_rows)}</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Tỷ lệ hết hàng</div><div class="text-xl font-bold text-[#D96C7E] mt-1">${fmtPct(s.summary.stockout_rate, 2)}</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Cửa hàng nguy cơ cao (≥40%)</div><div class="text-xl font-bold text-[#40363A] mt-1">${s.summary.high_risk_stores} / 50 CH</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Trung vị Hủy / Hết hàng</div><div class="text-xl font-bold text-[#40363A] mt-1">${s.summary.median_waste_rate}% / ${s.summary.median_stockout_rate}%</div></div>
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-1">Ma trận phân loại 4 góc phần tư: Hủy vs Hết hàng</h3>
              <p class="text-xs text-[#806F75] mb-3">Đỏ = Cùng hủy cao & hết hàng cao (đặt lệch nhịp nghiêm trọng)</p>
              <div class="h-64"><canvas id="ch-so-quad"></canvas></div>
            </div>
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-1">Tỷ lệ hết hàng theo nhóm hàng</h3>
              <p class="text-xs text-[#806F75] mb-3">Nhóm hàng thường xuyên hết hàng cần hiệu chỉnh cầu bị chặn</p>
              <div class="h-64"><canvas id="ch-so-cat"></canvas></div>
            </div>
          </div>
        `}

        <!-- Detailed Store x SKU x Day Table -->
        <div class="card p-5">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 class="font-bold text-sm text-[#40363A]">Bảng dữ liệu chi tiết cấp Cửa hàng × Mặt hàng × Ngày</h3>
              <p class="text-xs text-[#806F75]">Tổng ${fmtNum(w.table.total)} dòng thỏa bộ lọc. Nhấn mã cửa hàng để xem drill-down.</p>
            </div>
            <div class="flex items-center gap-2">
              <input id="waste-search" value="${WASTE_STATE.search}" placeholder="Tìm CH, SKU, tên hàng, quận..." class="flt-select w-56" onkeydown="if(event.key==='Enter'){WASTE_STATE.search=this.value; WASTE_STATE.page=1; renderWaste();}" />
              <select class="flt-select" onchange="WASTE_STATE.sort_by=this.value; WASTE_STATE.page=1; renderWaste()">
                <option value="waste_value" ${WASTE_STATE.sort_by==='waste_value'?'selected':''}>Sắp theo Giá trị hủy</option>
                <option value="waste_qty" ${WASTE_STATE.sort_by==='waste_qty'?'selected':''}>Sắp theo Lượng hủy</option>
                <option value="date" ${WASTE_STATE.sort_by==='date'?'selected':''}>Sắp theo Ngày</option>
                <option value="received_qty" ${WASTE_STATE.sort_by==='received_qty'?'selected':''}>Sắp theo Lượng nhập</option>
              </select>
              <button onclick="WASTE_STATE.search=document.getElementById('waste-search').value; WASTE_STATE.page=1; renderWaste()" class="px-3 py-1.5 rounded-lg bg-[#9D8189] text-white text-xs font-medium">Tìm</button>
            </div>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full data-table text-left">
              <thead>
                <tr>
                  <th>Ngày</th><th>Cửa hàng</th><th>Quận</th><th>SKU</th><th>Mặt hàng</th><th>Nhóm</th>
                  <th class="text-right">Nhập</th><th class="text-right">Bán</th><th class="text-right">Hủy</th>
                  <th class="text-right">Giá trị hủy</th><th class="text-right">Tỷ lệ hủy</th><th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${w.table.rows.map(r => `
                  <tr>
                    <td class="whitespace-nowrap">${r.date}</td>
                    <td><button class="font-semibold text-[#9D8189] hover:underline" onclick="openStoreModal('${r.store_id}')">${r.store_id}</button></td>
                    <td class="text-xs text-[#806F75]">${r.district}</td>
                    <td class="font-mono text-xs">${r.sku_id}</td>
                    <td class="font-medium">${r.sku_name}</td>
                    <td class="text-xs">${r.category}</td>
                    <td class="text-right">${r.received_qty}</td>
                    <td class="text-right">${r.units_sold}</td>
                    <td class="text-right font-semibold ${r.waste_qty>0?'text-[#D96C7E]':''}">${r.waste_qty}</td>
                    <td class="text-right">${fmtNum(r.waste_value)} ₫</td>
                    <td class="text-right font-semibold">${r.waste_rate}%</td>
                    <td><span class="badge ${r.status==='Nguy cơ hủy cao'?'badge-danger':r.status==='Hết hàng'?'badge-warn':r.status==='Cần chú ý'?'badge-warn':'badge-green'}">${r.status}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="flex items-center justify-between mt-4 text-xs text-[#806F75]">
            <span>Trang ${w.table.page} / ${fmtNum(w.table.total_pages)}</span>
            <div class="flex items-center gap-2">
              <button ${w.table.page<=1?'disabled':''} onclick="WASTE_STATE.page--; renderWaste()" class="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40 hover:bg-gray-50">← Trước</button>
              <button ${w.table.page>=w.table.total_pages?'disabled':''} onclick="WASTE_STATE.page++; renderWaste()" class="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40 hover:bg-gray-50">Sau →</button>
            </div>
          </div>
        </div>
      </div>
    `;
    lucide.createIcons();

    if (WASTE_STATE.tab === 'waste') {
      makeChart('ch-w-dow', {
        type: 'bar',
        data: {
          labels: w.by_dow.map(x => x.dow_name),
          datasets: [
            { label: 'Tỷ lệ hủy (%)', data: w.by_dow.map(x => x.waste_rate), backgroundColor: '#D96C7E', borderRadius: 6 },
            { label: 'Tỷ lệ hết hàng (%)', data: w.by_dow.map(x => x.stockout_rate), backgroundColor: '#E39A7E', borderRadius: 6 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
      });
      makeChart('ch-w-season', {
        type: 'bar',
        data: {
          labels: w.by_season.map(x => x.season),
          datasets: [
            { label: 'Tỷ lệ hủy (%)', data: w.by_season.map(x => x.waste_rate), backgroundColor: '#9D8189', borderRadius: 8 },
            { label: 'Tỷ lệ hết hàng (%)', data: w.by_season.map(x => x.stockout_rate), backgroundColor: '#E39A7E', borderRadius: 8 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
      });
    } else {
      const qColors = { 'Hủy cao & Hết hàng cao': '#D96C7E', 'Hủy cao – Hết hàng thấp': '#E39A7E', 'Hủy thấp – Hết hàng cao': '#4A7C9B', 'Cả hai đều thấp (Tốt)': '#9D8189' };
      const groups = {};
      s.quadrant_stores.forEach(x => { (groups[x.quadrant] = groups[x.quadrant] || []).push({ x: x.waste_rate, y: x.stockout_rate, store: x.store_id }); });
      makeChart('ch-so-quad', {
        type: 'scatter',
        data: {
          datasets: Object.entries(groups).map(([k, pts]) => ({ label: k, data: pts, backgroundColor: qColors[k] || '#806F75', pointRadius: 6 })),
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { tooltip: { callbacks: { label: c => `${c.raw.store}: Hủy ${c.raw.x}%, Hết hàng ${c.raw.y}%` } } },
          scales: { x: { title: { display: true, text: 'Tỷ lệ hủy (%)' } }, y: { title: { display: true, text: 'Tỷ lệ hết hàng (%)' } } },
        },
      });
      makeChart('ch-so-cat', {
        type: 'bar',
        data: {
          labels: s.by_category.map(x => x.category),
          datasets: [{ label: 'Tỷ lệ hết hàng (%)', data: s.by_category.map(x => x.stockout_rate), backgroundColor: '#E39A7E', borderRadius: 6 }],
        },
        options: { indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
      });
    }
  } catch (e) { root.innerHTML = renderError(e); lucide.createIcons(); }
}

// ============================================================================
// MODULE 3: ROOT CAUSE ANALYSIS
// ============================================================================
const RC_STATE = { tab: 'weather' };

async function renderRootCause() {
  const root = document.getElementById('app-content');
  root.innerHTML = renderSkeleton();
  try {
    const d = await apiGet('/api/root-cause');
    const q2 = d.q2_weather, q4 = d.q4_delivery, q5 = d.q5_promo, age = d.store_age, claims = d.q3_claims || [];

    root.innerHTML = `
      <div class="space-y-5 fade-in">
        <!-- Tabs -->
        <div class="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-xl border border-[#E9DFE2]">
          ${[
            ['weather', '1. Thời tiết (Q2)'],
            ['delivery', '2. Giao hàng & DC (Q4)'],
            ['promo', '3. Khuyến mãi & Ăn mòn (Q5)'],
            ['age', '4. Tuổi cửa hàng & Thứ trong tuần'],
            ['claims', '5. Kiểm chứng 7 nhận định (Q3)'],
          ].map(([k, lbl]) => `<button class="tab-btn ${RC_STATE.tab===k?'active':''}" onclick="RC_STATE.tab='${k}'; renderRootCause()">${lbl}</button>`).join('')}
        </div>

        ${RC_STATE.tab === 'weather' ? `
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div class="card p-4">
              <div class="text-xs text-[#806F75]">Tỷ lệ hủy ngày mưa lớn (≥15mm)</div>
              <div class="text-2xl font-bold text-[#D96C7E] mt-1">${fmtPct(q2.heavy_rain.True.waste_rate * 100, 2)}</div>
              <div class="text-xs text-[#806F75] mt-1">so với ngày khô: <strong>${fmtPct(q2.heavy_rain.False.waste_rate * 100, 2)}</strong> (Welch p=${q2.tests.heavy_rain_welch_p.toExponential(1)})</div>
            </div>
            <div class="card p-4">
              <div class="text-xs text-[#806F75]">Mức giảm sức bán ngày mưa lớn</div>
              <div class="text-2xl font-bold text-[#40363A] mt-1">-${(q2.decomposition.demand_drop_pct_heavy_rain*100).toFixed(1)}%</div>
              <div class="text-xs text-[#806F75] mt-1">nhưng lượng nhập chỉ giảm <strong>-${(q2.decomposition.order_adjust_pct_heavy_rain*100).toFixed(1)}%</strong></div>
            </div>
            <div class="card p-4">
              <div class="text-xs text-[#806F75]">Hàm ý quản trị (Phân biệt tương quan)</div>
              <div class="text-xs text-[#40363A] mt-1 leading-relaxed">Hủy tăng trong ngày mưa chủ yếu do <strong>quy tắc đặt hàng không điều chỉnh theo dự báo mưa</strong>, không chỉ do hư hỏng bất khả kháng.</div>
            </div>
          </div>
          <div class="card p-5">
            <h3 class="font-bold text-sm mb-3">Tỷ lệ hủy ngày mưa lớn vs ngày khô theo từng nhóm hàng</h3>
            <div class="h-72"><canvas id="ch-rc-weather"></canvas></div>
          </div>
        ` : ''}

        ${RC_STATE.tab === 'delivery' ? `
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            ${q4.dc_summary.map(dc => {
              const dw = q4.dc_waste.find(x => x.dc_id === dc.dc_id) || {};
              return `<div class="card p-5">
                <div class="flex items-center justify-between mb-2">
                  <h3 class="font-bold text-base text-[#40363A]">${dc.dc_id}</h3>
                  <span class="badge ${dc.late_90_rate > 0.15 ? 'badge-danger' : 'badge-green'}">${fmtNum(dc.trips)} chuyến hợp lệ</span>
                </div>
                <div class="grid grid-cols-3 gap-3 text-center mt-3">
                  <div class="p-2.5 rounded-xl bg-[#FAF8F7]"><div class="text-[11px] text-[#806F75]">Trễ TB</div><div class="font-bold text-lg">${dc.avg_late_min.toFixed(1)}p</div></div>
                  <div class="p-2.5 rounded-xl bg-[#FAF8F7]"><div class="text-[11px] text-[#806F75]">Trễ >90 phút</div><div class="font-bold text-lg text-[#D96C7E]">${(dc.late_90_rate*100).toFixed(1)}%</div></div>
                  <div class="p-2.5 rounded-xl bg-[#FAF8F7]"><div class="text-[11px] text-[#806F75]">Tỷ lệ hủy CH</div><div class="font-bold text-lg">${((dw.waste_rate||0)*100).toFixed(2)}%</div></div>
                </div>
              </div>`;
            }).join('')}
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-1">Tỷ lệ hủy theo mức độ giao hàng trễ</h3>
              <p class="text-xs text-[#806F75] mb-3">Tương quan nội bộ trong cùng cửa hàng r = ${q4.tests.within_store_late_waste_r} (p=${q4.tests.within_store_late_waste_p.toExponential(1)})</p>
              <div class="h-64"><canvas id="ch-rc-delay"></canvas></div>
            </div>
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-1">Diễn biến phút trễ trung bình DC_A vs DC_B theo quý</h3>
              <p class="text-xs text-[#806F75] mb-3">Kiểm tra sự thay đổi chất lượng giao hàng theo thời gian</p>
              <div class="h-64"><canvas id="ch-rc-dcq"></canvas></div>
            </div>
          </div>
        ` : ''}

        ${RC_STATE.tab === 'promo' ? `
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="card p-4"><div class="text-xs text-[#806F75]">Tăng thêm ở SKU khuyến mãi</div><div class="text-xl font-bold text-[#9D8189] mt-1">+${fmtVnd(q5.promo_gain_rev)}</div><div class="text-xs text-[#806F75]">+${fmtNum(Math.round(q5.promo_gain_units))} đv</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Ăn mòn ở SKU cùng nhóm</div><div class="text-xl font-bold text-[#D96C7E] mt-1">-${fmtVnd(q5.sibling_loss_rev)}</div><div class="text-xs text-[#806F75]">-${fmtNum(Math.round(q5.sibling_loss_units))} đv</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Tỷ lệ ăn mòn (theo lượng / DT)</div><div class="text-xl font-bold text-[#E39A7E] mt-1">${(q5.cannibalization_rate_units*100).toFixed(1)}% / ${(q5.cannibalization_rate_rev*100).toFixed(1)}%</div></div>
            <div class="card p-4"><div class="text-xs text-[#806F75]">Hiệu quả ròng toàn nhóm</div><div class="text-xl font-bold text-[#40363A] mt-1">${q5.net_gain_rev>=0?'+':''}${fmtVnd(q5.net_gain_rev)}</div></div>
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-3">Tăng trưởng lượng bán (%) theo cơ chế khuyến mãi</h3>
              <div class="h-64"><canvas id="ch-rc-mech"></canvas></div>
            </div>
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-3">Tăng trưởng lượng bán (%) & Tỷ lệ hủy (%) theo mức giảm giá</h3>
              <div class="h-64"><canvas id="ch-rc-disc"></canvas></div>
            </div>
          </div>
        ` : ''}

        ${RC_STATE.tab === 'age' ? `
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-1">Tỷ lệ hủy cửa hàng mới (mở 2025) theo số tháng hoạt động</h3>
              <p class="text-xs text-[#806F75] mb-3">Chứng minh hàng hủy ở cửa hàng mới không tự hết nhanh nếu cấp hàng như cửa hàng cũ</p>
              <div class="h-64"><canvas id="ch-rc-age"></canvas></div>
            </div>
            <div class="card p-5">
              <h3 class="font-bold text-sm mb-1">Lượng nhập TB vs Lượng bán TB theo thứ trong tuần (Q6)</h3>
              <p class="text-xs text-[#806F75] mb-3">Tương quan lượng nhập với MA7 là r = ${d.q6_ordering.corr_received_vs_ma7} (thiếu điều chỉnh theo thứ)</p>
              <div class="h-64"><canvas id="ch-rc-q6"></canvas></div>
            </div>
          </div>
        ` : ''}

        ${RC_STATE.tab === 'claims' ? `
          <div class="card p-5">
            <h3 class="font-bold text-sm text-[#40363A] mb-1">Key Findings – Kiểm chứng 7 nhận định nội bộ (Q3)</h3>
            <p class="text-xs text-[#806F75] mb-4">Mọi kết luận đều tách bạch giữa bằng chứng thống kê, tương quan và giới hạn dữ liệu.</p>
            <div class="space-y-3">
              ${claims.map(c => `
                <div class="p-4 rounded-xl border border-[#E9DFE2] bg-[#FCF9F8]">
                  <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div class="font-bold text-sm text-[#40363A]">${c.id}. ${c.speaker}</div>
                    <div class="flex items-center gap-2">
                      <span class="badge ${c.verdict_code==='supported'?'badge-green':c.verdict_code==='partial'?'badge-warn':'badge-danger'}">${c.verdict}</span>
                      <span class="badge badge-gray">Độ chắc chắn: ${c.confidence}</span>
                    </div>
                  </div>
                  <p class="text-xs italic text-[#40363A] mb-2">“${c.statement}”</p>
                  <p class="text-xs text-[#40363A] leading-relaxed"><strong>Bằng chứng định lượng:</strong> ${c.evidence}</p>
                  <p class="text-[11px] text-[#806F75] mt-1.5"><strong>Giới hạn:</strong> ${c.limitation}</p>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
    lucide.createIcons();

    if (RC_STATE.tab === 'weather') {
      const cats = [...new Set(q2.by_category.map(x => x.category))];
      makeChart('ch-rc-weather', {
        type: 'bar',
        data: {
          labels: cats,
          datasets: [
            { label: 'Ngày khô (<15mm)', data: cats.map(c => +((q2.by_category.find(x => x.category===c && !x.heavy_rain)?.waste_rate||0)*100).toFixed(2)), backgroundColor: '#9D8189', borderRadius: 6 },
            { label: 'Ngày mưa lớn (≥15mm)', data: cats.map(c => +((q2.by_category.find(x => x.category===c && x.heavy_rain)?.waste_rate||0)*100).toFixed(2)), backgroundColor: '#D96C7E', borderRadius: 6 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
      });
    } else if (RC_STATE.tab === 'delivery') {
      makeChart('ch-rc-delay', {
        type: 'bar',
        data: {
          labels: q4.by_delay_bucket.map(x => x.delay_bucket),
          datasets: [{ label: 'Tỷ lệ hủy (%)', data: q4.by_delay_bucket.map(x => +(x.waste_rate*100).toFixed(2)), backgroundColor: ['#9D8189','#F4ACB7','#E39A7E','#E0824A','#D96C7E'], borderRadius: 6 }],
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
      });
      const qtrs = [...new Set(q4.dc_quarterly.map(x => x.quarter))].sort();
      makeChart('ch-rc-dcq', {
        type: 'line',
        data: {
          labels: qtrs,
          datasets: [
            { label: 'DC_A (phút trễ TB)', data: qtrs.map(q => +(q4.dc_quarterly.find(x => x.quarter===q && x.dc_id==='DC_A')?.avg_late_min||0).toFixed(1)), borderColor: '#9D8189', tension: 0.3, borderWidth: 2 },
            { label: 'DC_B (phút trễ TB)', data: qtrs.map(q => +(q4.dc_quarterly.find(x => x.quarter===q && x.dc_id==='DC_B')?.avg_late_min||0).toFixed(1)), borderColor: '#D96C7E', tension: 0.3, borderWidth: 2 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false },
      });
    } else if (RC_STATE.tab === 'promo') {
      makeChart('ch-rc-mech', {
        type: 'bar',
        data: {
          labels: q5.by_mechanic.map(x => x.mechanic),
          datasets: [{ label: 'Tăng sản lượng SKU KM (%)', data: q5.by_mechanic.map(x => +(x.unit_lift_pct*100).toFixed(1)), backgroundColor: '#9D8189', borderRadius: 6 }],
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } },
      });
      makeChart('ch-rc-disc', {
        type: 'bar',
        data: {
          labels: q5.by_discount.map(x => `Giảm ${x.discount_pct}%`),
          datasets: [
            { label: 'Tăng sản lượng (%)', data: q5.by_discount.map(x => +(x.unit_lift_pct*100).toFixed(1)), backgroundColor: '#9D8189', borderRadius: 6 },
            { label: 'Tỷ lệ hủy (%)', data: q5.by_discount.map(x => +(x.waste_rate*100).toFixed(1)), backgroundColor: '#D96C7E', borderRadius: 6 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false },
      });
    } else if (RC_STATE.tab === 'age') {
      makeChart('ch-rc-age', {
        type: 'line',
        data: {
          labels: age.new_store_trajectory.map(x => `Tháng ${x.months_open + 1}`),
          datasets: [{ label: 'Tỷ lệ hủy CH mới (%)', data: age.new_store_trajectory.map(x => +(x.waste_rate*100).toFixed(2)), borderColor: '#D96C7E', backgroundColor: 'rgba(217,108,95,0.12)', fill: true, tension: 0.3 }],
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
      });
      makeChart('ch-rc-q6', {
        type: 'bar',
        data: {
          labels: d.q6_ordering.by_dow.map(x => x.dow_name),
          datasets: [
            { label: 'Nhập TB (đv)', data: d.q6_ordering.by_dow.map(x => +x.avg_received.toFixed(2)), backgroundColor: '#40363A', borderRadius: 6 },
            { label: 'Bán TB (đv)', data: d.q6_ordering.by_dow.map(x => +x.avg_sold.toFixed(2)), backgroundColor: '#F4ACB7', borderRadius: 6 },
          ],
        },
        options: { responsive: true, maintainAspectRatio: false },
      });
    }
  } catch (e) { root.innerHTML = renderError(e); lucide.createIcons(); }
}

// ============================================================================
// MODULE 4: FORECAST & ORDER PLANNING
// ============================================================================
const FC_STATE = { store_id: 'BHX001', sku_id: 'F001', page: 1, search: '' };

async function renderForecast() {
  const root = document.getElementById('app-content');
  root.innerHTML = renderSkeleton();
  try {
    const [fc, recs, mm] = await Promise.all([
      apiGet('/api/forecasts', { store_id: FC_STATE.store_id, sku_id: FC_STATE.sku_id }),
      apiGet('/api/order-recommendations', { page: FC_STATE.page, search: FC_STATE.search }),
      apiGet('/api/model-metrics'),
    ]);
    const sim = mm.simulation_8w;

    root.innerHTML = `
      <div class="space-y-5 fade-in">
        <!-- Top Policy & Savings Banner -->
        <div class="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div class="card p-4 border-l-4 border-l-[#9D8189]">
            <div class="text-xs text-[#806F75]">WAPE LightGBM (8 tuần test)</div>
            <div class="text-2xl font-bold text-[#40363A] mt-1">${(mm.model_comparison.find(m=>m.model_code==='lgbm_raw').wape*100).toFixed(2)}%</div>
            <div class="text-xs text-[#9D8189] font-semibold mt-0.5">Giảm ${(mm.model_comparison.find(m=>m.model_code==='lgbm_raw').wape_reduction_vs_current*100).toFixed(1)}% vs quy tắc hiện tại</div>
          </div>
          <div class="card p-4 border-l-4 border-l-[#40363A]">
            <div class="text-xs text-[#806F75]">Ước tính giảm hủy / năm (50 CH)</div>
            <div class="text-2xl font-bold text-[#40363A] mt-1">${fmtVnd(sim.estimated_annual_savings_50_stores)}</div>
            <div class="text-xs text-[#806F75] mt-0.5">Giảm ${(sim.waste_value_saved_pct*100).toFixed(1)}% giá trị hủy trên tập test</div>
          </div>
          <div class="card p-4 border-l-4 border-l-[#E39A7E]">
            <div class="text-xs text-[#806F75]">Độ nhạy (+20% sai số dự báo)</div>
            <div class="text-2xl font-bold text-[#40363A] mt-1">${fmtVnd(sim.estimated_annual_savings_sens20)}</div>
            <div class="text-xs text-[#806F75] mt-0.5">Kết luận tiết kiệm vẫn vững chắc</div>
          </div>
          <div class="card p-4 bg-[#FDF3E2]/40 border-[#E39A7E]/40">
            <div class="text-xs font-bold text-[#9A6310] flex items-center gap-1"><i data-lucide="alert-triangle" class="w-3.5 h-3.5"></i> Lưu ý chính sách đặt hàng</div>
            <p class="text-[11px] text-[#40363A] mt-1 leading-relaxed">Dự báo tốt hơn <strong>không tự động giảm hủy</strong> nếu không đổi quy tắc đặt hàng. Hệ thống hỗ trợ quyết định, không tự gửi đơn khi chưa phê duyệt.</p>
          </div>
        </div>

        <!-- SKU x Store x Day Forecast Chart -->
        <div class="card p-5">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 class="font-bold text-sm text-[#40363A]">Dự báo nhu cầu cấp Cửa hàng × Mặt hàng × Ngày (Backtest 8 tuần cuối 2025)</h2>
              <p class="text-xs text-[#806F75]">${fc.store_id} • ${fc.sku_name} (${fc.sku_id}) | WAPE LightGBM: <strong>${fc.sku_wape_lgbm}%</strong> vs Quy tắc cũ: ${fc.sku_wape_current}%</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select class="flt-select" onchange="FC_STATE.store_id=this.value; renderForecast()">
                ${STATE.meta.stores.map(s => `<option value="${s.store_id}" ${s.store_id===FC_STATE.store_id?'selected':''}>${s.store_id} – ${s.district}</option>`).join('')}
              </select>
              <select class="flt-select" onchange="FC_STATE.sku_id=this.value; renderForecast()">
                ${STATE.meta.skus.map(s => `<option value="${s.sku_id}" ${s.sku_id===FC_STATE.sku_id?'selected':''}>${s.sku_id} – ${s.sku_name} (${s.category})</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="h-72"><canvas id="ch-fc-series"></canvas></div>
        </div>

        <!-- Order Recommendations Table -->
        <div class="card p-5">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div>
              <h2 class="font-bold text-sm text-[#40363A]">Đề xuất lượng đặt hàng ngày ${recs.target_date}</h2>
              <p class="text-xs text-[#806F75]">Công thức Hạng mục D: <code>${recs.policy.formula}</code> | Hàng đang về: chưa có trong dữ liệu nguồn.</p>
            </div>
            <div class="flex items-center gap-2">
              <input id="ord-search" value="${FC_STATE.search}" placeholder="Tìm CH, SKU, tên hàng..." class="flt-select w-48" onkeydown="if(event.key==='Enter'){FC_STATE.search=this.value; FC_STATE.page=1; renderForecast();}" />
              <button onclick="FC_STATE.search=document.getElementById('ord-search').value; FC_STATE.page=1; renderForecast()" class="px-3 py-1.5 rounded-lg bg-[#9D8189] text-white text-xs font-medium">Lọc</button>
              <button onclick="exportReport('orders','xlsx')" class="px-3 py-1.5 rounded-lg border border-[#DFD3D7] text-xs font-semibold text-[#40363A] hover:border-[#9D8189]">Xuất Excel</button>
            </div>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full data-table text-left">
              <thead>
                <tr>
                  <th>Cửa hàng</th><th>SKU</th><th>Mặt hàng</th><th class="text-right">Dự báo (KTC 80%)</th>
                  <th class="text-right">Tồn khả dụng</th><th class="text-right">Đề xuất đặt</th><th class="text-right">Số duyệt</th>
                  <th>Rủi ro hủy</th><th>Rủi ro hết</th><th>Trạng thái</th><th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${recs.rows.map(r => `
                  <tr>
                    <td class="font-semibold text-[#40363A]">${r.store_id}</td>
                    <td class="font-mono text-xs">${r.sku_id}</td>
                    <td><div class="font-medium">${r.sku_name}</div><div class="text-[11px] text-[#806F75]">${r.category} • HSD ${r.shelf_life_days}d</div></td>
                    <td class="text-right"><strong>${r.forecast_qty}</strong> <span class="text-[11px] text-[#806F75]">(${r.pred_lower}–${r.pred_upper})</span></td>
                    <td class="text-right">${r.opening_qty}</td>
                    <td class="text-right font-bold text-[#9D8189]">${r.recommended_order_qty}</td>
                    <td class="text-right font-bold">${r.adjusted_qty}</td>
                    <td><span class="badge ${r.waste_risk==='Cao'?'badge-danger':r.waste_risk==='Trung bình'?'badge-warn':'badge-green'}">${r.waste_risk}</span></td>
                    <td><span class="badge ${r.stockout_risk==='Cao'?'badge-danger':r.stockout_risk==='Trung bình'?'badge-warn':'badge-green'}">${r.stockout_risk}</span></td>
                    <td><span class="badge ${r.status==='Đã duyệt'?'badge-green':r.status==='Đã gửi phê duyệt'?'badge-warn':'badge-gray'}">${r.status}</span></td>
                    <td>
                      <button onclick='openOrderModal(${JSON.stringify(r)})' class="px-2.5 py-1 rounded-lg bg-[#FFE5D9] hover:bg-[#9D8189] hover:text-white text-[#40363A] text-xs font-semibold transition">Điều chỉnh</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="flex items-center justify-between mt-3 text-xs text-[#806F75]">
            <span>Trang ${recs.page} / ${recs.total_pages} (${fmtNum(recs.total)} dòng)</span>
            <div class="flex gap-2">
              <button ${recs.page<=1?'disabled':''} onclick="FC_STATE.page--; renderForecast()" class="px-3 py-1 rounded-lg border disabled:opacity-40">← Trước</button>
              <button ${recs.page>=recs.total_pages?'disabled':''} onclick="FC_STATE.page++; renderForecast()" class="px-3 py-1 rounded-lg border disabled:opacity-40">Sau →</button>
            </div>
          </div>
        </div>

        <!-- Model Comparison & Category WAPE -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="card p-5">
            <h3 class="font-bold text-sm mb-3">So sánh các mô hình dự báo (8 tuần test chưa từng thấy)</h3>
            <table class="w-full data-table text-left">
              <thead><tr><th>Mô hình</th><th class="text-right">WAPE</th><th class="text-right">Bias</th><th class="text-right">Giảm WAPE</th></tr></thead>
              <tbody>
                ${mm.model_comparison.map(m => `
                  <tr class="${m.model_code==='lgbm_raw'?'bg-[#FFE5D9]/40 font-semibold':''}">
                    <td>${m.model_name} ${m.model_code==='lgbm_raw'?'<span class="badge badge-green ml-1">Đang dùng</span>':''}</td>
                    <td class="text-right">${(m.wape*100).toFixed(2)}%</td>
                    <td class="text-right">${m.bias>=0?'+':''}${(m.bias*100).toFixed(2)}%</td>
                    <td class="text-right text-[#9D8189]">${m.wape_reduction_vs_current>0?'-':''}${(Math.abs(m.wape_reduction_vs_current)*100).toFixed(1)}%</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="card p-5">
            <h3 class="font-bold text-sm mb-3">WAPE theo nhóm hàng: Quy tắc cũ vs LightGBM</h3>
            <div class="h-60"><canvas id="ch-fc-cat"></canvas></div>
          </div>
        </div>
      </div>
    `;
    lucide.createIcons();

    makeChart('ch-fc-series', {
      type: 'line',
      data: {
        labels: fc.series.map(x => x.date.slice(5)),
        datasets: [
          { label: 'Bán thực tế', data: fc.series.map(x => x.actual), borderColor: '#40363A', borderWidth: 2, tension: 0.25, pointRadius: 2 },
          { label: 'Dự báo LightGBM', data: fc.series.map(x => x.pred_lgbm), borderColor: '#9D8189', borderDash: [5, 3], borderWidth: 2, tension: 0.25, pointRadius: 0 },
          { label: 'Cận trên KTC 80%', data: fc.series.map(x => x.pred_upper), borderColor: 'rgba(47,118,87,0.2)', backgroundColor: 'rgba(47,118,87,0.1)', fill: '+1', pointRadius: 0 },
          { label: 'Cận dưới KTC 80%', data: fc.series.map(x => x.pred_lower), borderColor: 'rgba(47,118,87,0.2)', fill: false, pointRadius: 0 },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'top' } } },
    });

    makeChart('ch-fc-cat', {
      type: 'bar',
      data: {
        labels: mm.by_category.map(x => x.category),
        datasets: [
          { label: 'Quy tắc hiện tại (%)', data: mm.by_category.map(x => +(x.wape_current*100).toFixed(2)), backgroundColor: '#D96C7E', borderRadius: 5 },
          { label: 'LightGBM (%)', data: mm.by_category.map(x => +(x.wape_lgbm*100).toFixed(2)), backgroundColor: '#9D8189', borderRadius: 5 },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
    });
  } catch (e) { root.innerHTML = renderError(e); lucide.createIcons(); }
}

function openOrderModal(row) {
  openModal(`Điều chỉnh & Phê duyệt đặt hàng: ${row.store_id} – ${row.sku_name}`, `
    <div class="space-y-4">
      <div class="grid grid-cols-3 gap-3 text-center">
        <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-xs text-[#806F75]">Dự báo LightGBM</div><div class="text-lg font-bold">${row.forecast_qty}</div></div>
        <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-xs text-[#806F75]">Tồn khả dụng</div><div class="text-lg font-bold">${row.opening_qty}</div></div>
        <div class="p-3 rounded-xl bg-[#FFE5D9]"><div class="text-xs text-[#40363A]">Hệ thống đề xuất</div><div class="text-lg font-bold text-[#40363A]">${row.recommended_order_qty}</div></div>
      </div>
      <div>
        <label class="block text-xs font-semibold mb-1">Số lượng đặt sau điều chỉnh</label>
        <input id="adj-qty" type="number" min="0" value="${row.adjusted_qty}" class="w-full flt-select text-sm py-2" />
      </div>
      <div>
        <label class="block text-xs font-semibold mb-1">Lý do điều chỉnh (lưu nhật ký kiểm toán)</label>
        <input id="adj-reason" type="text" value="${row.reason || ''}" placeholder="VD: Sự kiện khu vực, dự báo mưa lớn..." class="w-full flt-select text-sm py-2" />
      </div>
      <div>
        <label class="block text-xs font-semibold mb-1">Trạng thái xử lý</label>
        <select id="adj-status" class="w-full flt-select text-sm py-2">
          <option value="Đã duyệt" ${row.status==='Đã duyệt'?'selected':''}>Xác nhận & Duyệt đề xuất</option>
          <option value="Đã gửi phê duyệt" ${row.status==='Đã gửi phê duyệt'?'selected':''}>Gửi yêu cầu phê duyệt quản lý vùng</option>
          <option value="Chờ xem xét" ${row.status==='Chờ xem xét'?'selected':''}>Giữ trạng thái Chờ xem xét</option>
        </select>
      </div>
      <div class="flex justify-end gap-2 pt-2">
        <button onclick="closeModal()" class="px-4 py-2 rounded-xl border text-xs font-semibold">Hủy</button>
        <button onclick="saveOrderAdj('${row.date}','${row.store_id}','${row.sku_id}',${row.recommended_order_qty})" class="px-4 py-2 rounded-xl bg-[#9D8189] hover:bg-[#40363A] text-white text-xs font-semibold">Lưu xác nhận</button>
      </div>
    </div>
  `);
}

async function saveOrderAdj(date, store_id, sku_id, recommended_qty) {
  try {
    const adjusted_qty = parseInt(document.getElementById('adj-qty').value || '0', 10);
    const reason = document.getElementById('adj-reason').value || '';
    const status = document.getElementById('adj-status').value;
    await apiPost('/api/order-recommendations', { date, store_id, sku_id, recommended_qty, adjusted_qty, reason, status });
    closeModal();
    showToast(`Đã lưu đề xuất ${store_id} – ${sku_id}: ${adjusted_qty} đv (${status})`);
    renderForecast();
  } catch (e) { showToast(e.message, true); }
}

// ============================================================================
// MODULE 5: STORE & CATEGORY ANALYSIS (Top 10 Priority + Compare + Drill-down)
// ============================================================================
const STORE_STATE = { compare: ['BHX026', 'BHX005', 'BHX035'], allStores: [] };

async function renderStores() {
  const root = document.getElementById('app-content');
  root.innerHTML = renderSkeleton();
  try {
    const d = await apiGet('/api/stores', { compare: STORE_STATE.compare.join(',') });
    STORE_STATE.allStores = d.stores || [];
    const top10 = d.top10_priority || [];
    const availableToAdd = STORE_STATE.allStores.filter(s => !STORE_STATE.compare.includes(s.store_id));

    root.innerHTML = `
      <div class="space-y-5 fade-in">
        <!-- Quick Top-3 Highlight Banner (Soft Pastel Mauve-Pink Gradient) -->
        <div class="card p-5 text-[#40363A] border-[#F4ACB7]" style="background: linear-gradient(135deg, #FFE5D9 0%, #FFCAD4 55%, #D8E2DC 100%)">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <span class="text-[11px] uppercase tracking-wider text-[#806F75] font-extrabold">Ưu tiên can thiệp khẩn cấp • Q8</span>
              <h2 class="text-base font-extrabold text-[#40363A]">Top 3 cặp Cửa hàng – Nhóm hàng cần kiểm tra trước mỗi sáng</h2>
            </div>
            <button onclick="exportReport('top10','xlsx')" class="btn-primary px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
              <i data-lucide="download" class="w-3.5 h-3.5"></i> Xuất Top 10 Excel
            </button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            ${top10.slice(0, 3).map(r => `
              <div class="glass card-hover rounded-2xl p-3.5 cursor-pointer" onclick="openStoreModal('${r.store_id}')">
                <div class="flex items-center justify-between mb-1">
                  <span class="font-extrabold text-sm text-[#40363A]">#${r.rank} ${r.store_id} • ${r.category}</span>
                  <span class="px-2.5 py-0.5 rounded-full text-white text-xs font-extrabold shadow-xs" style="background: var(--gradient-cta)">${r.priority_score}/100</span>
                </div>
                <div class="text-xs text-[#40363A]">Hủy: <strong>${fmtVnd(r.waste_value)}</strong> (${(r.waste_rate*100).toFixed(1)}%) • Hết hàng: ${(r.stockout_rate*100).toFixed(1)}%</div>
                <div class="text-[11px] text-[#5C4E54] mt-1.5"><strong>Nguyên nhân:</strong> ${r.primary_cause}</div>
                <div class="text-[11px] text-[#40363A] mt-1"><strong>Hành động:</strong> ${r.recommended_action}</div>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Full Top 10 Priority Table -->
        <div class="card p-5">
          <div class="mb-3">
            <h3 class="font-bold text-sm text-[#40363A]">Bảng xếp hạng Top 10 cặp Cửa hàng – Nhóm hàng ưu tiên (Hạng mục E)</h3>
            <p class="text-xs text-[#806F75]">Chỉ số ưu tiên = 45% Giá trị hủy + 25% Tỷ lệ hủy (hiệu chỉnh Empirical Bayes) + 15% Tỷ lệ hết hàng + 15% Xu hướng 90 ngày. Nhấn mã cửa hàng để mở hồ sơ chi tiết.</p>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full data-table text-left">
              <thead>
                <tr>
                  <th>Hạng</th><th>Cửa hàng</th><th>Quận / DC</th><th>Nhóm hàng</th>
                  <th class="text-right">Giá trị hủy</th><th class="text-right">Tỷ lệ hủy</th><th class="text-right">Hết hàng</th>
                  <th class="text-right">Điểm ưu tiên</th><th>Nguyên nhân chính</th><th>Hành động đề xuất</th>
                </tr>
              </thead>
              <tbody>
                ${top10.map(r => `
                  <tr>
                    <td class="font-bold text-[#40363A]">#${r.rank}</td>
                    <td><button class="font-bold text-[#9D8189] hover:underline" onclick="openStoreModal('${r.store_id}')">${r.store_id}</button></td>
                    <td class="text-xs">${r.district}<br/><span class="text-[#806F75]">${r.dc_id}</span></td>
                    <td class="font-medium">${r.category}</td>
                    <td class="text-right font-semibold text-[#D96C7E]">${fmtVnd(r.waste_value)}</td>
                    <td class="text-right">${(r.waste_rate*100).toFixed(2)}%</td>
                    <td class="text-right">${(r.stockout_rate*100).toFixed(1)}%</td>
                    <td class="text-right"><span class="badge ${r.priority_score>=52?'badge-danger':'badge-warn'}">${r.priority_score}</span></td>
                    <td class="text-xs max-w-[220px]">${r.primary_cause}</td>
                    <td class="text-xs max-w-[240px] text-[#40363A]">${r.recommended_action}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Compare 2-5 Stores -->
        <div class="card p-5">
          <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 class="font-bold text-sm text-[#40363A]">So sánh hiệu suất cửa hàng (chọn 2–5 cửa hàng)</h3>
              <p class="text-xs text-[#806F75]">Đang so sánh: ${STORE_STATE.compare.join(', ')}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <select id="cmp-add" class="flt-select" onchange="if(this.value) addCompareStoreById(this.value)">
                <option value="">-- Chọn nhanh cửa hàng --</option>
                ${availableToAdd.map(s => `<option value="${s.store_id}">${s.store_id} – ${s.district} (${s.dc_id} • Hủy ${s.waste_rate}%)</option>`).join('')}
              </select>
              <button type="button" onclick="openAddStoreModal()" class="btn-cta px-4 py-2 text-xs inline-flex items-center gap-1.5">
                <i data-lucide="plus-circle" class="w-4 h-4"></i> + Thêm CH
              </button>
            </div>
          </div>
          <div class="flex flex-wrap gap-2 mb-4">
            ${STORE_STATE.compare.map(id => `
              <span class="badge badge-green py-1 px-2.5">${id} <button onclick="removeCompareStore('${id}')" class="ml-1 font-bold hover:text-red-600">×</button></span>
            `).join('')}
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div class="h-60"><canvas id="ch-st-cmp"></canvas></div>
            <div class="overflow-x-auto">
              <table class="w-full data-table text-left">
                <thead><tr><th>Cửa hàng</th><th>DC</th><th class="text-right">Tỷ lệ hủy</th><th class="text-right">Hết hàng</th><th class="text-right">Trễ giao TB</th><th class="text-right">Giá trị hủy</th></tr></thead>
                <tbody>
                  ${(d.comparison || []).map(s => `
                    <tr>
                      <td><button class="font-bold text-[#9D8189] hover:underline" onclick="openStoreModal('${s.store_id}')">${s.store_id}</button><div class="text-[11px] text-[#806F75]">${s.district}</div></td>
                      <td>${s.dc_id}</td>
                      <td class="text-right font-semibold">${s.waste_rate}%</td>
                      <td class="text-right">${s.stockout_rate}%</td>
                      <td class="text-right">${s.avg_late_min ?? 'N/A'}p</td>
                      <td class="text-right">${fmtVnd(s.waste_value)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;
    lucide.createIcons();

    makeChart('ch-st-cmp', {
      type: 'bar',
      data: {
        labels: (d.comparison || []).map(x => x.store_id),
        datasets: [
          { label: 'Tỷ lệ hủy (%)', data: (d.comparison || []).map(x => x.waste_rate), backgroundColor: '#D96C7E', borderRadius: 6 },
          { label: 'Tỷ lệ hết hàng (%)', data: (d.comparison || []).map(x => x.stockout_rate), backgroundColor: '#E39A7E', borderRadius: 6 },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { callback: v => v + '%' } } } },
    });
  } catch (e) { root.innerHTML = renderError(e); lucide.createIcons(); }
}

function addCompareStoreById(id) {
  if (!id) return;
  if (STORE_STATE.compare.includes(id)) {
    showToast(`Cửa hàng ${id} đã có trong danh sách so sánh.`, true);
    return;
  }
  if (STORE_STATE.compare.length >= 5) {
    showToast('Đã đạt tối đa 5 cửa hàng so sánh. Hãy xóa bớt 1 cửa hàng trước khi thêm mới.', true);
    return;
  }
  STORE_STATE.compare.push(id);
  closeModal();
  showToast(`Đã thêm ${id} vào bảng so sánh!`);
  renderStores();
}

function openAddStoreModal() {
  if (STORE_STATE.compare.length >= 5) {
    showToast('Đã đạt tối đa 5 cửa hàng so sánh. Hãy nhấn dấu × trên một thẻ cửa hàng để đổi.', true);
    return;
  }
  const avail = STORE_STATE.allStores.filter(s => !STORE_STATE.compare.includes(s.store_id));
  const highestWaste = [...avail].sort((a, b) => b.waste_rate - a.waste_rate).slice(0, 3);
  const bestBench = [...avail].sort((a, b) => a.waste_rate - b.waste_rate).slice(0, 2);
  const newStores = avail.filter(s => s.is_new_2025).slice(0, 2);

  const suggestions = [
    ...highestWaste.map(s => ({ ...s, tag: 'Hủy cao nhất', tagCls: 'badge-danger' })),
    ...bestBench.map(s => ({ ...s, tag: 'Chuẩn tốt (Benchmark)', tagCls: 'badge-green' })),
    ...newStores.map(s => ({ ...s, tag: 'Mở mới 2025', tagCls: 'badge-warn' })),
  ].filter((v, idx, arr) => arr.findIndex(x => x.store_id === v.store_id) === idx).slice(0, 6);

  openModal(`Thêm cửa hàng vào bảng so sánh (${STORE_STATE.compare.length}/5)`, `
    <div class="space-y-4">
      <div>
        <div class="text-xs font-extrabold text-[#40363A] uppercase tracking-wide mb-2">Đề xuất cửa hàng nên so sánh</div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          ${suggestions.map(s => `
            <div class="p-3 rounded-xl bg-[#FAF8F7] border border-[#9D8189]/25 hover:border-[#F4ACB7] flex items-center justify-between gap-2 transition">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-extrabold text-xs text-[#40363A]">${s.store_id}</span>
                  <span class="badge ${s.tagCls}">${s.tag}</span>
                </div>
                <div class="text-[11px] text-[#806F75] mt-0.5">${s.district} • ${s.dc_id} • Hủy <strong>${s.waste_rate}%</strong></div>
              </div>
              <button type="button" onclick="addCompareStoreById('${s.store_id}')" class="btn-pastel px-3 py-1.5 text-xs shrink-0">+ Chọn</button>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="border-t border-[#9D8189]/20 pt-3">
        <div class="text-xs font-extrabold text-[#40363A] uppercase tracking-wide mb-2">Hoặc tự tìm & chọn trong 50 cửa hàng</div>
        <input id="modal-store-search" type="text" placeholder="Nhập mã cửa hàng (VD: BHX012), tên quận (Quận 7, Gò Vấp...) hoặc DC_A / DC_B..."
          class="w-full flt-select py-2 px-3 text-xs mb-2.5" oninput="filterAddStoreList(this.value)" />
        <div id="modal-store-list" class="max-h-56 overflow-y-auto space-y-1.5 pr-1">
          ${renderModalStoreRows(avail)}
        </div>
      </div>
    </div>
  `);
}

function renderModalStoreRows(list) {
  if (!list.length) return '<div class="text-xs text-[#806F75] text-center py-4">Không tìm thấy cửa hàng phù hợp.</div>';
  return list.map(s => `
    <div class="p-2.5 rounded-xl bg-white border border-[#9D8189]/15 hover:border-[#F4ACB7] flex items-center justify-between gap-2 text-xs">
      <div class="min-w-0">
        <span class="font-bold text-[#40363A]">${s.store_id}</span>
        <span class="text-[#806F75]"> • ${s.district} (${s.dc_id}) • Hủy: <strong>${s.waste_rate}%</strong> • Hết hàng: ${s.stockout_rate}%</span>
      </div>
      <button type="button" onclick="addCompareStoreById('${s.store_id}')" class="btn-sage px-2.5 py-1 text-xs shrink-0">+ Thêm</button>
    </div>
  `).join('');
}

function filterAddStoreList(q) {
  const kw = (q || '').trim().toLowerCase();
  const avail = STORE_STATE.allStores.filter(s => !STORE_STATE.compare.includes(s.store_id));
  const filtered = kw ? avail.filter(s =>
    s.store_id.toLowerCase().includes(kw) ||
    s.district.toLowerCase().includes(kw) ||
    s.store_name.toLowerCase().includes(kw) ||
    s.dc_id.toLowerCase().includes(kw)
  ) : avail;
  const el = document.getElementById('modal-store-list');
  if (el) el.innerHTML = renderModalStoreRows(filtered);
}

function removeCompareStore(id) {
  if (STORE_STATE.compare.length <= 2) { showToast('Cần giữ tối thiểu 2 cửa hàng để so sánh.', true); return; }
  STORE_STATE.compare = STORE_STATE.compare.filter(x => x !== id);
  renderStores();
}

async function openStoreModal(storeId) {
  openModal(`Hồ sơ chi tiết cửa hàng: ${storeId}`, '<div class="skeleton h-48"></div>');
  try {
    const d = await apiGet(`/api/stores/${storeId}`);
    const i = d.info;
    document.getElementById('modal-body').innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b">
          <div>
            <div class="font-bold text-base text-[#40363A]">${i.store_name}</div>
            <div class="text-xs text-[#806F75]">${i.district} • Khai trương: ${i.open_date} • Diện tích: ${i.area_m2} m² • Phục vụ bởi: <strong>${i.dc_id}</strong> ${i.is_new_2025?'<span class="badge badge-warn ml-1">Mở mới 2025</span>':''}</div>
          </div>
          <div class="text-right">
            <span class="badge badge-green">WAPE LightGBM: ${i.forecast_wape_pct ?? 'N/A'}%</span>
          </div>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-[11px] text-[#806F75]">Giá trị hủy</div><div class="font-bold text-[#D96C7E]">${fmtVnd(i.waste_value)}</div></div>
          <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-[11px] text-[#806F75]">Tỷ lệ hủy</div><div class="font-bold">${i.waste_rate}%</div></div>
          <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-[11px] text-[#806F75]">Tỷ lệ hết hàng</div><div class="font-bold">${i.stockout_rate}%</div></div>
          <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-[11px] text-[#806F75]">Trễ giao TB</div><div class="font-bold">${i.avg_late_min ?? 'N/A'} phút</div></div>
        </div>
        <div>
          <h4 class="font-bold text-xs uppercase text-[#806F75] mb-2">Nhóm hàng tại ${i.store_id}</h4>
          <table class="w-full data-table text-left">
            <thead><tr><th>Nhóm hàng</th><th class="text-right">Giá trị hủy</th><th class="text-right">Tỷ lệ hủy</th><th class="text-right">Hết hàng</th></tr></thead>
            <tbody>
              ${d.by_category.map(c => `<tr><td class="font-medium">${c.category}</td><td class="text-right">${fmtVnd(c.waste_value)}</td><td class="text-right">${c.waste_rate}%</td><td class="text-right">${c.stockout_rate}%</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div>
          <h4 class="font-bold text-xs uppercase text-[#806F75] mb-2">Top SKU có giá trị hủy cao nhất</h4>
          <table class="w-full data-table text-left">
            <thead><tr><th>SKU</th><th>Tên mặt hàng</th><th class="text-right">Giá trị hủy</th><th class="text-right">Tỷ lệ hủy</th></tr></thead>
            <tbody>
              ${d.top_skus.map(s => `<tr><td class="font-mono text-xs">${s.sku_id}</td><td>${s.sku_name}</td><td class="text-right">${fmtVnd(s.waste_value)}</td><td class="text-right">${s.waste_rate}%</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (e) { document.getElementById('modal-body').innerHTML = renderError(e); }
}
