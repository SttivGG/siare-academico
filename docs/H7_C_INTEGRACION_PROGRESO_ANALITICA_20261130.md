# H7-C · Integración operacional de progreso y analítica

**Fecha** 30 de noviembre de 2026, Bogotá

**Dictamen** **NO-GO para activar H7-C.** Sorvo integra los endpoints públicos y cuenta con evidencia de navegador sobre un proveedor sintético. La capacidad de C: impidió levantar una restauración y verificar la cadena completa con motores reales. La instalación habitual sigue con sus nueve contenedores e imágenes anteriores.

## Base y alcance

- Rama `feature/h7-operational-integration`, worktree `.worktrees/h7-operational`.
- Base `origin/main` en `7be9bb59f10e3b0149978b9d391825120209d843`. H7-B permanece en `79376dc` y su informe en `e697068`.
- Se contrastaron `docs/H7_A_AUDITORIA_OPERACIONAL_20261130.md` del worktree principal y [H7_B_RECUPERACION_OPERACIONAL_20261130.md](H7_B_RECUPERACION_OPERACIONAL_20261130.md). H7-C reutiliza el transporte, el dispatcher, el contrato de 12 campos y la allowlist implementados en H7-B.
- Las migraciones V1–V5 son idénticas a las de `origin/main`. Se preservaron las ramas históricas, el worktree principal, la configuración y los volúmenes habituales. Los PR #8, #9 y #19 quedan fuera del candidato.

## Capacidad y reserva

| Medición del 30 de noviembre | Resultado |
| --- | --- |
| C: disponible | 2,89–3,93 GiB en las muestras, con 4.223.799.296 bytes al cierre |
| D: disponible | 84,55 GiB al cierre (90.784.784.384 bytes), por encima de 3 GiB en todas las muestras |
| Memoria Windows | 15,93 GiB visibles, 3,43 GiB libres en la muestra |
| Memoria Docker | 5,79 GiB totales y 2,54 GiB `MemAvailable`. Los nueve servicios habituales usaban aproximadamente 3,15 GiB en conjunto |
| VHDX Docker en C: | `wsl/disk/docker_data.vhdx`, 78.573.993.984 bytes (73,18 GiB), archivo no disperso. `wsl/main/ext4.vhdx`, 100.663.296 bytes |
| Espacio lógico de la VM | 896,4 GiB disponibles según `df`, sujetos al espacio del VHDX en C: |
| Imágenes | 67 IDs en `docker system df`, 13 activos y 23,27 GB en conjunto. Los 14,26 GB potencialmente recuperables incluyen referencias a revisar |
| Contenedores y volúmenes | 20 contenedores, 9 activos y 11 detenidos. Capas escribibles de contenedores detenidos recuperables según Docker: 700,4 kB. 40 volúmenes, 4,832 GB en conjunto |
| Caché Docker | 479 entradas, 36,5 GB. `buildx du` clasificó 20,97 GB privados y 15,53 GB compartidos |
| Temporales de Windows | 5,69 GiB inventariados bajo `Temp`. Incluyen `wsl-crashes` (1,29 GiB), `DockerDesktopUpdates` (0,42 GiB) y el instalador de VS Code (0,27 GiB). La caché npm en `%LOCALAPPDATA%` ocupa 1,75 GiB adicionales |

Los siete volúmenes habituales ocupan unos **2,48 GB decimales (2,31 GiB)** según Docker. Para un respaldo nuevo se reservan **3 GiB en D:**, por encima del tamaño actual de los volúmenes más manifiesto y clave externa. El último respaldo histórico comprimido ocupó 0,43 GiB. Para restaurar en el VHDX se estiman 2,31 GiB de volúmenes, 1 GiB para escritura, arranques y journals y 1,69 GiB de margen, para un umbral inicial de **5 GiB en C:**. La construcción Docker de Next, Express y Spring puede requerir **4–6 GiB adicionales en C:** entre capas intermedias, caché y capas finales. Es una estimación y debe revalidarse por servicio, conservando las imágenes activas y comprobando el espacio tras cada compilación. Objetivo antes de construir y restaurar **10–15 GiB en C:**. Las compilaciones locales de Maven, Express y Next reutilizaron dependencias en D:.

Opciones a revisar con autorización específica:

