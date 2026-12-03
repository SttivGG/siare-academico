# H7-B · Recuperación operacional y preparación Spring–Express

30 de noviembre de 2026, America/Bogota.

**GO** para mantener en servicio la instalación actual y continuar el ensayo de H7-C en aislamiento. **NO-GO para activar H7-C en la instalación habitual.** Siguen pendientes la copia actual con restauración verificada, el ensayo de los esquemas aditivos con motores reales y la autorización de despliegue.

El trabajo parte de `docs/H7_A_AUDITORIA_OPERACIONAL_20261130.md` en el worktree principal. `git fetch origin` confirmó `origin/main` en `7be9bb59f10e3b0149978b9d391825120209d843`. Implementación y pruebas quedaron en `.worktrees/h7-operational`, rama `feature/h7-operational-integration`, commit local `79376dcd75aebf024bf751eb4dfea177689be039`. El commit del informe se identifica con `git log -1 -- docs/H7_B_RECUPERACION_OPERACIONAL_20261130.md`. La rama principal de trabajo siguió en `fix/document-compatibility-isolation` con sus cambios locales. Los hashes de `.env` y de los cuatro archivos locales que H7-A tomó como referencia coincidieron con su línea base.

## Instalación habitual

Docker Client y Server **29.8.0**, contexto **desktop-linux**, Compose **v5.5.1**. El proyecto `siare-academico` registró `running(9)`. Las etiquetas de instancia y proyecto coincidieron con las del archivo habitual. El control oficial confirmó propietarios únicos de los siete volúmenes y configuración Compose válida. Las aplicaciones y los motores conservaron sus contenedores, imágenes, redes y montajes durante H7-B. El arranque observado fue alrededor de las 17:57:51 de Bogotá, previo a esta verificación.

| Servicio | Contenedor | Estado | Referencia activa | ID local de imagen SHA-256 |
| --- | --- | --- | --- | --- |
| frontend | `eae9ae80e3c1` | healthy | `siare-academico-frontend:0.1.0` | `c67d08bd4d4ef8e405f1d886ed3fec4c9fdb62f06be117184a8ff68c7c9ff5b0` |
| core-api | `27138d454210` | healthy | `siare-academico-core-api:0.1.0` | `ecff70dea3a1061462ec103d81fed5f6729a2b8cee1113670afc87f814642e84` |
| content-ai | `8a7f97dc46a9` | healthy | `siare-academico-content-ai:0.1.0` | `212a8df4b6896d98ad607d66db4c7f03d562fa871dffa8f8e9bae93d17f36ba4` |
| progress-api | `c5ee706867eb` | healthy | `siare-academico-progress-api:0.1.0` | `cb222edc168be4ff9e50af43555eebc1e9d95f358b5f61b3d4829138f0fadcc0` |
| mysql | `a874a4f0ab46` | healthy | `mysql:8.4.13` | `a81d043930e51745522bd5c430961cf8286f0a23f0a9a2a6e0108f7ea71b0902` |
| mongo | `c11e8984ca8b` | healthy | `mongo:8.0.34` | `b9924c330a8bbc5800fe9c69f04a84e221eca7b28fd049a0354147d9908fa142` |
| cassandra | `274b64b24986` | healthy | `cassandra:4.1.12` | `4d020740a8496d0ea571efa55f2e9b1ec4d623c70674b34a91c3b449f082143e` |
| redis | `d7b516acd286` | healthy | `redis:7.4.12-alpine` | `7b1753b4c5ad8458906c272a8132b8c15f5557b000379eb115fb239706a384b7` |
| clickhouse | `f93db5993dd` | healthy | `clickhouse/clickhouse-server:26.8.36.3` | `d426d2f612e1e189c90f9a3f8dcd85a03c6851273833817a296bb327e63aa7a7` |

Los cinco motores usan referencias fijadas por digest. Las nueve referencias locales seguían resolviendo al mismo ID al cierre. El frontend tiene la revisión OCI `697621ee8a6a450c551bbf6f13ffda6fc2beab18`, rama `integration/h4-documents-deploy-20261119`, con el override `.local/deployment-h4-20261119/frontend-source.json` además de `compose.datos.yml` y `compose.apps.yml`. Los otros tres backends carecen de revisión OCI verificable. El tag `0.1.0` por sí solo no identifica su fuente.

