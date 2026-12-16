"""
FreshFlow AI – Backend API Server (Starlette + Uvicorn)
Dự án DA301 Bách Hóa Xanh (BHX-SC-DA-02)
"""
import contextlib
import html as html_lib
import io
import json
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
from starlette.applications import Starlette
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response, StreamingResponse
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from backend.data_store import store
from backend.agent.engine import FreshFlowAgent
from backend.upload_manager import upload_manager

ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = ROOT / "frontend"
DOCS_DIR = ROOT / "docs"


def _load_dotenv():
    env_file = ROOT / ".env"
    if not env_file.exists():
        return
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


_load_dotenv()

agent: Optional[FreshFlowAgent] = None


@contextlib.asynccontextmanager
async def lifespan(app):
    global agent
    if store.fact.empty:
        store.load()
    if agent is None:
        agent = FreshFlowAgent(store)
    yield


def clean_num(v):
    if v is None:
        return None
    if isinstance(v, (np.floating, float)):
        if np.isnan(v) or np.isinf(v):
            return None
        return float(v)
    if isinstance(v, (np.integer, int)):
        return int(v)
    if isinstance(v, (np.bool_, bool)):
        return bool(v)
    return v


def parse_filters(request: Request) -> Dict[str, Optional[str]]:
    q = request.query_params
    return {
        "start_date": q.get("start_date") or None,
        "end_date": q.get("end_date") or None,
        "store_id": q.get("store_id") or None,
        "category": q.get("category") or None,
        "sku_id": q.get("sku_id") or None,
        "dc_id": q.get("dc_id") or None,
    }


# ── 1. Health & Filters ─────────────────────────────────────────────────────
async def api_health(request: Request):
    return JSONResponse({
        "status": "ok",
        "service": "FreshFlow AI Backend",
        "project_code": "BHX-SC-DA-02",
        "data_loaded": not store.fact.empty,
        "fact_rows": int(len(store.fact)),
        "date_range": [store.meta.get("data_start"), store.meta.get("data_end")],
        "llm_mode": agent.llm_provider if agent else "uninitialized",
        "data_mode": "batch_snapshot_2024_2025",
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
    })


async def api_filters(request: Request):
    stores_list = store.stores[["store_id", "store_name", "district", "dc_id", "is_new_2025"]].sort_values("store_id").to_dict(orient="records")
    skus_list = store.fresh_products[["sku_id", "sku_name", "category", "cat_group", "unit", "shelf_life_days", "list_price", "unit_cost"]].sort_values("sku_id").to_dict(orient="records")
    categories = sorted(store.fresh_products["category"].unique().tolist())
    return JSONResponse({
        "date_min": store.meta.get("data_start", "2024-01-01"),
        "date_max": store.meta.get("data_end", "2025-12-31"),
        "stores": stores_list,
        "categories": categories,
        "skus": skus_list,
        "dcs": ["DC_A", "DC_B"],
    })


# ── 2. Module 1: Executive Overview ─────────────────────────────────────────
async def api_overview(request: Request):
    flt = parse_filters(request)
    df = store.filter_fact(**flt)

    if df.empty:
        return JSONResponse({"empty": True, "message": "Không có dữ liệu trong phạm vi bộ lọc đã chọn."})

    total_rec_qty = int(df["received_qty"].sum())
    total_waste_qty = int(df["waste_qty"].sum())
    total_waste_val = float(df["waste_value"].sum())
    total_rec_val = float(df["received_value"].sum())
    total_rev = float(df["revenue"].sum())
    so_rows = int(df["stockout"].sum())
    n_rows = int(len(df))

    waste_rate_qty = total_waste_qty / total_rec_qty if total_rec_qty else 0.0
    waste_rate_val = total_waste_val / total_rec_val if total_rec_val else 0.0
    stockout_rate = so_rows / n_rows if n_rows else 0.0

    # Previous period comparison (if date range is a sub-period or compare 2025 vs 2024)
    prev_delta = {}
    d_min, d_max = df["date"].min(), df["date"].max()
    span_days = int((d_max - d_min).days) + 1
    if span_days < 400:
        prev_end = d_min - pd.Timedelta(days=1)
        prev_start = prev_end - pd.Timedelta(days=span_days - 1)
        prev_df = store.filter_fact(
            start_date=str(prev_start.date()),
            end_date=str(prev_end.date()),
            store_id=flt["store_id"],
            category=flt["category"],
            sku_id=flt["sku_id"],
            dc_id=flt["dc_id"],
        )
        if not prev_df.empty and prev_df["received_qty"].sum() > 0:
            p_wr = float(prev_df["waste_qty"].sum() / prev_df["received_qty"].sum())
            p_so = float(prev_df["stockout"].mean())
            p_wv = float(prev_df["waste_value"].sum())
            prev_delta = {
                "waste_rate_pp": round((waste_rate_qty - p_wr) * 100, 2),
                "stockout_rate_pp": round((stockout_rate - p_so) * 100, 2),
                "waste_value_pct": round((total_waste_val - p_wv) / max(1, p_wv) * 100, 1),
                "label": f"so với {prev_start.date()} → {prev_end.date()}",
            }
    else:
        # Compare 2025 vs 2024
        y24 = df[df["year"] == 2024]
        y25 = df[df["year"] == 2025]
        if not y24.empty and not y25.empty:
            wr24 = float(y24["waste_qty"].sum() / max(1, y24["received_qty"].sum()))
            wr25 = float(y25["waste_qty"].sum() / max(1, y25["received_qty"].sum()))
            so24 = float(y24["stockout"].mean())
            so25 = float(y25["stockout"].mean())
            prev_delta = {
                "waste_rate_pp": round((wr25 - wr24) * 100, 2),
                "stockout_rate_pp": round((so25 - so24) * 100, 2),
                "label": "2025 so với 2024",
            }

    # Model WAPE & Bias from Hạng mục D
    fs = store.forecast_summary
    lgb_m = next((m for m in fs.get("model_comparison", []) if m["model_code"] == "lgbm_raw"), None)
    wape_val = lgb_m["wape"] if lgb_m else None
    bias_val = lgb_m["bias"] if lgb_m else None
    wape_red = lgb_m["wape_reduction_vs_current"] if lgb_m else None

    # Monthly trend
    m_agg = df.groupby("year_month").agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rate=("stockout", "mean"),
        revenue=("revenue", "sum"),
    ).reset_index().sort_values("year_month")
    m_agg["waste_rate"] = m_agg["waste_qty"] / m_agg["received_qty"].clip(lower=1)

    # Category breakdown
    c_agg = df.groupby(["category", "cat_group"], observed=True).agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rate=("stockout", "mean"),
    ).reset_index()
    c_agg["waste_rate"] = c_agg["waste_qty"] / c_agg["received_qty"].clip(lower=1)
    c_agg = c_agg.sort_values("waste_value", ascending=False)

    # Cat group breakdown (Rau / Thịt / Cá & hải sản / Trái cây / Trứng)
    cg_agg = df.groupby("cat_group", observed=True).agg(
        waste_value=("waste_value", "sum"),
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
    ).reset_index()
    cg_agg["waste_rate"] = cg_agg["waste_qty"] / cg_agg["received_qty"].clip(lower=1)

    # Top 10 stores by waste rate
    s_agg = df.groupby(["store_id", "district", "dc_id"], observed=True).agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rate=("stockout", "mean"),
    ).reset_index()
    s_agg["waste_rate"] = s_agg["waste_qty"] / s_agg["received_qty"].clip(lower=1)
    top10_stores = s_agg.sort_values("waste_rate", ascending=False).head(10)

    # Priority Alerts (100% derived from real verified conditions)
    alerts = []
    top_pairs = store.diagnostics.get("q8_top10", [])[:3]
    for p in top_pairs:
        alerts.append({
            "severity": "high",
            "type": "priority_pair",
            "store_id": p["store_id"],
            "category": p["category"],
            "metric": f"Điểm ưu tiên {p['priority_score']}/100 | Hủy {p['waste_rate']*100:.1f}%",
            "detected_at": store.meta.get("data_end", "2025-12-31"),
            "reason": p["primary_cause"],
            "target_page": "stores",
        })
    # Delivery missing alert from quality report
    dl_missing = next((r["rows_affected"] for r in store.cleaning_rules if r["rule_id"] == "DL2"), 0)
    if dl_missing > 0:
        alerts.append({
            "severity": "medium",
            "type": "data_quality",
            "store_id": "Toàn chuỗi",
            "category": "Giao hàng DC",
            "metric": f"{dl_missing} chuyến thiếu giờ đến thực tế",
            "detected_at": store.meta.get("generated_at", "")[:10],
            "reason": "Tài xế không xác nhận giờ đến trên app (quy tắc DL2) – đã loại khỏi thống kê phút trễ.",
            "target_page": "quality",
        })
    # High stockout alert
    hi_so_cat = c_agg.sort_values("stockout_rate", ascending=False).iloc[0]
    alerts.append({
        "severity": "medium",
        "type": "stockout_risk",
        "store_id": flt["store_id"] or "50 cửa hàng",
        "category": str(hi_so_cat["category"]),
        "metric": f"Tỷ lệ hết hàng {hi_so_cat['stockout_rate']*100:.1f}%",
        "detected_at": str(d_max.date()),
        "reason": "Nguy cơ mất doanh số và làm sai lệch dữ liệu nhu cầu lịch sử (nhu cầu bị chặn).",
        "target_page": "waste",
    })

    return JSONResponse({
        "empty": False,
        "meta": {
            "date_start": str(d_min.date()),
            "date_end": str(d_max.date()),
            "rows": n_rows,
            "updated_at": store.meta.get("generated_at"),
            "data_mode": "Batch Snapshot (Dữ liệu mô phỏng BHX-SC-DA-02)",
        },
        "kpis": {
            "total_waste_qty": total_waste_qty,
            "total_waste_value": round(total_waste_val, 0),
            "waste_rate_qty": round(waste_rate_qty, 5),
            "waste_rate_val": round(waste_rate_val, 5),
            "stockout_rate": round(stockout_rate, 5),
            "total_revenue": round(total_rev, 0),
            "wape": round(wape_val, 5) if wape_val is not None else None,
            "bias": round(bias_val, 5) if bias_val is not None else None,
            "wape_reduction_pct": round(wape_red * 100, 1) if wape_red is not None else None,
            "delta": prev_delta,
        },
        "monthly_trend": [
            {
                "month": r["year_month"],
                "waste_qty": int(r["waste_qty"]),
                "waste_value": round(float(r["waste_value"]), 0),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            }
            for _, r in m_agg.iterrows()
        ],
        "by_category": [
            {
                "category": str(r["category"]),
                "cat_group": str(r["cat_group"]),
                "waste_qty": int(r["waste_qty"]),
                "waste_value": round(float(r["waste_value"]), 0),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            }
            for _, r in c_agg.iterrows()
        ],
        "by_cat_group": [
            {
                "cat_group": str(r["cat_group"]),
                "waste_value": round(float(r["waste_value"]), 0),
                "waste_qty": int(r["waste_qty"]),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
            }
            for _, r in cg_agg.iterrows()
        ],
        "top10_stores": [
            {
                "store_id": str(r["store_id"]),
                "district": str(r["district"]),
                "dc_id": str(r["dc_id"]),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "waste_value": round(float(r["waste_value"]), 0),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            }
            for _, r in top10_stores.iterrows()
        ],
        "store_scatter": [
            {
                "store_id": str(r["store_id"]),
                "district": str(r["district"]),
                "dc_id": str(r["dc_id"]),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
                "waste_value": round(float(r["waste_value"]), 0),
            }
            for _, r in s_agg.iterrows()
        ],
        "alerts": alerts,
    })


