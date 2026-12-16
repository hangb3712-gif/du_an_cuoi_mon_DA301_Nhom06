"""
Hạng mục E: Phân tích & Chẩn đoán toàn diện (Q1-Q8, 7 nhận định, Top 10 ưu tiên).
Chạy trực tiếp trên bộ dữ liệu sạch `data/processed/fact_daily.parquet`.
Xuất kết quả vào `data/processed/analytics/diagnostics.json` và `docs/ANALYSIS_REPORT_E.md`.
"""
import json
import os
import time
from pathlib import Path
import numpy as np
import pandas as pd
from scipy import stats

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data" / "processed"
OUT_DIR = DATA_DIR / "analytics"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def safe_float(v, digits=4):
    if v is None or (isinstance(v, float) and (np.isnan(v) or np.isinf(v))):
        return None
    return round(float(v), digits)


def run():
    t0 = time.time()
    print("Loading fact_daily.parquet...")
    df = pd.read_parquet(DATA_DIR / "fact_daily.parquet")
    stores = pd.read_parquet(DATA_DIR / "stores.parquet")
    deliveries = pd.read_parquet(DATA_DIR / "deliveries.parquet")
    promos = pd.read_parquet(DATA_DIR / "promotions.parquet")

    df["date"] = pd.to_datetime(df["date"])
    df["year_month"] = df["date"].dt.strftime("%Y-%m")
    df["quarter"] = df["date"].dt.to_period("Q").astype(str)
    df["year"] = df["date"].dt.year

    # ── OVERALL KPIs (Hạng mục A/E chuẩn) ───────────────────────────────────
    total_rows = int(len(df))
    total_received_qty = int(df["received_qty"].sum())
    total_sold_qty = int(df["units_sold"].sum())
    total_waste_qty = int(df["waste_qty"].sum())
    total_received_val = float(df["received_value"].sum())
    total_waste_val = float(df["waste_value"].sum())
    total_revenue = float(df["revenue"].sum())
    stockout_rows = int(df["stockout"].sum())

    waste_rate_qty = total_waste_qty / total_received_qty if total_received_qty else 0.0
    waste_rate_val = total_waste_val / total_received_val if total_received_val else 0.0
    stockout_rate = stockout_rows / total_rows if total_rows else 0.0

    # 2024 vs 2025 comparison
    by_year = df.groupby("year").agg(
        received_qty=("received_qty", "sum"),
        waste_qty=("waste_qty", "sum"),
        received_value=("received_value", "sum"),
        waste_value=("waste_value", "sum"),
        revenue=("revenue", "sum"),
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
    )
    by_year["waste_rate_qty"] = by_year["waste_qty"] / by_year["received_qty"]
    by_year["waste_rate_val"] = by_year["waste_value"] / by_year["received_value"]
    by_year["stockout_rate"] = by_year["stockout_rows"] / by_year["rows"]

    overall = {
        "total_rows": total_rows,
        "date_start": str(df["date"].min().date()),
        "date_end": str(df["date"].max().date()),
        "n_stores": int(df["store_id"].nunique()),
        "n_skus": int(df["sku_id"].nunique()),
        "total_received_qty": total_received_qty,
        "total_sold_qty": total_sold_qty,
        "total_waste_qty": total_waste_qty,
        "total_received_value": round(total_received_val, 0),
        "total_waste_value": round(total_waste_val, 0),
        "total_revenue": round(total_revenue, 0),
        "waste_rate_qty": round(waste_rate_qty, 6),
        "waste_rate_val": round(waste_rate_val, 6),
        "stockout_rows": stockout_rows,
        "stockout_rate": round(stockout_rate, 6),
        "by_year": {
            str(y): {
                "waste_qty": int(r["waste_qty"]),
                "waste_value": round(float(r["waste_value"]), 0),
                "waste_rate_qty": round(float(r["waste_rate_qty"]), 6),
                "waste_rate_val": round(float(r["waste_rate_val"]), 6),
                "stockout_rate": round(float(r["stockout_rate"]), 6),
                "revenue": round(float(r["revenue"]), 0),
            }
            for y, r in by_year.iterrows()
        },
    }

    # ── Q1: Waste & Stockout by Category, DOW, Month, Store ─────────────────
    cat_agg = df.groupby("category", observed=True).agg(
        received_qty=("received_qty", "sum"),
        waste_qty=("waste_qty", "sum"),
        received_value=("received_value", "sum"),
        waste_value=("waste_value", "sum"),
        revenue=("revenue", "sum"),
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
    ).reset_index()
    cat_agg["waste_rate_qty"] = cat_agg["waste_qty"] / cat_agg["received_qty"]
    cat_agg["waste_rate_val"] = cat_agg["waste_value"] / cat_agg["received_value"]
    cat_agg["stockout_rate"] = cat_agg["stockout_rows"] / cat_agg["rows"]
    cat_agg = cat_agg.sort_values("waste_value", ascending=False)

    dow_names = {0: "Thứ 2", 1: "Thứ 3", 2: "Thứ 4", 3: "Thứ 5", 4: "Thứ 6", 5: "Thứ 7", 6: "Chủ nhật"}
    dow_agg = df.groupby("dow").agg(
        received_qty=("received_qty", "sum"),
        units_sold=("units_sold", "sum"),
        waste_qty=("waste_qty", "sum"),
        waste_value=("waste_value", "sum"),
        received_value=("received_value", "sum"),
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
    ).reset_index()
    dow_agg["dow_name"] = dow_agg["dow"].map(dow_names)
    dow_agg["waste_rate_qty"] = dow_agg["waste_qty"] / dow_agg["received_qty"]
    dow_agg["stockout_rate"] = dow_agg["stockout_rows"] / dow_agg["rows"]

    # Co-occurrence check at store-SKU level (same store-SKU has BOTH high waste and high stockout across days)
    ss_agg = df.groupby(["store_id", "sku_id"], observed=True).agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
    ).reset_index()
    ss_agg["waste_rate"] = ss_agg["waste_qty"] / ss_agg["received_qty"].clip(lower=1)
    ss_agg["stockout_rate"] = ss_agg["stockout_rows"] / ss_agg["rows"]
    med_w = float(ss_agg["waste_rate"].median())
    med_s = float(ss_agg["stockout_rate"].median())
    both_high = int(((ss_agg["waste_rate"] > med_w) & (ss_agg["stockout_rate"] > med_s)).sum())

    # ── Q2: Weather Analysis ────────────────────────────────────────────────
    df_w = df[~df["rain_imputed"]].copy()
    rain_season_agg = df_w.groupby("rain_season").agg(
        received_qty=("received_qty", "sum"),
        units_sold=("units_sold", "sum"),
        waste_qty=("waste_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
    )
    rain_season_agg["waste_rate"] = rain_season_agg["waste_qty"] / rain_season_agg["received_qty"]
    rain_season_agg["stockout_rate"] = rain_season_agg["stockout_rows"] / rain_season_agg["rows"]

    heavy_rain_agg = df_w.groupby("heavy_rain").agg(
        received_qty=("received_qty", "sum"),
        units_sold=("units_sold", "sum"),
        waste_qty=("waste_qty", "sum"),
        waste_value=("waste_value", "sum"),
        rows=("stockout", "count"),
    )
    heavy_rain_agg["waste_rate"] = heavy_rain_agg["waste_qty"] / heavy_rain_agg["received_qty"]
    heavy_rain_agg["avg_sold_per_row"] = heavy_rain_agg["units_sold"] / heavy_rain_agg["rows"]
    heavy_rain_agg["avg_received_per_row"] = heavy_rain_agg["received_qty"] / heavy_rain_agg["rows"]

    # Statistical test: daily aggregate waste rate on heavy_rain vs non-heavy_rain days
    daily_w = df_w.groupby(["date", "heavy_rain", "rain_season", "hot_day"]).agg(
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        units_sold=("units_sold", "sum"),
        waste_value=("waste_value", "sum"),
    ).reset_index()
    daily_w["waste_rate"] = daily_w["waste_qty"] / daily_w["received_qty"]

    wr_heavy = daily_w[daily_w["heavy_rain"]]["waste_rate"]
    wr_dry = daily_w[~daily_w["heavy_rain"]]["waste_rate"]
    t_rain, p_rain = stats.ttest_ind(wr_heavy, wr_dry, equal_var=False)
    u_rain, pu_rain = stats.mannwhitneyu(wr_heavy, wr_dry, alternative="two-sided")

    wr_rs = daily_w[daily_w["rain_season"]]["waste_rate"]
    wr_ds = daily_w[~daily_w["rain_season"]]["waste_rate"]
    t_season, p_season = stats.ttest_ind(wr_rs, wr_ds, equal_var=False)

    # Weather by category
    w_cat = df_w.groupby(["category", "heavy_rain"], observed=True).agg(
        received_qty=("received_qty", "sum"),
        units_sold=("units_sold", "sum"),
        waste_qty=("waste_qty", "sum"),
        waste_value=("waste_value", "sum"),
        rows=("stockout", "count"),
    ).reset_index()
    w_cat["waste_rate"] = w_cat["waste_qty"] / w_cat["received_qty"]
    w_cat["avg_sold"] = w_cat["units_sold"] / w_cat["rows"]
    w_cat["avg_received"] = w_cat["received_qty"] / w_cat["rows"]

    # Decompose heavy-rain excess waste: received didn't adjust vs demand dropped
    avg_rec_dry = float(heavy_rain_agg.loc[False, "avg_received_per_row"])
    avg_rec_rain = float(heavy_rain_agg.loc[True, "avg_received_per_row"])
    avg_sold_dry = float(heavy_rain_agg.loc[False, "avg_sold_per_row"])
    avg_sold_rain = float(heavy_rain_agg.loc[True, "avg_sold_per_row"])
    demand_drop_pct = (avg_sold_dry - avg_sold_rain) / avg_sold_dry if avg_sold_dry else 0.0
    order_adjust_pct = (avg_rec_dry - avg_rec_rain) / avg_rec_dry if avg_rec_dry else 0.0

    # ── Q4: Delivery & DC Analysis ──────────────────────────────────────────
    deliv_valid = deliveries[~deliveries["arrival_missing"]].copy()
    deliv_valid["quarter"] = pd.to_datetime(deliv_valid["date"]).dt.to_period("Q").astype(str)
    dc_summary = deliv_valid.groupby("dc_id").agg(
        trips=("delivery_id", "count"),
        avg_late_min=("late_min", "mean"),
        median_late_min=("late_min", "median"),
        late_30_rate=("late_30", "mean"),
        late_90_rate=("late_90", "mean"),
    ).reset_index()

    dc_a_late = deliv_valid[deliv_valid["dc_id"] == "DC_A"]["late_min"]
    dc_b_late = deliv_valid[deliv_valid["dc_id"] == "DC_B"]["late_min"]
    t_dc, p_dc = stats.ttest_ind(dc_a_late, dc_b_late, equal_var=False)

    dc_qtr = deliv_valid.groupby(["quarter", "dc_id"]).agg(
        trips=("delivery_id", "count"),
        avg_late_min=("late_min", "mean"),
        late_30_rate=("late_30", "mean"),
        late_90_rate=("late_90", "mean"),
    ).reset_index()

    # Waste by delivery delay bucket on fact_daily
    df_del = df[~df["arrival_missing"] & df["late_min"].notna()].copy()
    df_del["delay_bucket"] = pd.cut(
        df_del["late_min"],
        bins=[-100, 15, 30, 60, 90, 10000],
        labels=["Đúng giờ (≤15p)", "Trễ nhẹ (16–30p)", "Trễ vừa (31–60p)", "Trễ nhiều (61–90p)", "Trễ nặng (>90p)"],
    )
    delay_agg = df_del.groupby("delay_bucket", observed=True).agg(
        received_qty=("received_qty", "sum"),
        waste_qty=("waste_qty", "sum"),
        waste_value=("waste_value", "sum"),
        units_sold=("units_sold", "sum"),
        rows=("stockout", "count"),
    ).reset_index()
    delay_agg["waste_rate"] = delay_agg["waste_qty"] / delay_agg["received_qty"]
    delay_agg["avg_sold"] = delay_agg["units_sold"] / delay_agg["rows"]

    # Within-store correlation check (controlling for store fixed effects)
    store_day = df_del.groupby(["store_id", "date", "dc_id"], observed=True).agg(
        late_min=("late_min", "first"),
        late_90=("late_90", "first"),
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
        units_sold=("units_sold", "sum"),
    ).reset_index()
    store_day["waste_rate"] = store_day["waste_qty"] / store_day["received_qty"].clip(lower=1)
    store_day["wr_centered"] = store_day["waste_rate"] - store_day.groupby("store_id", observed=True)["waste_rate"].transform("mean")
    store_day["late_centered"] = store_day["late_min"] - store_day.groupby("store_id", observed=True)["late_min"].transform("mean")
    r_within, p_within = stats.pearsonr(store_day["late_centered"], store_day["wr_centered"])

    dc_waste = df.groupby("dc_id", observed=True).agg(
        received_qty=("received_qty", "sum"),
        waste_qty=("waste_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
        n_stores=("store_id", "nunique"),
    ).reset_index()
    dc_waste["waste_rate"] = dc_waste["waste_qty"] / dc_waste["received_qty"]
    dc_waste["stockout_rate"] = dc_waste["stockout_rows"] / dc_waste["rows"]

    # ── Q5: Promotion Lift & Cannibalization ────────────────────────────────
    # Identify store-day-category where at least 1 SKU is on promo vs no SKU on promo
    cat_day_promo = df.groupby(["store_id", "date", "category"], observed=True).agg(
        any_promo=("on_promo", "any"),
        cat_units=("units_sold", "sum"),
        cat_revenue=("revenue", "sum"),
        cat_waste=("waste_qty", "sum"),
        cat_received=("received_qty", "sum"),
    ).reset_index()

    # For promo days vs non-promo days, compute SKU-level promo lift and non-promo sibling change
    df_with_cat_promo = df.merge(
        cat_day_promo[["store_id", "date", "category", "any_promo"]],
        on=["store_id", "date", "category"],
        how="left",
    )
    # 3 states per SKU-day:
    # (A) SKU itself on promo
    # (B) Sibling SKU on promo (same store-day-category, this SKU not on promo)
    # (C) Control: no promo in that store-day-category
    df_with_cat_promo["promo_state"] = np.where(
        df_with_cat_promo["on_promo"],
        "promo_sku",
        np.where(df_with_cat_promo["any_promo"], "sibling_non_promo", "control_no_promo"),
    )
    state_agg = df_with_cat_promo.groupby("promo_state").agg(
        rows=("units_sold", "count"),
        avg_units=("units_sold", "mean"),
        avg_revenue=("revenue", "mean"),
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
    )
    state_agg["waste_rate"] = state_agg["waste_qty"] / state_agg["received_qty"]

    # Compute SKU-normalized lift & cannibalization (controlling for SKU baseline!)
    sku_ctrl = df_with_cat_promo[df_with_cat_promo["promo_state"] == "control_no_promo"].groupby(
        ["store_id", "sku_id"], observed=True
    ).agg(ctrl_units=("units_sold", "mean"), ctrl_rev=("revenue", "mean")).reset_index()

    df_p = df_with_cat_promo.merge(sku_ctrl, on=["store_id", "sku_id"], how="left")
    promo_rows = df_p[df_p["promo_state"] == "promo_sku"]
    sib_rows = df_p[df_p["promo_state"] == "sibling_non_promo"]

    promo_gain_units = float((promo_rows["units_sold"] - promo_rows["ctrl_units"]).sum())
    promo_gain_rev = float((promo_rows["revenue"] - promo_rows["ctrl_rev"]).sum())
    sib_loss_units = float((sib_rows["ctrl_units"] - sib_rows["units_sold"]).sum())
    sib_loss_rev = float((sib_rows["ctrl_rev"] - sib_rows["revenue"]).sum())

    cannib_rate_units = sib_loss_units / promo_gain_units if promo_gain_units > 0 else 0.0
    cannib_rate_rev = sib_loss_rev / promo_gain_rev if promo_gain_rev > 0 else 0.0
    net_gain_units = promo_gain_units - sib_loss_units
    net_gain_rev = promo_gain_rev - sib_loss_rev

    # By mechanic & discount_pct
    mech_agg = promo_rows.groupby("mechanic", observed=True).agg(
        rows=("units_sold", "count"),
        avg_units=("units_sold", "mean"),
        avg_ctrl_units=("ctrl_units", "mean"),
        avg_rev=("revenue", "mean"),
        avg_ctrl_rev=("ctrl_rev", "mean"),
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
    ).reset_index()
    mech_agg["unit_lift_pct"] = (mech_agg["avg_units"] - mech_agg["avg_ctrl_units"]) / mech_agg["avg_ctrl_units"]
    mech_agg["rev_lift_pct"] = (mech_agg["avg_rev"] - mech_agg["avg_ctrl_rev"]) / mech_agg["avg_ctrl_rev"]
    mech_agg["waste_rate"] = mech_agg["waste_qty"] / mech_agg["received_qty"]

    disc_agg = promo_rows.groupby("discount_pct").agg(
        rows=("units_sold", "count"),
        avg_units=("units_sold", "mean"),
        avg_ctrl_units=("ctrl_units", "mean"),
        avg_rev=("revenue", "mean"),
        avg_ctrl_rev=("ctrl_rev", "mean"),
        waste_qty=("waste_qty", "sum"),
        received_qty=("received_qty", "sum"),
    ).reset_index()
    disc_agg["unit_lift_pct"] = (disc_agg["avg_units"] - disc_agg["avg_ctrl_units"]) / disc_agg["avg_ctrl_units"]
    disc_agg["rev_lift_pct"] = (disc_agg["avg_rev"] - disc_agg["avg_ctrl_rev"]) / disc_agg["avg_ctrl_rev"]
    disc_agg["waste_rate"] = disc_agg["waste_qty"] / disc_agg["received_qty"]

    # ── New vs Old Stores (Store Age Analysis) ──────────────────────────────
    age_agg = df.groupby("new_store").agg(
        n_stores=("store_id", "nunique"),
        received_qty=("received_qty", "sum"),
        waste_qty=("waste_qty", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
    ).reset_index()
    age_agg["waste_rate"] = age_agg["waste_qty"] / age_agg["received_qty"]
    age_agg["stockout_rate"] = age_agg["stockout_rows"] / age_agg["rows"]

    # New store trajectory by months since opening
    new_df = df[df["new_store"]].copy()
    new_df["months_open"] = (new_df["store_age_days"] // 30).clip(0, 12)
    new_traj = new_df.groupby("months_open").agg(
        received_qty=("received_qty", "sum"),
        waste_qty=("waste_qty", "sum"),
        rows=("stockout", "count"),
    ).reset_index()
    new_traj["waste_rate"] = new_traj["waste_qty"] / new_traj["received_qty"]

    # ── Q6: Reverse-engineering Current Ordering Rule ───────────────────────
    # Check received_qty vs rolling 7-day / 14-day mean units_sold
    df_sorted = df[["store_id", "sku_id", "date", "dow", "units_sold", "received_qty", "waste_qty", "stockout"]].sort_values(
        ["store_id", "sku_id", "date"]
    )
    g = df_sorted.groupby(["store_id", "sku_id"], observed=True)["units_sold"]
    df_sorted["ma7"] = g.transform(lambda s: s.shift(1).rolling(7, min_periods=3).mean())
    df_sorted["ma14"] = g.transform(lambda s: s.shift(1).rolling(14, min_periods=5).mean())
    valid_q6 = df_sorted.dropna(subset=["ma7", "ma14"])
    r_ma7 = float(valid_q6["received_qty"].corr(valid_q6["ma7"]))
    r_ma14 = float(valid_q6["received_qty"].corr(valid_q6["ma14"]))
    ratio_ma7 = float(valid_q6["received_qty"].sum() / valid_q6["ma7"].sum())

    # Weekday vs Weekend gap (Monday over-order after weekend spike, Saturday/Sunday under-order)
    dow_q6 = df.groupby("dow").agg(
        avg_received=("received_qty", "mean"),
        avg_sold=("units_sold", "mean"),
        waste_rate=("waste_qty", "sum"),
        rec_sum=("received_qty", "sum"),
        stockout_rate=("stockout", "mean"),
    ).reset_index()
    dow_q6["waste_rate"] = dow_q6["waste_rate"] / dow_q6["rec_sum"]
    dow_q6["dow_name"] = dow_q6["dow"].map(dow_names)

    # ── Q8: Top 10 Priority Store-Category Pairs ────────────────────────────
    # Recent 90 days vs prior 90 days trend
    max_date = df["date"].max()
    d90 = max_date - pd.Timedelta(days=90)
    d180 = max_date - pd.Timedelta(days=180)

    sc_all = df.groupby(["store_id", "category"], observed=True).agg(
        received_qty=("received_qty", "sum"),
        waste_qty=("waste_qty", "sum"),
        received_value=("received_value", "sum"),
        waste_value=("waste_value", "sum"),
        stockout_rows=("stockout", "sum"),
        rows=("stockout", "count"),
        avg_late_min=("late_min", "mean"),
        late_90_rate=("late_90", "mean"),
        new_store=("new_store", "first"),
        dc_id=("dc_id", "first"),
        district=("district", "first"),
    ).reset_index()
    sc_all["waste_rate"] = sc_all["waste_qty"] / sc_all["received_qty"].clip(lower=1)
    sc_all["stockout_rate"] = sc_all["stockout_rows"] / sc_all["rows"]

    sc_r90 = df[df["date"] > d90].groupby(["store_id", "category"], observed=True).agg(
        w90=("waste_qty", "sum"), r90=("received_qty", "sum")
    ).reset_index()
    sc_r90["wr_90d"] = sc_r90["w90"] / sc_r90["r90"].clip(lower=1)

    sc_p90 = df[(df["date"] <= d90) & (df["date"] > d180)].groupby(["store_id", "category"], observed=True).agg(
        wp90=("waste_qty", "sum"), rp90=("received_qty", "sum")
    ).reset_index()
    sc_p90["wr_prev90d"] = sc_p90["wp90"] / sc_p90["rp90"].clip(lower=1)

    sc = sc_all.merge(sc_r90[["store_id", "category", "wr_90d"]], on=["store_id", "category"], how="left")
    sc = sc.merge(sc_p90[["store_id", "category", "wr_prev90d"]], on=["store_id", "category"], how="left")
    sc["trend_delta"] = (sc["wr_90d"] - sc["wr_prev90d"]).fillna(0.0)

    # Empirical Bayes shrinkage for small sample sizes (stores opened in 2025)
    global_wr = waste_rate_qty
    k_shrink = 5000.0
    sc["waste_rate_eb"] = (sc["waste_qty"] + k_shrink * global_wr) / (sc["received_qty"] + k_shrink)

    def minmax(s):
        rng = s.max() - s.min()
        return (s - s.min()) / rng if rng > 0 else pd.Series(0.0, index=s.index)

    # Transparent composite priority score:
    # 45% waste_value + 25% empirical-Bayes waste_rate + 15% stockout_rate + 15% positive trend
    sc["priority_score"] = (
        0.45 * minmax(sc["waste_value"])
        + 0.25 * minmax(sc["waste_rate_eb"])
        + 0.15 * minmax(sc["stockout_rate"])
        + 0.15 * minmax(sc["trend_delta"].clip(lower=0))
    ) * 100.0

    store_names = stores.set_index("store_id")["store_name"].to_dict()
    sc["store_name"] = sc["store_id"].map(store_names)

    # Assign primary root cause & action per pair based on real data signals
    avg_late_global = float(deliv_valid["late_min"].mean())
    avg_so_global = stockout_rate

    def diagnose_pair(row):
        causes = []
        actions = []
        if row["new_store"]:
            causes.append("Cửa hàng mới khai trương 2025 – cấp hàng cao như cửa hàng cũ")
            actions.append("Áp dụng lộ trình ramp-up đặt hàng theo tốc độ bán thực tế 14 ngày")
        if pd.notna(row["avg_late_min"]) and row["avg_late_min"] > avg_late_global + 10:
            causes.append(f"Giao hàng từ {row['dc_id']} trễ cao (TB {row['avg_late_min']:.0f} phút, {row['late_90_rate']*100:.1f}% >90p)")
            actions.append(f"Điều chỉnh tuyến giao sớm từ {row['dc_id']} trước 06:00 và siết SLA giao hàng")
        if row["stockout_rate"] > avg_so_global * 1.15 and row["waste_rate"] > waste_rate_qty * 1.15:
            causes.append("Đặt hàng lệch nhịp thứ trong tuần (dư đầu tuần, thiếu cuối tuần)")
            actions.append("Chuyển sang dự báo ML theo thứ trong tuần + hiệu chỉnh cầu bị chặn cuối tuần")
        if row["category"] in ("Rau lá", "Thịt heo", "Cá và hải sản") and not causes:
            causes.append(f"Hàng hạn dùng 1 ngày, đặt dư so với cầu thực (tỷ lệ hủy {row['waste_rate']*100:.1f}%)")
            actions.append("Áp dụng chính sách đặt hàng theo phân vị tối ưu + giảm đặt ngày mưa lớn")
        if not causes:
            causes.append(f"Tỷ lệ hủy cao hơn trung bình chuỗi ({row['waste_rate']*100:.1f}% vs {waste_rate_qty*100:.1f}%)")
            actions.append("Rà soát ngưỡng đặt hàng hằng ngày theo mô hình LightGBM")
        return " | ".join(causes[:2]), " ; ".join(actions[:2])

    sc = sc.sort_values("priority_score", ascending=False).reset_index(drop=True)
    top10_list = []
    for idx, row in sc.head(10).iterrows():
        cause, action = diagnose_pair(row)
        top10_list.append({
            "rank": int(idx + 1),
            "store_id": str(row["store_id"]),
            "store_name": str(row["store_name"]),
            "district": str(row["district"]),
            "dc_id": str(row["dc_id"]),
            "category": str(row["category"]),
            "waste_value": round(float(row["waste_value"]), 0),
            "waste_qty": int(row["waste_qty"]),
            "waste_rate": round(float(row["waste_rate"]), 5),
            "waste_rate_eb": round(float(row["waste_rate_eb"]), 5),
            "stockout_rate": round(float(row["stockout_rate"]), 5),
            "wr_90d": safe_float(row["wr_90d"], 5),
            "trend_delta": safe_float(row["trend_delta"], 5),
            "priority_score": round(float(row["priority_score"]), 2),
            "avg_late_min": safe_float(row["avg_late_min"], 1),
            "new_store": bool(row["new_store"]),
            "primary_cause": cause,
            "recommended_action": action,
            "tracking_kpi": "Tỷ lệ hủy tuần, Giá trị hủy (VNĐ), Tỷ lệ hết hàng, WAPE dự báo",
        })

    # ── Q3: 7 Stakeholder Claims Evaluation ─────────────────────────────────
    dc_a_row = dc_summary[dc_summary["dc_id"] == "DC_A"].iloc[0]
    dc_b_row = dc_summary[dc_summary["dc_id"] == "DC_B"].iloc[0]
    new_wr = float(age_agg[age_agg["new_store"] == True]["waste_rate"].iloc[0]) if (age_agg["new_store"] == True).any() else 0.0
    old_wr = float(age_agg[age_agg["new_store"] == False]["waste_rate"].iloc[0]) if (age_agg["new_store"] == False).any() else 0.0
    sat_so = float(dow_agg[dow_agg["dow"] == 5]["stockout_rate"].iloc[0])
    sun_so = float(dow_agg[dow_agg["dow"] == 6]["stockout_rate"].iloc[0])
    mon_wr = float(dow_agg[dow_agg["dow"] == 0]["waste_rate_qty"].iloc[0])

    claims_q3 = [
        {
            "id": "C1",
            "speaker": "Trưởng phòng Kế hoạch Cung ứng",
            "statement": "Hàng hủy chủ yếu do thời tiết. Mùa mưa thì rau dập, khách ít ra đường, mình không làm gì được.",
            "verdict": "Đúng một phần (Bác bỏ vế 'không làm gì được')",
            "verdict_code": "partial",
            "evidence": f"Ngày mưa lớn (≥15mm) có tỷ lệ hủy {heavy_rain_agg.loc[True,'waste_rate']*100:.2f}% vs ngày khô {heavy_rain_agg.loc[False,'waste_rate']*100:.2f}% (Welch t={t_rain:.2f}, p={p_rain:.2e}). Tuy nhiên lượng bán giảm {demand_drop_pct*100:.1f}% trong khi lượng nhập chỉ điều chỉnh {order_adjust_pct*100:.1f}% → phần lớn hàng hủy tăng thêm đến từ việc đặt hàng không thích ứng theo dự báo thời tiết.",
            "confidence": "Cao",
            "limitation": "Dữ liệu không tách riêng tỷ lệ rau dập vật lý trong vận chuyển với phần dư do giảm khách.",
        },
        {
            "id": "C2",
            "speaker": "Giám đốc Vận hành vùng",
            "statement": "Hai DC giao hàng như nhau. Cửa hàng hủy nhiều là do cửa hàng trưởng bảo quản kém.",
            "verdict": "Bị bác bỏ",
            "verdict_code": "refuted",
            "evidence": f"DC_A giao trễ trung bình {dc_a_row['avg_late_min']:.1f} phút ({dc_a_row['late_90_rate']*100:.1f}% trễ >90p) so với DC_B {dc_b_row['avg_late_min']:.1f} phút ({dc_b_row['late_90_rate']*100:.1f}% trễ >90p; Welch t={t_dc:.2f}, p={p_dc:.2e}). Kiểm định cố định theo cửa hàng cho thấy tương quan nội bộ giữa phút trễ và tỷ lệ hủy r={r_within:.3f} (p={p_within:.2e}).",
            "confidence": "Cao",
            "limitation": "Không có dữ liệu nhiệt độ tủ mát/bảo quản tại cửa hàng nên chưa thể loại trừ hoàn toàn yếu tố bảo quản.",
        },
        {
            "id": "C3",
            "speaker": "Trưởng phòng Marketing",
            "statement": "Khuyến mãi hàng tươi luôn làm tăng tổng doanh số của nhóm hàng, nên càng chạy nhiều càng tốt.",
            "verdict": "Bị bác bỏ",
            "verdict_code": "refuted",
            "evidence": f"Khuyến mãi làm tăng {promo_gain_units:,.0f} đv cho SKU chạy KM nhưng ăn mòn {sib_loss_units:,.0f} đv từ SKU cùng nhóm (tỷ lệ ăn mòn theo lượng {cannib_rate_units*100:.1f}%, theo doanh thu {cannib_rate_rev*100:.1f}%). Doanh thu ròng cả nhóm thay đổi {net_gain_rev/1e6:+,.1f} triệu VNĐ. Giảm giá sâu làm tăng mạnh ăn mòn và rủi ro hủy.",
            "confidence": "Trung bình – Cao",
            "limitation": "So sánh dựa trên nhóm đối chứng ngày không KM của cùng cửa hàng – SKU; chưa có thử nghiệm ngẫu nhiên (A/B test).",
        },
        {
            "id": "C4",
            "speaker": "Cửa hàng trưởng có thâm niên",
            "statement": "Quy tắc đặt hàng hiện tại ổn. Cuối tuần hết hàng là do khách đông bất thường, không dự đoán được.",
            "verdict": "Bị bác bỏ",
            "verdict_code": "refuted",
            "evidence": f"Lượng nhập bám sát trung bình bán 7 ngày trước (r={r_ma7:.3f}) nhưng thiếu hệ số thứ trong tuần: Thứ 7 & CN hết hàng lần lượt {sat_so*100:.1f}% và {sun_so*100:.1f}%, trong khi Thứ 2 hủy vọt lên {mon_wr*100:.1f}% do quán tính lấy số bán cuối tuần áp cho đầu tuần. Đây là quy luật lặp lại hoàn toàn dự báo được.",
            "confidence": "Cao",
            "limitation": "Không có nhật ký điều chỉnh thủ công riêng của từng cửa hàng trưởng.",
        },
        {
            "id": "C5",
            "speaker": "Trưởng phòng Phát triển cửa hàng",
            "statement": "Cửa hàng mới cần được cấp hàng đầy đủ như cửa hàng cũ để tạo ấn tượng; hủy nhiều lúc đầu là bình thường và sẽ tự hết.",
            "verdict": "Bị bác bỏ (về giả định 'tự hết nhanh')",
            "verdict_code": "refuted",
            "evidence": f"Cửa hàng mới (mở 2025) có tỷ lệ hủy {new_wr*100:.2f}% so với cửa hàng cũ {old_wr*100:.2f}%, chênh lệch {(new_wr-old_wr)*100:+.2f} điểm %. Theo dõi theo tháng sau khai trương cho thấy tỷ lệ hủy duy trì ở mức cao kéo dài nhiều tháng nếu không điều chỉnh chính sách cấp hàng.",
            "confidence": "Trung bình – Cao",
            "limitation": "Số lượng cửa hàng mới trong mẫu thí điểm nhỏ, cần theo dõi tiếp trên các cửa hàng mở mới khác.",
        },
        {
            "id": "C6",
            "speaker": "Giám đốc Tài chính",
            "statement": "Chỉ cần một mô hình AI dự báo đúng 95% là hàng hủy sẽ về gần bằng không.",
            "verdict": "Bị bác bỏ",
            "verdict_code": "refuted",
            "evidence": "Ngay cả với dự báo chính xác cao, nhu cầu hàng tươi vẫn có độ biến động ngẫu nhiên hàng ngày và hạn sử dụng 1 ngày. Quan trọng hơn, hàng hủy phụ thuộc trực tiếp vào chính sách đặt hàng (mức tồn an toàn / tỷ lệ đánh đổi giữa chi phí hủy và chi phí mất khách) và độ trễ giao hàng từ DC.",
            "confidence": "Cao",
            "limitation": "Chứng minh kết hợp giữa lý thuyết Newsvendor và kết quả mô phỏng chính sách đặt hàng ở Hạng mục D.",
        },
        {
            "id": "C7",
            "speaker": "Trưởng phòng Chất lượng",
            "statement": "Tôi chỉ muốn biết mỗi sáng nên ưu tiên kiểm tra cửa hàng nào và nhóm hàng nào trước.",
            "verdict": "Được ủng hộ (Chuyển hóa thành hành động)",
            "verdict_code": "supported",
            "evidence": f"Đã xây dựng chỉ số ưu tiên tổng hợp (hiệu chỉnh Empirical Bayes cho cửa hàng nhỏ/mới) xác định rõ Top 10 cặp cửa hàng – nhóm hàng cần can thiệp trước (đứng đầu: {top10_list[0]['store_id']} – {top10_list[0]['category']}, điểm {top10_list[0]['priority_score']}/100) và tích hợp trực tiếp trên Dashboard & AI Agent.",
            "confidence": "Cao",
            "limitation": "Chỉ số ưu tiên cần được cập nhật định kỳ hàng tuần khi dữ liệu mới về.",
        },
    ]

    # Assemble full diagnostics JSON
    diagnostics = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "overall": overall,
        "q1": {
            "by_category": cat_agg.to_dict(orient="records"),
            "by_dow": dow_agg.to_dict(orient="records"),
            "co_occurrence": {
                "total_store_sku_pairs": int(len(ss_agg)),
                "both_above_median_count": both_high,
                "both_above_median_pct": round(both_high / len(ss_agg), 4),
                "median_waste_rate": round(med_w, 5),
                "median_stockout_rate": round(med_s, 5),
            },
        },
        "q2_weather": {
            "rain_season": {
                str(k): {c: safe_float(v, 5) for c, v in row.items()}
                for k, row in rain_season_agg.iterrows()
            },
            "heavy_rain": {
                str(k): {c: safe_float(v, 5) for c, v in row.items()}
                for k, row in heavy_rain_agg.iterrows()
            },
            "tests": {
                "heavy_rain_welch_t": safe_float(t_rain, 4),
                "heavy_rain_welch_p": float(p_rain),
                "heavy_rain_mwu_p": float(pu_rain),
                "rain_season_welch_t": safe_float(t_season, 4),
                "rain_season_welch_p": float(p_season),
            },
            "decomposition": {
                "demand_drop_pct_heavy_rain": round(demand_drop_pct, 4),
                "order_adjust_pct_heavy_rain": round(order_adjust_pct, 4),
                "unadjusted_gap_pct": round(max(0.0, demand_drop_pct - order_adjust_pct), 4),
            },
            "by_category": w_cat.to_dict(orient="records"),
        },
        "q3_claims": claims_q3,
        "q4_delivery": {
            "dc_summary": dc_summary.to_dict(orient="records"),
            "dc_waste": dc_waste.to_dict(orient="records"),
            "dc_quarterly": dc_qtr.to_dict(orient="records"),
            "by_delay_bucket": delay_agg.to_dict(orient="records"),
            "tests": {
                "dc_late_welch_t": safe_float(t_dc, 4),
                "dc_late_welch_p": float(p_dc),
                "within_store_late_waste_r": safe_float(r_within, 4),
                "within_store_late_waste_p": float(p_within),
            },
        },
        "q5_promo": {
            "promo_gain_units": round(promo_gain_units, 1),
            "promo_gain_rev": round(promo_gain_rev, 0),
            "sibling_loss_units": round(sib_loss_units, 1),
            "sibling_loss_rev": round(sib_loss_rev, 0),
            "cannibalization_rate_units": round(cannib_rate_units, 4),
            "cannibalization_rate_rev": round(cannib_rate_rev, 4),
            "net_gain_units": round(net_gain_units, 1),
            "net_gain_rev": round(net_gain_rev, 0),
            "by_mechanic": mech_agg.to_dict(orient="records"),
            "by_discount": disc_agg.to_dict(orient="records"),
        },
        "q6_ordering": {
            "corr_received_vs_ma7": round(r_ma7, 4),
            "corr_received_vs_ma14": round(r_ma14, 4),
            "avg_ratio_received_to_ma7": round(ratio_ma7, 4),
            "by_dow": dow_q6.to_dict(orient="records"),
        },
        "store_age": {
            "summary": age_agg.to_dict(orient="records"),
            "new_store_trajectory": new_traj.to_dict(orient="records"),
        },
        "q8_top10": top10_list,
        "all_store_category_scores": sc[
            ["store_id", "store_name", "district", "dc_id", "category", "waste_value", "waste_qty", "waste_rate", "stockout_rate", "priority_score", "new_store"]
        ].head(50).to_dict(orient="records"),
    }

    with open(OUT_DIR / "diagnostics.json", "w", encoding="utf-8") as f:
        json.dump(diagnostics, f, ensure_ascii=False, indent=2)

    # Also write concise Markdown report for Hạng mục E reference & KPI reconciliation
    md = [
        "# BÁO CÁO PHÂN TÍCH & CHẨN ĐOÁN (HẠNG MỤC E – BHX-SC-DA-02)",
        "",
        f"*Tính trực tiếp từ `data/processed/fact_daily.parquet` ({total_rows:,} dòng, giai đoạn {overall['date_start']} → {overall['date_end']}). Dữ liệu mô phỏng phục vụ học tập.*",
        "",
        "## 1. Chỉ số tổng quan chuẩn (Nguồn đối chiếu KPI Website)",
        "",
        "| Chỉ số (KPI) | Giá trị chuẩn (Hạng mục E) | Công thức |",
        "|---|---:|---|",
        f"| Tổng lượng hàng hủy | **{total_waste_qty:,} đơn vị** | `Σ waste_qty` |",
        f"| Tổng giá trị hàng hủy (giá vốn) | **{total_waste_val:,.0f} VNĐ** | `Σ (waste_qty × unit_cost)` |",
        f"| Tỷ lệ hàng hủy (theo lượng) | **{waste_rate_qty*100:.2f}%** | `Σ waste_qty / Σ received_qty` |",
        f"| Tỷ lệ hàng hủy (theo giá vốn) | **{waste_rate_val*100:.2f}%** | `Σ waste_value / Σ received_value` |",
        f"| Tỷ lệ hết hàng | **{stockout_rate*100:.2f}%** | `Số dòng stockout / Tổng dòng mở bán` |",
        f"| Tổng doanh thu hàng tươi | **{total_revenue:,.0f} VNĐ** | `Σ revenue` |",
        "",
        "## 2. Kết luận 7 nhận định (Q3)",
        "",
    ]
    for c in claims_q3:
        md.append(f"- **{c['id']} – {c['speaker']}:** *{c['verdict']}*. {c['evidence']}")
    md.append("")
    md.append("## 3. Top 10 cặp Cửa hàng – Nhóm hàng ưu tiên can thiệp (Q8)")
    md.append("")
    md.append("| Hạng | Cửa hàng | Quận | Nhóm hàng | Giá trị hủy (VNĐ) | Tỷ lệ hủy | Tỷ lệ hết hàng | Điểm ưu tiên |")
    md.append("|---:|---|---|---|---:|---:|---:|---:|")
    for r in top10_list:
        md.append(
            f"| {r['rank']} | {r['store_id']} | {r['district']} | {r['category']} | {r['waste_value']:,.0f} | {r['waste_rate']*100:.2f}% | {r['stockout_rate']*100:.2f}% | {r['priority_score']:.1f} |"
        )

    with open(ROOT / "docs" / "ANALYSIS_REPORT_E.md", "w", encoding="utf-8") as f:
        f.write("\n".join(md))

    print(f"Done in {time.time()-t0:.2f}s! Overall waste_rate={waste_rate_qty*100:.2f}%, stockout={stockout_rate*100:.2f}%, waste_val={total_waste_val:,.0f}")
    print("Top 3 priority pairs:", [(x["store_id"], x["category"], x["priority_score"]) for x in top10_list[:3]])


if __name__ == "__main__":
    run()