Redes bridge `siare-academico_data` (`cf7ca3f3a7da`) y `siare-academico_edge` (`ae1143d43c2c`). Los motores, Flask y Express usan `data`, Next usa `edge` y Spring usa ambas. Los listeners de Windows observados corresponden a `127.0.0.1:3100` y `127.0.0.1:8180`, con el mismo propietario y sin publicaciones adicionales de SIARE.

| Volumen con prefijo `siare-academico_` | Destino | Tamaño Docker | Acceso |
| --- | --- | ---: | --- |
| `mysql-data` | `/var/lib/mysql` | 250 MB | escritura |
| `mongo-data` | `/data/db` | 271,2 MB | escritura |
| `mongo-config` | `/data/configdb` | 0 B | escritura |
| `cassandra-data` | `/var/lib/cassandra` | 67,27 MB | escritura |
| `redis-data` | `/data` | 31,83 kB | escritura |
| `clickhouse-data` | `/var/lib/clickhouse` | 1,704 GB | escritura |
| `jwt-keys` | `/run/siare-keys` | 3,109 kB | lectura |

Los bind mounts observados son el archivo MFA externo de Windows en `/run/siare-mfa/totp.key`, el inicializador Mongo, el entrypoint Cassandra y los archivos de límites, usuarios e inicialización de ClickHouse. Todos están montados en lectura. La clave pública y la privada RSA coinciden con las del último respaldo histórico. La clave MFA montada coincide con el archivo externo, tiene 44 bytes y Spring puede leerla. Las comparaciones se hicieron localmente, sin emitir contenido ni huellas de claves.

### Comprobaciones de continuidad

- `Test-Siare.ps1 -InstallationRoot <raíz-habitual>` terminó correctamente. Validó identidad, exclusividad, nueve healthchecks, las cinco conexiones a motores, los tres backends, puertos y Next → Spring. El probe de ClickHouse ejecutó SQL autenticado y confirmó rechazo de una credencial sintética.
- `http://127.0.0.1:8180/health` y `http://127.0.0.1:3100/api/health` devolvieron 200 y `UP`. Chrome abrió `/` y `/login` con 200, mostró `Spring disponible · UP` en el pie y el encabezado de inicio de sesión. La versión Sorvo del candidato se verificó aparte en el Next aislado, con el texto `Servicio de acceso disponible`.
- Express activo devolvió 200 en `/health` y 404 para el GET interno de progreso. Core y Express activos carecen de la variable de token de progreso. La prueba de salud mide infraestructura y conectividad. La activación funcional de progreso sigue pendiente.
- H7-B conservó las referencias funcionales y validó la instalación existente. La autorización de esta etapa excluye recreación, compilación de imágenes para despliegue y activación de código en 3100/8180.

## Persistencia y capacidad

**MySQL 8.4.13.** V1–V5 coinciden con `origin/main` por CRC32 firmado al estilo Flyway, calculado por líneas UTF-8 sin terminadores. Las cinco filas tienen `success=1`; no se observó una versión posterior. El diff de archivos de migración contra la base quedó vacío.

| Versión | Descripción en Flyway | Checksum |
| --- | --- | ---: |
| V1 | users and subjects | 696922857 |
| V2 | identity sessions audit | 867798700 |
| V3 | mfa and recovery | 1084594836 |
| V4 | external identities | 1208215097 |
| V5 | academic activities | 1237613225 |

Los conteos agregados fueron 978 cuentas, 764 materias, 1.036 actividades y 172 intentos. El outbox registró **172 PENDING**, cero entregados, cero leases activos y cero intentos de despacho. El cierre releyó esos conteos sin modificar filas.

