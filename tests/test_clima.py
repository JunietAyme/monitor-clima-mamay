import csv
import importlib.util
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import MagicMock, patch

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def _cargar_monitor_mamay():
    spec = importlib.util.spec_from_file_location("monitor_mamay", REPO_ROOT / "monitor_mamay.py")
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


mm = _cargar_monitor_mamay()


class TestMonitorClima(unittest.TestCase):
    def test_workflow_tiene_cron_horario(self):
        yml = (REPO_ROOT / ".github/workflows/monitor_horario.yml").read_text(encoding="utf-8")
        self.assertIn("0 * * * *", yml)
        self.assertIn("--una-vez", yml)

    def test_historial_usa_humedad_critica_estricta(self):
        src = (REPO_ROOT / "importar_historial_bfn.py").read_text(encoding="utf-8-sig")
        self.assertIn("h > HUM_CRIT", src)

    def test_guardar_sesion_usa_ruta_relativa(self):
        src = (REPO_ROOT / "guardar_sesion.py").read_text(encoding="utf-8-sig")
        self.assertIn("Path(__file__).resolve().parent", src)

    def test_dashboard_modularizado_tiene_funciones_clave(self):
        html = (REPO_ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="css/styles.css"', html)
        self.assertIn('src="js/app.js"', html)
        js_todo = "\n".join(p.read_text(encoding="utf-8") for p in sorted((REPO_ROOT / "js").glob("*.js")))
        self.assertIn("galponesEnLinea", js_todo)
        self.assertIn("function escapeHtml", js_todo)
        self.assertIn("idxGalponTiempo", js_todo)
        self.assertIn("sin_dato", js_todo)
        self.assertIn("horasCrit", js_todo)
        self.assertIn("renderizarMapaCalorHorario", js_todo)
        self.assertIn("exportarProduccionJson", js_todo)

    def test_clasificar_estado_umbrales(self):
        estado_norm, _ = mm.clasificar_estado(23.0, 72.0, 23.0)
        self.assertEqual(estado_norm, "NORMAL")

        estado_prev, _ = mm.clasificar_estado(23.5, 72.0, 23.5)
        self.assertEqual(estado_prev, "PREVENTIVO")

        estado_crit_temp, _ = mm.clasificar_estado(26.0, 70.0, 26.0)
        self.assertEqual(estado_crit_temp, "CRITICO")

        estado_crit_hum, _ = mm.clasificar_estado(22.0, 81.0, 22.0)
        self.assertEqual(estado_crit_hum, "CRITICO")

    def test_diagnosticar_motivos_detecta_delta_y_diferencial(self):
        g = {"temp": 26.5, "hum": 82.0, "exp": 26.5, "ext": 22.0}
        previo = {"ultima_temp": 25.0, "ultima_hum": 78.0}
        motivos = mm.diagnosticar_motivos(g, previo)
        texto = " | ".join(motivos)
        self.assertIn("Temp. interior crítica", texto)
        self.assertIn("+1.5 °C", texto)
        self.assertIn("Humedad crítica", texto)
        self.assertIn("Diferencial vs. exterior", texto)

    def test_toca_resumen_programado(self):
        slot_objetivo = mm.HORAS_RESUMEN[0]
        hh, minuto = map(int, slot_objetivo.split(":"))
        dt = datetime(2026, 12, 10, hh, minuto + 2)
        self.assertEqual(mm.toca_resumen_programado(dt, []), slot_objetivo)
        self.assertIsNone(mm.toca_resumen_programado(dt, [slot_objetivo]))

    def test_guardar_y_cargar_estado_atomico(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            estado_tmp = str(Path(tmpdir) / "estado_test.json")
            with patch.object(mm, "ESTADO_FILE", estado_tmp):
                datos = {"fecha": "2026-12-10", "galpones": {"1": {"nivel": "CRITICO"}}, "tecnico": {}, "resumenes": ["07:00"]}
                mm.guardar_estado(datos)
                cargado = mm.cargar_estado("2026-12-10")
                self.assertEqual(cargado["galpones"]["1"]["nivel"], "CRITICO")
                otro_dia = mm.cargar_estado("2026-12-11")
                self.assertEqual(otro_dia["galpones"], {})

    def test_enviar_telegram_reintenta_ante_fallo_transitorio(self):
        resp_503 = MagicMock(status_code=503, text="Service Unavailable")
        resp_200 = MagicMock(status_code=200, text="OK")
        with patch.object(mm.requests, "post", side_effect=[resp_503, resp_200]) as mock_post, patch.object(mm.time, "sleep"):
            ok = mm.enviar_telegram("<b>Prueba</b>")
            self.assertTrue(ok)
            self.assertEqual(mock_post.call_count, 2)

    def test_sesion_caducada_notifica_y_no_se_silencia(self):
        fake_page = MagicMock()
        fake_page.url = "https://login.my.bigdutchman.com/auth/realms/bfn"
        fake_context = MagicMock()
        fake_context.pages = [fake_page]
        fake_browser = MagicMock()
        fake_browser.new_context.return_value = fake_context
        fake_pw = MagicMock()
        fake_pw.chromium.launch.return_value = fake_browser
        fake_cm = MagicMock()
        fake_cm.__enter__.return_value = fake_pw

        with patch.dict("os.environ", {"MAMAY_BFN_SESSION": '{"cookies": []}'}), \
             patch.object(mm, "sync_playwright", return_value=fake_cm), \
             patch.object(mm, "enviar_telegram", return_value=True) as mock_tg:
            with self.assertRaises(mm.SesionCaducadaError):
                mm.leer_tabla_survey()
            self.assertEqual(mock_tg.call_count, 1)

    def test_guardar_historial_csv_deduplica_por_minuto_y_galpon(self):
        galpones = {
            1: {"temp": 22.5, "ext": 20.0, "hum": 65.0, "exp": 22.5},
        }
        fijo = datetime(2026, 11, 27, 10, 30, 15)
        with tempfile.TemporaryDirectory() as tmpdir:
            csv_tmp = str(Path(tmpdir) / "historial_test.csv")
            with patch.object(mm, "ARCHIVO_CSV", csv_tmp), patch.object(mm, "ahora_lima", return_value=fijo):
                mm.guardar_historial_csv(fijo, galpones)
                mm.guardar_historial_csv(fijo, galpones)

            with open(csv_tmp, mode="r", encoding="utf-8-sig", newline="") as f:
                filas = list(csv.reader(f, delimiter=";"))
            self.assertEqual(len(filas), 2)


    def test_frontend_sin_umbrales_viejos_ni_g02_fijo(self):
        import shutil, subprocess
        root = Path(__file__).resolve().parent.parent
        html = (root / "index.html").read_text(encoding="utf-8")
        app_js = (root / "js" / "app.js").read_text(encoding="utf-8")
        self.assertNotIn("Prev. 23", html)
        self.assertNotIn("G02 en limpieza", html)
        exp_js = (root / "js" / "export-excel.js").read_text(encoding="utf-8")
        charts_js = (root / "js" / "charts.js").read_text(encoding="utf-8")
        self.assertNotIn("obtenerNumGalpon(g) !== 2", app_js)
        self.assertNotIn("f.numGalpon !== 2", charts_js)
        self.assertNotIn(">23\u00b0", exp_js)
        self.assertNotIn("\u226526\u00b0", exp_js)
        node_bin = shutil.which("node")
        if node_bin:
            for js_file in sorted((root / "js").glob("*.js")):
                res = subprocess.run([node_bin, "--check", str(js_file)], capture_output=True, text=True)
                self.assertEqual(res.returncode, 0, f"Error de sintaxis en {js_file.name}: {res.stderr}")


    def test_alerta_preventiva_caducidad_sesion(self):
        import json
        from datetime import timezone
        ahora_ts = datetime.now(timezone.utc).timestamp()

        sesion_proxima = json.dumps({
            "cookies": [
                {"name": "KEYCLOAK_IDENTITY", "domain": "login.my.bigdutchman.com", "expires": ahora_ts + 12 * 3600}
            ]
        })
        estado = {"tecnico": {}}
        with patch.dict("os.environ", {"MAMAY_BFN_SESSION": sesion_proxima}), \
             patch.object(mm, "enviar_telegram", return_value=True) as mock_tg:
            enviado_1 = mm.verificar_caducidad_sesion(estado, horas_aviso=36)
            enviado_2 = mm.verificar_caducidad_sesion(estado, horas_aviso=36)
            self.assertTrue(enviado_1)
            self.assertFalse(enviado_2)
            self.assertEqual(mock_tg.call_count, 1)

        sesion_vigente = json.dumps({
            "cookies": [
                {"name": "KEYCLOAK_IDENTITY", "domain": "login.my.bigdutchman.com", "expires": ahora_ts + 72 * 3600}
            ]
        })
        with patch.dict("os.environ", {"MAMAY_BFN_SESSION": sesion_vigente}), \
             patch.object(mm, "enviar_telegram", return_value=True) as mock_tg_ok:
            self.assertFalse(mm.verificar_caducidad_sesion({"tecnico": {}}, horas_aviso=36))
            self.assertEqual(mock_tg_ok.call_count, 0)


    def test_config_granja_json_sincronizado(self):
        import json
        cfg_file = REPO_ROOT / "data" / "config_granja.json"
        self.assertTrue(cfg_file.is_file(), "Falta data/config_granja.json")
        cfg = json.loads(cfg_file.read_text(encoding="utf-8"))
        self.assertEqual(cfg["total_galpones"], 18)
        be = cfg["umbrales"]["backend"]
        self.assertEqual(be["temp_interior_prev"], 23.0)
        self.assertEqual(be["temp_interior_crit"], 26.0)
        self.assertEqual(be["hum_crit"], 80.0)


    def test_actualizar_produccion_procesa_excel_semanal(self):
        import tempfile
        import openpyxl
        import actualizar_produccion as ap

        with tempfile.TemporaryDirectory() as tmpdir:
            xlsx_path = Path(tmpdir) / "postura_sem50.xlsx"
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = "SEM 50"
            ws.append(["REPORTE SEMANAL 2026"])
            for _ in range(7):
                ws.append([])
            ws.append(["", "FASE", "LINEA", "GLP", "AVES", "EDAD", "P_STD", "P_SEM", "DIF", "VENTA", "MUERTOS"])
            ws.append(["", "POSTURA", "Hy-Line Brown", "GLP 01", 18000, 35, 92.0, 93.5, 1.5, "", 12])
            ws.append(["", "TOTAL", "", "", 18000])
            wb.save(xlsx_path)

            res = ap.procesar_excel_produccion(xlsx_path, fecha_ref_iso="2026-12-11")
            self.assertEqual(len(res["semanas"]), 1)
            self.assertEqual(res["semanas"][0]["etiqueta"], "SEM 50")
            self.assertEqual(len(res["detalleLotes"]), 1)
            lote = res["detalleLotes"][0]
            self.assertEqual(lote["numGalpon"], 1)
            self.assertEqual(lote["zona"], "Arias")
            self.assertAlmostEqual(lote["javasDiarias"], (18000 * 0.935) / 360.0, places=4)


    def test_actualizar_produccion_cruce_viernes_02_enero_2026(self):
        from datetime import date
        import actualizar_produccion as ap

        # Viernes 02/01/2026 pertenece a SEM 52 de 2025 (27/12/2025 -> 02/01/2026)
        sem_viernes = ap.calcular_num_semana_operativa("2026-01-02", 2025)
        self.assertEqual(sem_viernes, 52)
        rango = ap.obtener_rango_semana_operativa(52, 2025)
        self.assertEqual((rango["inicio"], rango["fin"]), ("2025-12-27", "2026-01-02"))
        self.assertEqual(ap.resolver_anio_desde_fecha(52, date(2026, 1, 2)), 2025)

        # Sabado 03/01/2026 inicia SEM 01 de 2026
        sem_sabado = ap.calcular_num_semana_operativa("2026-01-03", 2026)
        self.assertEqual(sem_sabado, 1)
        self.assertEqual(ap.resolver_anio_desde_fecha(1, date(2026, 1, 3)), 2026)

    def _crear_fila_glp(self, glp="GLP01", aves=10000, post_std=92.0, post_sem=90.0, muertos=2):
        fila = [None] * 24
        fila[1] = "Postura"
        fila[2] = "Hy-Line Brown"
        fila[3] = glp
        fila[4] = aves
        fila[6] = post_std
        fila[7] = post_sem
        fila[10] = muertos
        return fila

    def test_actualizar_produccion_cruce_diciembre_enero_y_anios_repetidos(self):
        from datetime import date
        import openpyxl
        import actualizar_produccion as ap

        with tempfile.TemporaryDirectory() as tmpdir:
            ruta_xlsx = Path(tmpdir) / "prod_multi.xlsx"
            wb = openpyxl.Workbook()

            def preparar_hoja(ws, titulo, encabezado, fila_glp):
                ws.title = titulo
                ws.cell(row=1, column=1, value=encabezado)
                for _ in range(7):
                    ws.append([])
                ws.append(["", "FASE", "LINEA", "GLP", "AVES", "EDAD",
                           "P_STD", "P_SEM", "DIF", "VENTA", "MUERTOS"])
                ws.append(fila_glp)

            ws1 = wb.active
            preparar_hoja(
                ws1,
                "SEM 52",
                f"Semana del {date(2025, 12, 27):%d/%m/%Y} al {date(2026, 1, 2):%d/%m/%Y}",
                self._crear_fila_glp("GLP01", 10000, 92.0, 91.5, 2),
            )

            ws2 = wb.create_sheet()
            preparar_hoja(
                ws2,
                "SEM 01",
                "Semana del 03/01/2026 al 09/01/2026",
                self._crear_fila_glp("GLP01", 9990, 92.2, 92.1, 1),
            )

            ws3 = wb.create_sheet()
            preparar_hoja(
                ws3,
                "SEM 01 - 2027",
                "Reporte semanal 2027",
                self._crear_fila_glp("GLP01", 9500, 91.0, 89.0, 3),
            )

            wb.save(ruta_xlsx)
            wb.close()

            res = ap.procesar_excel_produccion(ruta_xlsx)
            claves = [s["claveSem"] for s in res["semanas"]]
            self.assertEqual(claves, ["2025-S52", "2026-S01", "2027-S01"])
            self.assertEqual(len(res["detalleLotes"]), 3)
            self.assertEqual(
                [lote["avesActual"] for lote in res["detalleLotes"]],
                [10000, 9990, 9500],
            )
            self.assertIn("generadoEn", res)

    def test_actualizar_produccion_rechaza_anio_nombre_con_fecha_contradictoria(self):
        import openpyxl
        import actualizar_produccion as ap

        with tempfile.TemporaryDirectory() as tmpdir:
            ruta_xlsx = Path(tmpdir) / "anio_contradictorio.xlsx"
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = "SEM 01 - 2027"
            ws.cell(row=1, column=1, value="Semana del 03/01/2026 al 09/01/2026")
            for _ in range(7):
                ws.append([])
            ws.append(["", "FASE", "LINEA", "GLP", "AVES", "EDAD",
                       "P_STD", "P_SEM", "DIF", "VENTA", "MUERTOS"])
            ws.append(self._crear_fila_glp("GLP01", 9500, 91.0, 89.0, 3))
            wb.save(ruta_xlsx)
            wb.close()

            with self.assertRaises(ValueError):
                ap.procesar_excel_produccion(ruta_xlsx)

    def test_actualizar_produccion_rechaza_ambiguedad_sin_fecha(self):
        import openpyxl
        import actualizar_produccion as ap

        with tempfile.TemporaryDirectory() as tmpdir:
            ruta_xlsx = Path(tmpdir) / "sin_fecha.xlsx"
            wb = openpyxl.Workbook()
            ws = wb.active
            ws.title = "SEM 10"
            ws.append(["FASE", "LINEA", "GLP", "AVES"])
            ws.append(self._crear_fila_glp("GLP01", 10000, 90.0, 90.0, 0))
            wb.save(ruta_xlsx)

            with self.assertRaises(ValueError):
                ap.procesar_excel_produccion(ruta_xlsx)

    def test_actualizar_produccion_rechaza_multiples_hojas_ambiguas_con_fecha_ref(self):
        import openpyxl
        import actualizar_produccion as ap

        with tempfile.TemporaryDirectory() as tmpdir:
            ruta_xlsx = Path(tmpdir) / "multi_hojas.xlsx"
            wb = openpyxl.Workbook()
            ws1 = wb.active
            ws1.title = "SEM 10"
            ws1.append(["FASE", "LINEA", "GLP", "AVES"])
            ws1.append(self._crear_fila_glp("GLP01", 10000, 90.0, 90.0, 0))

            ws2 = wb.create_sheet("SEM 11")
            ws2.append(["FASE", "LINEA", "GLP", "AVES"])
            ws2.append(self._crear_fila_glp("GLP01", 9900, 90.0, 90.0, 1))
            wb.save(ruta_xlsx)

            with self.assertRaises(ValueError):
                ap.procesar_excel_produccion(ruta_xlsx, fecha_ref_iso="2026-03-10")

    def test_workflow_estructura_y_fallo_reintentos_push(self):
        import os
        import shutil
        import subprocess
        import tempfile

        yml_txt = (REPO_ROOT / ".github" / "workflows" / "monitor_horario.yml").read_text(encoding="utf-8")
        self.assertIn("cleanup_worktree()", yml_txt)
        self.assertIn("trap cleanup_worktree EXIT", yml_txt)
        self.assertIn('if [ "$gh_ok" != "true" ]; then', yml_txt)

        bash_bin = shutil.which("bash")
        if not bash_bin:
            self.skipTest("Bash no disponible en este entorno Windows para ejecutar la simulacion del step.")

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            fake_git = tmp_path / "git"
            fake_git.write_text("#!/usr/bin/env bash\nexit 1\n", encoding="utf-8")
            os.chmod(fake_git, 0o755)

            script = (
                "set -euo pipefail\n"
                "push_ok=false\n"
                "for i in 1 2 3; do\n"
                "  if git pull --rebase origin main && git push origin main; then\n"
                "    push_ok=true\n"
                "    break\n"
                "  fi\n"
                "done\n"
                'if [ "$push_ok" != "true" ]; then\n'
                "  exit 1\n"
                "fi\n"
            )
            env = os.environ.copy()
            env["PATH"] = f"{tmp_path}{os.pathsep}{env.get('PATH', '')}"
            proc = subprocess.run([bash_bin, "-c", script], env=env, capture_output=True, text=True)
            self.assertEqual(proc.returncode, 1)

    def test_workflow_gh_pages_reconstruye_en_cada_reintento(self):
        yml_txt = (REPO_ROOT / ".github" / "workflows" / "monitor_horario.yml").read_text(encoding="utf-8")
        deploy_start = yml_txt.index("if git ls-remote --exit-code --heads origin gh-pages")
        loop_start = yml_txt.index("for i in 1 2 3; do", deploy_start)
        loop_end = yml_txt.index("\n            done", loop_start)
        loop = yml_txt[loop_start:loop_end]

        pos_cleanup = loop.index("cleanup_worktree")
        pos_fetch = loop.index("git fetch origin gh-pages")
        pos_worktree = loop.index("git worktree add .tmp_gh_pages origin/gh-pages")
        pos_copy = loop.index("cp -r css js data .tmp_gh_pages/")
        pos_push = loop.index("git push origin HEAD:gh-pages")

        self.assertLess(pos_cleanup, pos_fetch)
        self.assertLess(pos_fetch, pos_worktree)
        self.assertLess(pos_worktree, pos_copy)
        self.assertLess(pos_copy, pos_push)
        self.assertIn("|| exit 1", loop)
        self.assertIn('if [ "$gh_ok" != "true" ]; then', yml_txt[loop_end:])

    def test_validar_extraccion_bfn_rechaza_incompletas_y_aborta_ciclo(self):
        from unittest import mock

        with self.assertRaises(mm.LecturaIncompletaError):
            mm.validar_extraccion_bfn({})

        with self.assertRaises(mm.LecturaIncompletaError):
            mm.validar_extraccion_bfn({1: {"num": 1, "temp": None, "hum": None}})

        parcial_14 = {
            i: {"num": i, "activo": True, "temp": 22.0, "hum": 65.0, "ext": 20.0, "exp": 23.0}
            for i in range(1, 15)
        }
        diag14 = mm.validar_extraccion_bfn(parcial_14, min_galpones_esperados=15)
        self.assertFalse(diag14["incompleta"])
        self.assertTrue(diag14["lectura_parcial"])
        self.assertEqual(diag14["minimo_aceptable"], 13)

        parcial_13 = {
            i: {"num": i, "activo": True, "temp": 22.0, "hum": 65.0, "ext": 20.0, "exp": 23.0}
            for i in range(1, 14)
        }
        diag13 = mm.validar_extraccion_bfn(parcial_13, min_galpones_esperados=15)
        self.assertFalse(diag13["incompleta"])
        self.assertTrue(diag13["lectura_parcial"])

        parcial_12 = {
            i: {"num": i, "activo": True, "temp": 22.0, "hum": 65.0, "ext": 20.0, "exp": 23.0}
            for i in range(1, 13)
        }
        with self.assertRaises(mm.LecturaIncompletaError) as ctx:
            mm.validar_extraccion_bfn(parcial_12, min_galpones_esperados=15)
        self.assertIn("12/13", str(ctx.exception))

        base_15 = {
            i: {"num": i, "activo": True, "temp": 22.0, "hum": 65.0, "ext": 20.0, "exp": 23.0}
            for i in range(1, 16)
        }
        diag = mm.validar_extraccion_bfn(base_15, min_galpones_esperados=15)
        self.assertFalse(diag["incompleta"])
        self.assertFalse(diag["lectura_parcial"])
        self.assertEqual(diag["faltantes"], [16, 17, 18])

        with mock.patch.object(mm, "hay_internet", return_value=True), \
             mock.patch.object(mm, "leer_tabla_survey", side_effect=mm.LecturaIncompletaError("incompleta")), \
             mock.patch.object(mm, "guardar_cache_lectura") as m_cache, \
             mock.patch.object(mm, "guardar_historial_csv") as m_csv:
            with self.assertRaises(mm.LecturaIncompletaError):
                mm.procesar_ciclo()
            m_cache.assert_not_called()
            m_csv.assert_not_called()

    def test_ciclo_sin_metricas_conserva_alerta_previa(self):
        from unittest import mock

        ahora = datetime(2026, 12, 14, 12, 0)
        estado = {
            "fecha": ahora.date().isoformat(),
            "galpones": {
                "8": {
                    "nivel": "CRITICO",
                    "max_temp": 29.0,
                    "max_hum": 85.0,
                    "max_exp": 30.0,
                    "ultima_temp": 29.0,
                    "ultima_hum": 85.0,
                    "inicio_alerta": "2026-12-14T11:00:00",
                    "ultimo_aviso_ts": "2026-12-14T11:00:00",
                }
            },
            "tecnico": {},
            "resumenes": [],
        }
        lectura_sin_metricas = {
            8: {"num": 8, "temp": None, "hum": None, "exp": None, "ext": None}
        }
        primer_ciclo_original = mm.primer_ciclo
        mm.primer_ciclo = False
        try:
            with mock.patch.object(mm, "ahora_lima", return_value=ahora), \
                 mock.patch.object(mm, "hay_internet", return_value=True), \
                 mock.patch.object(mm, "leer_tabla_survey", return_value=lectura_sin_metricas), \
                 mock.patch.object(mm, "guardar_cache_lectura"), \
                 mock.patch.object(mm, "guardar_historial_csv"), \
                 mock.patch.object(mm, "actualizar_excel_mensual", return_value=True), \
                 mock.patch.object(mm, "hacer_backup_diario"), \
                 mock.patch.object(mm, "cargar_estado", return_value=estado), \
                 mock.patch.object(mm, "verificar_caducidad_sesion"), \
                 mock.patch.object(mm, "evaluar_salud_sensores", return_value=[]), \
                 mock.patch.object(mm, "toca_resumen_programado", return_value=None), \
                 mock.patch.object(mm, "guardar_estado") as guardar_estado, \
                 mock.patch.object(mm, "enviar_telegram") as enviar_telegram:
                mm.procesar_ciclo()

            guardar_estado.assert_called_once()
            self.assertEqual(estado["galpones"]["8"]["nivel"], "CRITICO")
            self.assertEqual(estado["galpones"]["8"]["max_temp"], 29.0)
            enviar_telegram.assert_not_called()
        finally:
            mm.primer_ciclo = primer_ciclo_original

    def test_frontend_clave_sem_multi_anio_y_sin_ambiguedad(self):
        import shutil
        import subprocess

        js_files = [
            "js/utils.js",
            "js/produccion.js",
            "js/app.js",
            "js/charts.js",
            "js/export-excel.js",
            "js/modal.js",
        ]
        contenidos = {
            ruta: (REPO_ROOT / ruta).read_text(encoding="utf-8")
            for ruta in js_files
        }

        for ruta, txt in contenidos.items():
            self.assertNotIn("anio = 2026", txt, f"{ruta} aun tiene anio = 2026")
            self.assertNotIn("String(s.numSem)", txt, f"{ruta} aun filtra por String(s.numSem)")
            self.assertNotIn("f.numSem ===", txt, f"{ruta} aun agrupa por f.numSem sin claveSem")
            self.assertNotIn("p.numSem ===", txt, f"{ruta} aun busca por p.numSem sin claveSem")

        for fn in (
            "obtenerRangoSemanaOperativa",
            "calcularSemanaOperativaDesdeFecha",
            "resolverAnioDesdeFechaOperativa",
            "obtenerClaveSem",
            "tieneMultiplesAniosProduccion",
            "formatearEtiquetaSemana",
            "generarHuellaProduccion",
        ):
            self.assertIn(f"function {fn}(", contenidos["js/utils.js"])

        self.assertIn("_normalizarEstructuraProduccion", contenidos["js/produccion.js"])
        self.assertIn("generadoEn", contenidos["js/produccion.js"])

        node_bin = shutil.which("node")
        if node_bin:
            js_harness = """
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const utilsCode = fs.readFileSync('js/utils.js', 'utf8');
const prodCode = fs.readFileSync('js/produccion.js', 'utf8');

const storage = new Map();
const sandbox = {
  console,
  Date,
  Math,
  Number,
  String,
  Boolean,
  Array,
  Object,
  Set,
  Map,
  RegExp,
  Error,
  JSON,
  isNaN,
  parseInt,
  parseFloat,
  URL,
  Blob: class Blob { constructor(parts) { this.parts = parts; } },
  window: {
    REGISTROS_GLOBALES: [
      { fecha: '2026-01-02' },
      { fecha: '2026-01-03' },
      { fecha: '2027-01-04' }
    ],
    location: { protocol: 'https:' }
  },
  document: {
    getElementById: () => ({ value: 'todas', textContent: '', innerHTML: '', appendChild() {} }),
    createElement: () => ({ click() {} }),
    body: { appendChild() {}, removeChild() {} }
  },
  localStorage: {
    getItem: k => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  },
  alert: msg => { throw new Error('ALERT:' + msg); },
  asegurarMesesDisponibles: async () => {},
  cambiarVistaPrincipal: () => {},
  renderizarVistaCruce: () => {},
  vistaPrincipalActual: 'clima',
  fetch: async () => ({ ok: false })
};
vm.createContext(sandbox);
vm.runInContext(utilsCode, sandbox);
vm.runInContext(prodCode, sandbox);

assert.throws(() => sandbox.obtenerRangoSemanaOperativa(1), /inv\\u00e1lido/);

assert.throws(
  () => sandbox.calcularSemanaOperativaDesdeFecha('2026-02-31'),
  /inv\\u00e1lida/
);
assert.strictEqual(sandbox.resolverAnioDesdeFechaOperativa(1, '2026-02-31'), null);

const semViernes = sandbox.calcularSemanaOperativaDesdeFecha('2026-01-02');
assert.strictEqual(semViernes.claveSem, '2025-S52');
assert.strictEqual(semViernes.inicio, '2025-12-27');
assert.strictEqual(semViernes.fin, '2026-01-02');

const semSabado = sandbox.calcularSemanaOperativaDesdeFecha('2026-01-03');
assert.strictEqual(semSabado.claveSem, '2026-S01');

assert.strictEqual(sandbox.resolverAnioDesdeFechaOperativa(52, '2026-01-02'), 2025);
assert.strictEqual(sandbox.resolverAnioDesdeFechaOperativa(1, '2026-01-03'), 2026);
assert.strictEqual(sandbox.resolverAnioDesdeFechaOperativa(10, '2026-01-03'), null);
assert.strictEqual(sandbox._resolverAnioHojaExcel(1, null, ['2026-01-03', '2026-01-09']), 2026);
assert.throws(
  () => sandbox._resolverAnioHojaExcel(1, 2027, ['2026-01-03']),
  /contradice/
);

assert.strictEqual(
  sandbox._normalizarEstructuraProduccion({ semanas: [{ numSem: 12 }], detalleLotes: [] }),
  null
);

const normMulti = sandbox._normalizarEstructuraProduccion({
  generadoEn: '2027-01-05T10:00:00Z',
  semanas: [
    { numSem: 1, anio: 2026 },
    { numSem: 1, anio: 2027 }
  ],
  detalleLotes: [
    { numSem: 1, anio: 2026, numGalpon: 1, loteRaw: 'GLP01', avesActual: 10000, postSem: 90, postStd: 92, muertos: 2 },
    { numSem: 1, anio: 2027, numGalpon: 1, loteRaw: 'GLP01', avesActual: 9500, postSem: 88, postStd: 91, muertos: 3 }
  ]
});
assert.strictEqual(normMulti.semanas.length, 2);
assert.strictEqual(normMulti.semanas[0].claveSem, '2026-S01');
assert.strictEqual(normMulti.semanas[1].claveSem, '2027-S01');
assert.strictEqual(sandbox.tieneMultiplesAniosProduccion(normMulti.semanas), true);
assert.strictEqual(sandbox.formatearEtiquetaSemana(normMulti.semanas[0], true), 'SEM 01 (2026)');
assert.strictEqual(sandbox.formatearEtiquetaSemana(normMulti.semanas[1], true), 'SEM 01 (2027)');

const filaHuella = {
  numSem: 1, anio: 2026, claveSem: '2026-S01',
  numGalpon: 1, loteRaw: 'GLP01', avesActual: 10000, mortSemPct: 1.1
};
const huellaAntes = sandbox.generarHuellaProduccion([], [filaHuella]);
const huellaDespues = sandbox.generarHuellaProduccion([], [{ ...filaHuella, mortSemPct: 1.2 }]);
assert.notStrictEqual(huellaAntes, huellaDespues);

const localNuevo = { ...normMulti, generadoEn: '2027-01-06T00:00:00Z' };
const compartidoAntiguo = {
  ...normMulti,
  generadoEn: '2027-01-05T00:00:00Z',
  detalleLotes: normMulti.detalleLotes.map(d => ({ ...d, postSem: d.postSem - 1 }))
};
assert.strictEqual(
  sandbox._debeActualizarProduccionCompartida(compartidoAntiguo, localNuevo),
  false
);
const compartidoNuevo = { ...compartidoAntiguo, generadoEn: '2027-01-07T00:00:00Z' };
assert.strictEqual(
  sandbox._debeActualizarProduccionCompartida(compartidoNuevo, localNuevo),
  true
);

sandbox.__PRODUCCION_DATA_TEST__ = {
  semanas: normMulti.semanas,
  consolidado: sandbox.consolidarProduccionPorGalpon(normMulti.semanas, normMulti.detalleLotes),
  detalleLotes: normMulti.detalleLotes,
  generadoEn: normMulti.generadoEn
};
vm.runInContext('PRODUCCION_DATA = __PRODUCCION_DATA_TEST__', sandbox);
sandbox.sincronizarSemanasConClima();
const clavesSync = vm.runInContext(
  'PRODUCCION_DATA.semanas.map(s => s.claveSem).join("|")',
  sandbox
);
assert.strictEqual(clavesSync, '2025-S52|2026-S01|2027-S01');
console.log('JS_HARNESS_OK');
"""
            proc = subprocess.run(
                [node_bin, "-e", js_harness],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
            )
            self.assertEqual(proc.returncode, 0, f"Fallo harness JS: {proc.stderr}\n{proc.stdout}")
            self.assertIn("JS_HARNESS_OK", proc.stdout)


if __name__ == "__main__":
    unittest.main()
