# SIARE Académico

### Instalación rápida en Windows

Necesitas Git, Windows PowerShell 5.1 o PowerShell 7 y [Docker Desktop](https://docs.docker.com/desktop/setup/install/windows-install/) iniciado con contenedores Linux, backend WSL2 y Compose 2.33.1 o posterior. Usa un equipo de 16 GB de RAM, reserva aproximadamente 8 GiB para Docker/WSL2 y deja al menos 15 GiB libres en los discos del repositorio y de Docker. La primera compilación necesita conexión a Docker Hub y a los repositorios de dependencias.

```powershell
git clone https://github.com/SttivGG/siare-academico.git
cd siare-academico
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Install-Siare.ps1
```

El instalador prepara los nueve servicios, Flyway V1–V8, progreso, analítica y el baseline de aprendizaje adaptativo. Abre <http://127.0.0.1:3100> tras verificar el arranque. El registro con correo y contraseña queda disponible. Usa `-SkipProviders` para omitir las preguntas de Google, GitLab y Gemini y `-NoBrowser` para evitar la apertura automática.

El log está en `.local/installer/install.log`. Si una etapa falla, corrige la causa indicada y repite el mismo comando. Guarda un respaldo de `.env`, la carpeta privada `.local/installer`, la clave MFA externa y los volúmenes de la instalación.

Para probar la candidata antes de fusionarla, ejecuta `git switch --track origin/feature/automated-installer` justo después de clonar. Consulta la [validación pendiente](docs/OPERACION_SIARE.md#validación-de-la-candidata-v101).

#### Iniciar, detener y actualizar

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Siare.ps1 -SkipBuild
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Stop-Siare.ps1
```

Desde el mismo repositorio, ejecuta `git pull --ff-only` y vuelve a correr `Install-Siare.ps1 -Update` con PowerShell. El instalador conserva las imágenes de reversión y aprovecha los builds registrados. Si tu instalación usa `.local/active-deployment.json` con imágenes fijadas, sigue el [procedimiento de actualización selectiva](docs/OPERACION_SIARE.md#despliegue-y-recuperación).

#### Google, GitLab y Gemini

Puedes configurarlos durante la instalación o ejecutar después este comando, sustituyendo `Google` por `GitLab` o `Gemini`. También puedes ejecutar el configurador sin `-Provider` para revisar los tres.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Configure-SiareProviders.ps1 -Provider Google
```

| Proveedor | Configuración | Callback local |
| --- | --- | --- |
| Google | Crea un cliente OAuth de tipo **Aplicación web**, configura el consentimiento y añade usuarios de prueba cuando corresponda. [Google Auth Platform](https://console.cloud.google.com/auth/clients) · [Guía oficial](https://developers.google.com/workspace/guides/create-credentials) | `http://127.0.0.1:3100/api/oidc/callback/google` |
| GitLab.com | Crea una aplicación **confidencial** con los ámbitos `openid`, `email` y `profile`. [Aplicaciones de GitLab.com](https://gitlab.com/-/user_settings/applications) · [Guía oficial](https://docs.gitlab.com/integration/oauth_provider/) | `http://127.0.0.1:3100/api/oidc/callback/gitlab` |
| Gemini | Crea una API Key propia. El asistente configura `gemini-3.5-flash-lite`, comprueba el acceso y realiza una generación JSON mínima desde Flask. La consulta puede usar cuota. [Google AI Studio](https://aistudio.google.com/apikey) | |

Copia el callback tal como aparece, sin barra final, y abre SIARE con `127.0.0.1`. Para un despliegue público usa un dominio HTTPS, ajusta `APP_ORIGIN` y activa `SESSION_COOKIE_SECURE=true`. Registra en el proveedor los callbacks HTTPS exactos de ese dominio y configura la instancia según [H2-B2](docs/H2B2_OIDC.md).

El configurador guarda los secretos con acceso restringido bajo `.local/installer`, ignorado por Git. Los cambios en Google y GitLab requieren aplicar variables a Spring. Gemini prepara Flask primero y habilita Spring tras la prueba de generación. Si necesitas reemplazar una clave de Gemini pendiente, vuelve a ejecutar el instalador con `-RetryGemini` o el configurador con `-Provider Gemini -RetryGemini`.

#### Errores frecuentes

| Síntoma | Acción |
| --- | --- |
| Docker Engine no responde | Abre Docker Desktop, espera a que el motor arranque y revisa `docker context show` y `wsl --list --verbose`. |
| Puerto 3100 o 8180 ocupado | Identifica el responsable con `Get-NetTCPConnection -State Listen -LocalPort 3100,8180`. Libera el puerto desde la aplicación propietaria. |
| Falta memoria o disco | Cierra aplicaciones antes del build. Revisa el espacio del disco de Docker y del repositorio y los recursos asignados a WSL2. |
| Fallan las descargas | Revisa DNS, proxy y certificados de Windows y Docker Desktop. Docker Hub puede requerir sesión si se alcanza su límite de descargas. |
| Identidad, volúmenes o credenciales inconsistentes | Recupera los archivos y volúmenes originales. Para una copia nueva, elige un directorio y un `-ProjectName` distintos, con los puertos libres. |
| No aparece Google o GitLab | Ejecuta el configurador del proveedor y comprueba el callback, el identificador y el secreto de la aplicación OAuth. |

## Descripción del sistema

SIARE es un sistema de aprendizaje y refuerzo educativo. En el Cuaderno de Sorvo, un estudiante puede organizar materias, cargar y consultar documentos, generar un Quiz o Crucigrama con fuentes autorizadas, resolverlo y revisar su progreso y recomendaciones.

Next.js se comunica con Spring, que gestiona identidad, documentos, actividades e intentos. Flask ejecuta extracción, OCR, generación Gemini y aprendizaje adaptativo. Express consolida el progreso y la analítica a partir de los intentos evaluados. [Arquitectura y operación](docs/OPERACION_SIARE.md) · [API](docs/openapi.json) · [Índice documental](docs/INDEX.md)

El equipo mantiene cuatro frentes. Daniel Stiven Giraldo García coordina e integra Core y Web, Nicolás Melo contribuye al aprendizaje adaptativo y Gemini, Maicol Estiben Castillo desarrolla progreso y analítica, y el frente Android conserva su contrato y guía de incorporación. [Responsabilidades y atribución](docs/EQUIPO_ROLES.md) · [Matriz académica](docs/MATRIZ_REQUISITOS_EQUIPO.md)

El repositorio incluye un [contrato HTTP para Android](docs/CONTRATO_API_MOBILE.md) y su [guía de incorporación](docs/ONBOARDING_MOBILE.md). El cliente React Native y el APK instalable siguen pendientes.

## Probar el flujo de estudiante

Con la composición iniciada, abre <http://127.0.0.1:3100/registro>, crea una cuenta e inicia sesión. Entra en **Mis materias**, selecciona **Crear materia**, indica un nombre y guarda. En el espacio de la materia puedes editar sus datos y archivarla. El filtro **Archivadas** permite consultarla después.

El registro requiere nombre, correo válido y una frase de 15 a 1024 caracteres Unicode, normalizada en NFC, hasta 4096 bytes UTF-8 y fuera del corpus local de contraseñas comunes. Next.js mantiene acceso y renovación en cookies HttpOnly separadas, sin localStorage. Usa `127.0.0.1` de forma consistente: el BFF compara el origen con `APP_ORIGIN`. Las cuentas anteriores conservan login BCrypt y migran a Argon2id al autenticarse.

H2-A añade roles USER/ADMIN/SUPERADMIN, ámbitos MySQL, sesiones renovables y revocables y auditoría. H2-B1 incorpora TOTP, QR local, códigos offline de un solo uso y recuperación de contraseña con SMTP configurable. ADMIN/SUPERADMIN solo obtienen sesión tras verificar MFA; refresh no eleva permisos. En **Seguridad** configuras el factor y en **Sesiones** cierras otros accesos. Consulta [H2B1_MFA_RECUPERACION.md](docs/H2B1_MFA_RECUPERACION.md), [H2B1_VALIDACION.md](docs/H2B1_VALIDACION.md) y [OpenAPI](docs/openapi.json). La entrega real de correo queda pendiente por ausencia de SMTP; el ciclo de tokens se valida con captura en pruebas. H2-B2 integra Google y GitLab con pruebas de proveedor controlado. Login y alta reales con Google tienen confirmación histórica del usuario. El usuario reportó validación manual exitosa de GitLab OIDC el 18/11/2026, sin desglose de subcasos ni artefactos adicionales; se registra separada de las pruebas automatizadas en [GitLab real](docs/H2B2_GITLAB_REAL.md). El APK y OIDC nativo todavía no están implementados.

Antes de iniciar esta versión, conserva el archivo AES externo si ya existe.
Solo para la primera instalación sin factores previos ejecuta
`./scripts/Initialize-H2B1.ps1 -FirstProvision`; guarda un respaldo cifrado fuera
de los respaldos MySQL. La ruta Windows predeterminada es
`%LOCALAPPDATA%/SIARE/identity/totp.key`; `H2B1_MFA_KEY_FILE` admite otra ruta
absoluta fuera del repositorio (obligatoria en Linux). Nunca generes otra clave
para reparar una pérdida: restaura la original. Compose monta este archivo solo
lectura y no lo crea automáticamente. La guía H2B1 documenta las variables SMTP,
la recuperación controlada de administradores y `Test-H2B1.ps1 -RestartContainers`.

En el espacio de una materia puedes subir PDF, DOCX, PPTX, JPG, JPEG o PNG de hasta 15 MiB y solicitar después su procesamiento. El texto se consulta por página, diapositiva, sección o imagen. El original se conserva ante fallos; las materias archivadas permiten consulta y descarga. La [guía de Fase 2](docs/PHASE2.md) detalla formatos, límites, reintentos y API.

En **Estudiar**, selecciona documentos procesados, autoriza el uso de sus fragmentos y crea un Quiz o Crucigrama. Cuando el diálogo confirma la publicación, puedes abrir la actividad o encontrarla en el Catálogo. **Progreso** muestra los intentos y las recomendaciones de la materia. **Apariencia** guarda tus preferencias de tema en el navegador. [Generación autónoma y permisos](docs/H7_GENERACION_AUTONOMA.md)

## Requisitos en Windows

- Docker Desktop iniciado, con contenedores Linux y backend WSL2; Docker Compose con soporte de `up --wait`.
- Windows PowerShell 5.1 o PowerShell 7. Los scripts usan rutas relativas a su propia ubicación.
- Conexión a los registros de imágenes, Maven Central, npm y PyPI durante la primera construcción.
- Un equipo de 16 GB RAM. Se recomiendan 8 GiB para Docker/WSL2 y al menos 15 GB libres de disco para imágenes, cachés y volúmenes. La primera construcción y el arranque de Cassandra pueden tardar varios minutos.

No necesitas Java, Python o Node instalados en Windows para ejecutar la composición. Para desarrollar fuera de Docker, usa JDK 21, Python 3.12 y Node.js 24.

## Arrancar desde PowerShell

Los comandos de esta sección corresponden a la instalación manual avanzada.

Ejecuta desde la raíz del repositorio:

```powershell
docker version
docker compose version
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Initialize-Siare.ps1
# Solo para un proyecto NUEVO sin volúmenes previos:
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Initialize-H2B1.ps1 -FirstProvision
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Initialize-SiareInfrastructure.ps1 -NewInstallation
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Siare.ps1
```

Para una instalación existente de Fase 2 ejecuta `scripts/Migrate-Siare.ps1 -SkipBuild`: respalda antes de recrear. No uses `-NewInstallation` en ese caso.

`Initialize-Siare.ps1` crea `.env` con contraseñas aleatorias independientes y una identidad local. Si el archivo ya existe, lo conserva. `.env.example` deja los secretos vacíos; Compose rechaza su ausencia. No publiques `.env` ni la salida expandida de `docker compose config`, que contiene credenciales.

`Start-Siare.ps1` valida la configuración y la identidad de los recursos, espera hasta 900 segundos por los healthchecks y ejecuta las verificaciones. Sin manifiesto local construye los servicios de uno en uno. Con un manifiesto aprobado utiliza las imágenes fijadas. [Activación de progreso, aprendizaje y Gemini](docs/OPERACION_SIARE.md#configuración)

Antes de arrancar, el script prepara `CONTENT_SERVICE_TOKEN` si falta. `DOCUMENT_MAX_BYTES` y `DOCUMENT_REQUEST_MAX_BYTES` controlan el límite del archivo y del multipart completo. Para reutilizar las imágenes locales, ejecuta:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Start-Siare.ps1 -SkipBuild
```

Abre <http://127.0.0.1:3100>. La API principal expone `GET http://127.0.0.1:8180/health`. Ambos puertos se vinculan solo a `127.0.0.1`.

El arranque también ejecuta `Initialize-SiareKeys.ps1`: genera una sola vez un par RSA de 3072 bits en el volumen `jwt-keys`, externo al repositorio, y conserva las claves en arranques posteriores. Spring lo monta en modo lectura. El script usa una imagen Node fijada y un contenedor temporal sin red; la composición conserva exactamente nueve servicios. No borres ese volumen: los tokens existentes dependen de esas claves.

## Verificar y detener

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Siare.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Phase1.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Phase2.ps1 -SimulatePythonOutage -RestartContainers
# Opcional: prueba de persistencia que reinicia exclusivamente los nueve contenedores SIARE.
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Test-Phase1.ps1 -RestartContainers
docker compose -f compose.datos.yml -f compose.apps.yml --env-file .env config --quiet
docker compose -f compose.datos.yml -f compose.apps.yml --env-file .env ps
docker compose -f compose.datos.yml -f compose.apps.yml --env-file .env logs --tail 80 core-api content-ai progress-api frontend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Stop-Siare.ps1
```

`Test-Siare.ps1` exige los nueve servicios `healthy`, vuelve a ejecutar las consultas de los cinco motores de datos, consulta los tres backends y comprueba tanto la página como `frontend -> servidor Next.js -> Spring`. También revisa que solo estén publicados los puertos 3100 y 8180 en loopback. `Test-Phase1.ps1` necesita Node.js 24 en el host y crea cuentas sintéticas `@example.test` para comprobar la API, el BFF y CSRF, sin eliminar datos. Un fallo termina el script con error.

Para retirar exclusivamente los contenedores de esta instancia, conservando todos sus volúmenes:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Stop-Siare.ps1 -RemoveContainers
```

No ejecutes `docker compose down -v`, `docker system prune` ni comandos globales de limpieza. La detención normal mantiene los volúmenes y permite volver a arrancar.

## Servicios y versiones

Las imágenes externas tienen versión completa y digest SHA-256 en los Dockerfiles y en `compose.datos.yml` y `compose.apps.yml`. npm conserva archivos `package-lock.json` para `npm ci`; Python usa `requirements.lock` con las dependencias transitivas fijadas. Las dependencias Maven las gestiona el BOM del proyecto existente.

| Servicio DNS | Tecnología fijada | Puerto interno | Acceso desde Windows |
| --- | --- | --- | --- |
| `core-api` | Java 21.0.13+9, Spring Boot 4.1.2, Spring Security 7 gestionado por Boot | 8080 | `127.0.0.1:8180` |
| `content-ai` | Python 3.12.16, Flask 3.1.3, Gunicorn 26.2.0 | 5000 | Sin publicación |
| `progress-api` | Node.js 24.22.2, Express 5.3.0, TypeScript 5.9.3 | 3001 | Sin publicación |
| `frontend` | Node.js 24.22.2, Next.js 16.4.6, React 19.3.1, Tailwind 4.3.5 | 3000 | `127.0.0.1:3100` |
| `mysql` | MySQL 8.4.13 LTS | 3306 | Sin publicación |
| `mongo` | MongoDB 8.0.34 | 27017 | Sin publicación |
| `cassandra` | Cassandra 4.1.12 | 9042 | Sin publicación |
| `redis` | Redis 7.4.12 | 6379 | Sin publicación |
| `clickhouse` | ClickHouse 26.8.36.3 LTS | 8123 HTTP, 9000 nativo | Sin publicación |

Dentro de Docker se usan los nombres DNS de la tabla. `localhost` dentro de un contenedor identifica ese contenedor, no Windows ni otra base de datos. `CORE_API_URL=http://core-api:8080` se utiliza únicamente en el servidor Next.js, sin prefijo `NEXT_PUBLIC_` y sin CORS abierto.

La red `data` es externa compartida entre ambos Compose e interna para Docker; el inicializador la crea solo cuando falta. Aloja las bases de datos, Flask, Express y Spring. La red `edge` conecta Next.js con Spring y permite publicar sus dos puertos. Los volúmenes `mysql-data`, `mongo-data`, `mongo-config`, `cassandra-data`, `redis-data`, `jwt-keys` y `clickhouse-data` se declaran externos con nombre explícito y etiquetas del proyecto, sin directorios de datos de Windows o WSL montados.

## Estructura

```text
siare-academico/
  compose.datos.yml
  compose.apps.yml
  compose.yaml                 # guarda: rechaza arranque automático
  .env.example
  .gitignore
  .gitattributes
  README.md
  docs/
    ARCHITECTURE.md
    PHASE1.md
    PHASE2.md
    VALIDATION.md
  scripts/
    Initialize-Siare.ps1
    Initialize-SiareKeys.ps1
    Common.ps1
    Start-Siare.ps1
    Stop-Siare.ps1
    Test-Siare.ps1
    Test-Phase1.ps1
    test-phase1.mjs
  docker/
    mongo/10-app-user.js
    cassandra/entrypoint.sh
  services/
    core-api/siare-core/
      pom.xml                  # proyecto original conservado
      Dockerfile
      docker/Healthcheck.java
      src/main/java/com/siare/core/
        SiareCoreApplication.java
        domain/
          health/
          activity/
            factory/
            quiz/
            crossword/
        application/
          port/in/
          port/out/
          service/
        infrastructure/
          adapter/in/web/
          adapter/out/
          config/
      src/main/resources/application.properties
      src/test/
    content-ai/
      Dockerfile
      requirements.txt
      requirements.lock
      wsgi.py
      app/{models,controllers,views}/
      tests/
    progress-api/
      Dockerfile
      package.json
      package-lock.json
      tsconfig.json
      src/{models,controllers,views,routes}/
      src/{app,server}.ts
      test/
  frontend/
    Dockerfile
    package.json
    package-lock.json
    next.config.ts
    postcss.config.mjs
    tsconfig.json
    src/app/{login,registro,(student)/inicio,(student)/materias,api/bff,api/health}/
    src/components/           # formularios, navegación, listado y espacio de materia
    src/lib/                  # salud, cliente API, sesión de servidor y política CSRF
    tests/                    # pruebas aisladas y e2e con Playwright
    playwright.config.ts
```

## Salud y seguridad de esta fase

Spring permite salud, registro y login públicos; la renovación pública exige su refresh como credencial. Spring Security 7 valida RS256, emisor, tiempo, sujeto UUID, sid, jti y la sesión MySQL. Actuator queda denegado incluso con token. Dominio y aplicación no importan Spring. La salud conserva su respuesta UP/DOWN y HTTP 200/503 según JDBC y MongoDB.

La API usa exclusivamente `Authorization: Bearer` y consulta la sesión MySQL en cada solicitud protegida. Next.js usa cookies HttpOnly: acceso SameSite=Lax y renovación SameSite=Strict; ambas Secure en HTTPS. El BFF exige origen exacto, JSON y `X-SIARE-CSRF` en mutaciones. `SESSION_COOKIE_SECURE=false` corresponde al HTTP local; en HTTPS debe ser `true`. El access dura cinco minutos (`H2A_ACCESS_TTL=PT5M` en Compose), la inactividad treinta minutos y la vida absoluta siete días. El emisor sigue siendo `siare-core`. Los JWT anteriores sin `sid`/`jti` requieren volver a iniciar sesión. Logout revoca en backend antes de borrar cookies.

Flask comprueba MongoDB con el usuario de aplicación y Redis con contraseña; Express consulta `system.local` de Cassandra. Sus endpoints devuelven solo servicio y estado. Los errores no devuelven cadenas de conexión. Los healthchecks se ejecutan dentro de los contenedores y `depends_on` espera a que las dependencias estén `healthy` durante el arranque. Esto no sustituye la recuperación de conexiones después de una caída.

Flyway crea `users` y `subjects` en MySQL mediante `V1__users_and_subjects.sql`; Hibernate valida el esquema con `ddl-auto=validate`. El correo tiene una restricción UNIQUE y las materias una clave foránea a su propietario. Las fechas usan UTC. MongoDB conserva su usuario limitado y guarda originales en `fs.files`/`fs.chunks`, metadatos en `document_metadata` y texto en `document_fragments`. Redis conserva AOF. Cassandra usa un nodo sin autenticación, accesible únicamente desde la red interna de desarrollo. El Compose sigue siendo local: el despliegue de producción necesita TLS, secretos administrados, roles de Cassandra y copias de seguridad.

Los usuarios, materias y sesiones se guardan en MySQL. MongoDB almacena documentos y contenidos, Cassandra organiza intentos y progreso, Redis conserva la caché y el estado efímero de OIDC, y ClickHouse sirve los indicadores.

## Memoria y equipo de 16 GB

| Servicio | Límite de memoria | Ajuste principal |
| --- | --- | --- |
| Cassandra | 2560 MiB | Heap 768 MiB; young generation 192 MiB; dos CPU visibles |
| MySQL | 640 MiB | Buffer pool 192 MiB; 40 conexiones |
| MongoDB | 768 MiB | Caché WiredTiger 0,25 GiB |
| Redis | 192 MiB | `maxmemory` 96 MiB; política `allkeys-lru` |
| Spring | 768 MiB | Heap máximo 384 MiB; metaspace 192 MiB; pool JDBC de cinco |
| Flask | 256 MiB | Un worker Gunicorn y dos threads |
| Express | 256 MiB | Heap V8 128 MiB; una conexión local a Cassandra |
| Next.js | 384 MiB | Heap V8 256 MiB; build con un worker |

Los límites suman 5824 MiB (5,69 GiB); no son reservas ni una medición de consumo. Docker, el kernel de WSL2 y la construcción necesitan margen adicional. Con 8 GiB para Docker quedan aproximadamente 8 GB para Windows, VS Code y otras aplicaciones. No construyas varios proyectos pesados a la vez.

Cassandra dispone de memtables de 128 MiB en heap y 64 MiB fuera de heap, caché de archivos de 64 MiB, un compactor y concurrencias de lectura/escritura de dos. Los valores están pensados para desarrollo universitario con poca carga. El healthcheck concede tres minutos iniciales y reintentos; el script espera hasta quince minutos. No configures un clúster de tres nodos en este equipo para esta fase.

Si decides limitar WSL2 mediante `%UserProfile%\.wslconfig`, una referencia es `memory=8GB`, `processors=4`, `swap=2GB` en la sección `[wsl2]`. Es un ajuste global que afecta a todas tus distribuciones: los scripts SIARE no escriben ese archivo ni ejecutan `wsl --shutdown`.

## Convivencia con otros proyectos y servicios de Windows/WSL2

No hay `container_name`, puertos de bases de datos publicados ni enlaces a servicios instalados en el host. H1 conserva la red de datos y los volúmenes como recursos externos de la instancia, con nombres explícitos y etiquetas de propiedad. MongoDB o Cassandra locales pueden conservar sus puertos y directorios. El nombre Compose prefija contenedores, redes, imágenes de aplicación y volúmenes.

Los scripts comprueban `io.siare.instance` en todos los recursos del nombre Compose antes de arrancar o detener. Si encuentran otra identidad, se niegan a modificarla. Conserva `.env` mientras uses esos volúmenes: regenerar la identidad o cambiar las contraseñas no actualiza automáticamente una base ya inicializada.

Para una segunda copia independiente, inicialízala con otro nombre antes de crear su `.env`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\Initialize-Siare.ps1 -ProjectName siare-daniel
```

Las dos copias aún compiten por 3100 y 8180; no las ejecutes simultáneamente con este archivo Compose. Comprueba los puertos ocupados sin detener nada:

```powershell
Get-NetTCPConnection -State Listen -LocalPort 3100,8180 -ErrorAction SilentlyContinue
docker context show
docker compose ls
```

Si `docker version` no muestra servidor, inicia Docker Desktop y espera a que esté listo. Si aparece `access denied` sobre el pipe Docker, revisa los permisos de tu sesión de Docker Desktop. Ejecuta los comandos desde un contexto Docker Linux que tengas autorizado.

## Pruebas sin Docker

```powershell
# JDK 21 y Maven Wrapper existente; no usa bases de datos externas durante los tests.
Push-Location .\services\core-api\siare-core
.\mvnw.cmd -B -ntp verify
Pop-Location

# Python 3.12; el entorno virtual se crea dentro del repositorio.
Push-Location .\services\content-ai
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.lock
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
Pop-Location

# Node.js 24
Push-Location .\services\progress-api
npm.cmd ci
npm.cmd test
Pop-Location

Push-Location .\frontend
npm.cmd ci
npm.cmd test
npm.cmd run build
npm.cmd run typecheck
Pop-Location
```

El perfil `test` de Spring usa H2 en modo MySQL, ejecuta Flyway y la cadena real de seguridad con claves RSA efímeras exclusivas de pruebas. No sustituye la comprobación en MySQL 8.4 de `Test-Phase1.ps1`. El build Java Docker ejecuta Maven `verify` con JDK 21; el de Next ejecuta pruebas, build y TypeScript.

Para las pruebas de navegador, con la composición iniciada:

```powershell
Push-Location .\frontend
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run test:e2e
Pop-Location
```

Playwright prueba el flujo en 1440 y 375 píxeles, con movimiento reducido en móvil. Crea datos sintéticos y guarda capturas en `.cache/`. Si ya dispones de Chromium compatible, puedes indicar su ejecutable con `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

Para ejecutar Next fuera de Docker y consultar la API de la composición:

```powershell
Push-Location .\frontend
$env:CORE_API_URL = 'http://127.0.0.1:8180'
$env:APP_ORIGIN = 'http://127.0.0.1:3100'
$env:SESSION_COOKIE_SECURE = 'false'
npm.cmd run dev
Pop-Location
```

No ejecutes ese servidor a la vez que el frontend Docker en el puerto 3100. Gunicorn se utiliza en Linux/Docker; para depurar Flask en Windows usa `python -m flask --app wsgi run` y configura primero las variables de conexión. Las bases de la composición no tienen puertos host: ejecuta los clientes desde los contenedores para mantener el aislamiento.

Las decisiones de dependencia y las fuentes oficiales consultadas están en [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## H2-B2: Google y GitLab.com OIDC

Inicio federado con Authorization Code + PKCE, identidades MySQL, estado efímero Redis y el mismo MFA/sesiones revocables. Configuración independiente y desactivada por defecto. Ver [configuración y callbacks](docs/H2B2_OIDC.md) y [resultados y pendientes](docs/H2B2_VALIDACION.md). Google conserva el login y alta reales confirmados históricamente. GitLab.com sustituye a Microsoft Entra y tiene validación manual exitosa reportada por el usuario el 18/11/2026, con alcance documentado en [GitLab real](docs/H2B2_GITLAB_REAL.md). La entrega real SMTP continúa pendiente de H2-B1.

## H5-D: borradores académicos

Persistencia MySQL, revisión privada y publicación idempotente mediante H3. H7-E conecta el borrador con la generación de Quiz y Crucigrama a partir de documentos autorizados y habilita el proveedor por configuración. [Integración H7-E](docs/H7_E_GENERACION_INTELIGENTE.md) · [Ciclo de vida H5-D](docs/H5_D_BORRADORES.md)