# ── 3. Module 2: Waste & Stockout Analytics ─────────────────────────────────
async def api_waste(request: Request):
    flt = parse_filters(request)
    df = store.filter_fact(**flt)
    q = request.query_params
    search = (q.get("search") or "").strip().lower()
    sort_by = q.get("sort_by") or "waste_value"
    sort_dir = q.get("sort_dir") or "desc"
    page = max(1, int(q.get("page") or 1))
    page_size = min(100, max(10, int(q.get("page_size") or 20)))

    if df.empty:
        return JSONResponse({"empty": True, "rows": [], "total": 0})

    dow_names = {0: "Thứ 2", 1: "Thứ 3", 2: "Thứ 4", 3: "Thứ 5", 4: "Thứ 6", 5: "Thứ 7", 6: "Chủ nhật"}
    dow_agg = df.groupby("dow").agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rate=("stockout", "mean"),
    ).reset_index()
    dow_agg["waste_rate"] = dow_agg["waste_qty"] / dow_agg["received_qty"].clip(lower=1)

    season_agg = df.groupby("rain_season").agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rate=("stockout", "mean"),
    ).reset_index()
    season_agg["waste_rate"] = season_agg["waste_qty"] / season_agg["received_qty"].clip(lower=1)

    # Detailed table (filterable by search, sorted, paginated)
    tbl = df
    if search:
        m = (
            tbl["store_id"].astype(str).str.lower().str.contains(search, regex=False)
            | tbl["sku_id"].astype(str).str.lower().str.contains(search, regex=False)
            | tbl["sku_name"].astype(str).str.lower().str.contains(search, regex=False)
            | tbl["category"].astype(str).str.lower().str.contains(search, regex=False)
            | tbl["district"].astype(str).str.lower().str.contains(search, regex=False)
        )
        tbl = tbl.loc[m]

    total_rows = int(len(tbl))
    valid_sorts = {"date", "store_id", "sku_id", "received_qty", "units_sold", "waste_qty", "waste_value", "closing_qty"}
    s_col = sort_by if sort_by in valid_sorts else "waste_value"
    asc = sort_dir == "asc"

    # Fast top-K slicing
    start_idx = (page - 1) * page_size
    end_idx = start_idx + page_size
    if s_col == "date":
        page_df = tbl.sort_values("date", ascending=asc).iloc[start_idx:end_idx]
    else:
        # Sort on small subset if huge, or full sort (pandas int32/float64 sort on 1.2M rows takes ~0.12s)
        page_df = tbl.sort_values(s_col, ascending=asc).iloc[start_idx:end_idx]

    records = []
    for _, r in page_df.iterrows():
        wr = float(r["waste_qty"]) / max(1, float(r["received_qty"]))
        status = "Nguy cơ hủy cao" if wr >= 0.25 else ("Hết hàng" if bool(r["stockout"]) else ("Cần chú ý" if wr >= 0.15 else "Ổn định"))
        records.append({
            "date": str(r["date"].date()),
            "store_id": str(r["store_id"]),
            "district": str(r["district"]),
            "sku_id": str(r["sku_id"]),
            "sku_name": str(r["sku_name"]),
            "category": str(r["category"]),
            "received_qty": int(r["received_qty"]),
            "units_sold": int(r["units_sold"]),
            "waste_qty": int(r["waste_qty"]),
            "waste_value": round(float(r["waste_value"]), 0),
            "closing_qty": int(r["closing_qty"]),
            "waste_rate": round(wr * 100, 1),
            "stockout": bool(r["stockout"]),
            "status": status,
        })

    return JSONResponse({
        "empty": False,
        "summary": {
            "waste_qty": int(df["waste_qty"].sum()),
            "waste_value": round(float(df["waste_value"].sum()), 0),
            "waste_rate_qty": round(float(df["waste_qty"].sum() / max(1, df["received_qty"].sum())) * 100, 2),
            "waste_rate_val": round(float(df["waste_value"].sum() / max(1, df["received_value"].sum())) * 100, 2),
        },
        "by_dow": [
            {
                "dow": int(r["dow"]),
                "dow_name": dow_names[int(r["dow"])],
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "waste_value": round(float(r["waste_value"]), 0),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            }
            for _, r in dow_agg.iterrows()
        ],
        "by_season": [
            {
                "season": "Mùa mưa (T5–T11)" if bool(r["rain_season"]) else "Mùa khô (T12–T4)",
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "waste_value": round(float(r["waste_value"]), 0),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            }
            for _, r in season_agg.iterrows()
        ],
        "table": {
            "rows": records,
            "total": total_rows,
            "page": page,
            "page_size": page_size,
            "total_pages": max(1, (total_rows + page_size - 1) // page_size),
        },
    })


async def api_stockout(request: Request):
    flt = parse_filters(request)
    df = store.filter_fact(**flt)
    if df.empty:
        return JSONResponse({"empty": True})

    so_rows = int(df["stockout"].sum())
    n_rows = int(len(df))
    so_rate = so_rows / n_rows if n_rows else 0.0

    by_cat = df.groupby("category", observed=True).agg(
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
    ).reset_index()
    by_cat["stockout_rate"] = by_cat["stockout_rows"] / by_cat["rows"]
    by_cat["waste_rate"] = by_cat["waste_qty"] / by_cat["received_qty"].clip(lower=1)

    by_store = df.groupby(["store_id", "district", "dc_id"], observed=True).agg(
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
    ).reset_index()
    by_store["stockout_rate"] = by_store["stockout_rows"] / by_store["rows"]
    by_store["waste_rate"] = by_store["waste_qty"] / by_store["received_qty"].clip(lower=1)

    med_wr = float(by_store["waste_rate"].median())
    med_so = float(by_store["stockout_rate"].median())

    def quad(r):
        if r["waste_rate"] >= med_wr and r["stockout_rate"] >= med_so:
            return "Hủy cao & Hết hàng cao"
        if r["waste_rate"] >= med_wr:
            return "Hủy cao – Hết hàng thấp"
        if r["stockout_rate"] >= med_so:
            return "Hủy thấp – Hết hàng cao"
        return "Cả hai đều thấp (Tốt)"

    by_store["quadrant"] = by_store.apply(quad, axis=1)
    high_risk_stores = int((by_store["stockout_rate"] >= 0.40).sum())

    return JSONResponse({
        "empty": False,
        "summary": {
            "stockout_rows": so_rows,
            "total_rows": n_rows,
            "stockout_rate": round(so_rate * 100, 2),
            "high_risk_stores": high_risk_stores,
            "median_waste_rate": round(med_wr * 100, 2),
            "median_stockout_rate": round(med_so * 100, 2),
        },
        "by_category": [
            {
                "category": str(r["category"]),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "stockout_rows": int(r["stockout_rows"]),
            }
            for _, r in by_cat.sort_values("stockout_rate", ascending=False).iterrows()
        ],
        "quadrant_stores": [
            {
                "store_id": str(r["store_id"]),
                "district": str(r["district"]),
                "dc_id": str(r["dc_id"]),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
                "waste_value": round(float(r["waste_value"]), 0),
                "quadrant": str(r["quadrant"]),
            }
            for _, r in by_store.iterrows()
        ],
    })


# ── 4. Module 3: Root Cause Analysis ────────────────────────────────────────
async def api_root_cause(request: Request):
    category = request.query_params.get("category")
    diag = store.diagnostics
    resp = dict(diag)
    if category and category != "ALL":
        # Recompute weather impact for selected category
        sub = store.fact[(store.fact["category"] == category) & (~store.fact["rain_imputed"])]
        if not sub.empty:
            hr = sub.groupby("heavy_rain").agg(
                waste_qty=("waste_qty", "sum"),
                received_qty=("received_qty", "sum"),
                units_sold=("units_sold", "sum"),
                rows=("stockout", "count"),
            )
            hr["waste_rate"] = hr["waste_qty"] / hr["received_qty"].clip(lower=1)
            hr["avg_sold"] = hr["units_sold"] / hr["rows"]
            resp["filtered_weather_category"] = {
                "category": category,
                "heavy_rain_true": {k: clean_num(v) for k, v in hr.loc[True].items()} if True in hr.index else None,
                "heavy_rain_false": {k: clean_num(v) for k, v in hr.loc[False].items()} if False in hr.index else None,
            }
    return JSONResponse(resp)


# ── 5. Module 5: Store & Category Analysis ──────────────────────────────────
async def api_stores(request: Request):
    compare_ids = request.query_params.get("compare")
    df = store.fact
    s_agg = df.groupby("store_id", observed=True).agg(
        received_qty=("received_qty", "sum"),
        waste_qty=("waste_qty", "sum"),
        waste_value=("waste_value", "sum"),
        revenue=("revenue", "sum"),
        stockout_rate=("stockout", "mean"),
        avg_late_min=("late_min", "mean"),
    ).reset_index()
    s_agg["waste_rate"] = s_agg["waste_qty"] / s_agg["received_qty"].clip(lower=1)
    merged = store.stores.merge(s_agg, on="store_id", how="left")
    merged["open_date"] = merged["open_date"].dt.strftime("%Y-%m-%d")

    stores_out = []
    for _, r in merged.sort_values("waste_value", ascending=False).iterrows():
        stores_out.append({
            "store_id": str(r["store_id"]),
            "store_name": str(r["store_name"]),
            "district": str(r["district"]),
            "dc_id": str(r["dc_id"]),
            "area_m2": int(r["area_m2"]),
            "open_date": str(r["open_date"]),
            "is_new_2025": bool(r["is_new_2025"]),
            "waste_value": round(float(r["waste_value"]), 0),
            "waste_qty": int(r["waste_qty"]),
            "waste_rate": round(float(r["waste_rate"]) * 100, 2),
            "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            "revenue": round(float(r["revenue"]), 0),
            "avg_late_min": clean_num(round(float(r["avg_late_min"]), 1)) if pd.notna(r["avg_late_min"]) else None,
        })

    comparison = []
    if compare_ids:
        ids = [x.strip() for x in compare_ids.split(",") if x.strip()][:5]
        comparison = [s for s in stores_out if s["store_id"] in ids]

    return JSONResponse({
        "top10_priority": store.diagnostics.get("q8_top10", []),
        "stores": stores_out,
        "comparison": comparison,
    })


async def api_store_detail(request: Request):
    store_id = request.path_params["store_id"].upper()
    s_info = store.stores[store.stores["store_id"] == store_id]
    if s_info.empty:
        return JSONResponse({"error": f"Không tìm thấy cửa hàng {store_id}"}, status_code=404)
    info = s_info.iloc[0]

    sub = store.fact[store.fact["store_id"] == store_id]
    monthly = sub.groupby("year_month").agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rate=("stockout", "mean"),
    ).reset_index().sort_values("year_month")
    monthly["waste_rate"] = monthly["waste_qty"] / monthly["received_qty"].clip(lower=1)

    by_cat = sub.groupby("category", observed=True).agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rate=("stockout", "mean"),
    ).reset_index()
    by_cat["waste_rate"] = by_cat["waste_qty"] / by_cat["received_qty"].clip(lower=1)

    top_skus = sub.groupby(["sku_id", "sku_name", "category"], observed=True).agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rate=("stockout", "mean"),
    ).reset_index()
    top_skus["waste_rate"] = top_skus["waste_qty"] / top_skus["received_qty"].clip(lower=1)
    top_skus = top_skus.sort_values("waste_value", ascending=False).head(8)

    # Forecast accuracy for this store on test set
    fc_wape = None
    if not store.test_preds.empty:
        tp = store.test_preds[store.test_preds["store_id"] == store_id]
        if not tp.empty and tp["units_sold"].sum() > 0:
            fc_wape = round(float(np.sum(np.abs(tp["units_sold"] - tp["pred_lgbm_raw"])) / tp["units_sold"].sum()) * 100, 2)

    return JSONResponse({
        "info": {
            "store_id": str(info["store_id"]),
            "store_name": str(info["store_name"]),
            "district": str(info["district"]),
            "dc_id": str(info["dc_id"]),
            "area_m2": int(info["area_m2"]),
            "open_date": str(info["open_date"].date()),
            "is_new_2025": bool(info["is_new_2025"]),
            "waste_value": round(float(sub["waste_value"].sum()), 0),
            "waste_rate": round(float(sub["waste_qty"].sum() / max(1, sub["received_qty"].sum())) * 100, 2),
            "stockout_rate": round(float(sub["stockout"].mean()) * 100, 2),
            "avg_late_min": round(float(sub["late_min"].dropna().mean()), 1) if sub["late_min"].notna().any() else None,
            "forecast_wape_pct": fc_wape,
        },
        "monthly": [
            {
                "month": r["year_month"],
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "waste_value": round(float(r["waste_value"]), 0),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            }
            for _, r in monthly.iterrows()
        ],
        "by_category": [
            {
                "category": str(r["category"]),
                "waste_value": round(float(r["waste_value"]), 0),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            }
            for _, r in by_cat.sort_values("waste_value", ascending=False).iterrows()
        ],
        "top_skus": [
            {
                "sku_id": str(r["sku_id"]),
                "sku_name": str(r["sku_name"]),
                "category": str(r["category"]),
                "waste_value": round(float(r["waste_value"]), 0),
                "waste_rate": round(float(r["waste_rate"]) * 100, 2),
                "stockout_rate": round(float(r["stockout_rate"]) * 100, 2),
            }
            for _, r in top_skus.iterrows()
        ],
    })


