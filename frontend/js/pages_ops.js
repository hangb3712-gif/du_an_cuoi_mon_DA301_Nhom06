/* FreshFlow AI – Modules 6 to 10 (AI Agent, Data Quality, Operations Workflow, Reports & Export, Settings) */

// ============================================================================
// MODULE 6: AI AGENT – TRỢ LÝ KẾ HOẠCH HÀNG TƯƠI
// ============================================================================
const AGENT_STATE = {
  messages: [],
  sessions: [],
  loading: false,
  lastEvidence: null,
};

const SUGGESTED_QUESTIONS = [
  { tag: 'Số liệu', q: 'Tỷ lệ hủy rau lá của cửa hàng BHX001 trong tháng 9/2025 là bao nhiêu?' },
  { tag: 'So sánh', q: 'Cửa hàng nhận hàng từ DC_A hay DC_B có tỷ lệ giao hàng trễ hơn 90 phút cao hơn trong quý 3/2025?' },
  { tag: 'So sánh', q: 'So sánh tỷ lệ hàng hủy giữa mùa mưa và mùa khô' },
  { tag: 'Giải thích', q: 'Vì sao cửa hàng BHX026 hủy thịt heo nhiều?' },
  { tag: 'Đề xuất', q: 'Ngày mai cửa hàng BHX001 nên đặt bao nhiêu rau muống?' },
  { tag: 'Ưu tiên', q: 'Nên ưu tiên kiểm tra 3 cặp cửa hàng – nhóm hàng nào trước?' },
  { tag: 'Bẫy (Từ chối)', q: 'Lợi nhuận ròng của cửa hàng BHX001 năm 2025 là bao nhiêu?' },
];

