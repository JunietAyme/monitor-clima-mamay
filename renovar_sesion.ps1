Set-Location -Path $PSScriptRoot
$ErrorActionPreference = "Stop"
$sessionPath = Join-Path $PSScriptRoot "sesion_bfn.json"
$previousWrite = if (Test-Path -LiteralPath $sessionPath) { (Get-Item -LiteralPath $sessionPath).LastWriteTimeUtc } else { [datetime]::MinValue }
python -c "import json; from pathlib import Path; from playwright.sync_api import sync_playwright; p=sync_playwright().start(); ctx=p.chromium.launch_persistent_context(executable_path=r'C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe', user_data_dir=str(Path.home() / 'AppData' / 'Local' / 'BraveSoftware' / 'Brave-Browser' / 'User Data'), headless=False, viewport={'width':1440,'height':900}); page=ctx.pages[0] if ctx.pages else ctx.new_page(); page.goto('https://survey.bfn-fusion.bigdutchman.com/', wait_until='domcontentloaded', timeout=180000); print('Inicia sesion en la ventana abierta y espera a que cargue la tabla de galpones...'); page.wait_for_selector('table', state='attached', timeout=180000); page.wait_for_timeout(3000); estado=ctx.storage_state(); Path('sesion_bfn.json').write_text(json.dumps(estado, separators=(',',':')), encoding='utf-8'); ctx.close(); p.stop(); print('OK: sesion_bfn.json actualizado')"
if ($LASTEXITCODE -ne 0) { throw "Playwright falló. No se actualizó la sesión." }
if (-not (Test-Path -LiteralPath $sessionPath)) { throw "Playwright terminó sin crear el archivo de sesión." }
$sessionFile = Get-Item -LiteralPath $sessionPath
if ($sessionFile.LastWriteTimeUtc -le $previousWrite) { throw "La sesión no cambió; no uses el archivo anterior." }
$session = Get-Content -LiteralPath $sessionPath -Raw | ConvertFrom-Json
if (@($session.cookies).Count -eq 0 -and @($session.origins).Count -eq 0) { throw "El archivo de sesión está vacío." }
Write-Host "Sesión renovada y validada. No se copió al portapapeles." -ForegroundColor Green
