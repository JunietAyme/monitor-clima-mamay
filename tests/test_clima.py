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


if __name__ == "__main__":
    unittest.main()
