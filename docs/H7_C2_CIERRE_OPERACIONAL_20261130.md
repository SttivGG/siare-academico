# H7-C2 — Cierre operacional de progreso y analítica

30 de noviembre de 2026 · America/Bogota

**Dictamen al cierre de la segunda ventana de ensayo: NO-GO.** La restauración, la idempotencia de los esquemas, el acceso interno de Express con Redis y la recuperación de la instalación habitual quedaron comprobados. Quedan pendientes la entrega, la reconciliación, la resiliencia y Sorvo autenticado con motores reales.

Fuentes de continuidad: H7-A en el worktree principal, [H7-B](H7_B_RECUPERACION_OPERACIONAL_20261130.md) y [H7-C](H7_C_INTEGRACION_PROGRESO_ANALITICA_20261130.md). Rama `feature/h7-operational-integration`, worktree `.worktrees/h7-operational`. Base de main `7be9bb59f10e3b0149978b9d391825120209d843`. Implementaciones e informes previos en `79376dc`, `e697068`, `0ee8b92` y `b2ca5f0`.

## Capacidad y preflight

| Medición | Resultado |
| --- | --- |
| C: físico inicial | 20,15 GiB libres |
| D: físico inicial | 84,55 GiB libres |
| Windows, memoria inicial | 16.702.312 KiB visibles y 1.375.280 KiB libres |
| Docker Desktop, Linux WSL2 | 6.216.531.968 bytes de RAM total y 2.712.076 KiB `MemAvailable` en la muestra inicial |
| Consumo habitual en Docker | Aproximadamente 2,83 GiB para los nueve servicios en la muestra inicial |
| Herramientas | Docker CLI 29.8.0, Compose 5.5.1, Buildx 0.37.0, Node 24.14.0, npm 11.9.0, Maven 3.10.0 y JDK 22 en Windows. La imagen de core compiló con JDK 21. Chrome y Playwright disponibles. |
| Presupuestos en C: | 1 GiB para Express, 2 GiB para Spring, 3 GiB para frontend y 5 GiB para restauración, medidos antes de cada ejecución y adicionales a los 5 GiB de reserva física |
| Presupuesto en D: | 3 GiB para la copia fría y evidencias protegidas |

El contexto activo fue `desktop-linux`. Los controles contrastaron etiquetas de proyecto e instancia, consumidores de volumen y puertos. El proyecto habitual usa `compose.datos.yml`, `compose.apps.yml` y `.local/deployment-h4-20261119/frontend-source.json`. Sus redes son `siare-academico_data` interna y `siare-academico_edge`. Los puertos 3100 y 8180 se publican en loopback. Los siete volúmenes son exclusivos del proyecto habitual. No se ejecutó limpieza de almacenamiento.

## Respaldo frío y continuidad

Copia en D: bajo `.worktrees/h7-operational/.local/h7c2-20261130-203001/cold`. El control oficial `Backup-Siare.ps1` detuvo los servicios una vez, copió los siete volúmenes con ayudantes sin red y origen de solo lectura y comprobó cada archivo con tar. La ACL del directorio padre se estableció antes de copiar información privada y concede acceso al usuario, SYSTEM y Administradores. El directorio incluye una copia independiente de la clave MFA montada por Spring. La comparación SHA-256 se guardó bajo la misma ACL. Se comprobaron `private.pem` y `public.pem` dentro del archivo JWT. Se verificaron los hashes del manifiesto y de `siare.env` sin publicar huellas de claves ni valores privados.

