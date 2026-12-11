#!/usr/bin/env python3
"""
Procesa el reporte semanal de postura (.xlsx) de Inversiones Mamay,
genera data/produccion.json con el esquema exacto del dashboard
y opcionalmente publica la actualizacion hacia gh-pages y main.
"""
import argparse
import json
import math
import re
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import openpyxl

REPO_ROOT = Path(__file__).resolve().parent
DATA_DIR = REPO_ROOT / "data"
PROD_JSON_PATH = DATA_DIR / "produccion.json"
CONFIG_PATH = DATA_DIR / "config_granja.json"
TZ_LIMA = timezone(timedelta(hours=-5))

MESES_ES = ("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")


def _total_galpones() -> int:
    try:
        if CONFIG_PATH.is_file():
            cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            return int(cfg.get("total_galpones", 18))
    except Exception:
        pass
    return 18


def num_val(v):
    if v is None or v == "" or v == "—":
        return None
    try:
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def primer_sabado_anio(anio: int) -> date:
    ene1 = date(anio, 1, 1)
    offset_sab = (5 - ene1.weekday()) % 7
    return ene1 + timedelta(days=offset_sab)


def calcular_num_semana_operativa(fecha_iso: str, anio: int) -> int:
    f = date.fromisoformat(fecha_iso[:10])
    sab1 = primer_sabado_anio(anio)
    diff_dias = (f - sab1).days
    return 1 if diff_dias < 0 else (diff_dias // 7) + 1


def obtener_rango_semana_operativa(num_sem: int, anio: int) -> dict:
    sab1 = primer_sabado_anio(anio)
    inicio = sab1 + timedelta(days=(num_sem - 1) * 7)
    fin = inicio + timedelta(days=6)
    texto_rango = f"{inicio.day:02d} {MESES_ES[inicio.month - 1]} – {fin.day:02d} {MESES_ES[fin.month - 1]}"
    return {
        "numSem": num_sem,
        "etiqueta": f"SEM {num_sem:02d}",
        "inicio": inicio.isoformat(),
        "fin": fin.isoformat(),
        "textoRango": texto_rango,
    }


def extraer_num_galpon(glp_raw: str):
    m = re.search(r"(\d+)", glp_raw)
    return int(m.group(1)) if m else None


def procesar_excel_produccion(ruta_xlsx: Path, fecha_ref_iso: str | None = None) -> dict:
    if not ruta_xlsx.is_file():
        raise FileNotFoundError(f"No existe el archivo: {ruta_xlsx}")

    total_galpones = _total_galpones()
    hoy_iso = fecha_ref_iso or datetime.now(TZ_LIMA).date().isoformat()
    anio_ref = int(hoy_iso[:4])
    sem_ref = calcular_num_semana_operativa(hoy_iso, anio_ref)

    wb = openpyxl.load_workbook(ruta_xlsx, data_only=True, read_only=True)
    semanas_map: dict[int, dict] = {}
    detalle_lotes: list[dict] = []

    try:
        for sheet_name in wb.sheetnames:
            m_sem = re.match(r"^SEM\s*(\d+)", sheet_name.strip(), flags=re.IGNORECASE)
            if not m_sem:
                continue
            num_sem = int(m_sem.group(1))
            if not num_sem:
                continue

            ws = wb[sheet_name]
            rows = list(ws.iter_rows(values_only=True))
            if not rows:
                continue

            header_idx = 8  # 0-based (fila 9)
            for idx in range(min(5, len(rows)), min(12, len(rows))):
                if any("GLP" in str(c or "").upper() for c in rows[idx]):
                    header_idx = idx
                    break

            anio = None
            for idx in range(0, min(header_idx + 1, len(rows))):
                for val in rows[idx]:
                    if isinstance(val, (datetime, date)):
                        anio = val.year
                    elif isinstance(val, str):
                        m_a = re.search(r"20(2[5-9]|3[0-9])", val)
                        if m_a:
                            anio = int(m_a.group(0))

            if not anio:
                anio = anio_ref - 1 if (num_sem > sem_ref + 4) else anio_ref
            elif num_sem <= 10 and anio < anio_ref:
                anio = anio_ref

            info_sem = obtener_rango_semana_operativa(num_sem, anio)
            semanas_map[num_sem] = info_sem

            for row in rows[header_idx + 1 :]:
                def cell(col_1based: int):
                    pos = col_1based - 1
                    return row[pos] if pos < len(row) else None

                fase = str(cell(2) or "").strip()
                if "TOTAL" in fase.upper():
                    continue

                glp_raw = str(cell(4) or "").strip()
                if not glp_raw or "GLP" not in glp_raw.upper():
                    continue

                num_galpon = extraer_num_galpon(glp_raw)
                if not num_galpon or num_galpon > total_galpones:
                    continue

                galpon_nombre = f"Galpón {num_galpon:02d}"
                zona = "Arias" if num_galpon <= 9 else "Castillo"
                linea = str(cell(3) or "").strip()
                aves_actual = num_val(cell(5)) or 0
                edad_sem = num_val(cell(6))
                post_std = num_val(cell(7))
                post_sem = num_val(cell(8))
                dif_post = num_val(cell(9))
                venta_estado = str(cell(10) or "").strip()
                muertos = num_val(cell(11)) or 0
                mort_sem_pct = num_val(cell(12))
                mort_acum_pct = num_val(cell(13))
                mort_std_pct = num_val(cell(14))
                gra_std = num_val(cell(15))
                gra_sem = num_val(cell(16))
                conv_std = num_val(cell(17))
                conv_real = num_val(cell(18))
                peso_ave = num_val(cell(19))
                agua_ml = num_val(cell(21))
                peso_huevo_std = num_val(cell(22))
                peso_huevo_real = num_val(cell(23))

                javas_diarias = (
                    (aves_actual * (post_sem / 100.0)) / 360.0
                    if (aves_actual > 0 and post_sem is not None)
                    else 0
                )

                detalle_lotes.append({
                    "numSem": num_sem,
                    "etiquetaSem": info_sem["etiqueta"],
                    "inicioSem": info_sem["inicio"],
                    "finSem": info_sem["fin"],
                    "textoRango": info_sem["textoRango"],
                    "numGalpon": num_galpon,
                    "galpon": galpon_nombre,
                    "zona": zona,
                    "loteRaw": glp_raw,
                    "fase": fase,
                    "linea": linea,
                    "avesActual": aves_actual,
                    "edadSem": edad_sem,
                    "postStd": post_std,
                    "postSem": post_sem,
                    "difPost": dif_post,
                    "ventaEstado": venta_estado,
                    "muertos": muertos,
                    "mortSemPct": mort_sem_pct,
                    "mortAcumPct": mort_acum_pct,
                    "mortStdPct": mort_std_pct,
                    "graStd": gra_std,
                    "graSem": gra_sem,
                    "convStd": conv_std,
                    "convReal": conv_real,
                    "pesoAve": peso_ave,
                    "aguaMl": agua_ml,
                    "pesoHuevoStd": peso_huevo_std,
                    "pesoHuevoReal": peso_huevo_real,
                    "javasDiarias": javas_diarias,
                })
    finally:
        wb.close()

    if not semanas_map or not detalle_lotes:
        raise ValueError("No se encontraron pestañas semanales validas (ej. SEM 48, SEM 49) en el Excel.")

    semanas_ordenadas = [semanas_map[k] for k in sorted(semanas_map.keys())]
    return {
        "generadoEn": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "semanas": semanas_ordenadas,
        "detalleLotes": detalle_lotes,
    }


def publicar_en_git(semanas: list[dict]) -> None:
    etiqueta = f"{semanas[0]['etiqueta']}-{semanas[-1]['etiqueta']}" if len(semanas) > 1 else semanas[0]["etiqueta"]
    msg = f"Data actualizar produccion semanal ({etiqueta})"

    subprocess.run(["git", "add", "data/produccion.json"], cwd=REPO_ROOT, check=True)
    diff = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=REPO_ROOT)
    if diff.returncode != 0:
        subprocess.run(["git", "commit", "-m", msg], cwd=REPO_ROOT, check=True)
        subprocess.run(["git", "push", "origin", "main"], cwd=REPO_ROOT, check=True)

    # Sincronizar tambien con gh-pages para que el dashboard web lo tome de inmediato
    tmp_wt = REPO_ROOT / ".tmp_gh_pages_prod"
    try:
        subprocess.run(["git", "fetch", "origin", "gh-pages"], cwd=REPO_ROOT, check=True)
        if tmp_wt.exists():
            subprocess.run(["git", "worktree", "remove", "--force", str(tmp_wt)], cwd=REPO_ROOT, check=False)
        subprocess.run(["git", "worktree", "add", str(tmp_wt), "origin/gh-pages"], cwd=REPO_ROOT, check=True)
        destino = tmp_wt / "data" / "produccion.json"
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(PROD_JSON_PATH.read_text(encoding="utf-8"), encoding="utf-8")
        subprocess.run(["git", "add", "data/produccion.json"], cwd=tmp_wt, check=True)
        diff_gh = subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=tmp_wt)
        if diff_gh.returncode != 0:
            subprocess.run(["git", "commit", "-m", msg], cwd=tmp_wt, check=True)
            subprocess.run(["git", "push", "origin", "HEAD:gh-pages"], cwd=tmp_wt, check=True)
    finally:
        if tmp_wt.exists():
            subprocess.run(["git", "worktree", "remove", "--force", str(tmp_wt)], cwd=REPO_ROOT, check=False)


def main():
    parser = argparse.ArgumentParser(description="Actualiza data/produccion.json desde un Excel semanal (.xlsx)")
    parser.add_argument("excel", help="Ruta al archivo .xlsx de produccion semanal")
    parser.add_argument("--push", action="store_true", help="Publica data/produccion.json en main y gh-pages")
    args = parser.parse_args()

    payload = procesar_excel_produccion(Path(args.excel).expanduser().resolve())
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    PROD_JSON_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    sems = payload["semanas"]
    print(f"OK: data/produccion.json actualizado ({len(sems)} semanas: {sems[0]['etiqueta']}..{sems[-1]['etiqueta']}, {len(payload['detalleLotes'])} lotes)")

    if args.push:
        publicar_en_git(sems)
        print("OK: Publicado en main y gh-pages")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
