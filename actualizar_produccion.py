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
import unicodedata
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


def _normalizar_encabezado_excel(valor) -> str:
    texto = unicodedata.normalize("NFKD", str(valor or ""))
    texto = "".join(ch for ch in texto if not unicodedata.combining(ch))
    return re.sub(r"[^A-Z0-9%]+", " ", texto.upper()).strip()


def _mapear_columnas_produccion(rows: list[tuple], header_idx: int) -> dict[str, int | None]:
    grupo_actual = ""
    entradas = []
    grupo_row = rows[header_idx - 1] if header_idx > 0 else ()
    encabezados = rows[header_idx]
    for pos in range(max(len(grupo_row), len(encabezados))):
        grupo = _normalizar_encabezado_excel(grupo_row[pos] if pos < len(grupo_row) else None)
        if grupo:
            grupo_actual = grupo
        header = _normalizar_encabezado_excel(encabezados[pos] if pos < len(encabezados) else None)
        entradas.append({"col": pos + 1, "h": header, "g": grupo_actual, "t": f"{grupo_actual} {header}".strip()})

    def find(pred):
        return next((e["col"] for e in entradas if pred(e["h"], e["g"], e["t"])), None)

    mort_acum_col = find(lambda h,g,t: "ACUM" in h) or 13
    mort_std_col = next(
        (e["col"] for e in entradas
         if e["col"] == mort_acum_col + 1 and "STD" in e["h"]),
        None
    ) or (mort_acum_col + 1)

    return {
        "fase": find(lambda h,g,t: "FASE" in h) or 2,
        "linea": find(lambda h,g,t: "LINEA" in h) or 3,
        "glp": find(lambda h,g,t: "GLP" in h) or 4,
        "avesActual": find(lambda h,g,t: "AVES" in h and "ACTUAL" in h) or 5,
        "edadSem": find(lambda h,g,t: "EDAD" in h) or 6,
        "postStd": find(lambda h,g,t: "POSTURA" in g and "STD" in h) or 7,
        "postSem": find(lambda h,g,t: "POSTURA" in g and ("SEM" in h or "REAL" in h)) or 8,
        "difPost": find(lambda h,g,t: h == "DIF" or "DIFERENCIA" in h),
        "ventaEstado": find(lambda h,g,t: h == "VENTA" or "ESTADO VENTA" in h),
        "muertos": find(lambda h,g,t: "MUERTOS" in h) or 11,
        "mortSemPct": find(lambda h,g,t: "MUERTO" in h and ("%" in h or "SEM" in h) and "ACUM" not in h and "STD" not in h) or 12,
        "mortAcumPct": mort_acum_col,
        "mortStdPct": mort_std_col,
        "graStd": find(lambda h,g,t: ("ALIMENT" in g or "GRA" in h) and "GRA" in h and "STD" in h) or 15,
        "graSem": find(lambda h,g,t: ("ALIMENT" in g or "GRA" in h) and "GRA" in h and "SEM" in h) or 16,
        "convStd": find(lambda h,g,t: "CONVERSION" in t and "STD" in h) or 15,
        "convReal": find(lambda h,g,t: "CONVERSION" in t and "REAL" in h) or 16,
        "pesoAveStd": find(lambda h,g,t: "PESO AVE" in t and "STD" in h),
        "pesoAveReal": find(lambda h,g,t: "PESO AVE" in t and ("GR" in h or "REAL" in h)) or find(lambda h,g,t: "PESO AVE" in t) or 19,
        "pesoAve": find(lambda h,g,t: "PESO AVE" in t and ("GR" in h or "REAL" in h)) or find(lambda h,g,t: "PESO AVE" in t) or 19,
        "aguaMl": find(lambda h,g,t: "AGUA" in t) or 21,
        "pesoHuevoStd": find(lambda h,g,t: "PESO HUEVO" in g and "STD" in h) or 22,
        "pesoHuevoReal": find(lambda h,g,t: "PESO HUEVO" in g and "REAL" in h) or 23,
        "masaHuevoStd": find(lambda h,g,t: "MASA HUEVO" in g and "STD" in h),
        "masaHuevoReal": find(lambda h,g,t: "MASA HUEVO" in g and "REAL" in h),
        "huevosAveStd": find(lambda h,g,t: ("HUEVOS AVE" in g or "HUEVOS ALOJADA" in g) and "STD" in h),
        "huevosAveReal": find(lambda h,g,t: ("HUEVOS AVE" in g or "HUEVOS ALOJADA" in g) and "REAL" in h),
    }