# ── 6. Module 4: Forecasts, Order Recommendations & Model Metrics ───────────
async def api_forecasts(request: Request):
    q = request.query_params
    store_id = q.get("store_id") or "BHX001"
    sku_id = q.get("sku_id") or "F001"

    if store.test_preds.empty:
        return JSONResponse({"empty": True, "message": "Chưa có dữ liệu backtest mô hình."})

    tp = store.test_preds[(store.test_preds["store_id"] == store_id) & (store.test_preds["sku_id"] == sku_id)].sort_values("date")
    if tp.empty:
        return JSONResponse({"empty": True, "message": f"Không có dữ liệu dự báo cho {store_id} – {sku_id}."})

    series = []
    for _, r in tp.iterrows():
        series.append({
            "date": str(r["date"].date()),
            "actual": int(r["units_sold"]),
            "received": int(r["received_qty"]),
            "waste": int(r["waste_qty"]),
            "pred_lgbm": round(float(r["pred_lgbm_raw"]), 1),
            "pred_seasonal_dow": round(float(r["pred_seasonal_dow"]), 1),
            "pred_lower": round(float(r["pred_lower"]), 1),
            "pred_upper": round(float(r["pred_upper"]), 1),
            "recommended_order": int(r["recommended_order_qty"]),
            "on_promo": bool(r["on_promo"]),
            "heavy_rain": bool(r["heavy_rain"]),
            "stockout": bool(r["stockout"]),
        })

    sku_wape = float(np.sum(np.abs(tp["units_sold"] - tp["pred_lgbm_raw"])) / max(1, tp["units_sold"].sum()))
    cur_wape = float(np.sum(np.abs(tp["units_sold"] - tp["pred_current_rule"])) / max(1, tp["units_sold"].sum()))

    return JSONResponse({
        "empty": False,
        "store_id": store_id,
        "sku_id": sku_id,
        "sku_name": str(tp["sku_name"].iloc[0]),
        "category": str(tp["category"].iloc[0]),
        "model_name": store.forecast_summary.get("selected_model", "LightGBM"),
        "sku_wape_lgbm": round(sku_wape * 100, 2),
        "sku_wape_current": round(cur_wape * 100, 2),
        "series": series,
    })