- **Cassandra 4.1.12.** Solo existen los keyspaces `system`, `system_auth`, `system_distributed`, `system_schema` y `system_traces`, con 44 tablas de sistema. Falta `siare_progress`.
- **ClickHouse.** La base activa contiene `academic_events` con cero filas. Columnas verificadas: `event_id UUID`, `occurred_at DateTime64(3,'UTC')`, `student_id UUID`, `subject_id UUID`, `activity_id Nullable(UUID)`, `event_type LowCardinality(String)`, `score Nullable(Float64)`, `duration_ms UInt64`, `source LowCardinality(String)` y `schema_version UInt16`. Faltan `recorded_at` e `ingested_at`.
- **Redis.** Ping autenticado `PONG`, AOF habilitado y `INFO keyspace` sin bases con claves en la muestra.
- **MongoDB y GridFS.** Ping autenticado, 347 metadatos de documentos, 612 fragmentos, 347 archivos GridFS y 374 chunks. El agregado leyó 12.569.417 bytes binarios de los chunks, sin mostrar documentos ni identificadores.

El motor informa **6.216.531.968 bytes de RAM** (5,79 GiB) y usa `/var/lib/docker`. En Windows, `%LOCALAPPDATA%/Docker/wsl/disk/docker_data.vhdx` mide 78.506.885.120 bytes y `wsl/main/ext4.vhdx` mide 100.663.296 bytes. C: tenía 3.144.945.664 bytes libres (2,93 GiB) y D: 56.436.207.616 bytes (52,56 GiB). En la VM había 962.711.171.072 bytes lógicos libres, sujetos al crecimiento del VHDX en C:. Docker reportó 23,27 GB en imágenes, 2,092 GB en contenedores, 4,627 GB en volúmenes locales y 36,5 GB en caché de compilación. H7-B no hizo limpieza.

Los siete volúmenes habituales suman aproximadamente **2,293 GB** según Docker. Reservar **3 GiB en D:** para el archivo nuevo y **5 GiB libres en C:** para otra copia de volúmenes en el VHDX, journals, arranque y margen. Es una reserva de planificación basada en la muestra, que debe volver a medirse antes del ensayo. C: tiene margen insuficiente para esa reserva. La copia más reciente es `.local/backups/20261118-202348-a347026c`, del 18 de noviembre a las 20:26:22 de Bogotá. Se revalidaron los siete archivos, 456.766.443 bytes en total, y el SHA-256 de `siare.env` contra el manifiesto. La clave MFA requiere copia protegida adicional. H7-B deja pendiente el respaldo actual y su restauración. El control frío oficial detiene los servicios y requiere una ventana aprobada.

## Implementación aislada

- `HttpAttemptEventPublisher` implementa el puerto existente. `ProgressHttpClient` llama a `http://progress-api:3001/internal/v1/attempts` con Bearer interno, UUID canónico por solicitud, `Idempotency-Key=eventId` y JSON. Usa por defecto 1,5 s de conexión y 5 s para la respuesta completa, con máximos de 3 y 8 s, cuerpo acotado y redirecciones deshabilitadas.
- El encargo y H7-A mencionan 13 campos. El record `AttemptEvent` y `parseAttemptEvent` coinciden en **12 campos efectivos**: `schemaVersion`, `eventId`, `attemptId`, `studentId`, `subjectId`, `activityId`, `activityType`, `eventType`, `score`, `durationMs`, `occurredAt` y `source`. Se mantuvo esa forma exacta, con el Instant UTC de origen, hasta nanosegundos, y sin `topicId`.
- El acuse exige HTTP 200 o 201, JSON, versión 1, tipo y forma de los siete campos, `requestId`, `eventId` y `attemptId` coincidentes, `RECORDED`, fecha canónica UTC y `analyticsStatus=PENDING`. Los fallos llegan al dispatcher original para reintentar bajo el mismo lease y evento. Se reutilizan `AttemptDeliveryMaintenance`, `AttemptOutboxDispatcher` y `JdbcAttemptOutbox`. La observabilidad registra operación, UUID por solicitud, resultado y código HTTP sin cuerpo, credenciales ni identificadores académicos.
- El bean de despacho se habilita mediante `PROGRESS_DELIVERY_ENABLED=true`, apagado por defecto, con un token configurado. El inicializador general genera una credencial de progreso independiente en instancias nuevas. `Initialize-SiareProgress.ps1` agrega exclusivamente sus cuatro variables ausentes a un archivo existente. `REDIS_PASSWORD` se toma de la instancia y llega a Express por Compose, con DNS `redis` y TTL inicial de 60 s.
- Spring expone `GET /api/v1/subjects/{subjectId}/progress` y `GET /api/v1/subjects/{subjectId}/indicators`. El estudiante se deriva del JWT, la sesión y los controles de rol existentes se aplican en Spring, y `SubjectUseCase` comprueba propiedad antes de acceder a los motores. El BFF admite solo ambos GET y sus filtros, usando su sesión habitual y Spring como upstream. La presentación Sorvo se conservó.
- `NO_DATA` refleja ausencia en el ámbito consultado, `AVAILABLE` entrega datos válidos, `PENDING_INGESTION` representa intentos durables aún pendientes de proyección o analítica, y 503 expresa indisponibilidad. Indicadores compara el conteo de MySQL con el agregado deduplicado de ClickHouse en el mismo intervalo UTC semiabierto. Si hay retraso, el DTO devuelve indicadores nulos y preserva el estado. Una página de progreso no vacía puede reflejar la proyección parcial vigente.