def num_val(v):
    if v is None or v == "" or v in ("—", "?"):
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
        "anio": anio,
        "numSem": num_sem,
        "claveSem": f"{anio}-S{num_sem:02d}",
        "etiqueta": f"SEM {num_sem:02d}",
        "inicio": inicio.isoformat(),
        "fin": fin.isoformat(),
        "textoRango": texto_rango,
    }


def resolver_anio_desde_fecha(num_sem: int, fecha_cabecera: date) -> int | None:
    """Determina a que anio operativo pertenece num_sem dada una fecha real de cabecera (cruce dic-ene)."""
    for anio_cand in (fecha_cabecera.year - 1, fecha_cabecera.year, fecha_cabecera.year + 1):
        rango = obtener_rango_semana_operativa(num_sem, anio_cand)
        ini = date.fromisoformat(rango["inicio"])
        fin = date.fromisoformat(rango["fin"])
        if ini <= fecha_cabecera <= (fin + timedelta(days=2)):
            return anio_cand
    return None


def _extraer_pistas_fecha_cabecera(rows: list[tuple], max_rows: int) -> tuple[list[date], list[int]]:
    fechas: list[date] = []
    anios: list[int] = []
    for idx in range(0, min(max_rows, len(rows))):
        for val in rows[idx]:
            if isinstance(val, datetime):
                fechas.append(val.date())
            elif isinstance(val, date):
                fechas.append(val)
            elif isinstance(val, str):
                for m_iso in re.finditer(r"\b(20\d{2})-(\d{2})-(\d{2})\b", val):
                    try:
                        fechas.append(date(int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))))
                    except ValueError:
                        pass
                for m_dmy in re.finditer(r"\b(\d{1,2})/(\d{1,2})/(20\d{2})\b", val):
                    try:
                        fechas.append(date(int(m_dmy.group(3)), int(m_dmy.group(2)), int(m_dmy.group(1))))
                    except ValueError:
                        pass
                for m_a in re.finditer(r"\b(20(?:2[4-9]|3[0-9]))\b", val):
                    anios.append(int(m_a.group(1)))
    return fechas, anios


def extraer_num_galpon(glp_raw: str):
    m = re.search(r"(\d+)", glp_raw)
    return int(m.group(1)) if m else None