async def api_order_recommendations(request: Request):
    if request.method == "POST":
        body = await request.json()
        saved = store.save_adjustment(
            date=str(body["date"]),
            store_id=str(body["store_id"]),
            sku_id=str(body["sku_id"]),
            recommended_qty=int(body["recommended_qty"]),
            adjusted_qty=int(body["adjusted_qty"]),
            reason=str(body.get("reason", "")),
            status=str(body.get("status", "Đã duyệt")),
        )
        return JSONResponse({"ok": True, "adjustment": saved})

    # GET
    if store.next_recs.empty:
        return JSONResponse({"empty": True, "rows": []})
    q = request.query_params
    store_id = q.get("store_id")
    category = q.get("category")
    search = (q.get("search") or "").strip().lower()
    page = max(1, int(q.get("page") or 1))
    page_size = min(100, max(10, int(q.get("page_size") or 20)))

    df = store.next_recs.copy()
    if store_id and store_id != "ALL":
        df = df[df["store_id"] == store_id]
    if category and category != "ALL":
        df = df[df["category"] == category]
    if search:
        m = (
            df["store_id"].astype(str).str.lower().str.contains(search, regex=False)
            | df["sku_id"].astype(str).str.lower().str.contains(search, regex=False)
            | df["sku_name"].astype(str).str.lower().str.contains(search, regex=False)
        )
        df = df.loc[m]

    adj_map = store.get_adjustments_map()
    total = int(len(df))
    page_df = df.sort_values(["store_id", "sku_id"]).iloc[(page - 1) * page_size : page * page_size]

    rows = []
    for _, r in page_df.iterrows():
        d_str = str(r["date"].date())
        key = f"{d_str}|{r['store_id']}|{r['sku_id']}"
        adj = adj_map.get(key)
        rows.append({
            "date": d_str,
            "store_id": str(r["store_id"]),
            "district": str(r["district"]),
            "sku_id": str(r["sku_id"]),
            "sku_name": str(r["sku_name"]),
            "category": str(r["category"]),
            "shelf_life_days": int(r["shelf_life_days"]),
            "opening_qty": int(r["opening_qty"]),
            "in_transit_qty": None,  # Dữ liệu không có trường hàng đang trên đường
            "forecast_qty": float(r["forecast_qty"]),
            "pred_lower": float(r["pred_lower"]),
            "pred_upper": float(r["pred_upper"]),
            "recommended_order_qty": int(r["recommended_order_qty"]),
            "adjusted_qty": int(adj["adjusted_qty"]) if adj else int(r["recommended_order_qty"]),
            "reason": adj["reason"] if adj else "",
            "status": adj["status"] if adj else str(r["status"]),
            "waste_risk": str(r["waste_risk"]),
            "stockout_risk": str(r["stockout_risk"]),
        })

    return JSONResponse({
        "empty": False,
        "target_date": str(store.next_recs["date"].iloc[0].date()),
        "policy": store.forecast_summary.get("order_policy", {}),
        "rows": rows,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    })


async def api_model_metrics(request: Request):
    return JSONResponse(store.forecast_summary)


# ── 7. Module 7: Data Quality & Monitoring ──────────────────────────────────
async def api_data_quality(request: Request):
    return JSONResponse({
        "meta": store.meta,
        "quality_report": store.quality_report,
        "cleaning_rules": store.cleaning_rules,
        "row_reconciliation": store.row_reconciliation,
        "pipeline_runs": store.pipeline_runs,
        "model_status": {
            "selected_model": store.forecast_summary.get("selected_model"),
            "trained_at": store.forecast_summary.get("generated_at"),
            "test_rows": store.forecast_summary.get("split", {}).get("test_rows"),
            "wape": next((m["wape"] for m in store.forecast_summary.get("model_comparison", []) if m["model_code"] == "lgbm_raw"), None),
            "bias": next((m["bias"] for m in store.forecast_summary.get("model_comparison", []) if m["model_code"] == "lgbm_raw"), None),
            "data_mode": "Trích xuất theo đợt (Batch 2024–2025, không phải Real-time)",
        },
    })