- Liberar primero espacio directamente en C: mediante cachés y temporales verificados como prescindibles. Los informes de WSL, instaladores antiguos y caché npm suman hasta 3,73 GiB brutos. Revisar vigencia y uso antes de cualquier limpieza. Mover archivos personales seleccionados a D: puede aportar el resto sin tocar Docker.
- Si hace falta capacidad adicional, identificar entradas privadas de BuildKit prescindibles y excluir las imágenes de reversión y las referencias históricas. El espacio lógico liberado dentro de Docker puede quedar asignado al VHDX de Windows. Medir C: después de cualquier acción autorizada.
- Si el VHDX sigue limitando el ensayo, considerar una ventana aparte para una reubicación o compactación aprobada de Docker Desktop, con respaldo verificado y plan de recuperación. En H7-C se preservaron archivos, contenedores históricos, cachés, imágenes, volúmenes y worktrees.

La memoria disponible de Docker era inferior al consumo observado del conjunto habitual. La ejecución simultánea del ensayo completo queda sin acreditar. El procedimiento secuencial de abajo conserva los contenedores habituales y reserva una ventana distinta para cualquier segunda detención.

## Respaldo, restauración y línea base

`Backup-Siare.ps1` valida identidad y propiedad, detiene los contenedores del proyecto con un plazo de 90 s, exige volúmenes sin consumidores activos y archiva cada volumen con un helper sin red y montajes de origen en lectura. Escribe `siare.env` y `manifest.json` en `.local/backups/` de la raíz de la instalación en D:. El control deja la instalación detenida al terminar y ante un error después de `docker stop`. La clave MFA externa queda fuera de sus siete archivos y requiere una copia protegida separada.

**Respaldo actualizado y restauración pendientes por capacidad.** Se comprobó el respaldo histórico del 18 de noviembre a las 20:26:22 de Bogotá. Los siete archivos suman 456.766.443 bytes y coinciden en tamaño y SHA-256 con el manifiesto. El archivo privado de configuración también coincide con su entrada SHA-256. Esta verificación corresponde al respaldo histórico; la continuidad de datos posterior requiere una copia nueva. No se creó un `RecoveryProject` ni se montaron volúmenes habituales en otro proyecto.

| Motor / dato | Instalación habitual durante H7-C | Línea base y cierre del ensayo |
| --- | --- | --- |
| MySQL | 978 cuentas, 764 materias, 1.036 actividades, 172 intentos | Pendientes de medir tras restauración y al cierre |
| Outbox | 172 `PENDING`, 0 `DELIVERED`, 0 leases activos y 0 intentos de despacho | Pendiente. Usar el conteo efectivo de la copia fría |
| MongoDB / GridFS | 347 metadatos, 612 fragmentos, 347 archivos, 374 chunks y 12.569.417 bytes binarios | Pendientes de cotejo contra la copia |
| Cassandra | Cinco keyspaces de sistema, sin `siare_progress` | Esquema de progreso y conteos pendientes |
| ClickHouse | 0 filas físicas y 0 `event_id` distintos en `academic_events` | Esquema, filas físicas y eventos únicos pendientes |
| Redis | `INFO keyspace` sin bases con claves en la muestra | Persistencia, aciertos e invalidación pendientes |

Flyway devolvió `success=1` para cada versión. Checksums de V1 a V5, respectivamente, `696922857`, `867798700`, `1084594836`, `1208215097` y `1237613225`. Coinciden con H7-B y no apareció otra versión. Los conteos anteriores proceden de consultas agregadas de solo lectura. Los identificadores académicos, claves, credenciales y huellas de claves se mantienen fuera del informe.

## Preparación de esquemas y transporte

El DDL revisado en fuente queda pendiente de aplicar. La inspección de `Initialize-SiareProgressSchema.ps1` requiere Cassandra y ClickHouse activos y saludables en el proyecto de ensayo, con etiquetas, volúmenes exclusivos y un consumidor por destino.