| Archivo | Bytes | SHA-256 |
| --- | ---: | --- |
| `siare-academico_mysql-data.tgz` | 11.531.694 | `FB671B9B5782296A4298798F5FA92E5AE23CA009073647C1B9619B13AA6496D8` |
| `siare-academico_mongo-data.tgz` | 57.149.868 | `B8BF73067A91FD7D0B9143A137260B4371176E0BA09752EC23302EA969BCA401` |
| `siare-academico_mongo-config.tgz` | 95 | `1C70F3238BCC6471140CAF4FDD8F86AC00798BA8A28360FDFEDD2373A5F6DFE9` |
| `siare-academico_cassandra-data.tgz` | 74.176 | `48EC1A1776C81BDADF725081E87E8315845B319F82E7F6800317A61C7DB8113C` |
| `siare-academico_redis-data.tgz` | 10.218 | `2189D51573754A78DE37D323844EE182045DE375596444BDCD87CB97520A870D` |
| `siare-academico_jwt-keys.tgz` | 2.533 | `512FE3A3B99A9158B252A2351190664E437EA3BDFAF319FF885EF89AC859BDE4` |
| `siare-academico_clickhouse-data.tgz` | 808.728.536 | `4C8455DAB64CFDFEECA0BCB94FE92E9691473F98316AEE68CA471CD8CAD2B526` |
| `manifest.json` | — | `C701B636C684EF1FF341A03742C5AFA861D21888B19AF327A45DB1EEE475CFD1` |

| Línea base | Valores observados antes del respaldo y después de reactivar los originales |
| --- | --- |
| MySQL | 978 usuarios, 764 materias, 1.036 actividades y 172 intentos. Cero intentos sin el outbox correspondiente. |
| Outbox | 172 `PENDING`, 0 `DELIVERED`, 0 leases y 0 intentos de despacho |
| Flyway | V1 `696922857`, V2 `867798700`, V3 `1084594836`, V4 `1208215097`, V5 `1237613225`. Cinco filas con `success=1`, sin cambios en los archivos de migración frente a main. |
| MongoDB | 347 metadatos, 612 fragmentos, 347 archivos, 374 chunks y 12.569.417 bytes de GridFS |
| Cassandra | Cinco keyspaces de sistema. El esquema `siare_progress` todavía no existía en la instalación habitual. |
| ClickHouse | 0 filas físicas y 0 eventos únicos en `academic_events` |
| Redis | Sin bases con claves en `INFO keyspace` |

Se arrancaron primero los cinco motores y luego Flask, Express, Spring y Next por ID original. Los nueve recuperaron `healthy`. `Test-Siare.ps1 -InstallationRoot <raíz habitual>` validó motores, enlaces HTTP y rechazo de una credencial inválida de ClickHouse. 3100 `/api/health` y 8180 `/health` devolvieron HTTP 200 y `UP`. Chrome abrió `/` y `/login` en 3100 con HTTP 200, estado `Spring disponible · UP` y formulario visible.

| Servicio | Contenedor original, prefijo | Imagen activa, prefijo SHA-256 |
| --- | --- | --- |
| mysql | `a874a4f0ab46` | `a81d043930e5` |
| mongo | `c11e8984ca8b` | `b9924c330a8b` |
| cassandra | `274b64b24986` | `4d020740a849` |
| redis | `d7b516acd286` | `7b1753b4c5ad` |
| clickhouse | `f93db5993ddb` | `d426d2f612e1` |
| content-ai | `8a7f97dc46a9` | `212a8df4b689` |
| progress-api | `c5ee706867eb` | `cb222edc168b` |
| core-api | `27138d454210` | `ecff70dea3a1` |
| frontend | `eae9ae80e3c1` | `c67d08bd4d4e` |

## Imágenes candidatas

Las tres compilaciones pasaron y se ejecutaron en serie. Cada imagen lleva la etiqueta OCI `org.opencontainers.image.revision=b2ca5f07b24e8ec8e005075fb566dad0b39b59ee`, con la misma revisión en su tag `siare-h7c-candidate-<servicio>:<revisión>`. Se verificaron los contextos contra ese commit. El ajuste posterior al control de respaldo no cambia los contextos Docker.