# ── 8. Module 8: Operations Workflow ────────────────────────────────────────
async def api_workflow(request: Request):
    # Two real-data scenario simulations!
    normal_row = store.next_recs[(store.next_recs["store_id"] == "BHX001") & (store.next_recs["sku_id"] == "F001")].iloc[0]
    exc_rule = next((r for r in store.cleaning_rules if r["rule_id"] == "SA8"), {})
    return JSONResponse({
        "scenarios": {
            "normal": {
                "title": "Kịch bản bình thường: Đặt hàng Rau muống (F001) tại BHX001 ngày 01/01/2026",
                "steps": [
                    {"step": "1. Thu thập dữ liệu (15:00)", "detail": "Chốt số bán ngày 31/12/2025, tồn cuối = 0 (hạn dùng 1 ngày), thời tiết TP.HCM mùa khô, không mưa lớn."},
                    {"step": "2. Kiểm tra chất lượng dữ liệu", "detail": "Khóa (BHX001, F001) hợp lệ, cân đối tồn kho khớp 100%, không thiếu dữ liệu bán → Đạt ngưỡng tin cậy."},
                    {"step": "3. Chạy dự báo LightGBM (16:00)", "detail": f"Dự báo nhu cầu = {normal_row['forecast_qty']} bó (KTC 80%: {normal_row['pred_lower']}–{normal_row['pred_upper']})."},
                    {"step": "4. Tính lượng đặt đề xuất", "detail": f"Áp dụng hệ số 1.04 → Đề xuất đặt {int(normal_row['recommended_order_qty'])} bó. Rủi ro hủy: {normal_row['waste_risk']}, Hết hàng: {normal_row['stockout_risk']}."},
                    {"step": "5. Phê duyệt & Giao hàng (05:30 sáng hôm sau)", "detail": "Nhân viên kế hoạch duyệt đề xuất trên FreshFlow AI → Chuyển đơn sang DC_A giao trước 06:00 → Cuối ngày ghi nhận bán & hủy, cập nhật lại WAPE."},
                ],
            },
            "exception": {
                "title": "Kịch bản ngoại lệ: Mất dữ liệu bán hàng ngày tại BHX017 (05–07/08/2024) & Giao trễ DC_B",
                "steps": [
                    {"step": "1. Phát hiện lỗi ở cổng kiểm tra (Data Gate)", "detail": f"Phát hiện thiếu 200 dòng daily_sales (quy tắc SA8: vd BHX017 ngày 05–07/08/2024) dù daily_inventory vẫn có dữ liệu."},
                    {"step": "2. Kích hoạt nhánh xử lý ngoại lệ", "detail": "Hệ thống KHÔNG chạy dự báo trên số bán = 0 giả. Tự động khôi phục units_sold = opening + received − waste − closing và gắn cờ sales_imputed=1."},
                    {"step": "3. Chuyển kiểm tra thủ công (Human-in-the-loop)", "detail": "Gửi cảnh báo mức Trung bình lên trang Chất lượng dữ liệu & Priority Alerts yêu cầu đội kế hoạch xác nhận trước khi chốt đơn."},
                    {"step": "4. Nếu dự báo biến động bất thường (>±40% so với MA7)", "detail": "Khóa nút duyệt nhanh, hiển thị khoảng tin cậy rộng và yêu cầu cửa hàng trưởng nhập lý do điều chỉnh trước khi xác nhận."},
                ],
            },
        },
        "operating_cost_estimate": {
            "monthly_vnd": "18.500.000 – 26.000.000 VNĐ/tháng (cho 50 cửa hàng thí điểm)",
            "breakdown": [
                {"item": "Hạ tầng Cloud (App Server + DB + Batch Pipeline)", "cost": "6.000.000 – 9.000.000 VNĐ/tháng"},
                {"item": "Chi phí API LLM (nếu bật tổng hợp ngôn ngữ cho ~3.000 truy vấn/tháng)", "cost": "2.500.000 – 5.000.000 VNĐ/tháng"},
                {"item": "Vận hành & giám sát mô hình (0.25 FTE Data/IT)", "cost": "10.000.000 – 12.000.000 VNĐ/tháng"},
            ],
            "roi_note": "So với ước tính giảm hàng hủy hàng tỷ VNĐ/năm cho 50 cửa hàng, thời gian hoàn vốn dưới 1 tháng vận hành.",
        },
    })


# ── 9. Module 6: AI Agent ───────────────────────────────────────────────────
async def api_agent_chat(request: Request):
    body = await request.json()
    message = (body.get("message") or "").strip()
    session_id = (body.get("session_id") or f"sess_{int(time.time())}").strip()
    filters = body.get("filters") or {}

    if not message:
        return JSONResponse({"error": "Vui lòng nhập câu hỏi."}, status_code=400)

    history = store.get_chat_messages(session_id)
    result = agent.answer(message, filters, history=history)
    store.save_chat_turn(session_id, message, result["answer"], result.get("evidence", {}))
    return JSONResponse({
        "session_id": session_id,
        **result,
    })


async def api_agent_history(request: Request):
    session_id = request.query_params.get("session_id")
    if session_id:
        return JSONResponse({"session_id": session_id, "messages": store.get_chat_messages(session_id)})
    return JSONResponse({"sessions": store.get_chat_sessions()})


async def api_agent_eval(request: Request):
    return JSONResponse(store.agent_eval)


# ── 10. Module 9: Reports & Real Dynamic Export ─────────────────────────────
async def api_reports_export(request: Request):
    q = request.query_params
    report_type = q.get("type") or "waste"
    fmt = (q.get("format") or "xlsx").lower()
    flt = parse_filters(request)

    filename_base = f"FreshFlow_{report_type}_{time.strftime('%Y%m%d_%H%M')}"

    if report_type == "waste":
        df = store.filter_fact(**flt)
        out_df = df.groupby(["store_id", "district", "dc_id", "category", "sku_id", "sku_name"], observed=True).agg(
            received_qty=("received_qty", "sum"),
            units_sold=("units_sold", "sum"),
            waste_qty=("waste_qty", "sum"),
            waste_value_vnd=("waste_value", "sum"),
            revenue_vnd=("revenue", "sum"),
            stockout_days=("stockout", "sum"),
            open_days=("stockout", "count"),
        ).reset_index()
        out_df["waste_rate_pct"] = (out_df["waste_qty"] / out_df["received_qty"].clip(lower=1) * 100).round(2)
        out_df["stockout_rate_pct"] = (out_df["stockout_days"] / out_df["open_days"].clip(lower=1) * 100).round(2)
    elif report_type == "stockout":
        df = store.filter_fact(**flt)
        out_df = df[df["stockout"]].groupby(["store_id", "district", "category", "sku_id", "sku_name"], observed=True).agg(
            stockout_days=("stockout", "count"),
            units_sold=("units_sold", "sum"),
            received_qty=("received_qty", "sum"),
        ).reset_index().sort_values("stockout_days", ascending=False)
    elif report_type == "top10":
        out_df = pd.DataFrame(store.diagnostics.get("q8_top10", []))
    elif report_type == "forecasts":
        df = store.test_preds.copy()
        if flt["store_id"] and flt["store_id"] != "ALL":
            df = df[df["store_id"] == flt["store_id"]]
        if flt["category"] and flt["category"] != "ALL":
            df = df[df["category"] == flt["category"]]
        out_df = df[["date", "store_id", "sku_id", "sku_name", "category", "units_sold", "received_qty", "pred_lgbm_raw", "pred_lower", "pred_upper", "recommended_order_qty"]].head(50000)
        out_df["date"] = out_df["date"].dt.strftime("%Y-%m-%d")
    elif report_type == "orders":
        df = store.next_recs.copy()
        if flt["store_id"] and flt["store_id"] != "ALL":
            df = df[df["store_id"] == flt["store_id"]]
        if flt["category"] and flt["category"] != "ALL":
            df = df[df["category"] == flt["category"]]
        adj_map = store.get_adjustments_map()
        df["date"] = df["date"].dt.strftime("%Y-%m-%d")
        df["adjusted_qty"] = [
            adj_map.get(f"{r['date']}|{r['store_id']}|{r['sku_id']}", {}).get("adjusted_qty", r["recommended_order_qty"])
            for _, r in df.iterrows()
        ]
        df["status"] = [
            adj_map.get(f"{r['date']}|{r['store_id']}|{r['sku_id']}", {}).get("status", r["status"])
            for _, r in df.iterrows()
        ]
        out_df = df
    elif report_type == "agent_eval":
        out_df = pd.DataFrame(store.agent_eval.get("results", []))
    else:
        return JSONResponse({"error": "Loại báo cáo không hợp lệ."}, status_code=400)

    if fmt == "csv":
        buf = io.StringIO()
        out_df.to_csv(buf, index=False, encoding="utf-8-sig")
        return Response(
            content=buf.getvalue().encode("utf-8-sig"),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename_base}.csv"'},
        )

    # Excel (.xlsx) with metadata sheet
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        out_df.to_excel(writer, sheet_name="Data", index=False)
        meta_df = pd.DataFrame([
            {"Trường": "Sản phẩm", "Giá trị": "FreshFlow AI – BHX-SC-DA-02"},
            {"Trường": "Loại báo cáo", "Giá trị": report_type},
            {"Trường": "Thời điểm xuất", "Giá trị": time.strftime("%Y-%m-%d %H:%M:%S")},
            {"Trường": "Bộ lọc áp dụng", "Giá trị": json.dumps(flt, ensure_ascii=False)},
            {"Trường": "Số dòng xuất", "Giá trị": len(out_df)},
            {"Trường": "Lưu ý", "Giá trị": "Dữ liệu mô phỏng phục vụ học tập DA301"},
        ])
        meta_df.to_excel(writer, sheet_name="Metadata", index=False)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename_base}.xlsx"'},
    )