def procesar_excel_produccion(ruta_xlsx: Path, fecha_ref_iso: str | None = None) -> dict:
    if not ruta_xlsx.is_file():
        raise FileNotFoundError(f"No existe el archivo: {ruta_xlsx}")

    total_galpones = _total_galpones()
    wb = openpyxl.load_workbook(ruta_xlsx, data_only=True, read_only=True)
    semanas_map: dict[tuple[int, int], dict] = {}
    detalle_lotes: list[dict] = []

    try:
        hojas_candidatas = []
        for sheet_name in wb.sheetnames:
            m_sem = re.match(r"^SEM\s*(\d+)(?:\s*[-_/]\s*(20\d{2}))?$", sheet_name.strip(), flags=re.IGNORECASE)
            if not m_sem:
                continue
            num_sem = int(m_sem.group(1))
            if not num_sem or num_sem > 53:
                continue
            anio_nombre = int(m_sem.group(2)) if m_sem.group(2) else None
            ws = wb[sheet_name]
            rows = list(ws.iter_rows(values_only=True))
            if not rows:
                continue

            header_idx = 8
            for idx in range(min(20, len(rows))):
                textos = [_normalizar_encabezado_excel(c) for c in rows[idx]]
                if any("FASE" in t for t in textos) and any("LINEA" in t for t in textos) and any("GLP" in t for t in textos):
                    header_idx = idx
                    break

            fechas_cab, anios_cab = _extraer_pistas_fecha_cabecera(rows, header_idx + 1)
            anios_fecha = set()
            for f_cab in fechas_cab:
                cand = resolver_anio_desde_fecha(num_sem, f_cab)
                if cand is not None:
                    anios_fecha.add(cand)

            if len(anios_fecha) > 1:
                raise ValueError(
                    f"Las fechas del encabezado de la pesta?a '{sheet_name}' corresponden a a?os operativos distintos."
                )

            anio_fecha = next(iter(anios_fecha), None)
            if fechas_cab and anio_fecha is None:
                raise ValueError(
                    f"La pesta?a '{sheet_name}' tiene fechas que no coinciden con SEM {num_sem:02d}."
                )

            if anio_nombre is not None and anio_fecha is not None and anio_nombre != anio_fecha:
                raise ValueError(
                    f"El a?o del nombre de la pesta?a '{sheet_name}' contradice el a?o operativo "
                    f"de las fechas del encabezado ({anio_fecha})."
                )

            anio_resuelto = anio_nombre if anio_nombre is not None else anio_fecha
            if anio_resuelto is None and anios_cab:
                anios_unicos = sorted(set(anios_cab))
                if len(anios_unicos) == 1:
                    anio_resuelto = anios_unicos[0]

            hojas_candidatas.append({
                "sheet_name": sheet_name,
                "num_sem": num_sem,
                "anio": anio_resuelto,
                "header_idx": header_idx,
                "rows": rows,
            })

        # Segunda pasada: resolver hojas sin fecha solo si son correlativas a una hoja ya fechada del mismo libro
        for idx_h, h in enumerate(hojas_candidatas):
            if h["anio"] is not None:
                continue
            if idx_h > 0 and hojas_candidatas[idx_h - 1]["anio"] is not None:
                prev_h = hojas_candidatas[idx_h - 1]
                if prev_h["num_sem"] >= 51 and h["num_sem"] <= 3:
                    h["anio"] = prev_h["anio"] + 1
                elif prev_h["num_sem"] < h["num_sem"] and (h["num_sem"] - prev_h["num_sem"]) <= 6:
                    h["anio"] = prev_h["anio"]
            if h["anio"] is None and idx_h + 1 < len(hojas_candidatas) and hojas_candidatas[idx_h + 1]["anio"] is not None:
                next_h = hojas_candidatas[idx_h + 1]
                if h["num_sem"] >= 51 and next_h["num_sem"] <= 3:
                    h["anio"] = next_h["anio"] - 1
                elif h["num_sem"] < next_h["num_sem"] and (next_h["num_sem"] - h["num_sem"]) <= 6:
                    h["anio"] = next_h["anio"]

        # Ultimo recurso controlado: fecha_ref_iso explicita solo si hay una unica hoja pendiente sin ambiguedad
        pendientes = [h for h in hojas_candidatas if h["anio"] is None]
        if fecha_ref_iso and len(pendientes) == 1:
            anio_ref = int(fecha_ref_iso[:4])
            sem_ref = calcular_num_semana_operativa(fecha_ref_iso, anio_ref)
            h_unica = pendientes[0]
            h_unica["anio"] = anio_ref - 1 if (h_unica["num_sem"] > sem_ref + 4) else anio_ref

        sin_anio = [h["sheet_name"] for h in hojas_candidatas if h["anio"] is None]
        if sin_anio:
            raise ValueError(
                f"Ambigüedad de año en pestañas sin fecha explícita: {', '.join(sin_anio)}. "
                "Incluye el año o una fecha de semana en el encabezado de la hoja (ej. 2026 o 03/01/2026)."
            )

        for h in hojas_candidatas:
            anio = h["anio"]
            num_sem = h["num_sem"]
            clave_sem = (anio, num_sem)
            if clave_sem in semanas_map:
                raise ValueError(
                    f"Semana duplicada para el mismo año en el libro: SEM {num_sem:02d} ({anio}) en pestaña '{h['sheet_name']}'."
                )

            info_sem = obtener_rango_semana_operativa(num_sem, anio)
            semanas_map[clave_sem] = info_sem
            header_idx = h["header_idx"]
            rows = h["rows"]

            columnas = _mapear_columnas_produccion(rows, header_idx)
            peso_ave_std_semana = None
            col_peso_ave_std = columnas.get("pesoAveStd")
            if col_peso_ave_std and len(rows) >= 24:
                fila_resumen = rows[23]
                pos_peso_std = col_peso_ave_std - 1
                if 0 <= pos_peso_std < len(fila_resumen):
                    peso_ave_std_semana = num_val(fila_resumen[pos_peso_std])

            for row in rows[header_idx + 1 :]:
                def cell(campo: str):
                    col = columnas.get(campo)
                    pos = col - 1 if col else -1
                    return row[pos] if 0 <= pos < len(row) else None

                fase = str(cell("fase") or "").strip()
                if "TOTAL" in fase.upper():
                    continue

                glp_raw = str(cell("glp") or "").strip()
                if not glp_raw or "GLP" not in glp_raw.upper():
                    continue

                num_galpon = extraer_num_galpon(glp_raw)
                if not num_galpon or num_galpon > total_galpones:
                    continue

                galpon_nombre = f"Galpón {num_galpon:02d}"
                zona = "Arias" if num_galpon <= 9 else "Castillo"
                linea = str(cell("linea") or "").strip()
                aves_actual = num_val(cell("avesActual")) or 0
                edad_sem = num_val(cell("edadSem"))
                post_std = num_val(cell("postStd"))
                post_sem = num_val(cell("postSem"))
                dif_post = num_val(cell("difPost"))
                if dif_post is None and post_sem is not None and post_std is not None:
                    dif_post = post_sem - post_std
                venta_estado = str(cell("ventaEstado") or "").strip()
                muertos = num_val(cell("muertos")) or 0
                mort_sem_pct = num_val(cell("mortSemPct"))
                mort_acum_pct = num_val(cell("mortAcumPct"))
                mort_std_pct = num_val(cell("mortStdPct"))
                gra_std = num_val(cell("graStd"))
                gra_sem = num_val(cell("graSem"))
                conv_std = num_val(cell("convStd"))
                conv_real = num_val(cell("convReal"))
                peso_ave = num_val(cell("pesoAveReal"))
                peso_ave_std = num_val(cell("pesoAveStd"))
                if peso_ave_std is None:
                    peso_ave_std = peso_ave_std_semana
                agua_ml = num_val(cell("aguaMl"))
                peso_huevo_std = num_val(cell("pesoHuevoStd"))
                peso_huevo_real = num_val(cell("pesoHuevoReal"))
                masa_huevo_std = num_val(cell("masaHuevoStd"))
                masa_huevo_real = num_val(cell("masaHuevoReal"))
                huevos_ave_std = num_val(cell("huevosAveStd"))
                huevos_ave_real = num_val(cell("huevosAveReal"))

                javas_diarias = (
                    (aves_actual * (post_sem / 100.0)) / 360.0
                    if (aves_actual > 0 and post_sem is not None)
                    else 0
                )

                detalle_lotes.append({
                    "anio": anio,
                    "numSem": num_sem,
                    "claveSem": info_sem["claveSem"],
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
                    "pesoAveReal": peso_ave,
                    "pesoAveStd": peso_ave_std,
                    "aguaMl": agua_ml,
                    "pesoHuevoStd": peso_huevo_std,
                    "pesoHuevoReal": peso_huevo_real,
                    "masaHuevoStd": masa_huevo_std,
                    "masaHuevoReal": masa_huevo_real,
                    "huevosAveStd": huevos_ave_std,
                    "huevosAveReal": huevos_ave_real,
                    "javasDiarias": javas_diarias,
                })
    finally:
        wb.close()

    if not semanas_map or not detalle_lotes:
        raise ValueError("No se encontraron pestañas semanales válidas (ej. SEM 48, SEM 49) en el Excel.")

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
    PROD_JSON_PATH.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + chr(10), encoding="utf-8")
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
