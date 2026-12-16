"""
Unified in-memory data store & SQLite state persistence for FreshFlow AI.
Single source of truth for Dashboard, Root Cause, Forecast, AI Agent, and Exports.
"""
import gc
import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
import pyarrow as pa

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data" / "processed"
QUALITY_DIR = DATA_DIR / "quality"
ANALYTICS_DIR = DATA_DIR / "analytics"
MODEL_DIR = DATA_DIR / "models"
DB_PATH = DATA_DIR / "freshflow_state.db"


class DataStore:
    def __init__(self):
        self.loaded_at: float = 0.0
        self.fact: pd.DataFrame = pd.DataFrame()
        self.stores: pd.DataFrame = pd.DataFrame()
        self.products: pd.DataFrame = pd.DataFrame()
        self.fresh_products: pd.DataFrame = pd.DataFrame()
        self.promotions: pd.DataFrame = pd.DataFrame()
        self.deliveries: pd.DataFrame = pd.DataFrame()
        self.weather: pd.DataFrame = pd.DataFrame()
        self.test_preds: pd.DataFrame = pd.DataFrame()
        self.next_recs: pd.DataFrame = pd.DataFrame()

        self.diagnostics: Dict[str, Any] = {}
        self.forecast_summary: Dict[str, Any] = {}
        self.quality_report: Dict[str, Any] = {}
        self.cleaning_rules: List[Dict[str, Any]] = []
        self.profiles: Dict[str, Any] = {}
        self.row_reconciliation: Dict[str, Any] = {}
        self.pipeline_runs: List[Dict[str, Any]] = []
        self.meta: Dict[str, Any] = {}
        self.agent_eval: Dict[str, Any] = {}

        self._init_db()

    def _init_db(self):
        conn = sqlite3.connect(DB_PATH)
        cur = conn.cursor()
        cur.execute("""
            CREATE TABLE IF NOT EXISTS order_adjustments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                store_id TEXT NOT NULL,
                sku_id TEXT NOT NULL,
                recommended_qty INTEGER NOT NULL,
                adjusted_qty INTEGER NOT NULL,
                reason TEXT DEFAULT '',
                status TEXT DEFAULT 'Đã duyệt',
                updated_at TEXT NOT NULL,
                UNIQUE(date, store_id, sku_id)
            )
        """)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS agent_sessions (
                session_id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS agent_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                evidence_json TEXT DEFAULT '{}',
                created_at TEXT NOT NULL
            )
        """)
        conn.commit()
        conn.close()

    def load(self):
        t0 = time.time()
        fact_cols = [
            "date", "store_id", "sku_id", "sku_name", "category", "cat_group", "district", "dc_id",
            "opening_qty", "received_qty", "waste_qty", "closing_qty", "units_sold",
            "unit_price", "revenue", "promo_id", "price_imputed", "sales_imputed", "waste_fixed",
            "stockout", "waste_value", "received_value",
            "new_store", "rain_season", "heavy_rain", "rain_imputed",
            "late_min", "late_90", "arrival_missing", "dow",
        ]
        self.fact = pd.read_parquet(DATA_DIR / "fact_daily.parquet", columns=fact_cols, engine="pyarrow", use_threads=False)
        self.fact["date"] = pd.to_datetime(self.fact["date"])
        self.fact["year_month"] = self.fact["date"].dt.strftime("%Y-%m").astype("category")
        self.fact["year"] = self.fact["date"].dt.year.astype("int16")
        self.fact["dow"] = self.fact["dow"].astype("int8")
        for icol in ("revenue", "waste_value", "received_value", "unit_price"):
            if icol in self.fact.columns:
                self.fact[icol] = self.fact[icol].astype("int32")
        for qcol in ("opening_qty", "received_qty", "waste_qty", "units_sold", "closing_qty"):
            if qcol in self.fact.columns:
                self.fact[qcol] = self.fact[qcol].astype("int16")
        if "late_min" in self.fact.columns:
            self.fact["late_min"] = self.fact["late_min"].astype("float32")
        for ccol in ("district", "dc_id"):
            if ccol in self.fact.columns:
                self.fact[ccol] = self.fact[ccol].astype("category")

        self.stores = pd.read_parquet(DATA_DIR / "stores.parquet", engine="pyarrow", use_threads=False)
        self.products = pd.read_parquet(DATA_DIR / "products.parquet", engine="pyarrow", use_threads=False)
        self.fresh_products = self.products[self.products["is_fresh"] == 1].copy()
        self.promotions = pd.read_parquet(DATA_DIR / "promotions.parquet", engine="pyarrow", use_threads=False)
        self.deliveries = pd.read_parquet(DATA_DIR / "deliveries.parquet", engine="pyarrow", use_threads=False)
        self.deliveries["date"] = pd.to_datetime(self.deliveries["date"])
        self.weather = pd.read_parquet(DATA_DIR / "weather.parquet", engine="pyarrow", use_threads=False)
        self.weather["date"] = pd.to_datetime(self.weather["date"])

        if (MODEL_DIR / "test_predictions.parquet").exists():
            tp_cols = [
                "date", "store_id", "sku_id", "sku_name", "category",
                "units_sold", "received_qty", "waste_qty",
                "pred_current_rule", "pred_seasonal_dow", "pred_lgbm_raw",
                "pred_lower", "pred_upper", "recommended_order_qty",
                "on_promo", "heavy_rain", "stockout",
            ]
            self.test_preds = pd.read_parquet(MODEL_DIR / "test_predictions.parquet", columns=tp_cols, engine="pyarrow", use_threads=False)
            self.test_preds["date"] = pd.to_datetime(self.test_preds["date"])
        if (MODEL_DIR / "next_day_recommendations.parquet").exists():
            self.next_recs = pd.read_parquet(MODEL_DIR / "next_day_recommendations.parquet", engine="pyarrow", use_threads=False)
            self.next_recs["date"] = pd.to_datetime(self.next_recs["date"])

        self.diagnostics = self._load_json(ANALYTICS_DIR / "diagnostics.json", {})
        self.forecast_summary = self._load_json(MODEL_DIR / "forecast_summary.json", {})
        self.quality_report = self._load_json(QUALITY_DIR / "quality_report.json", {})
        self.cleaning_rules = self._load_json(QUALITY_DIR / "cleaning_rules.json", [])
        self.profiles = self._load_json(QUALITY_DIR / "profiles.json", {})
        self.row_reconciliation = self._load_json(QUALITY_DIR / "row_reconciliation.json", {})
        self.pipeline_runs = self._load_json(QUALITY_DIR / "pipeline_runs.json", [])
        self.meta = self._load_json(QUALITY_DIR / "meta.json", {})
        self.agent_eval = self._load_json(ANALYTICS_DIR / "agent_eval_30.json", {})

        gc.collect()
        pa.default_memory_pool().release_unused()

        self.loaded_at = time.time()
        print(f"[DataStore] Loaded {len(self.fact):,} fact rows in {self.loaded_at - t0:.2f}s")

    @staticmethod
    def _load_json(path: Path, default: Any):
        if path.exists():
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        return default

    def filter_fact(
        self,
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        store_id: Optional[str] = None,
        category: Optional[str] = None,
        sku_id: Optional[str] = None,
        dc_id: Optional[str] = None,
    ) -> pd.DataFrame:
        df = self.fact
        has_store = bool(store_id and store_id != "ALL")
        has_cat = bool(category and category != "ALL")
        has_sku = bool(sku_id and sku_id != "ALL")
        has_dc = bool(dc_id and dc_id != "ALL")
        if not (start_date or end_date or has_store or has_cat or has_sku or has_dc):
            return df

        mask = pd.Series(True, index=df.index)
        if start_date:
            mask &= df["date"] >= pd.Timestamp(start_date)
        if end_date:
            mask &= df["date"] <= pd.Timestamp(end_date)
        if has_store:
            mask &= df["store_id"] == store_id
        if has_cat:
            mask &= df["category"] == category
        if has_sku:
            mask &= df["sku_id"] == sku_id
        if has_dc:
            mask &= df["dc_id"] == dc_id
        return df.loc[mask]

    # ── SQLite State Helpers ────────────────────────────────────────────────
    def get_adjustments_map(self) -> Dict[str, Dict[str, Any]]:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM order_adjustments").fetchall()
        conn.close()
        return {f"{r['date']}|{r['store_id']}|{r['sku_id']}": dict(r) for r in rows}

    def save_adjustment(
        self, date: str, store_id: str, sku_id: str,
        recommended_qty: int, adjusted_qty: int, reason: str, status: str
    ) -> Dict[str, Any]:
        now = time.strftime("%Y-%m-%dT%H:%M:%S")
        conn = sqlite3.connect(DB_PATH)
        conn.execute("""
            INSERT INTO order_adjustments (date, store_id, sku_id, recommended_qty, adjusted_qty, reason, status, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(date, store_id, sku_id) DO UPDATE SET
                adjusted_qty = excluded.adjusted_qty,
                reason = excluded.reason,
                status = excluded.status,
                updated_at = excluded.updated_at
        """, (date, store_id, sku_id, recommended_qty, adjusted_qty, reason, status, now))
        conn.commit()
        conn.close()
        return {
            "date": date, "store_id": store_id, "sku_id": sku_id,
            "recommended_qty": recommended_qty, "adjusted_qty": adjusted_qty,
            "reason": reason, "status": status, "updated_at": now,
        }

    def save_chat_turn(self, session_id: str, user_msg: str, assistant_msg: str, evidence: Dict[str, Any]):
        now = time.strftime("%Y-%m-%dT%H:%M:%S")
        conn = sqlite3.connect(DB_PATH)
        cur = conn.cursor()
        exists = cur.execute("SELECT 1 FROM agent_sessions WHERE session_id=?", (session_id,)).fetchone()
        if not exists:
            title = user_msg[:60] + ("..." if len(user_msg) > 60 else "")
            cur.execute(
                "INSERT INTO agent_sessions (session_id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
                (session_id, title, now, now),
            )
        else:
            cur.execute("UPDATE agent_sessions SET updated_at=? WHERE session_id=?", (now, session_id))
        cur.execute(
            "INSERT INTO agent_messages (session_id, role, content, evidence_json, created_at) VALUES (?, ?, ?, ?, ?)",
            (session_id, "user", user_msg, "{}", now),
        )
        cur.execute(
            "INSERT INTO agent_messages (session_id, role, content, evidence_json, created_at) VALUES (?, ?, ?, ?, ?)",
            (session_id, "assistant", assistant_msg, json.dumps(evidence, ensure_ascii=False), now),
        )
        conn.commit()
        conn.close()

    def get_chat_sessions(self) -> List[Dict[str, Any]]:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        rows = conn.execute("SELECT * FROM agent_sessions ORDER BY updated_at DESC LIMIT 30").fetchall()
        conn.close()
        return [dict(r) for r in rows]

    def get_chat_messages(self, session_id: str) -> List[Dict[str, Any]]:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT id, role, content, evidence_json, created_at FROM agent_messages WHERE session_id=? ORDER BY id ASC",
            (session_id,),
        ).fetchall()
        conn.close()
        out = []
        for r in rows:
            d = dict(r)
            d["evidence"] = json.loads(d.pop("evidence_json") or "{}")
            out.append(d)
        return out


store = DataStore()