# ── 11. Upload Session, File Validation & 9-Step Processing APIs ────────────
async def api_sessions_create(request: Request):
    sess = upload_manager.create_session()
    return JSONResponse(sess)


async def api_sessions_get(request: Request):
    sid = request.path_params["session_id"]
    sess = upload_manager.get_session(sid)
    if not sess:
        return JSONResponse({"error": "Phiên làm việc không tồn tại hoặc đã bị hủy."}, status_code=404)
    return JSONResponse(sess)


async def api_sessions_delete(request: Request):
    sid = request.path_params["session_id"]
    upload_manager.cancel_session(sid)
    return JSONResponse({"ok": True, "message": "Đã hủy phiên tải dữ liệu và xóa tệp tạm."})


async def api_sessions_clear_files(request: Request):
    sid = request.path_params["session_id"]
    sess = upload_manager.get_session(sid)
    if not sess:
        return JSONResponse({"error": "Phiên không tồn tại."}, status_code=404)
    upload_manager.clear_session_files(sid)
    return JSONResponse(upload_manager.get_session(sid))


async def api_sessions_upload(request: Request):
    sid = request.path_params["session_id"]
    if not upload_manager.get_session(sid):
        return JSONResponse({"error": "Phiên làm việc không tồn tại."}, status_code=404)

    form = await request.form(max_files=30, max_part_size=120 * 1024 * 1024)
    replace_file_id = form.get("replace_file_id") or None
    uploaded = form.getlist("files")
    if not uploaded and "file" in form:
        uploaded = [form["file"]]
    if not uploaded:
        return JSONResponse({"error": "Chưa chọn tệp nào để tải lên."}, status_code=400)

    results = []
    for item in uploaded:
        if not hasattr(item, "read"):
            continue
        content = await item.read()
        res = upload_manager.validate_and_store(
            session_id=sid,
            original_name=getattr(item, "filename", "unnamed"),
            content=content,
            content_type=getattr(item, "content_type", "") or "",
            replace_file_id=replace_file_id if len(uploaded) == 1 else None,
        )
        results.append(res)

    sess = upload_manager.get_session(sid)
    return JSONResponse({"uploaded": results, "session": sess})


async def api_sessions_delete_file(request: Request):
    sid = request.path_params["session_id"]
    fid = request.path_params["file_id"]
    ok = upload_manager.delete_file(sid, fid)
    if not ok:
        return JSONResponse({"error": "Không tìm thấy tệp cần xóa."}, status_code=404)
    return JSONResponse({"ok": True, "session": upload_manager.get_session(sid)})


async def api_sessions_process(request: Request):
    sid = request.path_params["session_id"]
    res = upload_manager.start_processing(sid)
    if not res.get("ok"):
        return JSONResponse(res, status_code=400)
    return JSONResponse(res)


async def api_sessions_status(request: Request):
    sid = request.path_params["session_id"]
    sess = upload_manager.get_session(sid)
    if not sess:
        return JSONResponse({"error": "Phiên không tồn tại."}, status_code=404)
    return JSONResponse({
        "session_id": sid,
        "status": sess["status"],
        "processing": sess["processing"],
        "summary": sess["summary"],
    })


# ── 12. Project Dataset Đề 2 (7 CSV files) & Docs Viewer/Download ───────────
DE2_CSV_FILES = {
    "stores.csv": "Thông tin 50 cửa hàng thí điểm TP.HCM (50 dòng)",
    "products.csv": "Danh mục 400 sản phẩm – 40 SKU hàng tươi (400 dòng)",
    "daily_sales.csv": "Dữ liệu bán hàng theo ngày 2024–2025 (1.294.945 dòng)",
    "daily_inventory.csv": "Dữ liệu tồn kho & hàng hủy 2024–2025 (1.292.560 dòng)",
    "promotions.csv": "170 chương trình khuyến mãi (170 dòng)",
    "deliveries.csv": "32.314 chuyến giao hàng DC → cửa hàng (32.314 dòng)",
    "weather.csv": "Thời tiết TP.HCM 2024–2025 (731 dòng)",
}


async def api_de2_list(request: Request):
    items = []
    for fname, desc in DE2_CSV_FILES.items():
        p = ROOT / fname
        if p.exists():
            items.append({
                "filename": fname,
                "description": desc,
                "size_bytes": p.stat().st_size,
                "available": True,
            })
    return JSONResponse({"project": "BHX-SC-DA-02 (Đề 2)", "files": items})


async def api_de2_download(request: Request):
    fname = request.path_params["filename"]
    if fname not in DE2_CSV_FILES:
        return JSONResponse({"error": "Tệp không thuộc bộ dữ liệu Đề 2."}, status_code=404)
    p = ROOT / fname
    if not p.exists():
        return JSONResponse({"error": "Không tìm thấy tệp trên máy chủ."}, status_code=404)
    return FileResponse(p, filename=fname, media_type="text/csv; charset=utf-8")


async def api_sessions_load_de2(request: Request):
    sid = request.path_params["session_id"]
    if not upload_manager.get_session(sid):
        return JSONResponse({"error": "Phiên làm việc không tồn tại."}, status_code=404)
    body = {}
    try:
        body = await request.json()
    except Exception:
        pass
    req_files = body.get("files") or list(DE2_CSV_FILES.keys())
    results = []
    for fname in req_files:
        if fname not in DE2_CSV_FILES:
            continue
        p = ROOT / fname
        if not p.exists():
            continue
        content = p.read_bytes()
        res = upload_manager.validate_and_store(
            session_id=sid,
            original_name=fname,
            content=content,
            content_type="text/csv",
        )
        results.append(res)
    return JSONResponse({"loaded": results, "session": upload_manager.get_session(sid)})


HANG_MUC_DIR = DOCS_DIR / "hang_muc"