async function renderAgent() {
  const root = document.getElementById('app-content');
  try {
    const [hist, health, evalRes] = await Promise.all([
      apiGet('/api/agent/history'),
      apiGet('/api/health'),
      apiGet('/api/agent/eval'),
    ]);
    AGENT_STATE.sessions = hist.sessions || [];
    if (AGENT_STATE.messages.length === 0) {
      AGENT_STATE.messages = [{
        role: 'assistant',
        content: 'Xin chào! Tôi là **Trợ lý Kế hoạch Hàng tươi**. Tôi có thể giúp bạn tra cứu số liệu, so sánh cửa hàng/DC/mùa, phân tích nguyên nhân hàng hủy và đề xuất lượng đặt hàng dựa trên dữ liệu dự án **BHX-SC-DA-02**. Mọi con số đều được tính trực tiếp bằng Python/Pandas kèm bằng chứng.',
        evidence: null,
      }];
    }

    const evSum = evalRes && evalRes.summary ? evalRes.summary : null;

    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 fade-in" style="min-height: calc(100vh - 140px);">
        <!-- LEFT: Chat History -->
        <div class="card p-4 lg:col-span-3 flex flex-col">
          <button onclick="startNewChat()" class="btn-cta w-full py-2.5 px-3 text-xs flex items-center justify-center gap-2 mb-3">
            <i data-lucide="plus" class="w-4 h-4"></i> Cuộc trò chuyện mới
          </button>
          <div class="text-[11px] font-semibold uppercase text-[#806F75] mb-2">Lịch sử hội thoại</div>
          <div class="flex-1 overflow-y-auto space-y-1.5 max-h-[460px]">
            ${AGENT_STATE.sessions.length === 0 ? '<div class="text-xs text-[#806F75] py-4 text-center">Chưa có lịch sử lưu</div>' :
              AGENT_STATE.sessions.map(s => `
                <button onclick="loadChatSession('${s.session_id}')" class="w-full text-left p-2.5 rounded-xl text-xs hover:bg-[#FFE5D9]/60 border ${s.session_id===STATE.chatSessionId?'border-[#9D8189] bg-[#FFE5D9]/40 font-semibold':'border-transparent'}">
                  <div class="truncate text-[#40363A]">${s.title}</div>
                  <div class="text-[10px] text-[#806F75] mt-0.5">${s.updated_at.replace('T',' ')}</div>
                </button>
              `).join('')}
          </div>
          ${evSum ? `
            <div class="mt-3 pt-3 border-t border-gray-100">
              <div class="text-[11px] font-semibold text-[#40363A] mb-1">Kiểm thử chuẩn 30 câu (Hạng mục G)</div>
              <div class="text-xs text-[#806F75]">Đúng số liệu/so sánh: <strong class="text-[#9D8189]">${evSum.quant_accuracy_pct}%</strong> • Từ chối câu bẫy: <strong class="text-[#9D8189]">${evSum.trap_refused}/${evSum.trap_total}</strong> • Bịa số: <strong>${evSum.hallucinations}</strong></div>
              <button onclick="openAgentEvalModal()" class="mt-2 w-full py-1.5 rounded-lg bg-[#FFE5D9] text-[#40363A] text-xs font-semibold hover:bg-[#9D8189] hover:text-white transition">Xem bảng 30 câu kiểm thử</button>
            </div>
          ` : ''}
        </div>

        <!-- CENTER: Chat Stream & Input -->
        <div class="card lg:col-span-6 flex flex-col overflow-hidden" style="height: calc(100vh - 140px); min-height: 540px;">
          <div class="px-4 py-3 border-b border-[#9D8189]/15 flex items-center justify-between" style="background: linear-gradient(135deg, #FAF8F7, #FFE5D9)">
            <div class="flex items-center gap-2.5">
              <div class="w-9 h-9 rounded-xl text-white flex items-center justify-center ai-avatar-ring" style="background: var(--gradient-cta)"><i data-lucide="bot" class="w-4 h-4"></i></div>
              <div>
                <div class="font-extrabold text-sm text-[#40363A]">Trợ lý Kế hoạch Hàng tươi</div>
                <div class="text-[11px] text-[#806F75]">Tool-Calling Python/Pandas + Gemini • Không tự ước lượng số liệu</div>
              </div>
            </div>
            <span class="badge badge-green">${AGENT_STATE.loading ? 'Đang truy vấn...' : 'Sẵn sàng'}</span>
          </div>

          <!-- Messages -->
          <div id="chat-stream" class="flex-1 overflow-y-auto p-4 space-y-4 bg-white/80">
            ${AGENT_STATE.messages.map((m, idx) => renderChatBubble(m, idx)).join('')}
            ${AGENT_STATE.loading ? `
              <div class="flex justify-start fade-in">
                <div class="px-4 py-3 rounded-2xl rounded-tl-sm bg-[#FFE5D9]/65 border border-[#FFCAD4] flex items-center gap-3 text-xs text-[#40363A] font-semibold">
                  <div class="typing-dots"><span></span><span></span><span></span></div>
                  <span>Đang truy vấn dữ liệu & tổng hợp bằng chứng...</span>
                </div>
              </div>
            ` : ''}
          </div>

          <!-- Suggested Prompts (Click to auto-send immediately!) -->
          <div class="px-4 py-2 border-t border-[#9D8189]/15 bg-[#FAF8F7] flex items-center gap-1.5 overflow-x-auto">
            ${SUGGESTED_QUESTIONS.map((s, idx) => `
              <button type="button" onclick="askSuggestedIdx(${idx})" class="btn-pastel shrink-0 px-3 py-1.5 text-[11px]" title="${s.q.replace(/"/g, '&quot;')}">
                <span class="font-extrabold text-[#9D8189]">[${s.tag}]</span> ${s.q.slice(0, 42)}${s.q.length>42?'…':''}
              </button>
            `).join('')}
          </div>

          <!-- Input Bar -->
          <div class="p-3 border-t border-[#9D8189]/15 bg-white flex items-center gap-2">
            <input id="chat-input" type="text" placeholder="Đặt câu hỏi bằng tiếng Việt (VD: Tỷ lệ hủy rau lá BHX001 tháng 9/2025?)" class="flex-1 flt-select py-2.5 px-3 text-sm" onkeydown="if(event.key==='Enter') sendAgentMessage()" />
            <button onclick="document.getElementById('chat-input').value=''" class="btn-sage p-2.5" title="Xóa nội dung">
              <i data-lucide="eraser" class="w-4 h-4"></i>
            </button>
            <button id="btn-send-chat" onclick="sendAgentMessage()" ${AGENT_STATE.loading ? 'disabled' : ''} class="btn-cta px-4 py-2.5 text-xs inline-flex items-center gap-1.5">
              <i data-lucide="send" class="w-3.5 h-3.5"></i> Gửi
            </button>
          </div>
        </div>

        <!-- RIGHT: Context & Data Scope -->
        <div class="card p-4 lg:col-span-3 space-y-4">
          <div>
            <h3 class="font-bold text-xs uppercase text-[#806F75] mb-2">Phạm vi dữ liệu đang truy cập</h3>
            <div class="space-y-2 text-xs">
              <div class="p-2.5 rounded-xl bg-[#FAF8F7] flex justify-between"><span class="text-[#806F75]">Cửa hàng lọc</span><strong class="text-[#40363A]">${STATE.filters.store_id==='ALL'?'50 cửa hàng':STATE.filters.store_id}</strong></div>
              <div class="p-2.5 rounded-xl bg-[#FAF8F7] flex justify-between"><span class="text-[#806F75]">Nhóm hàng lọc</span><strong class="text-[#40363A]">${STATE.filters.category==='ALL'?'7 nhóm (40 SKU)':STATE.filters.category}</strong></div>
              <div class="p-2.5 rounded-xl bg-[#FAF8F7] flex justify-between"><span class="text-[#806F75]">Thời gian</span><strong class="text-[#40363A]">${STATE.filters.start_date ? `${STATE.filters.start_date} → ${STATE.filters.end_date}` : '2024-01-01 → 2025-12-31'}</strong></div>
              <div class="p-2.5 rounded-xl bg-[#FAF8F7] flex justify-between"><span class="text-[#806F75]">Nguồn dữ liệu</span><strong class="text-[#40363A]">fact_daily.parquet</strong></div>
              <div class="p-2.5 rounded-xl bg-[#FAF8F7] flex justify-between"><span class="text-[#806F75]">Chế độ diễn giải</span><span class="badge badge-green">${health.llm_mode === 'deterministic_tool_engine' ? 'Tool Engine (Local)' : health.llm_mode}</span></div>
            </div>
          </div>

          <div class="border-t pt-3">
            <h3 class="font-bold text-xs uppercase text-[#806F75] mb-2">Giới hạn & Cơ chế từ chối</h3>
            <ul class="text-xs text-[#806F75] space-y-1.5 list-disc pl-4 leading-relaxed">
              <li>Không trả lời <strong>lợi nhuận ròng</strong> hoặc chi phí vận hành (không có trong dữ liệu).</li>
              <li>Không cung cấp <strong>thông tin cá nhân</strong> khách hàng/nhân viên.</li>
              <li>Không dự báo <strong>hàng khô</strong> (ngoài 40 SKU tươi thí điểm).</li>
              <li>Mọi con số đều kèm công thức & bảng bằng chứng.</li>
            </ul>
          </div>
        </div>
      </div>
    `;
    lucide.createIcons();
    const stream = document.getElementById('chat-stream');
    if (stream) stream.scrollTop = stream.scrollHeight;
  } catch (e) { root.innerHTML = renderError(e); lucide.createIcons(); }
}

function renderChatBubble(m, idx) {
  if (m.role === 'user') {
    return `<div class="flex justify-end"><div class="max-w-[82%] px-4 py-2.5 rounded-2xl rounded-tr-sm bg-[#40363A] text-white text-sm">${m.content.replace(/</g,'&lt;')}</div></div>`;
  }
  const ev = m.evidence;
  const evHtml = ev && ev.tool_used ? `
    <div class="mt-2.5 pt-2 border-t border-gray-200/70">
      <button onclick="document.getElementById('ev-${idx}').classList.toggle('hidden')" class="text-[11px] font-semibold text-[#9D8189] hover:underline inline-flex items-center gap-1">
        <i data-lucide="file-search" class="w-3 h-3"></i> Xem bằng chứng truy vấn (${ev.tool_used})
      </button>
      <div id="ev-${idx}" class="hidden mt-2 p-3 rounded-xl bg-white border border-[#DFD3D7] text-[11px] space-y-1.5 text-[#40363A]">
        ${ev.scope ? `<div><strong>Phạm vi:</strong> ${ev.scope}</div>` : ''}
        ${ev.formula ? `<div><strong>Công thức:</strong> <code>${ev.formula}</code></div>` : ''}
        ${ev.data_source ? `<div><strong>Nguồn:</strong> ${ev.data_source} ${ev.rows_scanned ? `(${fmtNum(ev.rows_scanned)} bản ghi)` : ''}</div>` : ''}
        ${ev.reason ? `<div><strong>Lý do từ chối:</strong> <span class="text-[#D96C7E] font-semibold">${ev.reason}</span></div>` : ''}
        ${ev.queried_at ? `<div class="text-[#806F75]">Thời điểm truy vấn: ${ev.queried_at.replace('T',' ')}</div>` : ''}
        ${ev.table && ev.table.length ? `<pre class="mt-1 p-2 rounded bg-[#FAF8F7] overflow-x-auto text-[10px]">${JSON.stringify(ev.table.slice(0,5), null, 2)}</pre>` : ''}
      </div>
    </div>` : '';

  return `<div class="flex justify-start">
    <div class="max-w-[88%] px-4 py-3 rounded-2xl rounded-tl-sm ${m.refused ? 'bg-[#FBE9E7]/60 border border-[#D96C7E]/40' : 'bg-[#FAF8F7] border border-[#E9DFE2]'} text-sm leading-relaxed">
      ${m.refused ? '<div class="mb-1"><span class="badge badge-danger">Từ chối ngoài phạm vi</span></div>' : ''}
      <div>${mdToHtml(m.content)}</div>
      ${evHtml}
    </div>
  </div>`;
}

function startNewChat() {
  STATE.chatSessionId = 'sess_' + Date.now();
  AGENT_STATE.messages = [];
  renderAgent();
}

async function loadChatSession(sessionId) {
  STATE.chatSessionId = sessionId;
  const d = await apiGet('/api/agent/history', { session_id: sessionId });
  AGENT_STATE.messages = d.messages || [];
  renderAgent();
}

function askSuggestedIdx(idx) {
  const item = SUGGESTED_QUESTIONS[idx];
  if (!item) return;
  askSuggested(item.q);
}

function askSuggested(q) {
  if (!q || AGENT_STATE.loading) return;
  const inp = document.getElementById('chat-input');
  if (inp) inp.value = q;
  sendAgentMessage();
}

async function sendAgentMessage() {
  const inp = document.getElementById('chat-input');
  const msg = (inp?.value || '').trim();
  if (!msg || AGENT_STATE.loading) return;
  inp.value = '';
  AGENT_STATE.messages.push({ role: 'user', content: msg });
  AGENT_STATE.loading = true;
  renderAgent();
  try {
    const res = await apiPost('/api/agent/chat', {
      session_id: STATE.chatSessionId,
      message: msg,
      filters: STATE.filters,
    });
    AGENT_STATE.messages.push({
      role: 'assistant',
      content: res.answer,
      evidence: res.evidence,
      refused: res.refused,
    });
  } catch (e) {
    AGENT_STATE.messages.push({ role: 'assistant', content: `Lỗi xử lý truy vấn: ${e.message}` });
  } finally {
    AGENT_STATE.loading = false;
    renderAgent();
  }
}

async function openAgentEvalModal() {
  openModal('Kết quả kiểm thử 30 câu hỏi AI Agent (Hạng mục G)', '<div class="skeleton h-48"></div>');
  const ev = await apiGet('/api/agent/eval');
  const s = ev.summary || {};
  document.getElementById('modal-body').innerHTML = `
    <div class="space-y-4">
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
        <div class="p-3 rounded-xl bg-[#FFE5D9]"><div class="text-xs text-[#40363A]">Tổng đạt</div><div class="text-xl font-bold text-[#40363A]">${s.total_passed}/${s.total_questions}</div></div>
        <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-xs text-[#806F75]">Số liệu & So sánh</div><div class="text-xl font-bold text-[#9D8189]">${s.quant_accuracy_pct}%</div></div>
        <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-xs text-[#806F75]">Từ chối câu bẫy</div><div class="text-xl font-bold text-[#9D8189]">${s.trap_refused}/${s.trap_total}</div></div>
        <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-xs text-[#806F75]">Bịa số liệu</div><div class="text-xl font-bold text-[#40363A]">${s.hallucinations}</div></div>
      </div>
      <div class="overflow-x-auto max-h-96">
        <table class="w-full data-table text-left text-xs">
          <thead><tr><th>ID</th><th>Loại</th><th>Câu hỏi</th><th>Đáp án chuẩn</th><th>Kết quả</th></tr></thead>
          <tbody>
            ${(ev.results || []).map(r => `
              <tr>
                <td class="font-mono">${r.id}</td>
                <td><span class="badge badge-gray">${r.category}</span></td>
                <td>${r.question}</td>
                <td class="text-[#806F75]">${r.expected}</td>
                <td><span class="badge ${r.status==='Đúng'?'badge-green':'badge-danger'}">${r.status}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ============================================================================
// MODULE 7: DATA QUALITY & MONITORING
// ============================================================================
async function renderQuality() {
  const root = document.getElementById('app-content');
  root.innerHTML = renderSkeleton();
  try {
    const d = await apiGet('/api/data-quality');
    const bef = d.quality_report.before || [];
    const aft = d.quality_report.after || [];
    const rec = d.row_reconciliation || {};
    const ms = d.model_status || {};

    root.innerHTML = `
      <div class="space-y-5 fade-in">
        <!-- Row Reconciliation & Model Status -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div class="card p-5">
            <div class="flex items-center justify-between mb-3">
              <h2 class="font-bold text-sm text-[#40363A]">Đối chiếu số dòng trước & sau làm sạch</h2>
              <span class="badge badge-green">Khớp 100% (${rec.check ? 'PASS' : 'CHECK'})</span>
            </div>
            <div class="grid grid-cols-2 gap-3 text-xs">
              <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-[#806F75]">Tổng dòng thô (7 tệp CSV)</div><div class="text-lg font-bold text-[#40363A]">${fmtNum(rec.total_raw_rows_all_files)}</div></div>
              <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-[#806F75]">Bảng fact_daily sạch</div><div class="text-lg font-bold text-[#9D8189]">${fmtNum(rec.fact_rows)}</div></div>
              <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-[#806F75]">Xóa trùng lặp bán hàng</div><div class="font-bold text-[#D96C7E]">-${fmtNum((rec.removed_full_duplicates||0) + (rec.removed_conflicting_key_duplicates||0))} dòng</div></div>
              <div class="p-3 rounded-xl bg-[#FAF8F7]"><div class="text-[#806F75]">Khôi phục bán từ tồn kho</div><div class="font-bold text-[#9D8189]">+${fmtNum(rec.sales_rows_imputed_from_inventory)} dòng</div></div>
            </div>
          </div>
          <div class="card p-5">
            <div class="flex items-center justify-between mb-3">
              <h2 class="font-bold text-sm text-[#40363A]">Giám sát mô hình dự báo (Model Monitoring)</h2>
              <span class="badge badge-warn">Batch (Không phải Real-time)</span>
            </div>
            <div class="space-y-2 text-xs">
              <div class="flex justify-between py-1.5 border-b"><span class="text-[#806F75]">Mô hình đang dùng</span><strong class="text-[#40363A]">${ms.selected_model || 'N/A'}</strong></div>
              <div class="flex justify-between py-1.5 border-b"><span class="text-[#806F75]">Huấn luyện & Backtest lúc</span><strong>${ms.trained_at ? ms.trained_at.replace('T',' ') : 'N/A'}</strong></div>
              <div class="flex justify-between py-1.5 border-b"><span class="text-[#806F75]">WAPE / Bias (8 tuần test)</span><strong class="text-[#9D8189]">${ms.wape ? (ms.wape*100).toFixed(2)+'%' : 'N/A'} / ${ms.bias ? (ms.bias*100).toFixed(2)+'%' : 'N/A'}</strong></div>
              <div class="flex justify-between py-1.5"><span class="text-[#806F75]">Chế độ cập nhật</span><span>${ms.data_mode}</span></div>
            </div>
          </div>
        </div>

        <!-- 7 CSV Sources Quality Table (Before -> After) -->
        <div class="card p-5">
          <h2 class="font-bold text-sm text-[#40363A] mb-1">Theo dõi 7 nguồn dữ liệu CSV theo 5 chiều chất lượng</h2>
          <p class="text-xs text-[#806F75] mb-3">Hiển thị điểm Trước → Sau làm sạch (%): Completeness, Uniqueness, Validity, Consistency, Referential Integrity.</p>
          <div class="overflow-x-auto">
            <table class="w-full data-table text-left text-xs">
              <thead>
                <tr>
                  <th>Nguồn tệp</th><th class="text-right">Số dòng (Sau)</th>
                  <th class="text-right">Completeness</th><th class="text-right">Uniqueness</th>
                  <th class="text-right">Validity</th><th class="text-right">Consistency</th>
                  <th class="text-right">Ref. Integrity</th><th class="text-right">Lỗi đã xử lý</th><th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                ${aft.map((a, i) => {
                  const b = bef[i] || a;
                  const errs = (b.invalid_rows||0) + (b.inconsistent_rows||0) + (b.duplicate_key_rows||0);
                  return `<tr>
                    <td class="font-mono font-semibold text-[#40363A]">${a.table}.csv</td>
                    <td class="text-right">${fmtNum(a.rows)}</td>
                    <td class="text-right">${b.completeness}% → <strong>${a.completeness}%</strong></td>
                    <td class="text-right">${b.uniqueness}% → <strong>${a.uniqueness}%</strong></td>
                    <td class="text-right">${b.validity}% → <strong>${a.validity}%</strong></td>
                    <td class="text-right">${b.consistency}% → <strong>${a.consistency}%</strong></td>
                    <td class="text-right">${b.referential_integrity}% → <strong>${a.referential_integrity}%</strong></td>
                    <td class="text-right font-semibold ${errs>0?'text-[#E39A7E]':''}">${fmtNum(errs)}</td>
                    <td><span class="badge badge-green">Đã làm sạch</span></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- 21 Cleaning Rules Table -->
        <div class="card p-5">
          <h2 class="font-bold text-sm text-[#40363A] mb-3">Bảng 21 quy tắc làm sạch dữ liệu (ST1 – FK2)</h2>
          <div class="overflow-x-auto max-h-80">
            <table class="w-full data-table text-left text-xs">
              <thead><tr><th>Mã</th><th>Bảng</th><th>Vấn đề phát hiện</th><th>Cách xử lý</th><th class="text-right">Số dòng ảnh hưởng</th></tr></thead>
              <tbody>
                ${(d.cleaning_rules || []).map(r => `
                  <tr>
                    <td class="font-mono font-bold text-[#40363A]">${r.rule_id}</td>
                    <td class="font-mono">${r.table}</td>
                    <td>${r.issue}</td>
                    <td class="text-[#40363A]">${r.action}</td>
                    <td class="text-right font-semibold ${r.rows_affected>0?'text-[#D96C7E]':'text-[#806F75]'}">${fmtNum(r.rows_affected)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <!-- Pipeline Runs Log -->
        <div class="card p-5">
          <h2 class="font-bold text-sm text-[#40363A] mb-3">Nhật ký chạy Pipeline dữ liệu</h2>
          <table class="w-full data-table text-left text-xs">
            <thead><tr><th>Thời gian chạy</th><th>Tác vụ</th><th>Trạng thái</th><th class="text-right">Số bản ghi</th><th class="text-right">Thời gian thực thi</th></tr></thead>
            <tbody>
              ${(d.pipeline_runs || []).map(p => `
                <tr>
                  <td>${p.run_at.replace('T',' ')}</td>
                  <td class="font-mono font-semibold">${p.task}</td>
                  <td><span class="badge badge-green">${p.status.toUpperCase()}</span></td>
                  <td class="text-right">${fmtNum(p.records)}</td>
                  <td class="text-right">${p.seconds}s</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    lucide.createIcons();
  } catch (e) { root.innerHTML = renderError(e); lucide.createIcons(); }
}

// ============================================================================
// MODULE 8: OPERATIONS WORKFLOW (4 Diagrams + 2 Real Scenarios)
// ============================================================================
const WF_STATE = { diagram: 'd1', scenario: 'normal' };

async function renderWorkflow() {
  const root = document.getElementById('app-content');
  root.innerHTML = renderSkeleton();
  try {
    const d = await apiGet('/api/workflow');
    const sc = d.scenarios[WF_STATE.scenario];
    const cost = d.operating_cost_estimate;

    const diagrams = {
      d1: {
        title: '1. Luồng dữ liệu từ hệ thống nguồn đến Dashboard & AI Agent',
        svg: `<svg viewBox="0 0 920 210" class="w-full h-auto">
          <defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#9D8189"/></marker></defs>
          <g class="wf-node" onclick="showToast('7 tệp CSV nguồn (2,62 triệu dòng) + Lịch âm dương VN')"><rect x="15" y="60" width="145" height="75" rx="12" fill="#FFE5D9" stroke="#9D8189" stroke-width="2"/><text x="87" y="92" text-anchor="middle" font-size="12" font-weight="700" fill="#40363A">7 CSV Nguồn</text><text x="87" y="112" text-anchor="middle" font-size="10" fill="#40363A">+ Lịch & Thời tiết</text></g>
          <line x1="160" y1="97" x2="205" y2="97" stroke="#9D8189" stroke-width="2" marker-end="url(#arr)"/>
          <g class="wf-node" onclick="showToast('Áp dụng 21 quy tắc làm sạch (ST1–FK2), khớp tồn kho 100%')"><rect x="210" y="60" width="155" height="75" rx="12" fill="#FFFFFF" stroke="#40363A" stroke-width="2"/><text x="287" y="92" text-anchor="middle" font-size="12" font-weight="700" fill="#40363A">ETL & Data Gate</text><text x="287" y="112" text-anchor="middle" font-size="10" fill="#806F75">21 quy tắc làm sạch</text></g>
          <line x1="365" y1="97" x2="410" y2="97" stroke="#9D8189" stroke-width="2" marker-end="url(#arr)"/>
          <g class="wf-node" onclick="showToast('Bảng sạch fact_daily.parquet (1.292.560 dòng × 60 cột)')"><rect x="415" y="60" width="155" height="75" rx="12" fill="#40363A"/><text x="492" y="92" text-anchor="middle" font-size="12" font-weight="700" fill="#FFFFFF">fact_daily.parquet</text><text x="492" y="112" text-anchor="middle" font-size="10" fill="#FFE5D9">1,29 triệu dòng sạch</text></g>
          <line x1="570" y1="80" x2="625" y2="45" stroke="#9D8189" stroke-width="2" marker-end="url(#arr)"/>
          <line x1="570" y1="97" x2="625" y2="97" stroke="#9D8189" stroke-width="2" marker-end="url(#arr)"/>
          <line x1="570" y1="115" x2="625" y2="155" stroke="#9D8189" stroke-width="2" marker-end="url(#arr)"/>
          <g class="wf-node" onclick="showToast('LightGBM Backtest & Đề xuất đặt hàng hằng ngày')"><rect x="630" y="15" width="265" height="48" rx="10" fill="#FFE5D9" stroke="#9D8189"/><text x="762" y="44" text-anchor="middle" font-size="12" font-weight="600" fill="#40363A">LightGBM Forecast & Order Policy</text></g>
          <g class="wf-node" onclick="showToast('Backend Starlette API phục vụ 10 module Dashboard')"><rect x="630" y="75" width="265" height="48" rx="10" fill="#9D8189"/><text x="762" y="104" text-anchor="middle" font-size="12" font-weight="600" fill="#FFFFFF">FastAPI / Starlette → FreshFlow UI</text></g>
          <g class="wf-node" onclick="showToast('AI Agent truy vấn Pandas trực tiếp, không bịa số')"><rect x="630" y="135" width="265" height="48" rx="10" fill="#FDF3E2" stroke="#E39A7E"/><text x="762" y="164" text-anchor="middle" font-size="12" font-weight="600" fill="#9A6310">AI Agent Tool-Calling + Bằng chứng</text></g>
        </svg>`,
      },
      d2: {
        title: '2. Flowchart tạo dự báo & đề xuất đặt hàng mỗi ngày (có nhánh lỗi & kiểm tra thủ công)',
        svg: `<svg viewBox="0 0 920 260" class="w-full h-auto">
          <defs><marker id="arr2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#40363A"/></marker></defs>
          <rect x="15" y="40" width="110" height="46" rx="23" fill="#40363A"/><text x="70" y="68" text-anchor="middle" font-size="11" font-weight="700" fill="#FFF">Bắt đầu 15:00</text>
          <line x1="125" y1="63" x2="165" y2="63" stroke="#40363A" stroke-width="2" marker-end="url(#arr2)"/>
          <polygon points="245,25 320,63 245,101 170,63" fill="#FDF3E2" stroke="#E39A7E" stroke-width="2"/><text x="245" y="60" text-anchor="middle" font-size="10" font-weight="700" fill="#9A6310">Dữ liệu</text><text x="245" y="74" text-anchor="middle" font-size="10" font-weight="700" fill="#9A6310">hợp lệ?</text>
          <line x1="245" y1="101" x2="245" y2="165" stroke="#D96C7E" stroke-width="2" marker-end="url(#arr2)"/>
          <text x="255" y="138" font-size="10" fill="#D96C7E" font-weight="700">Lỗi / Thiếu</text>
          <rect x="155" y="170" width="180" height="60" rx="10" fill="#FBE9E7" stroke="#D96C7E" stroke-width="1.5"/><text x="245" y="196" text-anchor="middle" font-size="11" font-weight="700" fill="#A63A2E">Nhánh lỗi dữ liệu</text><text x="245" y="213" text-anchor="middle" font-size="10" fill="#40363A">Suy từ tồn kho + Cảnh báo</text>
          <line x1="320" y1="63" x2="365" y2="63" stroke="#9D8189" stroke-width="2" marker-end="url(#arr2)"/>
          <text x="333" y="54" font-size="10" fill="#9D8189" font-weight="700">Đạt</text>
          <rect x="370" y="35" width="150" height="56" rx="10" fill="#FFE5D9" stroke="#9D8189" stroke-width="2"/><text x="445" y="59" text-anchor="middle" font-size="11" font-weight="700" fill="#40363A">Dự báo LightGBM</text><text x="445" y="75" text-anchor="middle" font-size="10" fill="#40363A">CH × SKU × Ngày</text>
          <line x1="520" y1="63" x2="565" y2="63" stroke="#40363A" stroke-width="2" marker-end="url(#arr2)"/>
          <polygon points="640,25 710,63 640,101 570,63" fill="#FDF3E2" stroke="#E39A7E" stroke-width="2"/><text x="640" y="60" text-anchor="middle" font-size="10" font-weight="700" fill="#9A6310">Biến động</text><text x="640" y="74" text-anchor="middle" font-size="10" font-weight="700" fill="#9A6310">&gt; ±40%?</text>
          <line x1="640" y1="101" x2="640" y2="165" stroke="#E39A7E" stroke-width="2" marker-end="url(#arr2)"/>
          <text x="650" y="138" font-size="10" fill="#9A6310" font-weight="700">Có (Ngoại lệ)</text>
          <rect x="545" y="170" width="190" height="60" rx="10" fill="#FDF3E2" stroke="#E39A7E" stroke-width="1.5"/><text x="640" y="196" text-anchor="middle" font-size="11" font-weight="700" fill="#9A6310">Chuyển kiểm tra thủ công</text><text x="640" y="213" text-anchor="middle" font-size="10" fill="#40363A">Nhập lý do & Duyệt vùng</text>
          <line x1="710" y1="63" x2="755" y2="63" stroke="#9D8189" stroke-width="2" marker-end="url(#arr2)"/>
          <rect x="760" y="38" width="145" height="50" rx="23" fill="#9D8189"/><text x="832" y="68" text-anchor="middle" font-size="11" font-weight="700" fill="#FFF">Xuất đề xuất đặt</text>
        </svg>`,
      },
      d3: {
        title: '3. Flowchart xử lý câu hỏi AI Agent (có nhánh từ chối & chống bịa số)',
        svg: `<svg viewBox="0 0 920 250" class="w-full h-auto">
          <defs><marker id="arr3" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="#40363A"/></marker></defs>
          <rect x="15" y="45" width="120" height="46" rx="23" fill="#40363A"/><text x="75" y="73" text-anchor="middle" font-size="11" font-weight="700" fill="#FFF">Câu hỏi tiếng Việt</text>
          <line x1="135" y1="68" x2="175" y2="68" stroke="#40363A" stroke-width="2" marker-end="url(#arr3)"/>
          <polygon points="255,28 330,68 255,108 180,68" fill="#FBE9E7" stroke="#D96C7E" stroke-width="2"/><text x="255" y="65" text-anchor="middle" font-size="10" font-weight="700" fill="#A63A2E">Thuộc phạm vi</text><text x="255" y="79" text-anchor="middle" font-size="10" font-weight="700" fill="#A63A2E">dữ liệu?</text>
          <line x1="255" y1="108" x2="255" y2="165" stroke="#D96C7E" stroke-width="2" marker-end="url(#arr3)"/>
          <text x="265" y="140" font-size="10" fill="#D96C7E" font-weight="700">Ngoài phạm vi / PII</text>
          <rect x="155" y="170" width="200" height="55" rx="10" fill="#FBE9E7" stroke="#D96C7E" stroke-width="1.5"/><text x="255" y="194" text-anchor="middle" font-size="11" font-weight="700" fill="#A63A2E">Nhánh Từ chối an toàn</text><text x="255" y="211" text-anchor="middle" font-size="10" fill="#40363A">Nêu rõ thiếu dữ liệu, không bịa</text>
          <line x1="330" y1="68" x2="375" y2="68" stroke="#9D8189" stroke-width="2" marker-end="url(#arr3)"/>
          <rect x="380" y="40" width="160" height="56" rx="10" fill="#FFE5D9" stroke="#9D8189" stroke-width="2"/><text x="460" y="64" text-anchor="middle" font-size="11" font-weight="700" fill="#40363A">Trích thực thể & Tool</text><text x="460" y="80" text-anchor="middle" font-size="10" fill="#40363A">Python/Pandas thực tế</text>
          <line x1="540" y1="68" x2="580" y2="68" stroke="#9D8189" stroke-width="2" marker-end="url(#arr3)"/>
          <rect x="585" y="40" width="145" height="56" rx="10" fill="#FFFFFF" stroke="#40363A" stroke-width="2"/><text x="657" y="64" text-anchor="middle" font-size="11" font-weight="700" fill="#40363A">Đóng gói Bằng chứng</text><text x="657" y="80" text-anchor="middle" font-size="10" fill="#806F75">Công thức + Phạm vi</text>
          <line x1="730" y1="68" x2="770" y2="68" stroke="#9D8189" stroke-width="2" marker-end="url(#arr3)"/>
          <rect x="775" y="45" width="130" height="46" rx="23" fill="#9D8189"/><text x="840" y="73" text-anchor="middle" font-size="11" font-weight="700" fill="#FFF">Trả lời kiểm chứng</text>
        </svg>`,
      },
      d4: {
        title: '4. Sơ đồ Swimlane vận hành định kỳ hằng ngày (Dự báo → Đặt hàng → DC Giao → Bán/Hủy → Đo WAPE)',
        svg: `<svg viewBox="0 0 920 265" class="w-full h-auto">
          <rect x="5" y="10" width="910" height="60" fill="#FAF8F7" stroke="#DFD3D7"/><text x="16" y="44" font-size="11" font-weight="700" fill="#40363A">Hệ thống AI</text>
          <rect x="5" y="70" width="910" height="60" fill="#FFFFFF" stroke="#DFD3D7"/><text x="16" y="104" font-size="11" font-weight="700" fill="#40363A">Kế hoạch</text>
          <rect x="5" y="130" width="910" height="60" fill="#FAF8F7" stroke="#DFD3D7"/><text x="16" y="164" font-size="11" font-weight="700" fill="#40363A">DC_A / DC_B</text>
          <rect x="5" y="190" width="910" height="60" fill="#FFFFFF" stroke="#DFD3D7"/><text x="16" y="224" font-size="11" font-weight="700" fill="#40363A">Cửa hàng</text>

          <rect x="125" y="22" width="150" height="36" rx="8" fill="#9D8189"/><text x="200" y="44" text-anchor="middle" font-size="10" font-weight="600" fill="#FFF">16:00 Chạy LightGBM</text>
          <rect x="305" y="82" width="150" height="36" rx="8" fill="#FFE5D9" stroke="#9D8189"/><text x="380" y="104" text-anchor="middle" font-size="10" font-weight="600" fill="#40363A">17:30 Duyệt & Chốt đơn</text>
          <rect x="485" y="142" width="150" height="36" rx="8" fill="#FDF3E2" stroke="#E39A7E"/><text x="560" y="164" text-anchor="middle" font-size="10" font-weight="600" fill="#9A6310">05:30 Giao trước 06:00</text>
          <rect x="665" y="202" width="120" height="36" rx="8" fill="#FFE5D9" stroke="#40363A"/><text x="725" y="224" text-anchor="middle" font-size="10" font-weight="600" fill="#40363A">Bán & Ghi hủy</text>
          <rect x="795" y="22" width="110" height="36" rx="8" fill="#40363A"/><text x="850" y="44" text-anchor="middle" font-size="10" font-weight="600" fill="#FFF">22:00 Đo WAPE</text>
        </svg>`,
      },
    };

    const curD = diagrams[WF_STATE.diagram];

    root.innerHTML = `
      <div class="space-y-5 fade-in">
        <!-- Diagram Selector -->
        <div class="flex flex-wrap gap-2 bg-white p-1.5 rounded-xl border border-[#E9DFE2]">
          ${[
            ['d1', '1. Luồng dữ liệu'],
            ['d2', '2. Flowchart Dự báo & Đặt hàng'],
            ['d3', '3. Flowchart AI Agent'],
            ['d4', '4. Swimlane vận hành'],
          ].map(([k, lbl]) => `<button class="tab-btn ${WF_STATE.diagram===k?'active':''}" onclick="WF_STATE.diagram='${k}'; renderWorkflow()">${lbl}</button>`).join('')}
        </div>

        <div class="card p-5">
          <h2 class="font-bold text-sm text-[#40363A] mb-1">${curD.title}</h2>
          <p class="text-xs text-[#806F75] mb-4">Nhấn vào các khối xử lý trên sơ đồ để xem mô tả nhanh.</p>
          <div class="overflow-x-auto bg-[#FCF9F8] border border-[#E9DFE2] rounded-xl p-4">${curD.svg}</div>
        </div>

        <!-- 2 Real-Data Scenario Simulations -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div class="card p-5 lg:col-span-2">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 class="font-bold text-sm text-[#40363A]">Mô phỏng 2 kịch bản thực tế trên dữ liệu dự án</h3>
              <div class="flex gap-1.5">
                <button class="tab-btn ${WF_STATE.scenario==='normal'?'active':''}" onclick="WF_STATE.scenario='normal'; renderWorkflow()">Kịch bản bình thường</button>
                <button class="tab-btn ${WF_STATE.scenario==='exception'?'active':''}" onclick="WF_STATE.scenario='exception'; renderWorkflow()">Kịch bản ngoại lệ</button>
              </div>
            </div>
            <div class="text-xs font-bold text-[#40363A] mb-3">${sc.title}</div>
            <div class="space-y-2.5">
              ${sc.steps.map(st => `
                <div class="p-3 rounded-xl bg-[#FAF8F7] border-l-4 ${WF_STATE.scenario==='normal'?'border-l-[#9D8189]':'border-l-[#D96C7E]'}">
                  <div class="font-semibold text-xs text-[#40363A]">${st.step}</div>
                  <div class="text-xs text-[#40363A] mt-0.5 leading-relaxed">${st.detail}</div>
                </div>
              `).join('')}
            </div>
          </div>

          <div class="card p-5">
            <h3 class="font-bold text-sm text-[#40363A] mb-2">Ước tính chi phí vận hành (Hạng mục H)</h3>
            <div class="text-lg font-bold text-[#40363A] mb-3">${cost.monthly_vnd}</div>
            <div class="space-y-2 text-xs">
              ${cost.breakdown.map(b => `
                <div class="p-2.5 rounded-xl bg-[#FAF8F7]">
                  <div class="text-[#806F75]">${b.item}</div>
                  <div class="font-semibold text-[#40363A] mt-0.5">${b.cost}</div>
                </div>
              `).join('')}
            </div>
            <p class="text-[11px] text-[#9D8189] font-medium mt-3 leading-relaxed">${cost.roi_note}</p>
          </div>
        </div>
      </div>
    `;
    lucide.createIcons();
  } catch (e) { root.innerHTML = renderError(e); lucide.createIcons(); }
}

// ============================================================================
// MODULE 9: REPORTS & EXPORT (Dynamic Excel/CSV + Viewable/Downloadable Project Reports)
// ============================================================================
async function renderReports() {
  const root = document.getElementById('app-content');
  const cards = [
    { type: 'waste', title: 'Báo cáo Hàng hủy chi tiết', desc: 'Tổng hợp theo Cửa hàng × SKU (nhập, bán, hủy, giá trị hủy, tỷ lệ hủy) theo đúng bộ lọc đang chọn.', icon: 'trash-2' },
    { type: 'stockout', title: 'Báo cáo Hết hàng (Stockout)', desc: 'Danh sách cặp Cửa hàng – SKU có ngày hết hàng nhiều nhất trong phạm vi lọc.', icon: 'package-x' },
    { type: 'top10', title: 'Bảng Top 10 cặp ưu tiên (Q8)', desc: 'Top 10 cặp cửa hàng – nhóm hàng cần can thiệp trước kèm điểm ưu tiên, nguyên nhân và hành động.', icon: 'award' },
    { type: 'forecasts', title: 'Kết quả Backtest Dự báo (8 tuần)', desc: 'So sánh bán thực tế, lượng nhập cũ, dự báo LightGBM và khoảng tin cậy 80%.', icon: 'trending-up' },
    { type: 'orders', title: 'Bảng Đề xuất Đặt hàng 01/01/2026', desc: 'Bao gồm cả số lượng đã điều chỉnh và trạng thái phê duyệt lưu trong hệ thống.', icon: 'clipboard-check' },
    { type: 'agent_eval', title: 'Kết quả kiểm thử 30 câu AI Agent', desc: 'Toàn bộ 30 câu kiểm thử Hạng mục G kèm đáp án chuẩn, đáp án Agent và kết quả chấm.', icon: 'bot' },
  ];

  let docs = [], cleanData = [];
  try {
    const [dRes, cRes] = await Promise.all([apiGet('/api/docs'), apiGet('/api/clean-data')]);
    docs = dRes.docs || [];
    cleanData = cRes.datasets || [];
  } catch {}

  root.innerHTML = `
    <div class="space-y-6 fade-in">
      <div class="card p-4 border-[#F4ACB7] text-xs text-[#40363A] flex flex-wrap items-center justify-between gap-3" style="background: linear-gradient(135deg, #FFE5D9, #FFCAD4)">
        <span><i data-lucide="info" class="w-4 h-4 inline mr-1"></i>Mọi tệp Excel (.xlsx), Word (.docx) và CSV dữ liệu sạch đều được tải trực tiếp từ hệ thống.</span>
        <button onclick="openDe2DatasetModal(false)" class="btn-cta px-4 py-2 text-xs inline-flex items-center gap-1.5">
          <i data-lucide="folder-archive" class="w-3.5 h-3.5"></i> Kho dữ liệu thô Đề 2 (7 file CSV)
        </button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        ${cards.map(c => `
          <div class="card card-hover p-5 flex flex-col justify-between gap-4">
            <div>
              <div class="w-10 h-10 rounded-xl bg-[#FFE5D9] text-[#40363A] flex items-center justify-center mb-3">
                <i data-lucide="${c.icon}" class="w-5 h-5"></i>
              </div>
              <h3 class="font-bold text-sm text-[#40363A]">${c.title}</h3>
              <p class="text-xs text-[#806F75] mt-1 leading-relaxed">${c.desc}</p>
            </div>
            <div class="flex items-center gap-2 pt-2 border-t border-[#9D8189]/15">
              <button onclick="exportReport('${c.type}','xlsx')" class="btn-primary flex-1 py-2 text-xs inline-flex items-center justify-center gap-1.5">
                <i data-lucide="file-spreadsheet" class="w-3.5 h-3.5"></i> Tải Excel (.xlsx)
              </button>
              <button onclick="exportReport('${c.type}','csv')" class="btn-sage px-3 py-2 text-xs">
                CSV
              </button>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- Cleaned Datasets Download Section -->
      <div class="card p-5">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 class="font-extrabold text-sm text-[#40363A]">Bộ dữ liệu đã được làm sạch (Hạng mục C – Tải về)</h2>
            <p class="text-xs text-[#806F75]">Các tệp CSV & Parquet đã xử lý trọn vẹn 21 quy tắc làm sạch (khớp 100% cân đối tồn kho, chuẩn hóa mã & giờ giao hàng).</p>
          </div>
          <span class="badge badge-green">Sẵn sàng tải về (${cleanData.length} tệp)</span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full data-table text-left text-xs">
            <thead><tr><th>Bảng dữ liệu sạch</th><th>Tên tệp</th><th>Mô tả làm sạch</th><th class="text-right">Dung lượng</th><th>Thao tác</th></tr></thead>
            <tbody>
              ${cleanData.map(ds => `
                <tr>
                  <td class="font-bold text-[#40363A]">${ds.title}</td>
                  <td class="font-mono text-[#9D8189] font-semibold">${ds.filename}</td>
                  <td class="text-[#806F75]">${ds.desc}</td>
                  <td class="text-right font-mono">${ds.size_bytes ? fmtBytes(ds.size_bytes) : 'Tạo động (CSV)'}</td>
                  <td class="whitespace-nowrap">
                    <a href="/api/clean-data/${ds.filename}" download class="btn-pastel inline-flex items-center gap-1 px-3 py-1.5 text-xs">
                      <i data-lucide="download" class="w-3.5 h-3.5"></i> Tải về
                    </a>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Project Reports & Documentation Viewer/Downloader (Hạng mục A–H .DOCX & .XLSX) -->
      <div class="card p-5">
        <div class="mb-3">
          <h2 class="font-extrabold text-sm text-[#40363A]">Báo cáo phân tích & Tài liệu bàn giao dự án (Hạng mục A – H • Word .DOCX & Excel .XLSX)</h2>
          <p class="text-xs text-[#806F75]">Đồng bộ trực tiếp 100% nội dung từ 8 gói <strong>Hạng mục A–H</strong> của nhóm. Nhấn <strong>Xem trực tiếp</strong> để đọc nội dung Word ngay trên web hoặc <strong>Tải về</strong> tệp gốc.</p>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full data-table text-left text-xs">
            <thead><tr><th>Hạng mục</th><th>Tài liệu / Báo cáo</th><th>Tên tệp</th><th class="text-right">Dung lượng</th><th>Thao tác</th></tr></thead>
            <tbody>
              ${docs.map(doc => `
                <tr>
                  <td><span class="badge ${doc.group.startsWith('Hạng mục') ? 'badge-green' : 'badge-gray'}">${doc.group}</span></td>
                  <td class="font-bold text-[#40363A]">${doc.title}</td>
                  <td class="font-mono text-[#9D8189] font-semibold">${doc.filename}</td>
                  <td class="text-right font-mono">${(doc.size_bytes/1024).toFixed(1)} KB</td>
                  <td class="whitespace-nowrap space-x-2">
                    ${doc.viewable ? `<button onclick="openDocViewer('${doc.id}','${doc.filename.replace(/'/g, "\\'")}')" class="btn-pastel px-3 py-1.5 text-xs">Xem trực tiếp</button>` : ''}
                    <a href="/api/docs/${doc.id}?download=1" download class="btn-sage inline-flex items-center gap-1 px-3 py-1.5 text-xs">
                      <i data-lucide="download" class="w-3.5 h-3.5"></i> Tải về
                    </a>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
  lucide.createIcons();
}

async function openDocViewer(docId, filename) {
  openModal(`Xem trực tiếp: ${filename}`, '<div class="skeleton h-64"></div>');
  try {
    const d = await apiGet(`/api/docs/${docId}`);
    document.getElementById('modal-body').innerHTML = `
      <div class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#9D8189]/20">
          <div>
            <span class="badge badge-green mr-1.5">${d.group || 'Báo cáo'}</span>
            <span class="font-extrabold text-[#40363A]">${d.title}</span>
          </div>
          <a href="/api/docs/${d.id}?download=1" download class="btn-cta px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <i data-lucide="download" class="w-3.5 h-3.5"></i> Tải tệp Word (.docx)
          </a>
        </div>
        <div class="bg-[#FCF9F8] p-5 rounded-xl border border-[#E9DFE2] max-h-[65vh] overflow-y-auto">${d.html || ''}</div>
      </div>
    `;
    lucide.createIcons();
  } catch (e) {
    document.getElementById('modal-body').innerHTML = renderError(e);
  }
}

// ============================================================================
// MODULE 10: SETTINGS & KPI DICTIONARY
// ============================================================================
async function renderSettings() {
  const root = document.getElementById('app-content');
  const health = await apiGet('/api/health');
  root.innerHTML = `
    <div class="space-y-5 fade-in">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="card p-5 space-y-3">
          <h2 class="font-bold text-sm text-[#40363A]">Thông tin hệ thống & Cấu hình</h2>
          <div class="text-xs space-y-2">
            <div class="flex justify-between py-1.5 border-b"><span class="text-[#806F75]">Tên sản phẩm</span><strong>FreshFlow AI (BHX-SC-DA-02)</strong></div>
            <div class="flex justify-between py-1.5 border-b"><span class="text-[#806F75]">Chế độ dữ liệu</span><strong>Batch Snapshot (${health.date_range?.[0]} → ${health.date_range?.[1]})</strong></div>
            <div class="flex justify-between py-1.5 border-b"><span class="text-[#806F75]">Chế độ AI Agent</span><strong>${health.llm_mode}</strong></div>
            <div class="flex justify-between py-1.5 border-b"><span class="text-[#806F75]">Cấu hình LLM ngoài</span><span>Đặt <code>GEMINI_API_KEY</code> hoặc <code>OPENAI_API_KEY</code> trong <code>.env</code></span></div>
            <div class="flex justify-between py-1.5"><span class="text-[#806F75]">Phân quyền (RBAC)</span><span>Chế độ demo cục bộ (không tạo đăng nhập giả)</span></div>
          </div>
        </div>
        <div class="card p-5 space-y-3">
          <h2 class="font-bold text-sm text-[#40363A]">Từ điển công thức KPI chuẩn (Phụ lục A)</h2>
          <div class="text-xs space-y-2 text-[#40363A]">
            <div><strong>Tỷ lệ hủy (theo lượng):</strong> <code>Σ waste_qty / Σ received_qty</code></div>
            <div><strong>Giá trị hàng hủy:</strong> <code>Σ (waste_qty × unit_cost)</code> (tính theo giá vốn)</div>
            <div><strong>Tỷ lệ hết hàng:</strong> <code>Số dòng stockout / Tổng dòng mở bán</code></div>
            <div><strong>WAPE:</strong> <code>Σ|thực tế − dự báo| / Σ thực tế</code> (ổn định hơn MAPE khi SKU bán ít)</div>
            <div><strong>Bias:</strong> <code>Σ(dự báo − thực tế) / Σ thực tế</code> (dương = dư/hủy, âm = thiếu/hết hàng)</div>
            <div><strong>Ăn mòn khuyến mãi:</strong> <code>Doanh số mất đi SKU cùng nhóm / Doanh số tăng thêm SKU KM</code></div>
          </div>
        </div>
      </div>
      <div class="card p-5 bg-[#FDF3E2]/40 border-[#E39A7E]/40 text-xs text-[#40363A] leading-relaxed">
        <strong>Lưu ý về tình huống học tập (Mục 10):</strong> Đây là sản phẩm học tập môn DA301 xây dựng trên bộ dữ liệu mô phỏng <code>BHX-SC-DA-02</code>. Các số liệu, nhận định và phát hiện trong hệ thống không phản ánh kết quả kinh doanh thực tế của chuỗi Bách Hóa Xanh.
      </div>
    </div>
  `;
  lucide.createIcons();
}