| Servicio | ID SHA-256 | Tamaño en bytes | C: antes → después, bytes |
| --- | --- | ---: | ---: |
| progress-api | `fd550842815ef1c516ade2f132640bf0c5dc651b0740751299bd899cbe44446e` | 350.620.540 | 21.626.318.848 → 21.625.823.232 |
| core-api | `4b77b4654a5f69aef104994aa0b86c2ae99d7be9767cade892b10ebb2736a146` | 583.719.102 | 21.625.823.232 → 21.624.676.352 |
| frontend | `8f6846eaf227483c04902b997465c4fe174527d543502a737b08cc6a17f596d6` | 422.798.004 | 21.624.668.160 → 21.590.278.144 |

Express pasó 10 pruebas. Maven contabilizó 187 casos, incluidos 3 omitidos, con cero fallos. Next pasó 50 pruebas, la compilación de producción y la comprobación de tipos. Estas son verificaciones de construcción.

## Restauración y aislamiento

`Restore-SiareBackup.ps1 -BackupPath <cold> -RecoveryProject siare-h7c-recovery` verificó los SHA-256, creó siete volúmenes exclusivos y comparó sus bytes, propietario y modo con cada archivo de respaldo. C: pasó de 21.590.089.728 a 21.556.957.184 bytes libres durante la restauración. El modelo Compose dejó dos redes internas, cero puertos publicados, montajes de configuración de solo lectura y una copia protegida de MFA para el ensayo. Se generaron credenciales de servicio y Redis exclusivas de recuperación, se desactivaron SMTP y OIDC y se preparó el dispatcher apagado. El acceso de navegador se limita a un relay local en 3138 hacia Next. MySQL, Cassandra y ClickHouse conservan sus interfaces internas.

Docker tenía 2.762.452 KiB disponibles antes de solicitar el ensayo completo. El consumo observado del conjunto habitual osciló entre aproximadamente 2,5 y 2,83 GiB durante el preflight. Windows tenía 654.344 KiB libres en la segunda muestra. Se solicitó y obtuvo una interrupción separada, con límite de 23 minutos de pruebas y 40 minutos totales previstos. Antes de detener la instalación se revalidaron manifiesto, siete archivos, configuración privada, duplicado MFA, ACL, cifras de referencia y los tres IDs candidatos.

## Primera ventana de ensayo con motores reales

Los cinco motores de recuperación alcanzaron `healthy`. Las consultas de MySQL, MongoDB y Redis coincidieron con la línea base de la copia, incluidos 172 `PENDING` y los cinco checksums de Flyway. La consulta de filas físicas y eventos únicos de ClickHouse devolvió el código 241 `MEMORY_LIMIT_EXCEEDED` antes de aplicar los esquemas. Los registros del motor localizaron fusiones en segundo plano de `system.metric_log` que excedían el límite del servidor de 768 MiB. El motor salió limpiamente y Docker indicó `OOMKilled=false`.

El monitor abortó la ventana por el margen de recursos. Se detuvieron los motores aislados y se volvieron a arrancar los nueve contenedores habituales por ID, motores primero. Los IDs y las imágenes coincidieron con el inventario previo. El control oficial, 3100, 8180 y Chrome volvieron a pasar.