# Toàn bộ báo cáo & sản phẩm bàn giao chính thức từ 8 gói Hạng mục A–H của nhóm
HANG_MUC_DOCS = [
    {"id": "hm_a", "group": "Hạng mục A", "rel_path": "Hạng Mục A/Hạng Mục A.docx", "filename": "Hạng Mục A.docx", "title": "Hạng mục A – Kế hoạch phân tích, định nghĩa chỉ số & nghiên cứu thị trường"},
    {"id": "hm_b1", "group": "Hạng mục B", "rel_path": "Hạng Mục B/Hạng Mục B_Báo Cáo Khám Phá Dữ Liệu.docx", "filename": "Hạng Mục B_Báo Cáo Khám Phá Dữ Liệu.docx", "title": "Hạng mục B – Báo cáo Khám phá Dữ liệu (Profiling & Chất lượng ban đầu)"},
    {"id": "hm_b2", "group": "Hạng mục B", "rel_path": "Hạng Mục B/Sơ đồ quan hệ giữa các bảng.docx", "filename": "Sơ đồ quan hệ giữa các bảng.docx", "title": "Hạng mục B – Sơ đồ quan hệ giữa các bảng (ERD) & Từ điển dữ liệu"},
    {"id": "hm_c1", "group": "Hạng mục C", "rel_path": "Hạng Mục C/Hạng Mục C.docx", "filename": "Hạng Mục C.docx", "title": "Hạng mục C – Báo cáo Chất lượng Dữ liệu & Mô hình hóa"},
    {"id": "hm_c2", "group": "Hạng mục C", "rel_path": "Hạng Mục C/C2_Bang_quy_tac_lam_sach.xlsx", "filename": "C2_Bang_quy_tac_lam_sach.xlsx", "title": "Hạng mục C – Bảng quy tắc làm sạch dữ liệu (Excel)"},
    {"id": "hm_d1", "group": "Hạng mục D", "rel_path": "Hạng Mục D/Hạng Mục D.docx", "filename": "Hạng Mục D.docx", "title": "Hạng mục D – Mô hình Dự báo Nhu cầu, Backtest & Mô phỏng đặt hàng"},
    {"id": "hm_d2", "group": "Hạng mục D", "rel_path": "Hạng Mục D/D2_Ket_qua_backtest_va_mo_phong.xlsx", "filename": "D2_Ket_qua_backtest_va_mo_phong.xlsx", "title": "Hạng mục D – Kết quả Backtest & Mô phỏng đặt hàng (Excel)"},
    {"id": "hm_e1", "group": "Hạng mục E", "rel_path": "Hạng Mục E/Hạng Mục E.docx", "filename": "Hạng Mục E.docx", "title": "Hạng mục E – Báo cáo Phân tích & Chẩn đoán (Q1–Q8)"},
    {"id": "hm_e2", "group": "Hạng mục E", "rel_path": "Hạng Mục E/E2_Phu_luc_phuong_phap.docx", "filename": "E2_Phu_luc_phuong_phap.docx", "title": "Hạng mục E – Phụ lục phương pháp phân tích & kiểm định thống kê"},
    {"id": "hm_f", "group": "Hạng mục F", "rel_path": "Hạng Mục F/Hạng Mục F.docx", "filename": "Hạng Mục F.docx", "title": "Hạng mục F – Thiết kế Dashboard & Hướng dẫn sử dụng"},
    {"id": "hm_g1", "group": "Hạng mục G", "rel_path": "Hạng Mục G/Hạng Mục G.docx", "filename": "Hạng Mục G.docx", "title": "Hạng mục G – Thiết kế AI Agent & Bộ kiểm thử 30 câu hỏi"},
    {"id": "hm_g2", "group": "Hạng mục G", "rel_path": "Hạng Mục G/G4_Kich_ban_Demo_Agent.docx", "filename": "G4_Kich_ban_Demo_Agent.docx", "title": "Hạng mục G – Kịch bản Demo AI Agent"},
    {"id": "hm_h", "group": "Hạng mục H", "rel_path": "Hạng Mục H/Hạng Mục H.docx", "filename": "Hạng Mục H.docx", "title": "Hạng mục H – Sơ đồ luồng xử lý, Báo cáo tổng hợp & Đề xuất hành động"},
    {"id": "sys_reconcile", "group": "Đối chiếu Web", "rel_path": "../DATA_RECONCILIATION.xlsx", "filename": "DATA_RECONCILIATION.xlsx", "title": "Bảng Đối chiếu KPI Website vs Hạng mục E/D & API Tests (Excel)"},
    {"id": "sys_upload_test", "group": "Đối chiếu Web", "rel_path": "../UPLOAD_VALIDATION_TEST_REPORT.docx", "filename": "UPLOAD_VALIDATION_TEST_REPORT.docx", "title": "Báo cáo Kiểm thử 20 Test Cases Upload & Validation (Word)"},
]

HANG_MUC_BY_ID = {d["id"]: d for d in HANG_MUC_DOCS}


def _docx_to_html(path: Path) -> str:
    """Đọc trực tiếp nội dung file Word .docx (đoạn văn + tiêu đề + bảng) sang HTML sạch để xem trực tiếp trên web."""
    from docx import Document
    from docx.oxml.text.paragraph import CT_P
    from docx.oxml.table import CT_Tbl
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    doc = Document(str(path))
    parts = []
    for child in doc.element.body.iterchildren():
        if isinstance(child, CT_P):
            p = Paragraph(child, doc)
            txt = p.text.strip()
            if not txt:
                continue
            style_name = (p.style.name or "").lower()
            esc = html_lib.escape(txt)
            if "heading 1" in style_name or "title" in style_name:
                parts.append(f'<h2 class="text-base font-extrabold text-[#40363A] mt-4 mb-1.5 border-b border-[#FFCAD4] pb-1">{esc}</h2>')
            elif "heading 2" in style_name:
                parts.append(f'<h3 class="text-sm font-extrabold text-[#9D8189] mt-3.5 mb-1">{esc}</h3>')
            elif "heading 3" in style_name:
                parts.append(f'<h4 class="text-xs font-bold text-[#40363A] mt-2.5 mb-1">{esc}</h4>')
            elif "list" in style_name:
                parts.append(f'<li class="ml-4 list-disc text-xs text-[#40363A] leading-relaxed">{esc}</li>')
            else:
                parts.append(f'<p class="text-xs text-[#40363A] leading-relaxed mb-1.5">{esc}</p>')
        elif isinstance(child, CT_Tbl):
            tbl = Table(child, doc)
            rows_html = []
            for r_i, row in enumerate(tbl.rows):
                tag = "th" if r_i == 0 else "td"
                cls = "bg-[#D8E2DC]/45 font-bold text-[#40363A] px-2.5 py-1.5 border border-[#9D8189]/25 text-left" if r_i == 0 else "px-2.5 py-1.5 border border-[#9D8189]/20 text-[#40363A]"
                cells = "".join(f'<{tag} class="{cls}">{html_lib.escape(c.text.strip())}</{tag}>' for c in row.cells)
                rows_html.append(f"<tr>{cells}</tr>")
            parts.append(f'<div class="overflow-x-auto my-3"><table class="w-full border-collapse text-[11px] bg-white">{"".join(rows_html)}</table></div>')
    return "\n".join(parts)


async def api_docs_list(request: Request):
    items = []
    for d in HANG_MUC_DOCS:
        p = (HANG_MUC_DIR / d["rel_path"]).resolve()
        if p.exists():
            items.append({
                "id": d["id"],
                "group": d["group"],
                "filename": d["filename"],
                "title": d["title"],
                "size_bytes": p.stat().st_size,
                "viewable": d["filename"].lower().endswith(".docx"),
            })
    return JSONResponse({"docs": items})


async def api_docs_get(request: Request):
    doc_id = request.path_params["filename"]
    spec = HANG_MUC_BY_ID.get(doc_id) or next((d for d in HANG_MUC_DOCS if d["filename"] == doc_id), None)
    if not spec:
        return JSONResponse({"error": "Tài liệu không tồn tại hoặc không được phép truy cập."}, status_code=404)
    p = (HANG_MUC_DIR / spec["rel_path"]).resolve()
    if not p.exists():
        return JSONResponse({"error": "Tệp chưa tồn tại trên máy chủ."}, status_code=404)
    if request.query_params.get("download") == "1" or not spec["filename"].lower().endswith(".docx"):
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document" if spec["filename"].lower().endswith(".docx") else None
        return FileResponse(p, filename=spec["filename"], media_type=mime)
    html_content = _docx_to_html(p)
    return JSONResponse({
        "id": spec["id"],
        "group": spec["group"],
        "filename": spec["filename"],
        "title": spec["title"],
        "html": html_content,
    })