| Orden | Archivo | Comprobación tras aplicarlo |
| --- | --- | --- |
| 001 | `cassandra/001-attempts.cql` | `siare_progress` con `NetworkTopologyStrategy`, `datacenter1:1` y escrituras durables. `event_claims.event_id` y `attempts.attempt_id` de tipo `uuid` como claves de partición. `attempts.recorded_at` de tipo `timestamp` |
| 002 | `cassandra/002-progress.cql` | `progress_by_scope` particiona por `(student_id uuid, subject_id uuid, bucket int)` y agrupa por `row_kind int`, `activity_id text`, `attempt_id text`. Contador `bigint` y calificaciones `double` |
| 003 | `cassandra/003-analytics-delivery.cql` | Columna `analytics_confirmed_at timestamp` |
| 004 | `cassandra/004-cache-generations.cql` | `cache_generations` particiona por `(student_id uuid, subject_id uuid)` y agrupa por `cache_kind text`, con `generation uuid` |
| 005 | `cassandra/005-progress-confirmation.cql` | Columna `progress_confirmed_at timestamp` |
| ClickHouse | `clickhouse/001-attempt-ingestion.sql` | `recorded_at` e `ingested_at` como `Nullable(DateTime64(3, 'UTC'))`. El valor por defecto de `ingested_at` usa `NULL` si no hay `recorded_at` y `now64(3, 'UTC')` en caso contrario. Cotejar conteo y eventos previos |

Ejecutar la inspección sobre el `.env` del ensayo, aplicar con `-Apply`, registrar metadatos y conteos, aplicar una segunda vez en el mismo orden y comparar. `IF NOT EXISTS` está presente en las sentencias. La idempotencia efectiva en Cassandra 4.1.12 y ClickHouse 26.8.36.3 queda pendiente junto con la persistencia tras reinicio.

Con el esquema comprobado, ejecutar `Initialize-SiareProgress.ps1` sobre el entorno privado del ensayo. Configurar el token independiente, `PROGRESS_REDIS_URL=redis://redis:6379`, TTL inicial de 60 s y la credencial Redis de ese proyecto. Arrancar Express con entrega Spring apagada y comprobar autenticación, 401 sin token válido y lecturas internas propias sobre las bases restauradas. Habilitar `PROGRESS_DELIVERY_ENABLED=true` en Spring únicamente después de ese control. El acuse durable de Cassandra permite al dispatcher pasar a `DELIVERED`. ClickHouse e invalidación de indicadores tienen su propia confirmación posterior.

## Reconciliación y contingencias pendientes

- Registrar el conjunto de `event_id` de la copia, localmente, mediante la relación uno a uno entre intento y outbox. Al vaciar el backlog, comparar diferencias de conjuntos con `event_claims`, `attempts` y los eventos elegibles de ClickHouse. Publicar conteos agregados de diferencias y comprobar que son cero. Revisar marcadores de confirmación y que el contador de cada actividad concuerde con sus intentos.
- Separar `count()` de `uniqExact(event_id)` de ClickHouse. Un acuse ambiguo puede causar más de una fila física. La comparación lógica filtra `ATTEMPT_EVALUATED`, origen `core-api`, versión 1, alcance y el intervalo UTC `[from,to)`, con `recorded_at` e `ingested_at` no nulos. Comparar también calificaciones y duraciones agregadas con los intentos del mismo ámbito.
- Medir backlog máximo y final, el tiempo de espera de outbox (`delivered_at` menos `occurred_at`) y el tránsito Cassandra → ClickHouse (primera `ingested_at` menos `recorded_at` por evento). Registrar muestra, rango y percentiles observados. Esta fase no produjo mediciones de entrega o ingesta reales.
- Reenviar en paralelo un evento sintético con los mismos 12 campos y el mismo `eventId`. Verificar un solo efecto en Cassandra, un solo evento lógico en ClickHouse, el mismo intento y rechazo de un payload incompatible. Tomar los estados MySQL del dispatcher, sin actualizaciones SQL de estado.
- Interrumpir un servicio del ensayo por vez. Con Express detenido, comprobar acumulación de `PENDING` en MySQL y recuperación al arrancarlo. Con ClickHouse detenido, observar acuses Cassandra y confirmaciones analíticas pendientes. Después recuperar ClickHouse, drenar y comprobar los eventos únicos. Con Redis detenido, verificar lecturas desde las fuentes, avance de generaciones y ausencia de datos obsoletos al reconectar. Reiniciar los motores del ensayo ordenadamente y contrastar conteos, marcadores, generaciones, filtros y accesos.

## Evidencia del dashboard y pruebas

`/inicio` muestra **Progreso académico** en Sorvo, con selector de materias activas o archivadas. Presenta intentos, mejor y última calificación por actividad, y paginación por cursor. Los indicadores usan los 30 días UTC por defecto y permiten hasta 31 fechas inclusivas. El extremo superior se envía como la medianoche siguiente excluida. La fecha filtra indicadores; el progreso conserva el historial de la materia. El panel muestra el promedio cuando se recibe y la duración registrada, con estados visibles para `AVAILABLE`, `NO_DATA`, `PENDING_INGESTION` y HTTP 503. Un 503 retira las cifras de la consulta afectada y ofrece reintento.