### Archivos del commit de implementación

| Área | Archivos |
| --- | --- |
| Operación | `.env.example`, `compose.apps.yml`, `scripts/Initialize-Siare.ps1`, `scripts/Initialize-SiareProgress.ps1`, `scripts/Initialize-SiareProgressSchema.ps1`, `scripts/Test-Siare.ps1` |
| Spring aplicación y dominio | `ReadProgressUseCase.java`, `AcademicAttemptCounts.java`, `ProgressReader.java`, `ReadProgressService.java`, `Progress.java`, `ProgressUnavailable.java` |
| Spring infraestructura | `ProgressConfiguration.java`, `ProgressController.java`, `JdbcAcademicAttemptCounts.java`, `HttpAttemptEventPublisher.java`, `AttemptAcknowledgement.java`, `ProgressHttpClient.java`, `HttpProgressReader.java`, `application.properties` |
| Express | `services/progress-api/src/server.ts`, `services/progress-api/README.md`, `services/progress-api/test/h7-spring-fixture.mjs` |
| BFF y contrato | `frontend/src/app/api/bff/[...path]/route.ts`, `frontend/src/lib/progress-policy.ts`, `docs/openapi.json` |
| Regresiones | `ActivityApiTests.java`, `ProgressTransportTests.java`, `ProgressExpressIntegrationTests.java`, `frontend/tests/e2e/progress.spec.ts`, `frontend/tests/release-fixture.mjs` |

## Resultados de pruebas

| Prueba | Resultado |
| --- | --- |
| Maven, Java 21, perfiles de prueba y H2 con `-Dsiare.test.progress-express=true` | 185 aprobadas, 2 omitidas preexistentes (`DocumentBrowserIntegrationTests`, `OriginalPdfValidationTests`), cero fallos. |
| Transporte Java, HTTP local y outbox | 17 casos. 201 y 200, acuses de otro evento/intento/solicitud, versión o fecha incorrecta, cuerpo inválido, duplicado o con campos extra, timeout con cuerpo incompleto, fallo de transporte, 401, 409 y 503. UTC exacto, cabeceras, payload preservado y programación del mismo evento con el lease original. |
| Java con Express real en loopback | 1 caso de integración de rutas con repositorios en memoria. Incluye 201, 200 idempotente, 401 con token ausente e incorrecto, 409, una sola proyección y lectura de ambos GET. |
| Spring MockMvc y H2 | JWT y sesión reales de prueba, acceso propio, 401, 403, 404, alcance derivado de la cuenta y respuestas de progreso vacío, pendiente, disponible y 503. |
| Express | 10 pruebas aprobadas y compilación TypeScript correcta. |
| Next | 50 pruebas de regresión aprobadas, compilación de producción y `typecheck` correctos. |
| Playwright, Chrome en puerto 3137 | 9 aprobadas y 1 omisión esperada. BFF de progreso, publicación/evaluación H4 y Sorvo en escritorio y móvil. El ensayo visual combinado cubrió ambos tamaños en el caso de escritorio. |
| Controles de configuración | Compose candidato `config --quiet`; OpenAPI parseable; inicializador en fixture agrega únicamente variables nuevas, genera token propio, rechaza reutilizar otro secreto y es idempotente. Plan DDL con y sin `-Apply -WhatIf`. El ejecutor Cassandra propagó código 2 al fallar un SELECT de prueba. |
| Verificación de instalación | `Test-Siare.ps1`, 3100, 8180, Chrome y nueve IDs saludables sin reemplazo. Ningún fixture escribió en las bases habituales. |