# ── 13. Cleaned Dataset Downloads (Bộ dữ liệu đã làm sạch Hạng mục C) ──────
CLEAN_CSV_DIR = ROOT / "data" / "processed" / "clean_csv"
CLEAN_DATA_CATALOG = [
    {"filename": "stores_clean.csv", "title": "Danh mục 50 cửa hàng sạch", "desc": "50 dòng • Đã chuẩn hóa quận theo tên cửa hàng (quy tắc ST1)", "kind": "file"},
    {"filename": "products_clean.csv", "title": "Danh mục 400 sản phẩm sạch", "desc": "400 dòng • Bổ sung phân nhóm cat_group (40 SKU tươi sống)", "kind": "file"},
    {"filename": "daily_sales_clean.csv", "title": "Dữ liệu bán hàng sạch (2024–2025)", "desc": "1.292.560 dòng • Đã loại 2.585 trùng, sửa 532 giá=0, khôi phục 200 dòng thiếu", "kind": "stream_sales"},
    {"filename": "daily_inventory_clean.csv", "title": "Dữ liệu tồn kho & hàng hủy sạch", "desc": "1.292.560 dòng • Chuẩn hóa mã CH, sửa 673 hủy âm, khớp 100% cân đối tồn", "kind": "stream_inv"},
    {"filename": "promotions_clean.csv", "title": "Dữ liệu khuyến mãi sạch", "desc": "170 dòng • Bổ sung duration_days", "kind": "file"},
    {"filename": "deliveries_clean.csv", "title": "Dữ liệu giao hàng DC sạch", "desc": "32.314 dòng • Chuẩn hóa 2 định dạng giờ, tính late_min & cờ trễ", "kind": "file"},
    {"filename": "weather_clean.csv", "title": "Dữ liệu thời tiết TP.HCM sạch", "desc": "731 dòng • Điền 11 ngày thiếu mưa theo trung vị tháng, gắn cờ mùa mưa", "kind": "file"},
    {"filename": "calendar_clean.csv", "title": "Lịch âm dương, lễ Tết & ngày lương", "desc": "762 dòng • Dữ liệu bổ sung Hạng mục B", "kind": "file"},
    {"filename": "fact_daily_clean.parquet", "title": "Bảng phân tích tổng hợp sạch (Parquet)", "desc": "1.292.560 dòng × 60 cột • Nối đủ 7 bảng + lịch, tối ưu tải nhanh", "kind": "parquet"},
]


async def api_clean_data_list(request: Request):
    items = []
    for c in CLEAN_DATA_CATALOG:
        sz = None
        if c["kind"] == "file":
            p = CLEAN_CSV_DIR / c["filename"]
            if p.exists():
                sz = p.stat().st_size
        elif c["kind"] == "parquet":
            p = ROOT / "data" / "processed" / "fact_daily.parquet"
            if p.exists():
                sz = p.stat().st_size
        items.append({**c, "size_bytes": sz})
    return JSONResponse({"datasets": items})


async def api_clean_data_download(request: Request):
    fname = request.path_params["filename"]
    spec = next((c for c in CLEAN_DATA_CATALOG if c["filename"] == fname), None)
    if not spec:
        return JSONResponse({"error": "Không tìm thấy tệp dữ liệu sạch."}, status_code=404)

    if spec["kind"] == "file":
        p = CLEAN_CSV_DIR / fname
        if not p.exists():
            return JSONResponse({"error": "Tệp chưa tồn tại."}, status_code=404)
        return FileResponse(p, filename=fname, media_type="text/csv; charset=utf-8")

    if spec["kind"] == "parquet":
        p = ROOT / "data" / "processed" / "fact_daily.parquet"
        return FileResponse(p, filename=fname, media_type="application/octet-stream")

    # Stream cleaned daily_sales or daily_inventory CSV directly from in-memory clean fact table
    if spec["kind"] == "stream_sales":
        cols = ["date", "store_id", "sku_id", "units_sold", "unit_price", "revenue", "promo_id", "price_imputed", "sales_imputed"]
    else:
        cols = ["date", "store_id", "sku_id", "opening_qty", "received_qty", "waste_qty", "closing_qty", "stockout", "waste_fixed"]

    def iter_csv():
        yield ("\ufeff" + ",".join(cols) + "\n").encode("utf-8")
        chunk = 50000
        df = store.fact
        for start in range(0, len(df), chunk):
            sub = df.iloc[start : start + chunk][cols].copy()
            sub["date"] = sub["date"].dt.strftime("%Y-%m-%d")
            yield sub.to_csv(index=False, header=False).encode("utf-8")

    return StreamingResponse(
        iter_csv(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


async def serve_index(request: Request):
    return FileResponse(FRONTEND_DIR / "index.html")


routes = [
    Route("/api/health", api_health),
    Route("/api/filters", api_filters),
    Route("/api/overview", api_overview),
    Route("/api/waste", api_waste),
    Route("/api/stockout", api_stockout),
    Route("/api/root-cause", api_root_cause),
    Route("/api/stores", api_stores),
    Route("/api/stores/{store_id}", api_store_detail),
    Route("/api/forecasts", api_forecasts),
    Route("/api/order-recommendations", api_order_recommendations, methods=["GET", "POST"]),
    Route("/api/model-metrics", api_model_metrics),
    Route("/api/data-quality", api_data_quality),
    Route("/api/workflow", api_workflow),
    Route("/api/agent/chat", api_agent_chat, methods=["POST"]),
    Route("/api/agent/history", api_agent_history),
    Route("/api/agent/eval", api_agent_eval),
    Route("/api/reports/export", api_reports_export),
    # Upload Session & Validation APIs
    Route("/api/sessions", api_sessions_create, methods=["POST"]),
    Route("/api/sessions/{session_id}", api_sessions_get, methods=["GET"]),
    Route("/api/sessions/{session_id}", api_sessions_delete, methods=["DELETE"]),
    Route("/api/sessions/{session_id}/files", api_sessions_clear_files, methods=["DELETE"]),
    Route("/api/sessions/{session_id}/upload", api_sessions_upload, methods=["POST"]),
    Route("/api/sessions/{session_id}/files/{file_id}", api_sessions_delete_file, methods=["DELETE"]),
    Route("/api/sessions/{session_id}/process", api_sessions_process, methods=["POST"]),
    Route("/api/sessions/{session_id}/status", api_sessions_status, methods=["GET"]),
    # Project Dataset Đề 2 (7 CSV) & Docs Viewer/Download
    Route("/api/dataset-de2", api_de2_list, methods=["GET"]),
    Route("/api/dataset-de2/{filename}", api_de2_download, methods=["GET"]),
    Route("/api/sessions/{session_id}/load-de2", api_sessions_load_de2, methods=["POST"]),
    Route("/api/docs", api_docs_list, methods=["GET"]),
    Route("/api/docs/{filename}", api_docs_get, methods=["GET"]),
    Route("/api/clean-data", api_clean_data_list, methods=["GET"]),
    Route("/api/clean-data/{filename}", api_clean_data_download, methods=["GET"]),
    # SPA Clean URL Routes
    Route("/", serve_index),
    Route("/workflow/upload", serve_index),
    Route("/workflow/review", serve_index),
    Route("/workflow/processing", serve_index),
    Route("/dashboard", serve_index),
    Route("/dashboard/{rest:path}", serve_index),
]

if FRONTEND_DIR.exists():
    routes.append(Mount("/static", app=StaticFiles(directory=str(FRONTEND_DIR)), name="static"))

app = Starlette(debug=False, routes=routes, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
