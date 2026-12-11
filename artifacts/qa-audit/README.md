# Auditoría de QA de SIARE Académico

El laboratorio histórico evaluó la etiqueta `v1.0.0` (commit `dc396c5616e1a679605cc3c2b3e2147fdaa3794a`). El archivo conserva los scripts de reproducción. Los informes, capturas, logs y mediciones se generan de nuevo con datos sintéticos.

## Preparar la reproducción

Ejecutar desde la raíz del repositorio con PowerShell 7, Git, Docker Desktop con accesibilidad al motor y Python 3.12. El laboratorio se llama `siare-qa-v100-20261203`. Los servicios de identidad se conectan solo a la red interna de ese proyecto. El puerto `3100` se consulta mediante GET en la instalación habitual.

```powershell
Get-PSDrive C,D | Select-Object Name,Free
docker compose ls
docker ps --format '{{.Names}} {{.Image}} {{.Status}}'
$lab = Join-Path (Get-Location) '.local/qa-audit-v100'
New-Item -ItemType Directory -Force "$lab/src","$lab/scratch",
    'artifacts/qa-audit/raw','artifacts/qa-audit/reports','artifacts/qa-audit/charts',
    'artifacts/qa-audit/coverage','artifacts/qa-audit/logs' | Out-Null
git archive --format=zip --output="$lab/source.zip" v1.0.0
Expand-Archive -LiteralPath "$lab/source.zip" -DestinationPath "$lab/src" -Force
git rev-parse 'v1.0.0^{commit}'
```

La corrida reutilizó las imágenes locales `siare-h7f-core-verify:c590a90` como compilador Maven con cache offline, `siare-direct-core:1452a83029aa3ef30abb6aa0c17e8e0a4f3f7b98` como runtime del JAR compilado, `siare-h7f-flask-verify:c590a90` para dependencias Flask y OCR, `siare-document-browser:compat` para Chromium y el Node local `01d566e8d94d`. En otra máquina, aprovisionar imágenes y caches equivalentes con los Dockerfiles de la etiqueta y ajustar las referencias en los scripts. Las imágenes de datos de Compose conservan sus digests oficiales. La huella del JAR figura en `raw/core-jar.sha256`.

Los siguientes comandos preparan analizadores y dependencias en scratch. Las instalaciones de dependencias npm usan los lockfiles exactos y `--ignore-scripts`. El acceso externo de esta fase se limita a descargar herramientas y resolver dependencias de prueba. Los contenedores de verificación funcionan sin red externa.

```powershell
$toolsPath = Join-Path ([IO.Path]::GetTempPath()) 'siare-qa-tools'
python -m pip install --target $toolsPath --no-cache-dir matplotlib==3.11.2 reportlab==5.1.3 coverage==7.18.0 ruff==0.17.6 bandit==1.9.4 lizard==1.26.1
$env:PYTHONPATH = $toolsPath
$env:MPLCONFIGDIR = Join-Path $lab 'scratch/mpl'
$env:NPM_CONFIG_CACHE = Join-Path $lab 'scratch/npm-cache'
$jacoco = 'https://repo.maven.apache.org/maven2/org/jacoco'
curl.exe --fail --output "$lab/scratch/jacoco-agent.jar" "$jacoco/org.jacoco.agent/0.8.13/org.jacoco.agent-0.8.13-runtime.jar"
curl.exe --fail --output "$lab/scratch/jacoco-cli.jar" "$jacoco/org.jacoco.cli/0.8.13/org.jacoco.cli-0.8.13-nodeps.jar"
$modules = @{ frontend='frontend'; progress='services/progress-api' }
foreach ($name in $modules.Keys) {
    $inputDir = Join-Path "$lab/src" $modules[$name]
    $depDir = Join-Path "$lab/scratch" "$name-deps"
    New-Item -ItemType Directory -Force $depDir | Out-Null
    Copy-Item "$inputDir/package.json","$inputDir/package-lock.json" $depDir
    docker run --rm --pull never --memory 500m --cpus .75 --pids-limit 80 --mount "type=bind,source=$depDir,target=/deps" -w /deps 01d566e8d94d npm ci --ignore-scripts --no-audit --no-fund
}
New-Item -ItemType Directory -Force "$lab/scratch/flask-deps" | Out-Null
docker run --rm --pull never --memory 180m --cpus .5 --pids-limit 50 -u 0 --mount "type=bind,source=$lab/scratch/flask-deps,target=/deps" siare-h7f-flask-verify:c590a90 python -m pip install --no-cache-dir --target /deps coverage==7.18.0
```

## Ejecutar