| Comprobación | Resultado y alcance |
| --- | --- |
| Maven `verify`, JDK 21, con `-Dsiare.test.progress-express=true` | 185 aprobadas y 2 omitidas preexistentes. H2 y Express de prueba con repositorios en memoria |
| Express `npm test` | Compilación TypeScript y 10 pruebas aprobadas. Contrato, autenticación, error reintentable y comportamiento de caché con dobles de prueba |
| Next `npm run build`, `npm run typecheck`, `npm test` | Compilación y tipos correctos, 50 pruebas aprobadas |
| BFF y Playwright, Chrome en `127.0.0.1:3137` | 13 aprobadas y 1 omisión esperada. Next compilado con proveedor sintético en memoria. Rutas GET autorizadas, filtros, aislamiento por cuenta y materia, 503, deduplicación de envíos concurrentes al fixture y métricas del dashboard. Regresiones de documentos, Quiz, Crucigramas, Sorvo y Apariencia |
| Evidencia visual | Capturas sintéticas de 1440×1000 y 375×812, sin desbordamiento horizontal. `sorvo-progreso.png` en ambos resultados `progress-dashboard-*` bajo `.cache/h6-release/results` del worktree |
| Seguridad y configuración | Diff de migraciones vacío, `git diff --cached --check` correcto y Gitleaks sin hallazgos en el diff de implementación. Compose candidato base pasó `config --quiet` con valores sintéticos. El override de recuperación renderizó dos redes internas, siete volúmenes del proyecto y cero puertos publicados, con entrega, SMTP y OIDC inactivos. El BFF conserva `no-store`, sesión y filtros permitidos, y Spring conserva la autorización por propiedad |
| Playwright y persistencia con motores reales | Pendientes. El caso de dashboard admite el ensayo explícito en `127.0.0.1:3138`. Las interrupciones reales y el reenvío concurrente al Express real siguen pendientes |

## Instalación habitual y continuidad

Proyecto `siare-academico`, archivos `compose.datos.yml`, `compose.apps.yml` y `.local/deployment-h4-20261119/frontend-source.json`. Los prefijos de IDs de contenedor y de imagen se tomaron de Docker. Se registraron los mismos nueve IDs al inicio y al cierre del inventario.

| Servicio | Contenedor | Imagen activa (prefijo `sha256`) | Salud |
| --- | --- | --- | --- |
| frontend | `eae9ae80e3c1` | `c67d08bd4d4e` | healthy |
| core-api | `27138d454210` | `ecff70dea3a1` | healthy |
| content-ai | `8a7f97dc46a9` | `212a8df4b689` | healthy |
| progress-api | `c5ee706867eb` | `cb222edc168b` | healthy |
| mysql | `a874a4f0ab46` | `a81d043930e5` | healthy |
| mongo | `c11e8984ca8b` | `b9924c330a8b` | healthy |
| cassandra | `274b64b24986` | `4d020740a849` | healthy |
| redis | `d7b516acd286` | `7b1753b4c5ad` | healthy |
| clickhouse | `f93db5993ddb` | `d426d2f612e1` | healthy |

Los volúmenes `siare-academico_{mysql-data,mongo-data,mongo-config,cassandra-data,redis-data,clickhouse-data,jwt-keys}` conservan sus propietarios. `Test-Siare.ps1 -InstallationRoot <raíz habitual>` pasó salud, conexiones a los cinco motores y la cadena Next → Spring. `/api/health` en 3100 y `/health` en 8180 devolvieron HTTP 200 y `UP`. Chrome abrió `/` y `/login` con 200 en 3100 sin iniciar sesión. Esta comprobación de continuidad corresponde a las imágenes habituales.

## Ensayo secuencial, activación y reversión

