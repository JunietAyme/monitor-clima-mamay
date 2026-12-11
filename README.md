# Monitor Clima & Produccion - Inversiones Mamay E.I.R.L.

Plataforma serverless de telemetria ambiental 24/7, alertas tempranas por Telegram y analitica zootecnica para **18 galpones avicolas** (Zonas Arias G01-G09 y Castillo G10-G18) en Lurin, Lima.

## Problema Operativo y Solucion

En produccion avicola de postura, las desviaciones termicas y de humedad relativa impactan directamente en el consumo de agua, el peso del huevo y la mortalidad. Este sistema automatiza la extraccion horaria desde **BigFarmNet Fusion**, evalua riesgo termico con histeresis, envia alertas por Telegram y publica un dashboard web interactivo con exportacion a Excel a **costo cero de infraestructura**.

## Arquitectura del Sistema

1. **Extraccion y Alertas (GitHub Actions + Python + Playwright):** Ejecuta `monitor_mamay.py --una-vez` cada hora, verifica la vigencia de las cookies de sesion (alertando 36 horas antes de su vencimiento), evalua umbrales con histeresis desde `data/config_granja.json` y envia notificaciones a Telegram.
2. **Particionamiento Historico:** Genera `data/reciente.js` (ultimos 14 dias), particiones mensuales bajo demanda en `data/historico/YYYY-MM.js` y el indice `data/manifest.js`.
3. **Despliegue Aislado (`main` vs. `gh-pages`):** El codigo fuente y las pruebas residen en `main`, mientras que el workflow sincroniza el estado previo y publica la telemetria y el frontend en la rama `gh-pages`.
4. **Dashboard Web (HTML5, Chart.js, ExcelJS, Tailwind CSS):** Monitoreo en tiempo real, bandas min/max, mapa de calor horario, cruce semanal Clima x Produccion (Sab-Vie) y reporte Excel multi-hoja.

## Estructura del Proyecto

- `.github/workflows/monitor_horario.yml`: Pipeline CI/CD horario con pruebas y despliegue a `gh-pages`.
- `data/config_granja.json`: Fuente unica de verdad para umbrales termicos/humedad y zonas.
- `monitor_mamay.py`: Motor de scraping, histeresis, salud de sensores y alertas Telegram.
- `generar_excel_clima.py`: Reconstruccion de historial particionado e integridad de datos.
- `js/`: Modulos del dashboard (`utils.js`, `data-loader.js`, `app.js`, `charts.js`, `modal.js`, `produccion.js`, `export-excel.js`).
- `tests/test_clima.py`: Suite de 14 pruebas unitarias y validacion sintactica JS.

## Ejecucion Local

```bash
pip install -r requirements.txt
playwright install chromium
python -m unittest discover -s tests -v
python monitor_mamay.py --una-vez