La acción `Data` provisiona un laboratorio nuevo con claves aleatorias propias. Si `lab.env` ya existe, utilizar ese laboratorio con `Core` y un identificador de corrida distinto o configurar un nombre de proyecto y carpeta separados. Guardar una copia de los entregables previos antes de regenerar informes con otra corrida.

```powershell
$qa = 'artifacts/qa-audit/scripts'
& "$qa/run-http.ps1" Original -Point before
& "$qa/lab.ps1" Data
& "$qa/quality.ps1" Core
& "$qa/lab.ps1" Core
& "$qa/lab.ps1" Snapshot | Set-Content artifacts/qa-audit/raw/lab-before.txt
Get-FileHash "$lab/scratch/core/siare-core-0.0.1-SNAPSHOT.jar" -Algorithm SHA256 |
    Select-Object -ExpandProperty Hash | Set-Content artifacts/qa-audit/raw/core-jar.sha256
$run = [guid]::NewGuid().ToString('N').Substring(0,10)
$run
```

Lanzar `Stats` en una consola con el mismo `$run` y luego ejecutar `Load` en la otra. La campaña dura aproximadamente 12 minutos. `Persistence` verifica MySQL con consultas agregadas y le indica al muestreador que la campaña ha concluido.

```powershell
& "$qa/run-http.ps1" Stats -Run $run
```

```powershell
& "$qa/run-http.ps1" Load -Run $run
& "$qa/run-http.ps1" Persistence -Run $run
& "$qa/lab.ps1" Snapshot | Set-Content artifacts/qa-audit/raw/lab-after.txt
& "$qa/quality.ps1" Flask
& "$qa/quality.ps1" Progress
& "$qa/quality.ps1" Frontend
& "$qa/quality.ps1" Browser
& "$qa/quality.ps1" Static
& "$qa/run-http.ps1" Original -Point after
```

El conjunto Playwright Release tiene un límite reproducible de 300 s y usa Chromium en una red aislada con un proveedor HTTP sintético. Maven incluye los tests configurados por `verify`; el grupo de reinicios y almacenes reales requiere un laboratorio dedicado. La prueba HTTP principal ya registra y autentica usuarios contra MySQL real. La medición del navegador no envía tráfico de escritura a la instalación original.

## Repetir el contraste de 100 VU

La primera pasada conservó el límite de 128 PID del laboratorio. El contraste `2a76c824bd` recreó solo Spring con 320 PID y mantuvo los recursos restantes, la seguridad y los volúmenes. Guardar la instantánea de la primera pasada antes de recrear Spring. Para el contraste se preparan otras 100 cuentas mediante registro real y se verifica de nuevo la persistencia.

```powershell
& "$qa/lab.ps1" Core -Pids 320
& "$qa/lab.ps1" Snapshot | Set-Content artifacts/qa-audit/raw/followup-lab-before.txt
$contrast = [guid]::NewGuid().ToString('N').Substring(0,10)
# En la otra consola se ejecuta Stats con el mismo $contrast.
& "$qa/run-http.ps1" Load -Run $contrast -Mode followup
& "$qa/run-http.ps1" Persistence -Run $contrast
& "$qa/lab.ps1" Snapshot | Set-Content artifacts/qa-audit/raw/followup-lab-after.txt
docker exec siare-qa-v100-20261203-core-api-1 sh -c 'for n in pids.peak pids.max pids.events memory.events; do if test -r /sys/fs/cgroup/$n; then echo "$n"; cat /sys/fs/cgroup/$n; fi; done' |
    Set-Content artifacts/qa-audit/raw/followup-core-cgroups.txt
```

## Generar y verificar informes

```powershell
python "$qa/collect_quality.py" $lab
python "$qa/consolidate.py" $run $contrast
python "$qa/charts.py"
python "$qa/render.py"
# Seleccionar el ejecutable Chromium compatible de la instalación local.
node "$qa/check_browser.cjs"
# Volver a consolidar tras la verificación de navegador para incluir su huella.
python "$qa/consolidate.py" $run $contrast
```

Para comprobar los PDF, renderizar todas sus páginas con Poppler o PyMuPDF y revisar texto, tablas y gráficas. Comparar SHA-256 de archivos con `evidencia.sha256`, desde `artifacts/qa-audit/`. Al finalizar, `lab.ps1 Stop` detiene solo los contenedores del laboratorio y conserva su red, imágenes, bases y volúmenes.

La verificación automatizada usada en esta entrega también revisa enlaces locales, dimensiones, los 36 archivos de gráficas y patrones de contraseñas, tokens y claves en la evidencia publicada.

```powershell
python -m pip install --target $toolsPath --no-cache-dir pymupdf==2.2
python "$qa/verify_reports.py" "$lab/scratch/pdf-preview"
```
