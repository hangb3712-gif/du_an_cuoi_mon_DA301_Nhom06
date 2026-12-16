"""
Chuyển đổi toàn bộ tài liệu báo cáo .md trong docs/ sang file Word (.docx) trình bày chuyên nghiệp
bằng python-docx, và xuất các tệp CSV dữ liệu sạch vào data/processed/clean_csv/.
"""
import re
from pathlib import Path
import pandas as pd
from docx import Document
from docx.shared import Pt, RGBColor, Inches
from docx.enum.table import WD_TABLE_ALIGNMENT

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
PROC_DIR = ROOT / "data" / "processed"
CLEAN_CSV_DIR = PROC_DIR / "clean_csv"
CLEAN_CSV_DIR.mkdir(parents=True, exist_ok=True)


def add_formatted_runs(paragraph, text: str):
    """Render **bold** and `code` inline markdown cleanly in Word."""
    tokens = re.split(r"(\*\*.*?\*\*|`[^`]+`)", text)
    for tok in tokens:
        if not tok:
            continue
        if tok.startswith("**") and tok.endswith("**"):
            r = paragraph.add_run(tok[2:-2])
            r.bold = True
        elif tok.startswith("`") and tok.endswith("`"):
            r = paragraph.add_run(tok[1:-1])
            r.font.name = "Consolas"
            r.font.size = Pt(9.5)
            r.font.color.rgb = RGBColor(0x6E, 0x4E, 0x58)
        else:
            paragraph.add_run(tok)


def md_to_docx(md_path: Path, docx_path: Path):
    doc = Document()
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(10.5)
    style.font.color.rgb = RGBColor(0x40, 0x36, 0x3A)

    lines = md_path.read_text(encoding="utf-8").splitlines()
    i = 0
    in_code = False
    code_buf = []

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        # Code block
        if stripped.startswith("```"):
            if in_code:
                p = doc.add_paragraph()
                r = p.add_run("\n".join(code_buf))
                r.font.name = "Consolas"
                r.font.size = Pt(9)
                code_buf = []
                in_code = False
            else:
                in_code = True
            i += 1
            continue
        if in_code:
            code_buf.append(line)
            i += 1
            continue

        # Markdown table
        if stripped.startswith("|") and stripped.endswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:\-|]+\|$", lines[i + 1].strip()):
            header_cells = [c.strip() for c in stripped.strip("|").split("|")]
            i += 2
            body_rows = []
            while i < len(lines) and lines[i].strip().startswith("|") and lines[i].strip().endswith("|"):
                body_rows.append([c.strip() for c in lines[i].strip().strip("|").split("|")])
                i += 1
            tbl = doc.add_table(rows=1 + len(body_rows), cols=len(header_cells))
            tbl.style = "Table Grid"
            tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
            for c_idx, h_txt in enumerate(header_cells):
                cell = tbl.rows[0].cells[c_idx]
                p = cell.paragraphs[0]
                r = p.add_run(re.sub(r"\*\*", "", h_txt))
                r.bold = True
                r.font.size = Pt(9.5)
            for r_idx, row_vals in enumerate(body_rows, start=1):
                for c_idx in range(min(len(header_cells), len(row_vals))):
                    p = tbl.rows[r_idx].cells[c_idx].paragraphs[0]
                    add_formatted_runs(p, row_vals[c_idx])
                    for run in p.runs:
                        run.font.size = Pt(9.5)
            doc.add_paragraph("")
            continue

        # Headings
        if stripped.startswith("# "):
            h = doc.add_heading(stripped[2:].strip(), level=1)
            for r in h.runs:
                r.font.color.rgb = RGBColor(0x40, 0x36, 0x3A)
        elif stripped.startswith("## "):
            h = doc.add_heading(stripped[3:].strip(), level=2)
            for r in h.runs:
                r.font.color.rgb = RGBColor(0x9D, 0x81, 0x89)
        elif stripped.startswith("### "):
            doc.add_heading(stripped[4:].strip(), level=3)
        elif stripped == "---":
            doc.add_paragraph("─" * 60)
        elif stripped.startswith("- ") or stripped.startswith("* "):
            p = doc.add_paragraph(style="List Bullet")
            add_formatted_runs(p, stripped[2:].strip())
        elif re.match(r"^\d+\.\s+", stripped):
            p = doc.add_paragraph(style="List Number")
            add_formatted_runs(p, re.sub(r"^\d+\.\s+", "", stripped))
        elif stripped.startswith("> "):
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Inches(0.3)
            add_formatted_runs(p, stripped[2:].strip())
        elif stripped:
            p = doc.add_paragraph()
            add_formatted_runs(p, stripped)

        i += 1

    doc.save(docx_path)


def main():
    md_files = [
        "ANALYSIS_REPORT_E.md",
        "PROJECT_ASSET_AUDIT.md",
        "SYSTEM_ARCHITECTURE.md",
        "API_DOCUMENTATION.md",
        "USER_GUIDE.md",
        "TEST_REPORT.md",
        "UPLOAD_VALIDATION_TEST_REPORT.md",
        "DEPLOYMENT_GUIDE.md",
        "UI_ANIMATION_IMPLEMENTATION_REPORT.md",
    ]
    for name in md_files:
        src = DOCS_DIR / name
        if src.exists():
            dst = DOCS_DIR / (src.stem + ".docx")
            md_to_docx(src, dst)
            print(f"DOCX OK: {dst.name} ({dst.stat().st_size:,} bytes)")

    # Export clean CSVs for fast tables (and keep fact_daily.parquet for streaming clean CSV on demand)
    small_tables = [
        ("stores.parquet", "stores_clean.csv"),
        ("products.parquet", "products_clean.csv"),
        ("promotions.parquet", "promotions_clean.csv"),
        ("deliveries.parquet", "deliveries_clean.csv"),
        ("weather.parquet", "weather_clean.csv"),
        ("calendar.parquet", "calendar_clean.csv"),
    ]
    for pq_name, csv_name in small_tables:
        pq = PROC_DIR / pq_name
        if pq.exists():
            df = pd.read_parquet(pq)
            out = CLEAN_CSV_DIR / csv_name
            df.to_csv(out, index=False, encoding="utf-8-sig")
            print(f"CLEAN CSV OK: {csv_name} ({len(df):,} rows, {out.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
