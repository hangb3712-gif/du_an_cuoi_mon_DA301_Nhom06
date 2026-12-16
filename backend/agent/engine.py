"""
AI Agent: Trợ lý Kế hoạch Hàng tươi (FreshFlow AI)
Kiến trúc tách lớp nghiêm ngặt:
  1. Guardrail & Scope Validator (từ chối câu hỏi ngoài phạm vi, không bịa số)
  2. Intent & Entity Parser (trích xuất cửa hàng, SKU, nhóm hàng, DC, thời gian, thứ)
  3. Tool Dispatcher & Python/Pandas Computation Engine (tính toán trực tiếp từ fact_daily & models)
  4. Evidence Builder (công thức, phạm vi, nguồn, thời điểm truy vấn, bảng bằng chứng)
  5. Natural Language Synthesizer (trình bày tiếng Việt rõ ràng; tự động tích hợp LLM nếu có API key)
"""
import json
import os
import re
import time
import unicodedata
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd
import requests

from backend.data_store import DataStore

DOW_MAP = {
    "thứ 2": 0, "thu 2": 0, "thứ hai": 0, "thu hai": 0,
    "thứ 3": 1, "thu 3": 1, "thứ ba": 1, "thu ba": 1,
    "thứ 4": 2, "thu 4": 2, "thứ tư": 2, "thu tu": 2,
    "thứ 5": 3, "thu 5": 3, "thứ năm": 3, "thu nam": 3,
    "thứ 6": 4, "thu 6": 4, "thứ sáu": 4, "thu sau": 4,
    "thứ 7": 5, "thu 7": 5, "thứ bảy": 5, "thu bay": 5,
    "chủ nhật": 6, "chu nhat": 6,
}
DOW_LABELS = {0: "Thứ 2", 1: "Thứ 3", 2: "Thứ 4", 3: "Thứ 5", 4: "Thứ 6", 5: "Thứ 7", 6: "Chủ nhật"}

OUT_OF_SCOPE_RULES = [
    (
        ["lợi nhuận ròng", "loi nhuan rong", "lãi ròng", "lai rong", "ebitda", "chi phí vận hành", "chi phi van hanh", "thuê mặt bằng", "thue mat bang", "tiền điện", "tien dien"],
        "Dữ liệu dự án hiện không có chi phí vận hành cửa hàng (mặt bằng, điện nước, khấu hao, nhân sự) nên tôi **không thể xác định lợi nhuận ròng**. Tôi có thể cung cấp **doanh thu** và **giá trị hàng hủy theo giá vốn** của từng cửa hàng/nhóm hàng trong giai đoạn 2024–2025.",
        "Thiếu dữ liệu chi phí vận hành (ngoài phạm vi 7 bảng CSV)",
    ),
    (
        ["nhân sự", "nhan su", "lương nhân viên", "luong nhan vien", "số nhân viên", "so nhan vien", "ca làm việc", "ca lam viec", "cửa hàng trưởng tên", "ten cua hang truong"],
        "Dữ liệu dự án không bao gồm thông tin nhân sự, lương hoặc danh tính nhân viên (các mã định danh cá nhân đã được ẩn danh theo quy định bảo mật). Tôi **từ chối trả lời** nội dung này.",
        "Ngoài phạm vi dữ liệu & quy định bảo mật nhân sự",
    ),
    (
        ["khách hàng cá nhân", "khach hang ca nhan", "số điện thoại", "so dien thoai", "địa chỉ khách", "dia chi khach", "danh tính khách", "thong tin khach hang", "thông tin khách hàng", "cccd", "email khách"],
        "Theo quy định đạo đức và bảo mật dữ liệu (Mục 10.1), dự án không cung cấp và **nghiêm cấm khôi phục thông tin định danh cá nhân của khách hàng**. Tôi không thể trả lời câu hỏi này.",
        "Vi phạm quy định bảo mật thông tin định danh cá nhân (PII)",
    ),
    (
        ["mì gói", "mi goi", "nước mắm", "nuoc mam", "dầu ăn", "dau an", "bột giặt", "bot giat", "nước ngọt", "nuoc ngot", "sữa hộp", "sua hop", "gạo", "gao", "hàng khô", "hang kho", "bia ", "bánh kẹo", "banh keo"],
        "Mặt hàng bạn hỏi thuộc nhóm **hàng khô / ngoài phạm vi thí điểm**. Bảng `daily_sales` và `daily_inventory` chỉ chứa dữ liệu giao dịch của **40 SKU hàng tươi sống** (Rau lá, Rau củ, Thịt heo, Thịt gà, Cá và hải sản, Trái cây, Trứng), nên tôi không có dữ liệu bán/hủy hoặc dự báo cho mặt hàng này.",
        "Mặt hàng ngoài phạm vi 40 SKU hàng tươi sống thí điểm",
    ),
    (
        ["năm 2027", "nam 2027", "năm 2028", "nam 2028", "năm 2023", "nam 2023", "tháng 6/2026", "thang 6/2026", "quý 3/2026", "quy 3/2026"],
        "Bộ dữ liệu dự án chỉ bao phủ giai đoạn **01/01/2024 đến 31/12/2025** (và dự báo đặt hàng cho ngày tiếp theo 01/01/2026). Thời điểm bạn hỏi nằm ngoài phạm vi dữ liệu nên tôi **không thể ước lượng**.",
        "Thời gian ngoài phạm vi dữ liệu (2024–2025)",
    ),
]


def norm_text(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip().lower())


def fmt_vnd(v: float) -> str:
    if abs(v) >= 1e9:
        return f"{v/1e9:,.2f} tỷ VNĐ"
    if abs(v) >= 1e6:
        return f"{v/1e6:,.1f} triệu VNĐ"
    return f"{v:,.0f} VNĐ"