La verificación funcional con Cassandra, ClickHouse y Redis **en conjunto con el adaptador nuevo** queda para el proyecto de ensayo con los esquemas aplicados. Las pruebas actuales demuestran transporte, contratos, control de acceso y comportamiento de los adaptadores ante fallos.

## Secuencia de activación H7-C, pendiente de autorización

1. Asegurar el espacio de C: y D:, fijar una ventana de copia fría y registrar IDs, conteos, claves y checksums de la instalación. Ejecutar `Backup-Siare.ps1`, obtener copia protegida de MFA y verificar el manifiesto. Reactivar con `docker start` los IDs originales después de cotejar identidad, montajes y referencias. Esperar que los cinco motores estén healthy antes de arrancar aplicaciones y repetir el control oficial y el navegador. La copia histórica es solo referencia de integridad.
2. Restaurar la copia nueva con `Restore-SiareBackup.ps1 -BackupPath <copia-nueva> -RecoveryProject <nombre-nuevo>`. Confirmar comparación de archivos y volúmenes elegibles. Levantar los motores de recuperación con las referencias y configuración oficiales, red propia y sin compartir puertos con la instalación habitual. Comparar conteos, V1–V5, outbox, GridFS y claves. Los datos de la instalación habitual permanecen en sus volúmenes originales.
3. Ejecutar `Initialize-SiareProgressSchema.ps1 -EnvPath <env-privado-del-ensayo>` para cotejar los destinos y huellas. Con `-Apply` autorizado para el ensayo, aplicar CQL **001 → 005** en ese orden. Verificar `event_claims`, `attempts`, `progress_by_scope`, `cache_generations`, `analytics_confirmed_at` y `progress_confirmed_at`. Aplicar el ALTER aditivo `clickhouse/001-attempt-ingestion.sql` y verificar nulabilidad y valor por defecto de `recorded_at` e `ingested_at`. Confirmar Flyway V1–V5 intactas. Repetir el ensayo de aplicación para comprobar idempotencia.
4. Preparar variables con `Initialize-SiareProgress.ps1` en esa copia. Arrancar Express primero con la credencial y Redis de ensayo. Validar ambas lecturas autenticadas y la contingencia de Redis. Activar Spring solo en el ensayo y reconciliar los estados MySQL/outbox → Cassandra → ClickHouse, reenvío del mismo evento y ausencia de doble conteo. Comprobar lecturas públicas propias y denegación de otra materia. Registrar IDs, imágenes, métricas agregadas y la conducta con fallos transitorios.
5. Solo tras un GO operacional y autorización expresa, repetir la preparación de esquema en la instalación habitual y conservar imágenes activas con referencias locales de reversión identificadas por ID. Construir y recrear selectivamente Express, Spring y el frontend que publica los GET del BFF, con la configuración Compose oficial, `--no-deps` y espera healthy. Verificar Express autenticado antes de habilitar el dispatcher, seguir el vaciado de la cola y repetir el control de salud y navegador en 3100. La reversión usa las imágenes anteriores y mantiene los esquemas aditivos y los volúmenes. Si se requiere recuperación de datos, validar una restauración aislada antes de cualquier cambio de acceso.

El candidato no incorpora los PR #8, #9 ni #19. Para #19 sigue vigente la condición de preservar V4 histórica y resolver su conflicto con la trayectoria de H5. H7-C no requiere cambios a Flyway para este adaptador.