Se acotaron en recuperación los tamaños y el número de partes de las fusiones, además de su presupuesto de memoria, mediante `docker/recovery/clickhouse-cold-restore.xml`. El archivo se monta en lectura únicamente en el ClickHouse aislado. La primera variante permitió cinco lecturas correctas de `academic_events`, mientras los registros mostraban que todavía fallaban fusiones de `system.metric_log`. Con el tamaño máximo de fusión reducido a 8 MiB y el máximo de partes a cuatro, un nuevo arranque aislado pasó cinco lecturas consecutivas, todas con 0 filas y 0 eventos únicos, sin nuevos errores de límite de memoria. Docker observó 215,8 MiB de uso sobre 1 GiB al cierre de la comprobación. Se detuvo únicamente ese motor de ensayo. [Controles de fusiones de ClickHouse](https://clickhouse.com/resources/engineering/clickhouse-optimize-table-final)

| Control operacional | Resultado al cerrar la ventana |
| --- | --- |
| Cassandra restaurada | Contenedor `healthy` y archivos cotejados. Pendiente contrastar keyspaces y aplicar CQL 001–005. |
| ClickHouse restaurado | 0 filas físicas y 0 eventos únicos tras el ajuste. Pendiente aplicar SQL 001 y verificar columnas y marcador. |
| Idempotencia DDL | Pendiente aplicar y contrastar dos veces ambos esquemas reales. |
| Cadena de entrega | La línea base restaurada fue 172 `PENDING`. El dispatcher candidato quedó desactivado. Pendiente reconciliar eventos, proyecciones, acuses, notas, duración y caché. |
| Resiliencia con datos sintéticos | Pendientes reenvíos, conflicto, interrupciones de Express, ClickHouse y Redis, reinicio y aislamiento. |
| Sorvo, Spring y BFF | Pendiente la evidencia autenticada del candidato. Las visitas Chrome a 3100 comprobaron la instalación habitual. |
| Continuidad | Los nueve contenedores habituales y sus imágenes conservan los IDs de la tabla. El proyecto de recuperación queda detenido, con sus siete volúmenes. |

La muestra de cierre de la ventana ejecutada fue de 20,05 GiB libres en C: y 83,73 GiB en D:. Windows tenía 850.644 KiB libres y Docker 2.654.532 KiB `MemAvailable`. El ensayo completo simultáneo sigue sin margen suficiente. Se solicitó una nueva ventana explícita, con el mismo plazo de aborto, arranque escalonado y registro separado de Windows, Docker y disco.

## Segunda ventana de ensayo y esquemas

Con la nueva autorización se comprobó otra vez el manifiesto, los siete archivos, el entorno privado, la copia de MFA y los IDs de las tres imágenes. El arranque escalonado dejó sanos los cinco motores de recuperación. Sus consultas coincidieron con la línea base, incluidos los cinco keyspaces de sistema de Cassandra, las 172 filas `PENDING` en MySQL y los conteos de ClickHouse de 0 filas y 0 eventos únicos.

`Initialize-SiareProgressSchema.ps1` aplicó CQL 001–005 y SQL 001 dos veces. Los metadatos fueron idénticos entre aplicaciones. `.cache/h7c2/schema-metadata.jsonl` conserva el resultado agregado con SHA-256 `0B02F703561000D8C03F797815EB389986C81F886C9DA56588835114F67B2E4E`.

| Motor | Metadatos observados |
| --- | --- |
| Cassandra 4.1.12 | `siare_progress` usa `NetworkTopologyStrategy`, `datacenter1:1` y escrituras durables. `event_claims` tiene PK `event_id uuid`. `attempts` tiene PK `attempt_id uuid`, con `recorded_at`, `progress_confirmed_at` y `analytics_confirmed_at` de tipo `timestamp`. |
| Cassandra, proyecciones y caché | `progress_by_scope` particiona por `student_id uuid, subject_id uuid, bucket int` y agrupa por `row_kind int, activity_id text, attempt_id text`. Los contadores son `bigint` y las notas `double`. `cache_generations` particiona por estudiante y materia, agrupa por `cache_kind text` y guarda `generation uuid`. |
| ClickHouse 26.8.36.3 | `recorded_at` e `ingested_at` quedaron como `Nullable(DateTime64(3, 'UTC'))`. `ingested_at` usa `if(recorded_at IS NULL, NULL, now64(3, 'UTC'))`. Se confirmó `PARTITION BY toYYYYMM(occurred_at)` y el orden por materia, estudiante, hora y evento. |

Express pasó la prueba interna con el dispatcher apagado. Rechazó la consulta anónima con 401 y devolvió 200 con el token de recuperación para progreso, indicadores y métricas. Las métricas confirmaron `redisReady=true`.

Spring y Next candidatos se iniciaron con salud y el relay de 3138 devolvió `UP`. El arnés de Chrome terminó antes del registro porque su contexto carecía de URL base para las rutas relativas de Playwright. El monitor también registró un fallo puntual de lectura de la memoria WSL. Se detuvo la recuperación y se comprobó la vuelta de los nueve contenedores originales, sus imágenes, los healthchecks, 3100, 8180 y Chrome. El dispatcher siguió apagado.

Se corrigió la URL base de los contextos de Chrome y se probó la resolución de una ruta relativa con un GET de salud. También se ajustó el caso Playwright existente para enviar en login únicamente correo y contraseña, conforme al contrato estricto de Spring. El monitor ahora dispone de una segunda lectura de memoria desde el contenedor Redis aislado y registra sus muestras sin omitir los criterios de aborto. La copia restaurada retiene sus esquemas verificados para reanudar.

## Activación selectiva y reversión

Procedimiento reservado para una autorización posterior y un candidato con dictamen GO. Ejecutar desde la raíz habitual. Conservar el respaldo frío verificado y los registros del estado de corte. Repetir el inventario de versiones, la propiedad de volúmenes y el control habitual antes de cambiar servicios. Si las imágenes, los archivos Compose, los montajes o el historial Flyway difieren de lo ensayado, revisar antes de activar.

```powershell
$habitual = (Get-Location).Path
$wt = Join-Path $habitual '.worktrees/h7-operational'
$secure = Join-Path $wt '.local/h7c2-20261130-203001'
if (!(Get-Acl -LiteralPath $secure).AreAccessRulesProtected) { throw 'ACL de respaldo inesperada' }
$stage = (New-Item -ItemType Directory -Path (Join-Path $secure 'activation')).FullName
$revision = 'b2ca5f07b24e8ec8e005075fb566dad0b39b59ee'
$project = 'siare-academico'
$services = @('progress-api','core-api','frontend')
$knownFrontend = Join-Path $habitual '.local/deployment-h4-20261119/frontend-source.json'
$releaseEnv = Join-Path $stage 'candidate.env'
$releaseOverride = Join-Path $stage 'candidate.compose.json'
$rollbackOverride = Join-Path $stage 'rollback.compose.json'
$release = @{ services = @{} }
$rollback = @{ services = @{} }
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmss')
foreach ($service in $services) {
    $id = docker inspect --format '{{.Image}}' "$project-$service-1"
    if ($LASTEXITCODE -ne 0 -or $id -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Imagen activa no identificada' }
    $rollbackTag = "siare-h7c-rollback-${service}:$stamp"
    docker image tag $id $rollbackTag
    if ($LASTEXITCODE -ne 0) { throw 'No se pudo fijar una imagen de reversión' }
    $rollback.services[$service] = @{ image = $rollbackTag }
    $tag = "siare-h7c-candidate-${service}:$revision"
    $observed = docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' $tag
    if ($LASTEXITCODE -ne 0 -or $observed -cne $revision) { throw 'Revisión candidata inesperada' }
    $release.services[$service] = @{ image = $tag }
}
$release | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $releaseOverride -Encoding utf8
$rollback | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $rollbackOverride -Encoding utf8
Copy-Item -LiteralPath (Join-Path $habitual '.env') -Destination $releaseEnv
function Set-Delivery([bool]$Enabled) {
    $settings = [IO.File]::ReadAllText($releaseEnv)
    $next = 'PROGRESS_DELIVERY_ENABLED=' + $Enabled.ToString().ToLowerInvariant()
    $settings = [regex]::Replace($settings, '(?m)^PROGRESS_DELIVERY_ENABLED=[^\r\n]*(?:\r?\n|$)', '')
    [IO.File]::WriteAllText($releaseEnv, $settings.TrimEnd() + [Environment]::NewLine + $next + [Environment]::NewLine)
}
Set-Delivery $false
& (Join-Path $wt 'scripts/Initialize-SiareProgress.ps1') -EnvPath $releaseEnv
$base = @('--project-name', $project, '--project-directory', $habitual)
$data = Join-Path $habitual 'compose.datos.yml'
$deploy = $base + @('--env-file', $releaseEnv, '-f', $data, '-f', (Join-Path $wt 'compose.apps.yml'), '-f', $knownFrontend, '-f', $releaseOverride)
$revert = $base + @('--env-file', (Join-Path $habitual '.env'), '-f', $data, '-f', (Join-Path $habitual 'compose.apps.yml'), '-f', $knownFrontend, '-f', $rollbackOverride)
docker compose @deploy config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Compose candidato inválido' }
docker compose @revert config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Compose de reversión inválido' }
$up = @('up','-d','--no-deps','--no-build','--pull','never','--wait','--wait-timeout','180')
function Invoke-CheckedCompose([string[]]$Model, [string[]]$Command) {
    docker compose @Model @Command
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose no confirmó la operación' }
}
```

Una vez verificados el respaldo, la instancia y la autorización de cambio de esquema habitual, aplicar únicamente el DDL aditivo ensayado y validar sus metadatos. Recrear Express primero. Verificar por HTTP interno el rechazo sin token, las lecturas autenticadas de progreso e indicadores sobre Cassandra y ClickHouse y `redisReady=true`. Recrear Spring con dispatcher apagado, esperar salud y validar las lecturas autorizadas. Habilitar el dispatcher tras esas comprobaciones y recrear solo Spring. Completar la reconciliación del backlog hasta que todos los conjuntos de eventos coincidan. Recrear Next y repetir las pruebas de salud y Sorvo autenticado en 3100.

```powershell
$schema = Join-Path $wt 'scripts/Initialize-SiareProgressSchema.ps1'
& $schema -EnvPath $releaseEnv
& $schema -EnvPath $releaseEnv -Apply -Confirm:$false
Invoke-CheckedCompose $deploy ($up + 'progress-api')
# Comprobar autenticación de Express y acceso a Cassandra, ClickHouse y Redis.
Invoke-CheckedCompose $deploy ($up + 'core-api')
# Confirmar las lecturas de Spring con el dispatcher aún apagado.
Set-Delivery $true
Invoke-CheckedCompose $deploy ($up + 'core-api')
# Reconciliar los eventos y sus confirmaciones antes de exponer el panel.
Invoke-CheckedCompose $deploy ($up + 'frontend')
& (Join-Path $wt 'scripts/Test-Siare.ps1') -InstallationRoot $habitual
```

Si falla un control, detener Spring candidato inmediatamente para cortar el dispatcher. Recuperar las tres referencias anteriores, esperar salud en cada recreación y volver a comprobar 3100 y 8180. Se conservan los datos y cambios aditivos. Los eventos pendientes mantienen su estado para la próxima ventana y las entregas ya confirmadas permanecen en sus motores. Conservar el respaldo como alternativa de recuperación de datos mediante una restauración aislada.

```powershell
Set-Delivery $false
Invoke-CheckedCompose $deploy @('stop','core-api')
foreach ($service in @('progress-api','core-api','frontend')) {
    Invoke-CheckedCompose $revert ($up + $service)
}
& (Join-Path $wt 'scripts/Test-Siare.ps1') -InstallationRoot $habitual
```

## Cambios locales

El commit `e24cfbe16c82825eeaa312465d5b9c2230d58ab6` permite especificar una raíz de instalación y un directorio de respaldo vacío con ACL preconfigurada. El control original creaba el destino bajo un padre con permisos de lectura heredables para otros usuarios autenticados. El ajuste mantiene los valores por defecto de los llamadores existentes. Se usó la nueva ruta en la copia real. El commit `d176b5059d7b8c5e18cd0dbff36d8b8db1aa68d3` contiene el ajuste de ClickHouse. Los ayudantes de ensayo y las evidencias agregadas se guardan bajo `.cache/h7c2`. El respaldo, la configuración privada y los registros de ventana están bajo `.local`, con acceso protegido. Ambas rutas están excluidas de Git.