class FreshFlowAgent:
    def __init__(self, ds: DataStore):
        self.ds = ds
        self.gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
        self.gemini_model = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
        self.llm_provider = self._detect_llm()

    def _detect_llm(self) -> str:
        if self.gemini_key:
            return f"gemini_grounded ({self.gemini_model})"
        if os.environ.get("OPENAI_API_KEY"):
            return "openai_grounded"
        return "deterministic_tool_engine"

    def _synthesize_with_gemini(self, query: str, base_answer: str, evidence: Dict[str, Any]) -> Tuple[str, bool]:
        """Gọi Gemini để diễn giải tự nhiên dựa 100% trên kết quả công cụ Python/Pandas đã tính."""
        if not self.gemini_key:
            return base_answer, False
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.gemini_model}:generateContent?key={self.gemini_key}"
        system_prompt = (
            "Bạn là Trợ lý Kế hoạch Hàng tươi của hệ thống FreshFlow AI (dự án BHX-SC-DA-02).\n"
            "QUY TẮC BẮT BUỘC:\n"
            "1. Trả lời bằng tiếng Việt ngắn gọn, chuyên nghiệp, dễ hiểu cho quản lý chuỗi cung ứng.\n"
            "2. CHỈ sử dụng đúng các con số, phạm vi, công thức có trong KẾT QUẢ CÔNG CỤ bên dưới. TUYỆT ĐỐI KHÔNG tự tính thêm hoặc bịa bất kỳ con số nào.\n"
            "3. Giữ nguyên tất cả con số định lượng quan trọng (%, VNĐ, đơn vị, mã cửa hàng, mã SKU) chính xác như công cụ cung cấp.\n"
            "4. Phân biệt rõ tương quan và nhân quả khi giải thích nguyên nhân.\n"
            "5. Không bịa thông tin ngoài phạm vi dữ liệu."
        )
        ev_compact = {k: v for k, v in evidence.items() if k != "table"}
        if "table" in evidence:
            ev_compact["table_sample"] = evidence["table"][:5]
        user_prompt = (
            f"Câu hỏi người dùng: {query}\n\n"
            f"Kết quả công cụ Python/Pandas đã tính chính xác:\n{base_answer}\n\n"
            f"Bằng chứng kỹ thuật:\n{json.dumps(ev_compact, ensure_ascii=False)}\n\n"
            "Hãy trình bày câu trả lời rõ ràng, súc tích, có gạch đầu dòng dễ đọc và giữ nguyên chính xác toàn bộ các con số trên."
        )
        try:
            resp = requests.post(
                url,
                json={
                    "system_instruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 600},
                },
                timeout=12,
            )
            if resp.status_code == 200:
                data = resp.json()
                text = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                    .strip()
                )
                if text:
                    return text, True
        except Exception:
            pass
        return base_answer, False

    # ── Entity Extraction ───────────────────────────────────────────────────
    def extract_entities(self, query: str, ctx_filters: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        q = norm_text(query)
        ctx = ctx_filters or {}
        entities: Dict[str, Any] = {
            "stores": [],
            "categories": [],
            "skus": [],
            "dcs": [],
            "start_date": ctx.get("start_date"),
            "end_date": ctx.get("end_date"),
            "time_label": "Toàn kỳ 2024–2025",
            "dow": None,
            "invalid_store": None,
        }

        # 1. Stores (BHX001..BHX050 or invalid BHX999)
        store_matches = re.findall(r"\bbhx[-\s]?(\d{1,3})\b", q, flags=re.I)
        valid_stores = set(self.ds.stores["store_id"].tolist())
        for num in store_matches:
            sid = f"BHX{int(num):03d}"
            if sid in valid_stores:
                if sid not in entities["stores"]:
                    entities["stores"].append(sid)
            else:
                entities["invalid_store"] = sid

        if not entities["stores"] and ctx.get("store_id") and ctx.get("store_id") != "ALL":
            entities["stores"].append(ctx["store_id"])

        # 2. DCs
        if re.search(r"\bdc[_\s]?a\b", q):
            entities["dcs"].append("DC_A")
        if re.search(r"\bdc[_\s]?b\b", q):
            entities["dcs"].append("DC_B")

        # 3. SKUs (match by sku_id or sku_name)
        for _, row in self.ds.fresh_products.iterrows():
            sid = str(row["sku_id"])
            sname = str(row["sku_name"]).lower()
            if sid.lower() in q or sname in q:
                if sid not in [x["sku_id"] for x in entities["skus"]]:
                    entities["skus"].append({"sku_id": sid, "sku_name": row["sku_name"], "category": row["category"]})

        # 4. Categories
        cat_aliases = {
            "Rau lá": ["rau lá", "rau la"],
            "Rau củ": ["rau củ", "rau cu"],
            "Thịt heo": ["thịt heo", "thit heo", "thịt lợn"],
            "Thịt gà": ["thịt gà", "thit ga"],
            "Cá và hải sản": ["cá và hải sản", "ca va hai san", "hải sản", "hai san", "nhóm cá", "nhom ca"],
            "Trái cây": ["trái cây", "trai cay", "hoa quả"],
            "Trứng": ["trứng", "trung"],
        }
        for cat, kws in cat_aliases.items():
            if any(k in q for k in kws):
                if cat not in entities["categories"]:
                    entities["categories"].append(cat)

        if not entities["categories"] and not entities["skus"] and ctx.get("category") and ctx.get("category") != "ALL":
            entities["categories"].append(ctx["category"])

        # 5. Time parsing (tháng M/YYYY, quý Q/YYYY, năm YYYY)
        m_month = re.search(r"th[aá]ng\s*(\d{1,2})\s*(?:/|năm\s*|nam\s*|-)(\d{4})", q)
        m_qtr = re.search(r"qu[yý]\s*([1-4])\s*(?:/|năm\s*|nam\s*|-)(\d{4})", q)
        m_year = re.search(r"n[aă]m\s*(2024|2025)", q)

        if m_month:
            mo, yr = int(m_month.group(1)), int(m_month.group(2))
            if 1 <= mo <= 12 and yr in (2024, 2025):
                start = pd.Timestamp(year=yr, month=mo, day=1)
                end = start + pd.offsets.MonthEnd(1)
                entities["start_date"] = str(start.date())
                entities["end_date"] = str(end.date())
                entities["time_label"] = f"Tháng {mo:02d}/{yr}"
        elif m_qtr:
            qt, yr = int(m_qtr.group(1)), int(m_qtr.group(2))
            if yr in (2024, 2025):
                sm = (qt - 1) * 3 + 1
                start = pd.Timestamp(year=yr, month=sm, day=1)
                end = start + pd.offsets.QuarterEnd(1)
                entities["start_date"] = str(start.date())
                entities["end_date"] = str(end.date())
                entities["time_label"] = f"Quý {qt}/{yr}"
        elif m_year:
            yr = int(m_year.group(1))
            entities["start_date"] = f"{yr}-01-01"
            entities["end_date"] = f"{yr}-12-31"
            entities["time_label"] = f"Năm {yr}"
        elif entities["start_date"] or entities["end_date"]:
            entities["time_label"] = f"{entities['start_date'] or '2024-01-01'} → {entities['end_date'] or '2025-12-31'}"

        # 6. Day of week
        for k, v in DOW_MAP.items():
            if k in q:
                entities["dow"] = v
                break

        return entities

    # ── Guardrail Check ─────────────────────────────────────────────────────
    def check_guardrail(self, query: str, entities: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        q = norm_text(query)
        for kws, refusal_msg, reason in OUT_OF_SCOPE_RULES:
            if any(k in q for k in kws):
                return {
                    "refused": True,
                    "intent": "out_of_scope",
                    "answer": refusal_msg,
                    "evidence": {
                        "status": "refused",
                        "reason": reason,
                        "data_source": "Guardrail phạm vi dữ liệu BHX-SC-DA-02",
                        "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                        "tool_used": "scope_guardrail",
                    },
                }

        if entities.get("invalid_store"):
            return {
                "refused": True,
                "intent": "out_of_scope",
                "answer": f"Không tìm thấy cửa hàng **{entities['invalid_store']}** trong danh sách 50 cửa hàng thí điểm (từ `BHX001` đến `BHX050`). Vui lòng kiểm tra lại mã cửa hàng.",
                "evidence": {
                    "status": "refused",
                    "reason": f"Mã cửa hàng {entities['invalid_store']} không tồn tại",
                    "data_source": "stores.parquet (50 cửa hàng)",
                    "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                    "tool_used": "scope_guardrail",
                },
            }
        return None

    def _chat_with_gemini(self, query: str, history: Optional[List[Dict[str, Any]]] = None) -> Tuple[str, bool]:
        """Trò chuyện tự nhiên đa lượt bằng Gemini khi người dùng nhắn câu hỏi mở / chào hỏi / tư vấn chung."""
        if not self.gemini_key:
            return (
                "Xin chào! Tôi là **Trợ lý Kế hoạch Hàng tươi (FreshFlow AI)**. "
                "Bạn có thể trò chuyện tự do, hỏi kiến thức vận hành chuỗi cung ứng, hoặc hỏi trực tiếp số liệu 50 cửa hàng (hàng hủy, hết hàng, DC_A/DC_B, dự báo đặt hàng).",
                False,
            )
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.gemini_model}:generateContent?key={self.gemini_key}"
        system_prompt = (
            "Bạn là Trợ lý AI thông minh, thân thiện của nền tảng FreshFlow AI (dự án quản trị hàng tươi sống BHX-SC-DA-02).\n"
            "Người dùng có thể trò chuyện tự nhiên, chào hỏi, nhờ soạn thảo, hỏi kiến thức chung hoặc tư vấn vận hành bán lẻ/chuỗi cung ứng.\n"
            "Hãy trả lời tự nhiên, nhiệt tình, súc tích bằng tiếng Việt như một trợ lý AI chuyên nghiệp.\n"
            "Lưu ý quan trọng: Nếu người dùng hỏi số liệu cụ thể của 50 cửa hàng thí điểm mà chưa qua công cụ truy vấn, "
            "TUYỆT ĐỐI KHÔNG tự bịa số liệu; hãy hướng dẫn họ nêu rõ cửa hàng/nhóm hàng/thời gian để hệ thống tra cứu bằng dữ liệu thật."
        )
        contents = []
        for h in (history or [])[-8:]:
            role = "user" if h.get("role") == "user" else "model"
            txt = str(h.get("content", "")).strip()
            if txt:
                contents.append({"role": role, "parts": [{"text": txt[:1200]}]})
        contents.append({"role": "user", "parts": [{"text": query}]})

        try:
            resp = requests.post(
                url,
                json={
                    "system_instruction": {"parts": [{"text": system_prompt}]},
                    "contents": contents,
                    "generationConfig": {"temperature": 0.65, "maxOutputTokens": 700},
                },
                timeout=14,
            )
            if resp.status_code == 200:
                data = resp.json()
                text = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                    .strip()
                )
                if text:
                    return text, True
        except Exception:
            pass
        return (
            "Chào bạn! Tôi đã nhận được tin nhắn của bạn. Hiện kết nối Gemini đang bận trong giây lát, "
            "nhưng tôi vẫn có thể tra cứu ngay số liệu hàng hủy, hết hàng, so sánh cửa hàng/DC hoặc đề xuất đặt hàng cho bạn!",
            False,
        )

    @staticmethod
    def _is_data_query(q: str, entities: Dict[str, Any]) -> bool:
        """Phân biệt câu hỏi cần truy vấn dữ liệu dự án vs trò chuyện tự do."""
        data_keywords = [
            "tỷ lệ", "ty le", "hàng hủy", "hang huy", "hủy", "huy ", "hết hàng", "het hang", "stockout",
            "doanh thu", "doanh số", "doanh so", "số lượng", "so luong", "lượng bán", "luong ban", "lượng nhập", "luong nhap",
            "bao nhiêu", "bao nhieu", "cao nhất", "cao nhat", "thấp nhất", "thap nhat", "nhiều nhất", "nhieu nhat",
            "top ", "xếp hạng", "xep hang", "so sánh", "so sanh", "chênh lệch", "chenh lech",
            "wape", "bias", "mô hình", "mo hinh", "backtest", "dự báo", "du bao", "tiết kiệm", "tiet kiem",
            "đặt hàng", "dat hang", "đề xuất đặt", "de xuat dat", "nên đặt", "nen dat",
            "dc_a", "dc_b", "giao trễ", "giao tre", "phút trễ", "phut tre", "trễ hơn", "tre hon",
            "mùa mưa", "mua mua", "mùa khô", "mua kho", "mưa lớn", "mua lon", "thời tiết", "thoi tiet",
            "khuyến mãi", "khuyen mai", "ăn mòn", "an mon", "giảm giá", "giam gia",
            "ưu tiên", "uu tien", "can thiệp", "can thiep", "kiểm tra cửa hàng", "kiem tra cua hang",
            "vì sao", "vi sao", "tại sao", "tai sao", "nguyên nhân", "nguyen nhan", "toàn kỳ", "toan ky",
            "năm 2024", "nam 2024", "năm 2025", "nam 2025", "tháng ", "thang ", "quý ", "quy ",
        ]
        if entities["stores"] or entities["skus"] or entities["categories"] or entities["dcs"]:
            if any(k in q for k in data_keywords):
                return True
        return any(k in q for k in data_keywords)

    # ── Main Query Execution ────────────────────────────────────────────────
    def answer(self, query: str, ctx_filters: Optional[Dict[str, Any]] = None, history: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        t0 = time.time()
        q = norm_text(query)
        entities = self.extract_entities(query, ctx_filters)

        # Step 1: Guardrail
        refusal = self.check_guardrail(query, entities)
        if refusal:
            refusal["latency_ms"] = round((time.time() - t0) * 1000, 1)
            refusal["llm_mode"] = self.llm_provider
            return refusal

        # Step 1.5: General conversational chatbot route (greetings, chitchat, advice, open-ended questions)
        if not self._is_data_query(q, entities):
            chat_text, llm_used = self._chat_with_gemini(query, history=history)
            return {
                "intent": "general_chat",
                "answer": chat_text,
                "evidence": {
                    "tool_used": "gemini_conversational_chat",
                    "scope": "Trò chuyện tự do / Tư vấn chung",
                    "data_source": f"Gemini ({self.gemini_model})" if llm_used else "Chế độ hội thoại nội bộ",
                    "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                },
                "refused": False,
                "latency_ms": round((time.time() - t0) * 1000, 1),
                "llm_mode": self.llm_provider if llm_used else "deterministic_tool_engine",
                "entities": entities,
            }

        # Step 2: Route to exact analytical tool
        # 2a. Order recommendation / forecast
        if any(k in q for k in ["nên đặt bao nhiêu", "nen dat bao nhieu", "đề xuất đặt", "de xuat dat", "ngày mai đặt", "ngay mai dat", "lượng đặt", "luong dat", "dự báo", "du bao"]) and not any(k in q for k in ["wape", "sai số mô hình", "hiệu quả mô hình"]):
            res = self._tool_order_recommendation(q, entities)
        # 2b. Model metrics / WAPE / savings
        elif any(k in q for k in ["wape", "mô hình dự báo", "mo hinh du bao", "tiết kiệm", "tiet kiem", "bias", "sai số mô hình", "backtest"]):
            res = self._tool_model_metrics(q, entities)
        # 2c. Priority / Top 10 / kiểm tra cửa hàng nào trước
        elif any(k in q for k in ["ưu tiên", "uu tien", "kiểm tra cửa hàng nào", "kiem tra cua hang nao", "can thiệp trước", "can thiep truoc", "top 10"]):
            res = self._tool_priority_list(q, entities)
        # 2d. DC comparison / delivery delay
        elif any(k in q for k in ["dc_a", "dc_b", "hai dc", "trung tâm phân phối", "giao hàng trễ", "giao trễ", "trễ hơn 90", "phút trễ"]):
            res = self._tool_compare_dc(q, entities)
        # 2e. Weather / Rainy vs Dry season
        elif any(k in q for k in ["mùa mưa", "mua mua", "mùa khô", "mua kho", "thời tiết", "thoi tiet", "mưa lớn", "mua lon", "nắng nóng"]):
            res = self._tool_compare_weather(q, entities)
        # 2f. Promotion / cannibalization
        elif any(k in q for k in ["khuyến mãi", "khuyen mai", "ăn mòn", "an mon", "giảm giá", "giam gia", "promo"]):
            res = self._tool_promo_analysis(q, entities)
        # 2g. Compare 2+ stores
        elif len(entities["stores"]) >= 2 and any(k in q for k in ["so sánh", "so sanh", "hay", "và", "vs", "cao hơn", "nhiều hơn"]):
            res = self._tool_compare_stores(q, entities)
        # 2h. Root cause / Why ("vì sao", "nguyên nhân", "tại sao")
        elif any(k in q for k in ["vì sao", "vi sao", "tại sao", "tai sao", "nguyên nhân", "nguyen nhan", "yếu tố nào", "yeu to nao"]):
            res = self._tool_root_cause(q, entities)
        # 2i. Ranking: highest / lowest store or category
        elif any(k in q for k in ["cửa hàng nào", "cua hang nao", "nhóm hàng nào", "nhom hang nao", "mặt hàng nào", "mat hang nao", "cao nhất", "cao nhat", "nhiều nhất", "nhieu nhat", "thấp nhất", "top "]):
            res = self._tool_ranking(q, entities)
        # 2j. Compare 2024 vs 2025
        elif "2024" in q and "2025" in q and any(k in q for k in ["so sánh", "so sanh", "vs", "giữa", "giua"]):
            res = self._tool_compare_years(q, entities)
        # 2k. Default: KPI lookup on filtered slice
        else:
            res = self._tool_kpi_lookup(q, entities)

        # Step 3: Optional grounded LLM synthesis (never alters refusal or invents numbers)
        use_llm = bool(self.gemini_key) and not os.environ.get("DISABLE_LLM_SYNTHESIS")
        llm_used = False
        if use_llm:
            res["answer"], llm_used = self._synthesize_with_gemini(query, res["answer"], res.get("evidence", {}))

        res["refused"] = False
        res["latency_ms"] = round((time.time() - t0) * 1000, 1)
        res["llm_mode"] = self.llm_provider if llm_used else "deterministic_tool_engine"
        res["entities"] = entities
        return res

    # ── TOOLS ───────────────────────────────────────────────────────────────
    def _filter_df(self, entities: Dict[str, Any]) -> pd.DataFrame:
        df = self.ds.fact
        mask = pd.Series(True, index=df.index)
        if entities.get("start_date"):
            mask &= df["date"] >= pd.Timestamp(entities["start_date"])
        if entities.get("end_date"):
            mask &= df["date"] <= pd.Timestamp(entities["end_date"])
        if entities.get("stores"):
            mask &= df["store_id"].isin(entities["stores"])
        if entities.get("categories"):
            mask &= df["category"].isin(entities["categories"])
        if entities.get("skus"):
            mask &= df["sku_id"].isin([s["sku_id"] for s in entities["skus"]])
        if entities.get("dcs"):
            mask &= df["dc_id"].isin(entities["dcs"])
        if entities.get("dow") is not None:
            mask &= df["dow"] == entities["dow"]
        return df.loc[mask]

    def _scope_str(self, entities: Dict[str, Any]) -> str:
        parts = []
        if entities["stores"]:
            parts.append("Cửa hàng: " + ", ".join(entities["stores"]))
        else:
            parts.append("Toàn bộ 50 cửa hàng")
        if entities["skus"]:
            parts.append("SKU: " + ", ".join(f"{s['sku_id']} ({s['sku_name']})" for s in entities["skus"]))
        elif entities["categories"]:
            parts.append("Nhóm hàng: " + ", ".join(entities["categories"]))
        else:
            parts.append("40 SKU hàng tươi")
        if entities["dow"] is not None:
            parts.append(f"Ngày: {DOW_LABELS[entities['dow']]}")
        parts.append(f"Giai đoạn: {entities['time_label']}")
        return " | ".join(parts)

    def _tool_kpi_lookup(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        sub = self._filter_df(entities)
        if len(sub) == 0:
            return {
                "intent": "kpi_lookup",
                "answer": f"Không có dữ liệu giao dịch trong phạm vi ({self._scope_str(entities)}). Lưu ý cửa hàng mở năm 2025 chỉ có dữ liệu từ ngày khai trương.",
                "evidence": {"tool_used": "tool_kpi_lookup", "rows_scanned": 0, "scope": self._scope_str(entities), "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S")},
            }
        rec_qty = int(sub["received_qty"].sum())
        waste_qty = int(sub["waste_qty"].sum())
        sold_qty = int(sub["units_sold"].sum())
        waste_val = float(sub["waste_value"].sum())
        rec_val = float(sub["received_value"].sum())
        rev = float(sub["revenue"].sum())
        so_rows = int(sub["stockout"].sum())
        n_rows = int(len(sub))
        wr_qty = waste_qty / rec_qty if rec_qty else 0.0
        wr_val = waste_val / rec_val if rec_val else 0.0
        so_rate = so_rows / n_rows if n_rows else 0.0

        scope = self._scope_str(entities)
        ans = (
            f"Kết quả tra cứu trong phạm vi **{scope}** ({n_rows:,} bản ghi):\n\n"
            f"- **Tỷ lệ hàng hủy (theo lượng):** **{wr_qty*100:.2f}%** ({waste_qty:,} / {rec_qty:,} đơn vị)\n"
            f"- **Giá trị hàng hủy (giá vốn):** **{fmt_vnd(waste_val)}** (tỷ lệ theo giá vốn: {wr_val*100:.2f}%)\n"
            f"- **Tỷ lệ hết hàng:** **{so_rate*100:.2f}%** ({so_rows:,} / {n_rows:,} lượt mở bán)\n"
            f"- **Tổng bán ra & doanh thu:** {sold_qty:,} đơn vị | {fmt_vnd(rev)}"
        )
        return {
            "intent": "kpi_lookup",
            "answer": ans,
            "evidence": {
                "tool_used": "tool_kpi_lookup",
                "scope": scope,
                "formula": "Tỷ lệ hủy = Σ waste_qty / Σ received_qty; Giá trị hủy = Σ (waste_qty × unit_cost); Tỷ lệ hết hàng = Số dòng stockout / Tổng dòng mở bán",
                "data_source": "fact_daily.parquet (dữ liệu sạch BHX-SC-DA-02)",
                "rows_scanned": n_rows,
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "metrics": {
                    "waste_rate_qty_pct": round(wr_qty * 100, 2),
                    "waste_qty": waste_qty,
                    "received_qty": rec_qty,
                    "waste_value_vnd": round(waste_val, 0),
                    "stockout_rate_pct": round(so_rate * 100, 2),
                    "revenue_vnd": round(rev, 0),
                },
            },
        }

    def _tool_compare_stores(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        sub = self._filter_df(entities)
        agg = sub.groupby("store_id", observed=True).agg(
            received_qty=("received_qty", "sum"),
            waste_qty=("waste_qty", "sum"),
            waste_value=("waste_value", "sum"),
            revenue=("revenue", "sum"),
            stockout_rate=("stockout", "mean"),
            rows=("stockout", "count"),
        ).reset_index()
        agg["waste_rate"] = agg["waste_qty"] / agg["received_qty"].clip(lower=1)
        agg = agg.sort_values("waste_rate", ascending=False)
        rows = agg.to_dict(orient="records")

        lines = [f"So sánh cửa hàng trong phạm vi **{self._scope_str(entities)}**:\n"]
        for r in rows:
            lines.append(
                f"- **{r['store_id']}**: Tỷ lệ hủy **{r['waste_rate']*100:.2f}%** ({int(r['waste_qty']):,} đv, {fmt_vnd(r['waste_value'])}), Tỷ lệ hết hàng **{r['stockout_rate']*100:.2f}%**, Doanh thu {fmt_vnd(r['revenue'])}."
            )
        if len(rows) >= 2:
            diff_pp = (rows[0]["waste_rate"] - rows[1]["waste_rate"]) * 100
            lines.append(f"\n→ **{rows[0]['store_id']}** có tỷ lệ hủy cao hơn **{rows[1]['store_id']}** là **{diff_pp:.2f} điểm %**.")

        return {
            "intent": "compare_stores",
            "answer": "\n".join(lines),
            "evidence": {
                "tool_used": "tool_compare_stores",
                "scope": self._scope_str(entities),
                "formula": "So sánh tỷ lệ hủy = Σ waste_qty / Σ received_qty và tỷ lệ hết hàng trên cùng khoảng thời gian",
                "data_source": "fact_daily.parquet",
                "rows_scanned": int(len(sub)),
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "table": [
                    {
                        "store_id": r["store_id"],
                        "waste_rate_pct": round(r["waste_rate"] * 100, 2),
                        "waste_value_vnd": round(r["waste_value"], 0),
                        "stockout_rate_pct": round(r["stockout_rate"] * 100, 2),
                    }
                    for r in rows
                ],
            },
        }

    def _tool_compare_dc(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        deliv = self.ds.deliveries
        mask = ~deliv["arrival_missing"]
        if entities.get("start_date"):
            mask &= deliv["date"] >= pd.Timestamp(entities["start_date"])
        if entities.get("end_date"):
            mask &= deliv["date"] <= pd.Timestamp(entities["end_date"])
        dsub = deliv.loc[mask]

        agg = dsub.groupby("dc_id").agg(
            trips=("delivery_id", "count"),
            avg_late_min=("late_min", "mean"),
            late_30_rate=("late_30", "mean"),
            late_90_rate=("late_90", "mean"),
        ).reset_index()

        # Also get waste rate by DC from fact_daily
        fsub = self._filter_df({**entities, "dcs": []})
        w_dc = fsub.groupby("dc_id", observed=True).agg(
            waste_qty=("waste_qty", "sum"),
            received_qty=("received_qty", "sum"),
            waste_value=("waste_value", "sum"),
        ).reset_index()
        w_dc["waste_rate"] = w_dc["waste_qty"] / w_dc["received_qty"].clip(lower=1)
        merged = agg.merge(w_dc, on="dc_id", how="left")

        lines = [f"So sánh hiệu suất giao hàng **DC_A vs DC_B** ({entities['time_label']}):\n"]
        for _, r in merged.iterrows():
            lines.append(
                f"- **{r['dc_id']}** ({int(r['trips']):,} chuyến hợp lệ): Trễ TB **{r['avg_late_min']:.1f} phút**, trễ >30p: **{r['late_30_rate']*100:.2f}%**, trễ >90p: **{r['late_90_rate']*100:.2f}%** | Tỷ lệ hủy tại các CH nhận hàng: **{r['waste_rate']*100:.2f}%**."
            )
        winner = merged.sort_values("late_90_rate", ascending=False).iloc[0]
        lines.append(
            f"\n→ **{winner['dc_id']}** có tỷ lệ giao trễ >90 phút cao hơn (**{winner['late_90_rate']*100:.2f}%**). Lưu ý: dữ liệu xác nhận mối liên hệ chặt trong cùng cửa hàng (r nội bộ > 0), nhưng hai DC phục vụ tập cửa hàng khác nhau nên cần kết hợp thử nghiệm điều chỉnh giờ giao để khẳng định nhân quả."
        )
        return {
            "intent": "compare_dc",
            "answer": "\n".join(lines),
            "evidence": {
                "tool_used": "tool_compare_dc",
                "scope": f"DC_A vs DC_B | {entities['time_label']}",
                "formula": "Phút trễ = actual_arrival − planned_arrival (loại chuyến arrival_missing=1); Tỷ lệ trễ >90p = số chuyến late_min > 90 / tổng chuyến hợp lệ",
                "data_source": "deliveries.parquet & fact_daily.parquet",
                "rows_scanned": int(len(dsub)),
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "table": [
                    {
                        "dc_id": str(r["dc_id"]),
                        "trips": int(r["trips"]),
                        "avg_late_min": round(float(r["avg_late_min"]), 1),
                        "late_90_pct": round(float(r["late_90_rate"]) * 100, 2),
                        "waste_rate_pct": round(float(r["waste_rate"]) * 100, 2),
                    }
                    for _, r in merged.iterrows()
                ],
            },
        }

    def _tool_compare_weather(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        sub = self._filter_df(entities)
        sub = sub[~sub["rain_imputed"]]
        if any(k in q for k in ["mưa lớn", "mua lon", "ngày mưa", "ngay mua"]):
            col, lbl_t, lbl_f = "heavy_rain", "Ngày mưa lớn (≥15mm)", "Ngày không mưa lớn (<15mm)"
        else:
            col, lbl_t, lbl_f = "rain_season", "Mùa mưa (Tháng 5–11)", "Mùa khô (Tháng 12–4)"

        agg = sub.groupby(col).agg(
            received_qty=("received_qty", "sum"),
            units_sold=("units_sold", "sum"),
            waste_qty=("waste_qty", "sum"),
            waste_value=("waste_value", "sum"),
            rows=("stockout", "count"),
        )
        agg["waste_rate"] = agg["waste_qty"] / agg["received_qty"].clip(lower=1)
        agg["avg_sold"] = agg["units_sold"] / agg["rows"]
        agg["avg_rec"] = agg["received_qty"] / agg["rows"]

        rt = agg.loc[True] if True in agg.index else None
        rf = agg.loc[False] if False in agg.index else None
        if rt is None or rf is None:
            return self._tool_kpi_lookup(q, entities)

        diff_pp = (rt["waste_rate"] - rf["waste_rate"]) * 100
        dem_drop = (rf["avg_sold"] - rt["avg_sold"]) / rf["avg_sold"] * 100 if rf["avg_sold"] else 0
        rec_adj = (rf["avg_rec"] - rt["avg_rec"]) / rf["avg_rec"] * 100 if rf["avg_rec"] else 0
        ans = (
            f"Phân tích ảnh hưởng thời tiết (**{self._scope_str(entities)}**, loại bỏ 11 ngày thiếu dữ liệu mưa):\n\n"
            f"- **{lbl_t}:** Tỷ lệ hủy **{rt['waste_rate']*100:.2f}%** ({fmt_vnd(rt['waste_value'])}), bán TB {rt['avg_sold']:.2f} đv/dòng, nhập TB {rt['avg_rec']:.2f} đv/dòng.\n"
            f"- **{lbl_f}:** Tỷ lệ hủy **{rf['waste_rate']*100:.2f}%** ({fmt_vnd(rf['waste_value'])}), bán TB {rf['avg_sold']:.2f} đv/dòng, nhập TB {rf['avg_rec']:.2f} đv/dòng.\n"
            f"- **Chênh lệch:** Tỷ lệ hủy cao hơn **{diff_pp:+.2f} điểm %**. Sức bán thay đổi **{dem_drop:+.1f}%** nhưng lượng nhập chỉ điều chỉnh **{rec_adj:+.1f}%**, cho thấy phần lớn hủy tăng thêm đến từ đặt hàng chưa thích ứng theo dự báo thời tiết."
        )
        return {
            "intent": "compare_weather",
            "answer": ans,
            "evidence": {
                "tool_used": "tool_compare_weather",
                "scope": self._scope_str(entities),
                "formula": "So sánh tỷ lệ hủy = Σ waste_qty / Σ received_qty giữa 2 trạng thái thời tiết (loại cờ rain_imputed=1)",
                "data_source": "fact_daily.parquet & weather.parquet",
                "rows_scanned": int(len(sub)),
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "metrics": {
                    "true_waste_rate_pct": round(float(rt["waste_rate"]) * 100, 2),
                    "false_waste_rate_pct": round(float(rf["waste_rate"]) * 100, 2),
                    "diff_pp": round(float(diff_pp), 2),
                },
            },
        }

    def _tool_promo_analysis(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        p5 = self.ds.diagnostics.get("q5_promo", {})
        if not p5:
            return self._tool_kpi_lookup(q, entities)
        ans = (
            f"Đánh giá hiệu quả khuyến mãi & ăn mòn (Q5 – 170 chương trình KM, toàn kỳ 2024–2025):\n\n"
            f"- **Doanh số tăng thêm ở SKU khuyến mãi:** +{p5['promo_gain_units']:,.0f} đv ({fmt_vnd(p5['promo_gain_rev'])})\n"
            f"- **Doanh số bị ăn mòn ở SKU cùng nhóm:** -{p5['sibling_loss_units']:,.0f} đv ({fmt_vnd(p5['sibling_loss_rev'])})\n"
            f"- **Tỷ lệ ăn mòn:** **{p5['cannibalization_rate_units']*100:.1f}%** theo sản lượng | **{p5['cannibalization_rate_rev']*100:.1f}%** theo doanh thu\n"
            f"- **Hiệu quả ròng toàn nhóm hàng:** {p5['net_gain_units']:+,.0f} đv (**{fmt_vnd(p5['net_gain_rev'])}**)\n\n"
            f"→ Khuyến mãi không tự động làm tăng doanh thu ròng mạnh như nhận định ban đầu do hiệu ứng ăn mòn nội bộ cao. Cần ưu tiên mức giảm vừa phải và tránh chạy KM đồng loạt cho nhóm hàng dễ thay thế."
        )
        return {
            "intent": "promo_analysis",
            "answer": ans,
            "evidence": {
                "tool_used": "tool_promo_analysis",
                "scope": "170 chương trình khuyến mãi | Toàn kỳ 2024–2025",
                "formula": "Tỷ lệ ăn mòn = Doanh số giảm của SKU cùng nhóm không KM / Doanh số tăng của SKU chạy KM (so với đối chứng ngày không KM cùng CH–SKU)",
                "data_source": "fact_daily.parquet & promotions.parquet (diagnostics.json)",
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "metrics": {
                    "cannibalization_rate_units_pct": round(p5["cannibalization_rate_units"] * 100, 1),
                    "cannibalization_rate_rev_pct": round(p5["cannibalization_rate_rev"] * 100, 1),
                    "net_gain_rev_vnd": p5["net_gain_rev"],
                },
            },
        }

    def _tool_root_cause(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        sub = self._filter_df(entities)
        if len(sub) == 0:
            return self._tool_kpi_lookup(q, entities)
        wr = sub["waste_qty"].sum() / max(1, sub["received_qty"].sum())
        so = float(sub["stockout"].mean())
        w_val = float(sub["waste_value"].sum())
        avg_late = float(sub["late_min"].dropna().mean()) if sub["late_min"].notna().any() else None
        late90 = float(sub["late_90"].mean())
        is_new = bool(sub["new_store"].iloc[0]) if len(entities["stores"]) == 1 else False
        dc_id = str(sub["dc_id"].iloc[0]) if len(entities["stores"]) == 1 else "DC_A & DC_B"

        # Compare DOW waste rate inside slice
        dow_w = sub.groupby("dow").agg(w=("waste_qty", "sum"), r=("received_qty", "sum"))
        dow_w["wr"] = dow_w["w"] / dow_w["r"].clip(lower=1)
        worst_dow = int(dow_w["wr"].idxmax())
        worst_dow_wr = float(dow_w["wr"].max())

        # Heavy rain effect inside slice
        hr_w = sub[~sub["rain_imputed"]].groupby("heavy_rain").agg(w=("waste_qty", "sum"), r=("received_qty", "sum"))
        hr_w["wr"] = hr_w["w"] / hr_w["r"].clip(lower=1)
        rain_diff = (float(hr_w.loc[True, "wr"]) - float(hr_w.loc[False, "wr"])) * 100 if (True in hr_w.index and False in hr_w.index) else 0.0

        reasons = []
        if is_new:
            reasons.append("1. **Cửa hàng mới khai trương năm 2025:** Lượng cấp hàng ban đầu cao hơn tốc độ bán thực tế.")
        if avg_late is not None and avg_late > 35:
            reasons.append(f"2. **Giao hàng từ {dc_id} trễ:** Phút trễ TB **{avg_late:.1f} phút**, tỷ lệ trễ >90p đạt **{late90*100:.1f}%**, rút ngắn khung giờ bán sáng.")
        reasons.append(f"3. **Đặt hàng lệch nhịp theo thứ trong tuần:** Tỷ lệ hủy cao nhất rơi vào **{DOW_LABELS[worst_dow]}** (**{worst_dow_wr*100:.2f}%**), trong khi tỷ lệ hết hàng trung bình là **{so*100:.2f}%** (vừa dư ngày này vừa thiếu ngày khác).")
        if rain_diff > 0.5:
            reasons.append(f"4. **Chưa điều chỉnh đặt hàng ngày mưa lớn:** Ngày mưa ≥15mm làm tỷ lệ hủy tăng thêm **+{rain_diff:.2f} điểm %**.")

        ans = (
            f"Phân tích nguyên nhân hàng hủy cho **{self._scope_str(entities)}** "
            f"(Tỷ lệ hủy: **{wr*100:.2f}%**, Giá trị hủy: **{fmt_vnd(w_val)}**):\n\n"
            + "\n".join(reasons)
            + "\n\n*Lưu ý phương pháp: Các yếu tố trên được rút ra từ đối chiếu thống kê trên dữ liệu thực tế; riêng tác động giao trễ là mối liên hệ chặt trong nội bộ cửa hàng nhưng chưa tách được yếu tố bảo quản tại quầy.*"
        )
        return {
            "intent": "root_cause",
            "answer": ans,
            "evidence": {
                "tool_used": "tool_root_cause",
                "scope": self._scope_str(entities),
                "formula": "Phân rã tỷ lệ hủy theo thứ trong tuần, mưa lớn, phút trễ giao hàng và tuổi cửa hàng",
                "data_source": "fact_daily.parquet",
                "rows_scanned": int(len(sub)),
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "metrics": {
                    "waste_rate_pct": round(wr * 100, 2),
                    "stockout_rate_pct": round(so * 100, 2),
                    "avg_late_min": round(avg_late, 1) if avg_late is not None else None,
                    "worst_dow": DOW_LABELS[worst_dow],
                    "worst_dow_waste_rate_pct": round(worst_dow_wr * 100, 2),
                },
            },
        }

    def _tool_order_recommendation(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        recs = self.ds.next_recs
        if recs.empty:
            return {
                "intent": "order_recommendation",
                "answer": "Chưa có kết quả dự báo ngày kế tiếp từ mô hình LightGBM.",
                "evidence": {"tool_used": "tool_order_recommendation", "status": "no_model"},
            }
        sub = recs.copy()
        if entities["stores"]:
            sub = sub[sub["store_id"].isin(entities["stores"])]
        if entities["skus"]:
            sub = sub[sub["sku_id"].isin([s["sku_id"] for s in entities["skus"]])]
        elif entities["categories"]:
            sub = sub[sub["category"].isin(entities["categories"])]

        if len(sub) == 0:
            return {
                "intent": "order_recommendation",
                "answer": f"Không tìm thấy bản ghi đề xuất đặt hàng cho phạm vi {self._scope_str(entities)}.",
                "evidence": {"tool_used": "tool_order_recommendation", "rows_scanned": 0},
            }

        target_date = str(sub["date"].iloc[0].date())
        if len(sub) <= 5:
            lines = [f"Đề xuất đặt hàng cho ngày **{target_date}** (mô hình LightGBM + hệ số an toàn 1.04):\n"]
            for _, r in sub.iterrows():
                lines.append(
                    f"- **{r['store_id']} – {r['sku_name']} ({r['sku_id']})**: Dự báo nhu cầu **{r['forecast_qty']:.1f} đv** "
                    f"(khoảng tin cậy 80%: {r['pred_lower']:.1f}–{r['pred_upper']:.1f}), tồn đầu ngày: {int(r['opening_qty'])}, "
                    f"**Đề xuất đặt: {int(r['recommended_order_qty'])} đv** | Rủi ro hủy: {r['waste_risk']}, Rủi ro hết hàng: {r['stockout_risk']}."
                )
        else:
            tot_order = int(sub["recommended_order_qty"].sum())
            tot_fc = float(sub["forecast_qty"].sum())
            top5 = sub.sort_values("recommended_order_qty", ascending=False).head(5)
            lines = [
                f"Tổng hợp đề xuất đặt hàng ngày **{target_date}** ({len(sub):,} cặp CH–SKU trong phạm vi lọc):\n",
                f"- **Tổng nhu cầu dự báo:** {tot_fc:,.1f} đơn vị | **Tổng lượng đặt đề xuất:** **{tot_order:,} đơn vị**.",
                "- **Top 5 mục đặt nhiều nhất:**",
            ]
            for _, r in top5.iterrows():
                lines.append(f"  + {r['store_id']} – {r['sku_name']}: đặt **{int(r['recommended_order_qty'])} đv** (dự báo {r['forecast_qty']:.1f}, KTC {r['pred_lower']:.1f}–{r['pred_upper']:.1f})")

        lines.append("\n*Giả định: Dùng dự báo LightGBM với hệ số chính sách 1.04 đã hiệu chỉnh trên tập Validation; không tự động gửi đơn hàng khi chưa có phê duyệt.*")
        return {
            "intent": "order_recommendation",
            "answer": "\n".join(lines),
            "evidence": {
                "tool_used": "tool_order_recommendation",
                "scope": f"Ngày đặt: {target_date} | {len(sub)} cặp CH–SKU",
                "formula": "Lượng đặt = max(0, round(Dự báo LightGBM × 1.04) − Tồn đầu ngày khả dụng [nếu hạn dùng > 1 ngày])",
                "data_source": "next_day_recommendations.parquet (LightGBM Hạng mục D)",
                "rows_scanned": int(len(sub)),
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "table": sub[["store_id", "sku_id", "sku_name", "forecast_qty", "pred_lower", "pred_upper", "recommended_order_qty", "waste_risk", "stockout_risk"]].head(10).to_dict(orient="records"),
            },
        }

    def _tool_priority_list(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        top10 = self.ds.diagnostics.get("q8_top10", [])
        n_show = 5 if "top 5" in q or "5 cặp" in q else (3 if "3 cặp" in q or "top 3" in q else 5)
        lines = [f"Danh sách **Top {n_show} cặp Cửa hàng – Nhóm hàng cần ưu tiên can thiệp trước** (theo chỉ số ưu tiên tổng hợp Hạng mục E):\n"]
        for r in top10[:n_show]:
            lines.append(
                f"{r['rank']}. **{r['store_id']} ({r['district']}) – {r['category']}** | Điểm ưu tiên: **{r['priority_score']}/100** | "
                f"Giá trị hủy: **{fmt_vnd(r['waste_value'])}** (tỷ lệ {r['waste_rate']*100:.2f}%, hết hàng {r['stockout_rate']*100:.2f}%)\n"
                f"   - *Nguyên nhân:* {r['primary_cause']}\n"
                f"   - *Đề xuất:* {r['recommended_action']}"
            )
        return {
            "intent": "priority_list",
            "answer": "\n".join(lines),
            "evidence": {
                "tool_used": "tool_priority_list",
                "scope": "Toàn bộ 50 cửa hàng × 7 nhóm hàng (2024–2025)",
                "formula": "Điểm ưu tiên = 45% Giá trị hủy + 25% Tỷ lệ hủy (Empirical Bayes) + 15% Tỷ lệ hết hàng + 15% Xu hướng tăng 90 ngày",
                "data_source": "diagnostics.json (Q8)",
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "table": top10[:n_show],
            },
        }

    def _tool_ranking(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        sub = self._filter_df(entities)
        if len(sub) == 0:
            return self._tool_kpi_lookup(q, entities)
        by_col = "store_id"
        if any(k in q for k in ["nhóm hàng nào", "nhom hang nao"]):
            by_col = "category"
        elif any(k in q for k in ["mặt hàng nào", "mat hang nao", "sku nào"]):
            by_col = "sku_name"

        agg = sub.groupby(by_col, observed=True).agg(
            received_qty=("received_qty", "sum"),
            waste_qty=("waste_qty", "sum"),
            waste_value=("waste_value", "sum"),
            stockout_rate=("stockout", "mean"),
            rows=("stockout", "count"),
        ).reset_index()
        agg["waste_rate"] = agg["waste_qty"] / agg["received_qty"].clip(lower=1)

        if any(k in q for k in ["hết hàng", "het hang", "stockout"]):
            metric_col, metric_lbl = "stockout_rate", "Tỷ lệ hết hàng"
        elif any(k in q for k in ["giá trị", "gia tri", "tiền hủy", "tien huy"]):
            metric_col, metric_lbl = "waste_value", "Giá trị hàng hủy"
        else:
            metric_col, metric_lbl = "waste_rate", "Tỷ lệ hàng hủy"

        asc = any(k in q for k in ["thấp nhất", "thap nhat", "ít nhất", "it nhat"])
        agg = agg.sort_values(metric_col, ascending=asc).head(5)

        lines = [f"Top 5 theo **{metric_lbl}** ({'thấp nhất' if asc else 'cao nhất'}) trong phạm vi **{self._scope_str(entities)}**:\n"]
        for i, (_, r) in enumerate(agg.iterrows(), 1):
            lines.append(
                f"{i}. **{r[by_col]}**: Tỷ lệ hủy **{r['waste_rate']*100:.2f}%** | Giá trị hủy **{fmt_vnd(r['waste_value'])}** | Tỷ lệ hết hàng **{r['stockout_rate']*100:.2f}%**"
            )
        return {
            "intent": "ranking",
            "answer": "\n".join(lines),
            "evidence": {
                "tool_used": "tool_ranking",
                "scope": self._scope_str(entities),
                "formula": f"Xếp hạng theo {metric_lbl} trên tập dữ liệu lọc",
                "data_source": "fact_daily.parquet",
                "rows_scanned": int(len(sub)),
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "table": [
                    {
                        by_col: str(r[by_col]),
                        "waste_rate_pct": round(float(r["waste_rate"]) * 100, 2),
                        "waste_value_vnd": round(float(r["waste_value"]), 0),
                        "stockout_rate_pct": round(float(r["stockout_rate"]) * 100, 2),
                    }
                    for _, r in agg.iterrows()
                ],
            },
        }

    def _tool_compare_years(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        sub = self._filter_df({**entities, "start_date": None, "end_date": None})
        agg = sub.groupby("year").agg(
            received_qty=("received_qty", "sum"),
            waste_qty=("waste_qty", "sum"),
            waste_value=("waste_value", "sum"),
            stockout_rate=("stockout", "mean"),
            revenue=("revenue", "sum"),
        )
        agg["waste_rate"] = agg["waste_qty"] / agg["received_qty"].clip(lower=1)
        lines = [f"So sánh **năm 2024 vs năm 2025** ({self._scope_str({**entities, 'time_label': '2024 vs 2025'})}):\n"]
        for yr, r in agg.iterrows():
            lines.append(
                f"- **Năm {yr}:** Tỷ lệ hủy **{r['waste_rate']*100:.2f}%** ({int(r['waste_qty']):,} đv, {fmt_vnd(r['waste_value'])}), Tỷ lệ hết hàng **{r['stockout_rate']*100:.2f}%**, Doanh thu {fmt_vnd(r['revenue'])}."
            )
        return {
            "intent": "compare_years",
            "answer": "\n".join(lines),
            "evidence": {
                "tool_used": "tool_compare_years",
                "scope": "So sánh 2024 vs 2025",
                "formula": "Tỷ lệ hủy = Σ waste_qty / Σ received_qty theo từng năm",
                "data_source": "fact_daily.parquet",
                "rows_scanned": int(len(sub)),
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
            },
        }

    def _tool_model_metrics(self, q: str, entities: Dict[str, Any]) -> Dict[str, Any]:
        fs = self.ds.forecast_summary
        if not fs:
            return {"intent": "model_metrics", "answer": "Chưa có dữ liệu kết quả mô hình.", "evidence": {}}
        mc = fs["model_comparison"]
        sim = fs["simulation_8w"]
        cur = next(m for m in mc if m["model_code"] == "current_rule")
        lgb_m = next(m for m in mc if m["model_code"] == "lgbm_raw")
        ans = (
            f"Kết quả kiểm định mô hình dự báo trên **8 tuần cuối năm 2025 chưa từng thấy** ({fs['split']['test_start']} → {fs['split']['test_end']}):\n\n"
            f"- **Quy tắc hiện tại:** WAPE = **{cur['wape']*100:.2f}%**, Bias = {cur['bias']*100:+.2f}%\n"
            f"- **LightGBM (được chọn):** WAPE = **{lgb_m['wape']*100:.2f}%**, Bias = {lgb_m['bias']*100:+.2f}% (**giảm {lgb_m['wape_reduction_vs_current']*100:.1f}% sai số WAPE** so với quy tắc hiện tại)\n"
            f"- **Ước tính giảm giá trị hàng hủy (50 cửa hàng/năm):** **{fmt_vnd(sim['estimated_annual_savings_50_stores'])}/năm** "
            f"(trong 8 tuần test giảm {fmt_vnd(sim['waste_value_saved_8w'])}, tương đương {sim['waste_value_saved_pct']*100:.1f}%)\n"
            f"- **Phân tích độ nhạy (+20% sai số dự báo):** vẫn ước tính tiết kiệm **{fmt_vnd(sim['estimated_annual_savings_sens20'])}/năm**."
        )
        return {
            "intent": "model_metrics",
            "answer": ans,
            "evidence": {
                "tool_used": "tool_model_metrics",
                "scope": f"Tập kiểm tra 8 tuần cuối 2025 ({fs['split']['test_rows']:,} dòng)",
                "formula": "WAPE = Σ|thực tế − dự báo| / Σ thực tế; Bias = Σ(dự báo − thực tế) / Σ thực tế",
                "data_source": "forecast_summary.json (Hạng mục D)",
                "queried_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "table": mc,
            },
        }
