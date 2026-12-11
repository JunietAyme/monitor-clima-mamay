from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_DIR = Path(__file__).resolve().parent
PERFIL_DIR = str(BASE_DIR / "perfil_bfn")
URL_SURVEY = "https://survey.bfn-fusion.bigdutchman.com/"

with sync_playwright() as p:
    context = p.chromium.launch_persistent_context(
        user_data_dir=PERFIL_DIR,
        headless=False,
        viewport={"width": 1440, "height": 900},
    )
    try:
        page = context.pages[0] if context.pages else context.new_page()
        page.goto(URL_SURVEY)
        print("\n>>> 1. Inicia sesión en la ventana que se abrió y entra a 'TEMPERATURA -HUMEDAD'.")
        print(">>> 2. Cuando veas los galpones en pantalla, CIERRA esa ventana del navegador.")
        page.wait_for_event("close", timeout=0)
    except Exception:
        pass
    finally:
        context.close()
    print("Sesión guardada correctamente en:", PERFIL_DIR)