1. Liberar capacidad, repetir las mediciones y acordar el impacto de la ventana de respaldo. Guardar los IDs, las referencias de imagen, los conteos y los checksums. Ejecutar el respaldo frío oficial desde la instalación habitual y verificar los siete archivos y su manifiesto, incluidos los archivos RSA contenidos en `jwt-keys`. Proteger el directorio de D: y el duplicado de MFA con ACL restringida. Si falla la copia, verificar la instalación y recuperar primero sus contenedores originales. Arrancar sus cinco motores por ID, esperar salud y luego arrancar Flask, Express, Spring y Next en ese orden. Volver a ejecutar `Test-Siare.ps1` y verificar 3100/8180.
2. Construir las imágenes del candidato por servicio antes de cualquier segunda detención. Restaurar con `Restore-SiareBackup.ps1 -BackupPath <copia-nueva> -RecoveryProject siare-h7c-recovery` desde la raíz habitual. El control valida SHA-256, rechaza destinos existentes, restaura y compara el contenido de los archivos y deja servidores apagados. El nombre Compose y los volúmenes cambian. La etiqueta `io.siare.instance` se conserva como referencia al origen.
3. Configurar Compose oficial con el `.env` privado del ensayo y un override. Usar `data` y `edge` internas y exclusivas del ensayo, retirar las publicaciones de Next y Spring con `ports: !reset []` y fijar `APP_ORIGIN=http://127.0.0.1:3138`. El acceso de Chrome puede usar un relay TCP local restringido a `127.0.0.1:3138` que abra un `docker exec -i` por conexión hacia el socket `127.0.0.1:3000` del contenedor Next del ensayo. Validar identidad y destino antes de abrirlo. Comprobar Spring dentro del contenedor. Así los servicios permanecen en las redes internas aunque la versión de Docker omita publicaciones en ellas. La llegada de Chrome por el relay queda pendiente de ensayo. Configurar una copia protegida de MFA, credenciales de servicio propias y Redis exclusivo. Mantener OIDC desactivado y SMTP vacío. Verificar el modelo renderizado sin imprimir el entorno, confirmar montajes, enlaces y ausencia de salida antes de probar aplicaciones. Comprobar que cada volumen del ensayo tiene nombre y consumidor propios y que los volúmenes habituales se mantienen exclusivos. [Redes internas en Compose](https://docs.docker.com/compose/how-tos/networking/#internal-networks) · [Comportamiento observado de publicaciones en Moby](https://github.com/moby/moby/discussions/53256)
4. Si Docker sigue sin memoria para dos instalaciones, acordar una segunda ventana con duración y criterio de aborto. Preparar copias, imágenes y todo el Compose antes de esa ventana. Detener ordenadamente aplicaciones y motores habituales conservando IDs. Iniciar los motores del ensayo, cotejar datos, ejecutar preparación, transporte, reconciliación y las pruebas. Al acabar o alcanzar el límite de la ventana, detener solo los servicios del ensayo, conservar sus volúmenes e iniciar los contenedores habituales por ID, motores primero. Verificar 3100/8180, navegador y control oficial.
5. El GO requiere respaldo y restauración comprobados, esquemas reales aplicados dos veces, backlog drenado, reconciliación por evento sin diferencias, persistencia tras reinicio, recuperación de las tres interrupciones, pruebas autenticadas en navegador sobre motores reales y continuidad de los nueve servicios habituales. Solo tras el GO y autorización expresa, fijar tags locales por ID de Express, Spring y Next activos, preparar el esquema habitual, verificar Express antes del dispatcher y recrear esos tres servicios selectivamente con `--no-deps` y espera healthy. Ante un fallo, apagar el dispatcher y restaurar referencias de imagen previas con el mismo Compose, redes y volúmenes. Los cambios aditivos se conservan y cualquier recuperación de datos se valida primero en aislamiento.

## Cambios y commits locales

| Archivo | Cambio |
| --- | --- |
| `frontend/src/app/(student)/inicio/page.tsx` | Inserción del panel en Sorvo |
| `frontend/src/components/progress-dashboard.tsx` y `.module.css` | Filtros, estados, formato de métricas, lectura del BFF y paginación |
| `frontend/tests/e2e/progress.spec.ts` | Dashboard, intervalos, aislamiento y envíos concurrentes con cuenta sintética |
| `frontend/tests/release-fixture.mjs` | Proveedor de progreso e indicadores en memoria para el navegador de prueba |
| `docs/H7_C_INTEGRACION_PROGRESO_ANALITICA_20261130.md` | Informe y dictamen operacional |

Implementación H7-C `0ee8b9293c30bb7787ac1869168e0c90243147df`. El informe se registra en el commit siguiente de la misma rama. Todo queda local.
