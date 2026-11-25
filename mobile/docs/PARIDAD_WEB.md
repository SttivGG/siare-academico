# Auditoría de paridad web ↔ móvil — Fase 0

Estado: **solo lectura**. Este documento no propone ni aplica cambios de código.
`frontend/` es la fuente de verdad. Cada afirmación lleva `archivo:línea` relativo a la
raíz del repositorio. Cuando no hay evidencia, se dice explícitamente.

## Convenciones

- `frontend/src/...:n` y `mobile/src/...:n` indican archivo y línea exactos.
- Los endpoints se expresan como los declara Spring en `docs/openapi.json` (prefijo `/api/v1`).
- Web llama al BFF: `api()` apunta a `/api/bff/${path}` (`frontend/src/lib/api.ts:14`) y el BFF
  reenvía a `${CORE_API_URL}/api/v1/${path}` (`frontend/src/app/api/bff/[...path]/route.ts:69`).
  El móvil llama directo a `/api/v1` con Bearer; por eso se comparan los paths Spring y no los BFF.
- "Sin endpoint" significa: no hay llamada a Spring que provea ese contenido. No significa que
  la pantalla sea inútil: significa que debe mostrarse como **En desarrollo** si se traslada.

---

# Parte 1 — Inventario web

## 1.1 Rutas, pantallas y layouts

| Ruta / archivo | Declaración | Componente |
|---|---|---|
| `/` | `frontend/src/app/page.tsx:11` | `Home` |
| Root layout | `frontend/src/app/layout.tsx:12` | `RootLayout` |
| `/login` | `frontend/src/app/login/page.tsx:9` | `Login` |
| `/login/mfa` | `frontend/src/app/login/mfa/page.tsx:5` | `MfaPage` |
| `/registro` | `frontend/src/app/registro/page.tsx:8` | `Register` |
| `/recuperar` | `frontend/src/app/recuperar/page.tsx:5` | `RecoveryPage` |
| `/recuperar/confirmar` | `frontend/src/app/recuperar/confirmar/page.tsx:5` | `CompleteRecoveryPage` |
| `/sesion/renovar` | `frontend/src/app/sesion/renovar/page.tsx:4` | `RenewPage` |
| Error global | `frontend/src/app/error.tsx:9` | `ErrorPage` |
| 404 global | `frontend/src/app/not-found.tsx:4` | `NotFound` |
| Layout autenticado | `frontend/src/app/(student)/layout.tsx:7` | `StudentLayout` |
| `/inicio` | `frontend/src/app/(student)/inicio/page.tsx:8` | `StudentHome` |
| `/materias` | `frontend/src/app/(student)/materias/page.tsx:6` | `Subjects` |
| `/materias/nueva` | `frontend/src/app/(student)/materias/nueva/page.tsx:6` | `NewSubject` |
| `/materias/[id]` | `frontend/src/app/(student)/materias/[id]/page.tsx:6` | `Workspace` |
| `/seguridad` | `frontend/src/app/(student)/seguridad/page.tsx:8` | `SecurityPage` |
| `/sesiones` | `frontend/src/app/(student)/sesiones/page.tsx:3` | `SessionsPage` |
| `/administracion` | `frontend/src/app/(student)/administracion/page.tsx:6` | `AdministrationPage` |
| `/configuracion/apariencia` | `frontend/src/app/(student)/configuracion/apariencia/page.tsx:5` | `AppearancePage` |
| Loading `/administracion` | `frontend/src/app/(student)/administracion/loading.tsx:2` | `Loading` |
| Loading `/sesiones` | `frontend/src/app/(student)/sesiones/loading.tsx:2` | `Loading` |

Rutas técnicas Next, no pantallas: `/api/health` (`frontend/src/app/api/health/route.ts:5`),
`/api/bff/[...path]` (`frontend/src/app/api/bff/[...path]/route.ts:16`),
`/api/files/[...path]` (`frontend/src/app/api/files/[...path]/route.ts:50`),
`/api/oidc/start` (`frontend/src/app/api/oidc/start/route.ts:12`),
`/api/oidc/callback/[provider]` (`frontend/src/app/api/oidc/callback/[provider]/route.ts:10`).

## 1.2 Componentes compartidos

| Componente | Declaración | Observación |
|---|---|---|
| `AuthShell` | `frontend/src/components/layout/auth-shell.tsx:6` | Usado por login, MFA, recuperar, registro y renovación |
| `AppShell` | `frontend/src/components/layout/app-shell.tsx:4` | Envuelve todas las rutas autenticadas (`:5`) |
| `FeedbackShell` | `frontend/src/components/layout/feedback-shell.tsx:4` | Error y 404 |
| `StudentNav` | `frontend/src/components/student-nav.tsx:14` | Navegación, tema, cuenta, logout |
| `ThemeControl` | `frontend/src/components/ui/theme-control.tsx:8` | Toggle compacto `:13`, selector `:15` |
| `Icon` | `frontend/src/components/ui/icon.tsx:15` | Registro SVG en `:2-14` |
| `Button`, `Field`, `Select`, `TextArea`, `Surface`, `Notice`, `StatusBadge`, `LoadingState`, `EmptyState`, `Progress` | `frontend/src/components/ui/primitives.tsx:4,11,16,20,25,26,29,30,31,32` | Base visual de todo el sitio |
| `ConfirmDialog` | `frontend/src/components/ui/confirm-dialog.tsx:11-13` | `Cancelar`, `Aplicando…`, `Espera mientras se confirma la operación.` |
| `AcademicProvider` | `frontend/src/components/academic-provider.tsx:23-46` | Cuaderno en memoria, `BroadcastChannel`, diálogo de salida |

## 1.3 Textos, estados, iconos y endpoints por pantalla

### `/` — Landing
- Textos: `Tu espacio de aprendizaje`, `Un lugar para empezar.`, `Una materia a la vez.`,
  `Organiza tus materias, conecta tus fuentes y encuentra tu propia forma de aprender.`
  (`frontend/src/app/page.tsx:24-26`); `Académico` (`:21`); `Organiza`, `Comprende`, `Practica`
  con sus descripciones (`:32-34`); `SIARE Académico · Tu espacio de aprendizaje`,
  `Servicio de acceso disponible`, `Servicio de acceso no disponible` (`:37`).
- Pestañas `Iniciar sesión` / `Registrarse` y `Acceso a SIARE`
  (`frontend/src/components/landing-access.tsx:20-21`); subtítulos `:24`; `o continúa con` (`:27`).
- Estados: `register`, `pending`, `aria-selected`, `aria-disabled`, navegación con flechas/Home/End
  (`frontend/src/components/landing-access.tsx:9-18`).
- Iconos/imagen: logo `siare-logo-clean.png` (`frontend/src/app/page.tsx:2,19,20`),
  `Icon name="book" | "file" | "study"` (`:32-34`; paths en `frontend/src/components/ui/icon.tsx:4-6`),
  fondo `/images/study-background.webp` (`frontend/src/components/landing.module.css:12`).
- Endpoints: `GET /health` (`frontend/src/app/page.tsx:12` → `frontend/src/lib/core-health.ts:7`);
  `POST /auth/login` o `POST /auth/register` (`frontend/src/components/auth-form.tsx:28`);
  `GET /auth/oidc/providers` (`frontend/src/components/federated-login.tsx:17`);
  `POST /auth/oidc/start` (`frontend/src/components/federated-login.tsx:26`).

### `/login`
- Título e intro: `Qué bueno verte de nuevo`, `Inicia sesión para entrar a tus materias.`
  (`frontend/src/app/login/page.tsx:11`).
- Avisos por query: `Tu cuenta está lista. Ya puedes iniciar sesión.` (`:12`),
  `Tu sesión ha caducado. Inicia sesión para continuar.` (`:13`),
  aviso largo de copia local cifrada (`:14`), aviso OIDC y `Entrar con mi cuenta para vincular desde Seguridad` (`:15`).
- Formulario: `Correo electrónico`, `Contraseña`, hint `Usa la contraseña de tu cuenta SIARE.`,
  `Iniciar sesión`, `¿Es tu primera visita?`, `Crea tu cuenta`, `Olvidé mi contraseña`,
  `Un momento…` (`frontend/src/components/auth-form.tsx:39-43`); error genérico `No se pudo continuar.` (`:32`).
- Federado: `Consultando disponibilidad…`, `Selecciona tu cuenta para continuar.`,
  `Proveedor no configurado.`, `Continuar con Google/GitLab`,
  `No se pudo consultar el inicio de sesión externo. Puedes reintentar o usar tu contraseña.`,
  `Consultar proveedores de nuevo` (`frontend/src/components/federated-login.tsx:19,35,40-42`);
  SVG Google/GitLab inline (`:40`).
- Estados: `pending`, `error`, `fields`, `submitting` (`frontend/src/components/auth-form.tsx:12-15`);
  `available`, `loaded`, `pending`, `confirmed` (`frontend/src/components/federated-login.tsx:10-15`).
- Endpoints: `POST /auth/login` (`auth-form.tsx:28`), `GET /auth/oidc/providers` (`federated-login.tsx:17`),
  `POST /auth/oidc/start` (`federated-login.tsx:26`), `POST /auth/oidc/complete`
  (`frontend/src/app/api/oidc/callback/[provider]/route.ts:33`).

### `/login/mfa`
- Título: `Verificación en dos pasos`; enlace `Volver a iniciar sesión`
  (`frontend/src/app/login/mfa/page.tsx:4,7`).
- Enrolamiento: instrucción de QR, `QR para agregar SIARE a tu aplicación autenticadora`,
  `Clave de configuración (solo se muestra ahora)`, detalle SHA-1/6 dígitos/30 segundos
  (`frontend/src/components/mfa-panel.tsx:22-25`). QR con `QRCode.toCanvas`, ancho 240, margen 4,
  corrección `M` (`:19`), `<canvas role="img">` (`:23`).
- Códigos de recuperación: `Guarda tus códigos de recuperación`, validez de un solo uso,
  `Ya guardé los códigos · continuar` (`:89-92`).
- Verificación: `Código de tu nueva aplicación`, `Verificando…`, `Confirmar y activar MFA` (`:94-95`),
  `Tu identidad fue validada. Completa el segundo factor en cinco minutos…` (`:96`),
  `Código de recuperación`, `Código de tu aplicación autenticadora` (`:97`),
  `Verificar segundo factor`, `Usar mi aplicación autenticadora`, `Usar un código de recuperación` (`:98-99`).
- Gestión: `Preparando…`, `Preparar reemplazo del factor`, `Configurar aplicación autenticadora` (`:105`),
  `Recuperación y cambios`, `Estos cambios cierran todas tus sesiones…` (`:106`),
  `Regenerar códigos de recuperación`, `Desactivar MFA y cerrar sesiones` (`:107-108`),
  diálogos de confirmación (`:110`).
- Estados: `status`, `enrollment`, `codes`, `requiresLogin`, `recovery`, `pending`, `error`, `operation`
  (`frontend/src/components/mfa-panel.tsx:31-38`).
- Endpoints: `GET /users/me/mfa` (`:42`), `POST /auth/mfa/enroll` o `/users/me/mfa/enroll` (`:53`),
  `POST /auth/mfa/confirm` o `/users/me/mfa/confirm` (`:58`),
  `POST /auth/mfa/recover` o `/auth/mfa/verify` (`:64`),
  `POST /users/me/mfa/disable` o `/users/me/mfa/recovery-codes` (`:75`).

### `/registro`
- `Crea tu cuenta`, `Tres datos para comenzar tu espacio de aprendizaje.`
  (`frontend/src/app/registro/page.tsx:9`), aviso de vinculación (`:10`).
- Campos `Nombre`, `Correo electrónico`, `Contraseña`, hint de 15 a 1024 caracteres,
  `Crear cuenta`, `¿Ya tienes una cuenta?`, `Inicia sesión` (`frontend/src/components/auth-form.tsx:38-42`).
- Estados y federado: iguales a `/login`. Endpoint `POST /auth/register` (`auth-form.tsx:28`).

### `/recuperar` y `/recuperar/confirmar`
- `Recuperar contraseña` (`frontend/src/app/recuperar/page.tsx:4-5`);
  `Establecer nueva contraseña` (`frontend/src/app/recuperar/confirmar/page.tsx:5`).
- Textos: instrucción de correo, `Solicitar recuperación`, `Un momento…`, `Volver a iniciar sesión`
  (`frontend/src/components/password-recovery-form.tsx:41-43`);
  vencimiento de 15 minutos, `Nueva contraseña`, `Confirma la nueva contraseña`,
  `Las contraseñas no coinciden.`, `Guardar nueva contraseña`, `Solicitar otro enlace`,
  `Iniciar sesión con mi nueva contraseña` (`:37-44`).
- Token leído del hash con `URLSearchParams` (`:20`). Estados `token`, `pending`, `message`, `error`,
  `fields`, `initialized` (`:9-16`).
- Endpoints: `POST /auth/password-reset/request` (`:29` en modo solicitud) y
  `POST /auth/password-reset/complete` (`:29` en modo completar).

### `/sesion/renovar`
- `Renovando la sesión…` (`frontend/src/components/session-renewal.tsx:22`),
  `Comprobación de sesión` (`:20`), error de expiración (`:16`), error de conexión (`:17`),
  `Ir a iniciar sesión` (`:21`). Endpoint `POST /auth/refresh` (`frontend/src/lib/renew-session.ts:8`).

### Error y 404
- `No pudimos cargar este espacio`, `El servicio puede estar temporalmente ocupado…`,
  `Volver a intentar`, `Ir a iniciar sesión` (`frontend/src/app/error.tsx:11`).
- `SIARE · 404`, `No encontramos esta página`, `Comprueba la dirección…`, `Volver a mi inicio`
  (`frontend/src/app/not-found.tsx:5`). Sin endpoint Spring.

### Layout autenticado y navegación
- Footer `SIARE Académico · Un espacio para aprender` (`frontend/src/components/layout/app-shell.tsx:5`).
- Ítems `Inicio`, `Mis materias`, `Sesiones`, `Seguridad`, `Administración`
  (`frontend/src/components/student-nav.tsx:23`); títulos por ruta (`:25`);
  `Barra de navegación`, `SIARE · Inicio`, `S`, `Académico` (`:62`);
  `Contraer navegación`, `Expandir navegación`, `Contraer barra` (`:63`);
  `Navegación principal` (`:64`); `Menú de cuenta`, `Mi cuenta` (`:66`);
  `Cuenta y seguridad`, `Mis sesiones`, `Apariencia`, `Cerrando…`, `Cerrar sesión` (`:67`);
  error de logout (`:57`); `Abrir navegación`, `Ruta actual` (`:71-72`).
- Iconos del registro `menu`, `home`, `book`, `sessions`, `shield`, `admin`, `account`,
  `appearance`, `arrow` (`frontend/src/components/ui/icon.tsx:3-13`), usados en
  `frontend/src/components/student-nav.tsx:23,63-72`.
- Endpoints: `GET /users/me` (`frontend/src/lib/server-session.ts:22`, llamado en
  `frontend/src/app/(student)/layout.tsx:8`), `GET /users/me/identity`
  (`frontend/src/app/(student)/layout.tsx:9`), `POST /auth/logout`
  (`frontend/src/components/student-nav.tsx:56`).
- En móvil la navegación es una barra inferior flotante con `Inicio`, `Mis materias`,
  `Sesiones` y `Seguridad` (`mobile/src/components/ui/navigation.tsx:34-39,60-92`). No hay
  `+` central: el usuario lo rechazó; crear materia queda en el botón de la página
  `Mis materias`, `+ Crear materia` (`mobile/src/app/materias/index.tsx:65-69`), con el mismo
  texto del web (`frontend/src/app/(student)/materias/page.tsx:7`). `Administración` se mueve al
  panel de cuenta solo para `ADMIN`/`SUPERADMIN`
  (`mobile/src/components/ui/navigation.tsx:133,205`); el web filtra por el mismo rol
  (`frontend/src/components/student-nav.tsx:23`). La barra es estructura nueva: el web usa rail
  lateral (`frontend/src/components/layout/navigation.module.css:1`). Su superficie es opaca
  (`navigationSurface`, `mobile/src/constants/theme.ts:53-64`): light `#c0c1c3` = `border`
  `rgba(32,34,38,.23)` (`theme.ts:134`) sobre `canvas` `#f0f1f2` (`theme.ts:126`); dark `#0f1216`
  = `glass.navigation` `rgba(10,13,17,.56)` (`theme.ts:43`) sobre `canvas` `#15181c`
  (`theme.ts:153`). El web usa `--glass-navigation` con `backdrop-filter`; en nativo no hay blur
  (y `expo-glass-effect` es iOS 26+), así que con alfa 1 el contenido scrolleado no se filtra
  (`mobile/src/components/ui/navigation.tsx:77-82`). No se agregó `expo-blur`, ni cambiaron
  destinos, etiquetas ni estados.
- Diálogo de trabajo sin confirmar:
  `Hay trabajo sin confirmar. Puedes seguir trabajando o salir…` y botones
  (`frontend/src/components/academic-provider.tsx:46`).

### `/inicio`
- `Mi espacio`, `Hola, {user.name}.`, `Todo empieza con una materia…`
  (`frontend/src/app/(student)/inicio/page.tsx:10`).
- `ORGANIZA TU APRENDIZAJE`, `Tus materias, en un solo lugar`, `Ir a mis materias`,
  `Crear materia`, `Un espacio a tu ritmo`, `Fuentes · Aprendizaje · Estudio` (`:11`).
- `Herramientas de tu espacio` con `Tu cuaderno`, `Tu cuenta`, `Tus accesos`, iconos
  `book`, `shield`, `sessions` y enlaces (`:12`; paths en `frontend/src/components/ui/icon.tsx:4,7-8`).
- Endpoint de contenido: ninguno. Solo `requireStudent()` (`:9`) y la identidad del layout
  (`frontend/src/app/(student)/layout.tsx:9`). Las tarjetas son estáticas (`:10-12`).

### `/materias`
- `Mis materias`, `Organiza tu aprendizaje`, `Un espacio para cada cosa que estás aprendiendo.`,
  `+ Crear materia` (`frontend/src/app/(student)/materias/page.tsx:7`).
- `Buscar y filtrar materias`, `Buscar materias`, `Nombre o descripción`, `Mostrar`,
  `Activas`, `Archivadas`, `Todas`, contador `materia`/`materias`
  (`frontend/src/components/subjects-list.tsx:27-31`).
- Estados vacíos: `Tu próximo paso`, `No encontramos materias`, `No hay materias archivadas`,
  `Un espacio para cada materia`, sus descripciones y acciones (`:32-34`).
- Tarjetas: `Archivada`/`Activa`, `Sin descripción por ahora.`, `Abrir materia`, `→`
  (`:36-38`); carga `Cargando tus materias…` y `Volver a intentar` (`:23-24`).
- Endpoints: `GET /subjects` (`:19`).

### `/materias/nueva` y edición
- `Un nuevo espacio`, `Crear materia`, `Ponle nombre a lo que vas a aprender.`,
  `← Mis materias` (`frontend/src/app/(student)/materias/nueva/page.tsx:7`).
- Campos `Nombre de la materia`, placeholder `Por ejemplo, Matemáticas`,
  `Descripción (opcional)`, `¿Qué vas a estudiar en esta materia?`,
  hint `Hasta 2000 caracteres…`, `Crear materia`, `Guardando…`,
  `No se pudo guardar la materia.`, `Cambios guardados.`
  (`frontend/src/components/subject-form.tsx:23-38`).
- Endpoints: `POST /subjects` / `PATCH /subjects/{id}` (`frontend/src/components/subject-form.tsx:23`).
- En la web **no existe ruta de edición**: el mismo `SubjectForm` se monta en un `Dialog`
  dentro de `/materias/[id]` (`frontend/src/components/subject-workspace.tsx:5,49`).

### `/materias/[id]` — Espacio de estudio
- `Espacio de trabajo`, `Archivada`/`Activa`, `Añade una descripción…` y acciones de carga
  (`frontend/src/components/subject-workspace.tsx:38-40`).
- Pestañas `Fuentes`, `Aprendizaje`, `Estudio` (`frontend/src/components/layout/workspace-shell.tsx:10`).
- `Tu cuaderno de estudio`, `Un paso más cerca de entender.`, `Sin fuente seleccionada`,
  `Borradores y respuestas se conservan al cambiar de herramienta.`
  (`frontend/src/components/subject-workspace.tsx:45-54`).
- `Datos de la materia` y `Mantén tu espacio organizado.` (`:49`); aviso de archivada (`:50`);
  `Archivar materia`, confirmación y `Archivando…` (`:51-53`).
- Herramientas locales: `Lectura documental`, `Quiz y Crucigrama`, `Editor de banco`,
  `Consultar intentos` (`:54`).
- Documentos: etiquetas de estado `Cargado`, `Procesando`, `Texto disponible`,
  `Procesamiento fallido` (`frontend/src/components/subject-documents.tsx:11`);
  unidades `Página`, `Diapositiva`, `Sección`, `Imagen` (`:12`);
  búsqueda `Buscar documentos` (`:126`), `Cargando documentos…`,
  `Todavía no hay documentos en esta materia.` (`:127`).
- Lectura/acividades: `Lectura documental`, `Banco manual`, `Tus intentos`, `Actividades`
  (`frontend/src/components/activity-panel.tsx:73`);
  `Usa los IDs de un intento anterior. H3 permite consultar un intento propio por ID; el listado completo de intentos aún no está disponible.`
  (`:88`) — la web admite **consultar** un intento, no listarlos.
- Endpoints: `GET /subjects/{id}` (`subject-workspace.tsx:29`),
  `PATCH /subjects/{id}/archive` (`:34`), `GET /subjects/{id}/documents`
  (`subject-documents.tsx:39`), `POST /subjects/{id}/documents` (`:67` → proxy
  `frontend/src/app/api/files/[...path]/route.ts:37`),
  `GET /documents/{id}/download` (`subject-documents.tsx:86` → proxy `:58`),
  `POST /documents/{id}/process` (`:96`), `GET /documents/{id}/text` (`:104`),
  `GET /activities/{id}` (`activity-panel.tsx:54`),
  `GET /activities/{id}/submissions/{attemptId}` (`:67`),
  `GET /subjects/{id}/activities?limit=20` (`:38`),
  `POST /activities/{id}/submissions` (`activity-player.tsx:73`),
  `POST /subjects/{id}/activities` (`activity-bank-editor.tsx:60`).
  `GET /api/files/limits` es local de Next, no Spring (`subject-documents.tsx:43`).

### `/seguridad`
- `Seguridad de la cuenta`, `Tu cuenta SIARE`, intro y `Revisar sesiones`
  (`frontend/src/app/(student)/seguridad/page.tsx:11-12`), aviso de vinculación (`:13`).
- `Tus vías de acceso`, `Identidades conectadas`, `Vincula tus propias cuentas de Google o GitLab.com…`,
  estados de carga/vacío y diálogo de desconexión
  (`frontend/src/components/connected-identities.tsx:31-41`).
- MFA: mismo panel que `/login/mfa`. Checkbox de vinculación
  `Confirmo que quiero vincular a mi cuenta SIARE…` (`frontend/src/components/federated-login.tsx:36`).
- Endpoints: `GET /users/me/identities` (`connected-identities.tsx:21`),
  `DELETE /users/me/identities/{id}` (`:26`), `GET /auth/oidc/providers` (`federated-login.tsx:17`),
  `POST /users/me/identities/start` (`federated-login.tsx:26`), más los de MFA.

### `/sesiones`
- `Sesiones activas`, `Seguridad de la cuenta`, `Revisa dónde has iniciado sesión…`
  (`frontend/src/app/(student)/sesiones/page.tsx:2-3`); `Cargando sesiones…`
  (`frontend/src/app/(student)/sesiones/loading.tsx:2`).
- `Controla tus accesos`, `Cada entrada corresponde a una sesión registrada en el servidor.`,
  `{n} sesiones consultadas` (`frontend/src/components/sessions-panel.tsx:41`).
- `Cerrar otras sesiones` (`:42`), `Cerrar todas las sesiones` (`:43`),
  estados y mensajes (`:44-46`), vacío (`:47`), detalle de sesión (`:49-53`),
  `Cerrar sesiones` / `Confirmar cierre` (`:54`).
- Endpoints: `GET /users/me/sessions` (`:20`), `POST /users/me/sessions/revoke-others` (`:42`),
  `POST /users/me/sessions/revoke-all` (`:43`), `DELETE /users/me/sessions/{id}` (`:51`).

### `/administracion`
- `Acceso administrativo restringido`, aviso de rol/MFA, `Volver a mi espacio`,
  `Revisar seguridad` (`frontend/src/app/(student)/administracion/page.tsx:11-12`);
  `Comprobando autorización administrativa…` (`frontend/src/app/(student)/administracion/loading.tsx:2`).
- Textos del panel: `Organización`, `Ámbitos`, `Acceso público`, `Registro de cuentas`,
  `Usuarios del ámbito`, `Trazabilidad`, `Auditoría reciente` y sus mensajes
  (`frontend/src/components/administration-panel.tsx:77-105`).
- Endpoints: `GET /admin/overview` (`administracion/page.tsx:8`), `GET /admin/users`,
  `/admin/scopes`, `/admin/audit`, `/admin/parameters/public-registration`
  (`administration-panel.tsx:30`), `POST /admin/scopes` (`:49`),
  `PATCH /admin/users/{id}/access` (`:62`),
  `PATCH /admin/parameters/public-registration` (`:65`).

### `/configuracion/apariencia`
- `Apariencia`, `Tu espacio, a tu manera`, intro (`frontend/src/components/appearance-settings.tsx:17`);
  secciones `01 / Color`, `02 / Ambiente`, `03 / Cristal` (`:20-31`);
  `Volver al punto de partida` y `Restaurar apariencia predeterminada` (`:34`);
  `Vista previa en directo` (`:36`).
- Fondos `BACKGROUNDS` con seis opciones (`frontend/src/lib/appearance.ts:2-9`),
  default `transparency: 72`, `blur: 10`, `veil: 50`, `background: "education"` (`:11`).
- Mapeo exacto de entradas: `--appearance-opacity = (100 - transparency)/100`
  (`frontend/src/lib/appearance.ts:29`), `--appearance-blur = blur px` (`:30`),
  `--appearance-navigation-blur = min(24, blur*1.2) px` (`:31`),
  `--appearance-veil = (veil - 50)/100` (`:32`).
- **Sin endpoint Spring**: preferencias en `localStorage` (`frontend/src/lib/appearance.ts:1`,
  `frontend/src/lib/appearance-store.ts:4-5`).

---

# Parte 2 — Inventario móvil (estado actual)

| Ruta móvil | Declaración | Textos / estados | Endpoints |
|---|---|---|---|
| `/` | `mobile/src/app/index.tsx:12` | Spinner de arranque (`:16-23`); redirige a `/inicio` o `/login` (`:26`) | Ninguno directo; usa `useSession()` |
| `/login` | `mobile/src/app/login.tsx:55` | `Qué bueno verte de nuevo`, `Inicia sesión para entrar a tus materias.` (`:55-56`); `Correo electrónico` (`:74`), hint (`:88`), `Iniciar sesión`/`Un momento…` (`:103`), `Crea tu cuenta` y `Olvidé mi contraseña` (`:109,113`); `Configuración de la API` (`:59-64`) | `POST /auth/login` vía `signIn` (`mobile/src/features/auth/session.tsx:127`) |
| `/mfa` | `mobile/src/app/mfa.tsx:124` | Modos `verify`/`enroll`/`recover` (`:12,27`); `Guarda tus códigos de recuperación` (`:41`); clave manual (`:139`); `Configurar aplicación autenticadora`, `Confirmar y activar MFA` (`:155,177`), `Verificar segundo factor` (`:215`) | `POST /auth/mfa/verify` (`session.tsx:154`), `/enroll` (`:178`), `/confirm` (`:188`), `/recover` (`:207`) |
| `/registro` | `mobile/src/app/registro.tsx:58` | `Crea tu cuenta`, `Tres datos para comenzar tu espacio de aprendizaje.` (`:58`); `Nombre`, `Correo electrónico`, `Contraseña`, hint, `Crear cuenta`, `Inicia sesión` (`:66-110`) | `POST /auth/register` (`:36`) |
| `/recuperar` | `mobile/src/app/recuperar.tsx:52` | `Recuperar contraseña`, `Correo electrónico`, `Solicitar recuperación`, `Un momento…`, `Volver a iniciar sesión` (`:52-75`) | `POST /auth/password-reset/request` (`:28-34`) |
| `/inicio` | `mobile/src/app/inicio.tsx:11` | `Mi espacio`, nombre y email (`:75-77`), rol (`:79`); panel `Materias` con contadores (`:86-94`), lista de hasta 5 (`:95-106`); `Ver mis materias` (`:112`), `Volver a cargar` (`:113`), `Cerrar sesión` (`:122`) | `GET /subjects` (`:27`); perfil e identidad en `session.tsx:64-65` |
| `/configuracion` | `mobile/src/app/configuracion.tsx:15` | `Configuración`, `Servidor de la API` (`:83-85`); URL en uso y origen (`:91-92`); `URL de la API` (`:100`), `Guardar y usar` (`:128`), `Usar la URL de la APK` (`:129`) | Ninguno: guardado local del endpoint |
| `/materias` | `mobile/src/app/materias/index.tsx:14` | `Materias`, `Organiza tus documentos por curso` (`:49`); filtros `Activas` / `Archivadas` (`:53-60`); `Cargando materias…` (`:67`); `Nueva materia` (`:92`), `Actualizar` (`:93`) | `GET /subjects` (`mobile/src/features/subjects/api.ts:8`) |
| `/materias/nueva` | `mobile/src/app/materias/nueva.tsx:11` | `Nueva materia`, `Crea una materia` (`:22-24`) y `SubjectForm` (`:27`) | `POST /subjects` (`subjects/api.ts:10`) |
| `/materias/[id]` | `mobile/src/app/materias/[id]/index.tsx:15` | `Detalle y documentos` (`:100`); `Editar` (`:120`), `Archivar` (`:126`), aviso de archivada (`:133`); `Documentos (n)` (`:141`), lista (`:142-159`), `Subir documento` (`:161`) | `GET /subjects/{id}` + `GET /subjects/{id}/documents` (`:29-30`), `PATCH /subjects/{id}/archive` (`subjects/api.ts:13`), upload (`features/documents/api.ts:34`) |
| `/materias/[id]/editar` | `mobile/src/app/materias/[id]/editar.tsx:9` | `Editar materia`, `Guardar cambios`, `Cargando materia…` (`:38-48`) | `PATCH /subjects/{id}` (`:32`) |
| `/materias/[id]/documento/[documentId]` | `mobile/src/app/materias/[id]/documento/[documentId].tsx:13` | `Estado y texto extraído` (`:79`), badge de estado (`:88`), `Procesar` (`:105`), `Ver texto` (`:108`), `Texto extraído` (`:122`) | `GET /documents/{id}` (`:27`), `POST /documents/{id}/process` (`:49`), `GET /documents/{id}/text` (`:63`) |

Componentes compartidos móviles: `Screen`, `AppHeader`, `Panel`, `Eyebrow`, `Heading`, `Body`,
`Hint`, `Button`, `TextField`, `Notice`, `Badge`, `Divider`
(`mobile/src/components/ui/kit.tsx:27,48,75,84,89,94,99,106,147,174,196,205`).
No hay librería de iconos: el único glifo es `←` (`mobile/src/components/ui/kit.tsx:59`).

---

# Parte 3 — Comparación de tokens (valores concretos)

## 3.1 Coincidencias exactas

| Token web | Valor web | Token móvil | Valor móvil | Evidencia |
|---|---|---|---|---|
| `--canvas` light | `#f0f1f2` | `canvas` | `#f0f1f2` | `tokens.css:5` / `theme.ts:38` |
| `--canvas` dark | `#15181c` | `canvas` | `#15181c` | `tokens.css:61` / `theme.ts:63` |
| `--text` | `#202124` / `#f5f5f5` | `text` | iguales | `tokens.css:6,62` / `theme.ts:42,67` |
| `--muted` | `#34383d` / `#e1e3e6` | `muted` | iguales | `tokens.css:7,63` / `theme.ts:43,68` |
| `--faint` | `#555b63` / `#c4c8ce` | `faint` | iguales | `tokens.css:8,64` / `theme.ts:44,69` |
| `--link` / `--focus` | light `#642908`, dark `#ffc393` (ambos pares) | `link` / `focus` | iguales | `tokens.css:9-10,65-66` / `theme.ts:45,51,70,76` |
| `--border` | `rgb(32 34 38 / .23)` / `rgb(255 255 255 / .22)` | `border` | `rgba(32,34,38,0.23)` / `rgba(255,255,255,0.22)` | `tokens.css:11,67` / `theme.ts:46,71` |
| `--control` | `#72757a` / `#93979f` | `control` | iguales | `tokens.css:12,68` / `theme.ts:47,72` |
| `--selected` | `rgb(245 129 54 / .16)` / `.18` | `selected` | `.16` / `.18` | `tokens.css:14,70` / `theme.ts:48,73` |
| `--brand`, `--on-brand` | `#f58136`, `#202020` | `brand`, `onBrand` | iguales | `tokens.css:42` / `theme.ts:49-50,74-75` |
| `--success`…`--danger` (textos) | `#28513b`, `#34465c`, `#70400d`, `#902d39` / `#c4edd5`, `#d4e4f8`, `#f6d7aa`, `#ffbdc6` | mismos nombres | iguales | `tokens.css:33,35,37,39,89,91,93,95` / `theme.ts:52,54,56,58,77,79,81,83` |
| `--success-bg`…`--danger-bg` dark | `rgb(21 48 34 / .93)`, `rgb(25 38 55 / .93)`, `rgb(49 37 18 / .93)`, `rgb(60 20 28 / .93)` | fondos dark | iguales | `tokens.css:90,92,94,96` / `theme.ts:78,80,82,84` |
| `--raised` dark | `rgb(255 255 255 / .09)` | `surfaceRaised` dark | `rgba(255,255,255,0.09)` | `tokens.css:71` / `theme.ts:65` |
| `--space-1…12` | 4, 8, 12, 16, 20, 24, 32, 40, 48 px | `space` | iguales | `tokens.css:43-44` / `theme.ts:113-123` |
| `--radius-sm/control/panel/rail` | 8 / 12 / 22 / 28 px | `radius` | iguales | `tokens.css:45` / `theme.ts:125-130` |
| `--target` | 44 px | `target` | 44 | `tokens.css:46` / `theme.ts:133` |
| `--duration-fast` / `--duration` | 140 / 220 ms | `duration` | 140 / 220 | `tokens.css:48` / `theme.ts:135-138` |

## 3.2 Diferencias confirmadas (valores, no opiniones)

| Concepto | Web | Móvil actual | Evidencia |
|---|---|---|---|
| `--raised` light | `rgb(255 255 255 / .48)` | `rgba(255,255,255,0.86)` | `tokens.css:15` / `theme.ts:40` |
| `--glass-reading` light | `rgb(250 251 252 / .91)` | `surfaceReading: rgba(250,251,252,0.97)` | `tokens.css:20` / `theme.ts:41` |
| `--glass-reading` dark | `rgb(18 21 25 / .91)` | `surfaceReading: rgba(18,21,25,0.97)` | `tokens.css:76` / `theme.ts:66` |
| `--success-bg` light | `rgb(235 248 240 / .93)` | `#ebf8f0` (opaco) | `tokens.css:34` / `theme.ts:53` |
| `--info-bg` light | `rgb(237 244 251 / .93)` | `#edf4fb` (opaco) | `tokens.css:36` / `theme.ts:55` |
| `--warning-bg` light | `rgb(255 245 224 / .93)` | `#fff5e0` (opaco) | `tokens.css:38` / `theme.ts:57` |
| `--danger-bg` light | `rgb(255 238 240 / .93)` | `#ffeef0` (opaco) | `tokens.css:40` / `theme.ts:59` |
| `--glass-fallback` | `#f2f3f4` / `#17191d` | `surface: rgba(242,243,244,0.97)` / `rgba(23,25,29,0.97)` — mismo RGB, alfa inventado | `tokens.css:22,78` / `theme.ts:39,64` |
| Semántica de `--surface` | alias de `--glass-reading` (`tokens.css:53`) | `surface` apunta al fallback opaco (`theme.ts:39,64`) | `tokens.css:53` / `theme.ts:39,64` |
| Superficie de panel | `.panel` usa `--glass-paint` (`globals.css:96`) | `Panel` usa `theme.surface` (`kit.tsx:78`) | `globals.css:96` / `kit.tsx:78` |
| Fondo de input | `--input` = `--glass-form` (`tokens.css:53`; light `rgb(255 255 255 / .38)` `:19`, dark `rgb(7 9 12 / .36)` `:75`) | `TextField` usa `theme.surfaceRaised` (`kit.tsx:162`) | `tokens.css:19,53,75` / `kit.tsx:162` |
| Fondo de badge | `--glass-reading` (`globals.css:88`) | `theme.selected` (`kit.tsx:199`) | `globals.css:88` / `kit.tsx:199` |
| `.button.secondary` | fondo `--input`, borde `--control` (`globals.css:39`) | fondo `transparent`, borde `control` (`kit.tsx:122`) | `globals.css:39` / `kit.tsx:122` |
| `.button.danger` | fondo `--danger-bg`, texto `--danger` (`globals.css:42`) | fondo `--danger`, texto `#ffffff` (`kit.tsx:123`) | `globals.css:42` / `kit.tsx:123` |
| `.button:disabled` | fondo `--raised`, texto `--muted`, borde `--border` (`globals.css:43`) | `opacity: 0.55` (`kit.tsx:136`) | `globals.css:43` / `kit.tsx:136` |
| Foco visible | `outline: 3px solid var(--focus)`, offset 4 px (`globals.css:21`) | sin estilo de foco en el kit (`kit.tsx:129-143`) | `globals.css:21` / `kit.tsx:129-143` |
| Altura de botón | `min-height: 46px` (`globals.css:36`) | `minHeight: target` = 44 (`kit.tsx:231`, `theme.ts:133`) | `globals.css:36` / `kit.tsx:231` |

Decisión ya confirmada por el usuario: corregir los valores móviles a los valores web exactos,
sin compensar con otros colores. Si alguna superficie intermedia hace falta, se deriva de un token
web existente y se nombra; no se inventa un color.

## 3.3 Tokens web ausentes en móvil

| Familia | Valores web exactos | Evidencia |
|---|---|---|
| Escena (light) | `--scene-start: rgb(244 244 244 / clamp(.84, calc(.88 + veil*.24), .99))`; `--scene-middle: rgb(244 244 244 / max(min, clamp(.68, calc(.72 + veil*.24), .92)))`; `--scene-end: rgb(244 244 244 / max(min, clamp(.38, calc(.42 + veil*.24), .62)))` | `tokens.css:26-28` |
| Escena (dark) | mismos canales `rgb(12 18 24 / …)` con `.78/.64/.40` y límites `.74/.60/.36` | `tokens.css:82-84` |
| Velo | `--appearance-veil = (veil-50)/100`; default `veil: 50` → 0 | `frontend/src/lib/appearance.ts:11,32` |
| Alfas resultantes con default | light `.88 / .72 / .42`; dark `.78 / .64 / .40` | `tokens.css:26-28,82-84` + `appearance.ts:32` |
| Escena resuelta con perfil por defecto | light `rgba(244,244,244,.88)`, `rgba(244,244,244,.72)`, `rgba(244,244,244,.42)`; dark `rgba(12,18,24,.78)`, `rgba(12,18,24,.64)`, `rgba(12,18,24,.40)` | `tokens.css:26-28,82-84` + `appearance.ts:11,32` |
| Cristal resuelto con perfil por defecto (`transparency:72` → opacity `.28`) | light primary `rgba(255,255,255,.28)`, secondary `rgba(255,255,255,.20)`, navigation `rgba(255,255,255,.56)`, form `rgba(255,255,255,.38)`, reading `rgba(250,251,252,.91)`, modal `rgba(248,249,250,.86)`, reflection `rgba(255,255,255,.65)`, glint `rgba(255,255,255,.22)`, shadow `rgba(0,0,0,.22)`; dark primary `rgba(7,9,12,.28)`, secondary `rgba(7,9,12,.20)`, navigation `rgba(10,13,17,.56)`, form `rgba(7,9,12,.36)`, reading `rgba(18,21,25,.91)`, modal `rgba(22,25,29,.86)`, reflection `rgba(255,255,255,.12)`, glint `rgba(255,255,255,.065)`, shadow `rgba(0,0,0,.38)` | `tokens.css:16-25,72-80` + `appearance.ts:11,29` |
| Pisos por fondo alterno | light middle `.74`, end `.56`; dark middle `.74`, end `.68` | `tokens.css:156` |
| Cristal light | `--glass-primary rgb(255 255 255 / var(--appearance-opacity, .28))`, secondary `.20`/calc, navigation `.56`/calc, form `.38`, modal `.86`, reflection `.65`, glint `.22`, shadow `.22` | `tokens.css:16-25` |
| Cristal dark | canales `rgb(7 9 12 / …)`, navegación `rgb(10 13 17 / …)`, form `.36`, modal `.86`, reflection `.12`, glint `.065`, shadow `.38` | `tokens.css:72-80` |
| Pasteles light | rose `rgb(247 213 192 / .42)`, mint `rgb(211 238 224 / .42)`, cream `rgb(244 231 204 / .42)`, blue `rgb(214 229 242 / .42)` | `tokens.css:29-32` |
| Pasteles dark | rose `rgb(172 113 80 / .18)`, mint `rgb(94 157 127 / .18)`, cream `rgb(163 143 91 / .18)`, blue `rgb(109 139 167 / .18)` | `tokens.css:85-88` |
| Aliases | `--glass`, `--rail`, `--input`, `--surface`, `--glass-edge` | `tokens.css:53-54` |
| Composición de superficie | `--glass-paint` y `--shadow` | `tokens.css:50-51` |
| Otros | `--hover`, `--brand-hover`, `--in-oklab` | `tokens.css:13,42,49,140` |

Uso real de escena en web: capa fija `body::before` con `linear-gradient(100deg …)`
sobre `url("/images/study-background.webp") center / cover`
(`frontend/src/app/globals.css:8`) y capa equivalente del landing
(`frontend/src/components/landing.module.css:15`). No hay imagen por tarjeta
(`frontend/src/app/globals.css:7`).

### Fase 1 aplicada

- `mobile/assets/images/study-background.webp` es copia byte a byte de
  `frontend/public/images/study-background.webp` (1536×1024, 62 294 bytes).
  `expo-image` SDK 58 declara soporte WebP en Android, iOS y web
  (`docs.expo.dev/versions/v58.0.0/sdk/image.md`). La imagen va **debajo** del degradado;
  `contentFit="cover"` reproduce `center / cover`.
- `SceneBackground` usa `expo-linear-gradient` SDK 58 con
  `locations=[0.03,0.48,1]`. La documentación de `LinearGradientPoint` exige coordenadas
  entre 0 y 1, así que la línea centrada del `100deg` web se recorta a
  `start=[0,0.4118]`, `end=[1,0.5882]` (misma pendiente `.1763`). El par propuesto
  `[0,0] → [1,.1763]` conservaba el ángulo pero desplazaba el degradado hacia arriba.
- Los tokens `scene-*`, `glass-*` y pasteles están en `mobile/src/constants/theme.ts` con
  los valores resueltos del perfil por defecto. No se usa `expo-blur` ni `backdrop-filter`.
- Catálogo mínimo: `mobile/src/app/dev/kit.tsx`, protegido con `__DEV__`; devuelve `null`
  en compilaciones EAS y no agrega rutas ni acciones a producción.

**Aviso de legibilidad, sin cambiar los alfas:** con `--scene-end` light `.42`, un pixel
oscuro de la foto (canal 40) compone `0.42·244 + 0.58·40 ≈ 126`; el texto `#202124`
(`globals.css:6`) contra `126` da contraste ≈ **4.01:1**, por debajo de 4.5:1 para texto
normal (`globals.css:6,24-28`). No se ajustó el token: el texto largo debe ir dentro de
`Panel`/`glass-reading` en las fases de pantallas, igual que `.academic-reading`
(`globals.css:10`).

### Fase 2 aplicada — autenticación

- `AuthScreen` reproduce la tarjeta del web (eyebrow `SIARE Académico`, título e intro) sobre el
  mismo `Panel` de la Fase 1: `mobile/src/components/ui/auth.tsx:64-87`; fuente
  `frontend/src/components/layout/auth-shell.tsx:8`,
  `frontend/src/components/layout/shells.module.css:67-68`. En `/login` y `/registro` se usa
  `fixed`: sin scroll en reposo, `KeyboardAvoidingView behavior="padding"` y scroll sólo si la
  altura es < 780, `fontScale > 1.1` o el teclado está visible
  (`auth.tsx:49,56,64-73`; `mobile/src/components/ui/kit.tsx:58-82`). Guía verificada:
  `https://docs.expo.dev/guides/keyboard-handling.md`; `useWindowDimensions` en RN 0.88
  (`mobile/package.json:29`). Por pedido del usuario se omiten en `fixed` el bloque de marca y el
  pie `Un espacio para aprender, a tu ritmo.` para que el formulario entre sin scroll; el pie
  sigue en `/recuperar` y `/mfa`. La configuración de API de `/login` queda detrás de un
  `IconButton` con `accessibilityLabel` `Configuración de la API` (`mobile/src/app/login.tsx:54-61`);
  la URL vigente se muestra en `/configuracion` (`mobile/src/app/configuracion.tsx:91`).
- `/login` usa los textos del web: `Qué bueno verte de nuevo`, `Inicia sesión para entrar a tus
  materias.`, `Correo electrónico`, hint de contraseña, `Iniciar sesión`, `¿Es tu primera visita?`,
  `Crea tu cuenta` y `Olvidé mi contraseña` (`mobile/src/app/login.tsx:55-56,74,88,103,109-113`;
  `frontend/src/app/login/page.tsx:11`, `frontend/src/components/auth-form.tsx:39-43`). El aviso
  posterior al registro usa el texto del query `registro=1` (`login.tsx:67-69`;
  `frontend/src/app/login/page.tsx:12`).
- El estado ocupado conserva el texto web `Un momento…` en vez de reemplazarlo por un spinner:
  `mobile/src/components/ui/kit.tsx:295-302,344-349`; `frontend/src/components/auth-form.tsx:41`.
- `/registro` usa `Crea tu cuenta`, `Tres datos para comenzar tu espacio de aprendizaje.`, hint
  literal de 15 a 1024 caracteres y `¿Ya tienes una cuenta? / Inicia sesión`
  (`mobile/src/app/registro.tsx:58,74,88,103,107-111`; `frontend/src/app/registro/page.tsx:9`,
  `frontend/src/components/auth-form.tsx:38-42`). El aviso de vinculación del web queda en
  `registro.tsx:115-117` (`frontend/src/app/registro/page.tsx:10`).
- `/recuperar` es pantalla normal: solicita `POST /auth/password-reset/request` con
  `auth: false` y muestra el `message` del servidor (`mobile/src/app/recuperar.tsx:27-45,52-74`;
  `docs/openapi.json:2104`, `frontend/src/components/password-recovery-form.tsx:29,41`). La
  confirmación con token del hash no se simula en nativo (`PARIDAD_WEB.md` Parte 4.1).
- `/mfa` alinea los textos de enrolamiento, confirmación y verificación del web, incluidos
  `Clave de configuración (solo se muestra ahora)`, `Código de tu nueva aplicación`,
  `Confirmar y activar MFA`, `Código de tu aplicación autenticadora`, `Verificar segundo factor`,
  `Usar un código de recuperación`, `Guarda tus códigos de recuperación` y
  `Ya guardé los códigos · continuar` (`mobile/src/app/mfa.tsx:41-58,139,163,177,215`;
  `frontend/src/components/mfa-panel.tsx:22-25,89-99`). No se dibuja QR: se muestra la clave manual
  que el propio web ofrece (`mfa-panel.tsx:22,24`).
- Google/GitLab se muestran con las etiquetas literales del web (`Continuar con Google`,
  `Continuar con GitLab`), sin acción y con `En desarrollo`. Para que `/login` y `/registro` no
  scrolleen, los dos botones deshabilitados se compactaron en una sola línea de texto; antes eran
  dos `Button` con un `Hint` cada uno: `mobile/src/components/ui/auth.tsx:93-102`;
  `frontend/src/components/federated-login.tsx:37-42`; decisión en
  `docs/CONTRATO_API_MOBILE.md:19,136`.

## 3.4 Botones SIARE: valores web que deben conservarse

| Variante | Fondo | Texto | Borde | Evidencia |
|---|---|---|---|---|
| primary | `--brand` `#f58136` | `--on-brand` `#202020` | `--link` (`#642908` light / `#ffc393` dark) | `globals.css:37` + `tokens.css:9,42,65` |
| primary hover | `--brand-hover` `#ff954f` | — | — | `globals.css:38` + `tokens.css:42` |
| secondary | `--input` | `--color-foreground` | `--control` | `globals.css:39` |
| secondary hover | `--soft` (`--selected`) | — | `--accent` | `globals.css:40` + `tokens.css:56` |
| subtle | transparent | `--color-muted` | transparent | `globals.css:41` |
| danger | `--danger-bg` | `--danger` | `--danger` | `globals.css:42` |
| disabled | `--raised` | `--muted` | `--border` | `globals.css:43` |
| pressed | `inset 0 0 0 2px var(--accent)` | — | — | `globals.css:219` |
| aria-pressed secondary | `--selected` | `--text` | `--accent` | `globals.css:218` |

No se cambian colores, textos ni variantes; solo se ajusta el tamaño táctil y el espaciado.

---

# Parte 4 — Pantallas/secciones sin endpoint real

| Superficie | Evidencia | Conducta acordada |
|---|---|---|
| `/inicio` (tarjetas y textos del dashboard) | Contenido estático en `frontend/src/app/(student)/inicio/page.tsx:10-12`; único dato es `requireStudent()` (`:9`) | Mostrar como **En desarrollo** si se traslada |
| Pestañas `Fuentes`/`Aprendizaje`/`Estudio` | Cambian panel local: `frontend/src/components/layout/workspace-shell.tsx:10` | Igual |
| Herramientas `Lectura documental`, `Quiz y Crucigrama`, `Editor de banco`, `Consultar intentos` | Etiquetas de `state.tool`, no rutas: `frontend/src/components/subject-workspace.tsx:54` | Igual |
| Listado completo de intentos | No existe; texto literal en `frontend/src/components/activity-panel.tsx:88`. Sí existe consulta por ID en `:67` | Igual |
| Generación automática de banco desde PDF/Word/diapositivas | Pendiente de ML; texto en `frontend/src/components/activity-bank-editor.tsx:74` | Igual |
| `/configuracion/apariencia` | Sin fetch Spring; `frontend/src/components/appearance-settings.tsx:4-36`, `frontend/src/lib/appearance.ts:1` | **Pendiente, factible con almacenamiento local**; no se implementa en esta fase |
| Error global y 404 | Sin endpoint Spring: `frontend/src/app/error.tsx:9-11`, `frontend/src/app/not-found.tsx:4-5` | Pantallas normales con los textos del web, **sin etiqueta `En desarrollo`** |
| Loadings y root layout | Sin endpoint Spring: `frontend/src/app/(student)/administracion/loading.tsx:2`, `frontend/src/app/(student)/sesiones/loading.tsx:2` | Igual |
| Avisos OIDC en `/login` | Vienen de query params y política local: `frontend/src/app/login/page.tsx:12-15`, `frontend/src/lib/oidc-policy.ts` | No simular |
| Login federado Google/GitLab | `frontend/src/components/federated-login.tsx:9-42`; en Spring existen `GET /auth/oidc/providers`, `POST /auth/oidc/start` y `POST /auth/oidc/complete` (`docs/openapi.json:2206,2263,2327`), pero el flujo usa callback web fijo y cookies BFF (`docs/CONTRATO_API_MOBILE.md:19,136`) | Mostrar como en la web pero **deshabilitado** con etiqueta `En desarrollo`, sin acción |
| Calendario, notificaciones, logros/rachas, gamificación | Búsqueda en `frontend/` sin coincidencias para `calendario|calendar|agenda|notific|notification|logro|racha|gamific`. Lo que existe es progreso de carga (`frontend/src/components/subject-documents.tsx:122-123`) y preguntas respondidas (`frontend/src/components/activity-player.tsx:82`) | **Fuera de alcance**: no existe en la web, no se agrega ni se marca `En desarrollo` (decisión del usuario 23/11/2026) |

Límite local de subida `GET /api/files/limits` no es Spring
(`frontend/src/app/api/files/[...path]/route.ts:54`); en móvil el límite está embebido en
`mobile/src/lib/documents.ts:9` (15 MiB).

## 4.1 Estado funcional de pantallas restantes

Verificado contra `docs/openapi.json` v0.5.0 (`docs/openapi.json:5`).

| Pantalla | Estado | Evidencia |
|---|---|---|
| `/recuperar` — solicitud | **Funcional en móvil** | `POST /auth/password-reset/request` (`openapi.json:2104`); el formulario web la expone en `password-recovery-form.tsx:29,41-43` |
| `/recuperar/confirmar` — confirmación | **Depende del enlace web** | `POST /auth/password-reset/complete` (`openapi.json:2155`) existe, pero el token se lee del hash de la URL (`password-recovery-form.tsx:20`) y el enlace nativo sigue pendiente (`docs/CONTRATO_API_MOBILE.md:80`). No se simula una pantalla nativa de confirmación |
| `/seguridad` — MFA e identidades | **Funcional** | `GET /users/me/mfa` (`openapi.json:1660`), enroll/confirm/disable/recovery (`:1700,1750,1800,1850`), `GET/DELETE /users/me/identities` (`:2469,2525`), `POST /users/me/identities/start` (`:2406`) |
| `/seguridad` — OIDC nativo | **En desarrollo** | Callback web fijo + cookies BFF (`docs/CONTRATO_API_MOBILE.md:19,136`); el acuerdo nativo requiere diseño y pruebas adicionales |
| `/sesiones` | **Funcional** | `GET /users/me/sessions` (`openapi.json:368`), `DELETE /users/me/sessions/{id}` (`:414`), `POST .../revoke-others` (`:468`) y `POST .../revoke-all` (`:511`) |
| `/administracion` | **Funcional** | `GET /admin/overview` (`openapi.json:554`), `/admin/users` (`:597`), `/admin/users/{id}/access` (`:665`), `/admin/scopes` (`:729`), `/admin/audit` (`:826`), `/admin/parameters/public-registration` (`:894`) |
| `/configuracion/apariencia` | **Pendiente, factible con almacenamiento local** | Sin endpoint Spring; preferencias en `localStorage` (`frontend/src/lib/appearance.ts:1`, `frontend/src/lib/appearance-store.ts:4-5`). No se implementa en esta fase |
| Error global y 404 | **Pantalla normal** | Sin endpoint Spring, pero con los textos exactos del web: `No pudimos cargar este espacio`, `El servicio puede estar temporalmente ocupado…`, `Volver a intentar`, `Ir a iniciar sesión` (`error.tsx:11`); `No encontramos esta página`, `Comprueba la dirección…`, `Volver a mi inicio` (`not-found.tsx:5`). Sin etiqueta `En desarrollo` ni acción simulada |
| Actividades / Quiz / Crucigrama en móvil | **En desarrollo** | Las cinco operaciones H3 están en `docs/openapi.json:2582,2674,2775,2858,2951` y la web las consume (`docs/H4_FRONTEND.md:47`), **pero el contrato para desarrollo móvil NO está aprobado por el líder**: `docs/CONTRATOS_EQUIPO.md:235` exige cierre del líder antes del desarrollo móvil y `:241` aclara que aparecer en el documento no equivale a aprobación; `docs/CONTRATO_API_MOBILE.md:140` aún las declara inexistentes (documento desactualizado frente a OpenAPI v0.5.0). No prometer resultados de quiz ni crucigramas |

---

# Parte 5 — Matriz de paridad pantalla por pantalla

Leyenda: **Sí** = mismo propósito y mismo endpoint de datos; **Parcial** = mismo propósito pero
incompleto o con estructura distinta; **No** = no existe en ese lado; **Solo local** = sin endpoint.

| Web | Móvil | Estado | Diferencia concreta con evidencia |
|---|---|---|---|
| `/` landing (`app/page.tsx:11`) | Sin equivalente; `/` es portal de arranque (`mobile/src/app/index.tsx:12`) | **No** | Web tiene logo, pasos y health (`page.tsx:19,31-37`); móvil solo spinner y redirect (`index.tsx:16-26`) |
| `/login` | `/login` (`mobile/src/app/login.tsx:55-56`) | **Parcial** | Web y móvil comparten título, intro, `Correo electrónico`, hint, `Iniciar sesión`, `Crea tu cuenta` y `Olvidé mi contraseña` (`login/page.tsx:11`, `auth-form.tsx:39-43`; `mobile/login.tsx:74,88,103,109-113`). Sigue siendo móvil-only la configuración de API (`login.tsx:59-64`) y el federado queda deshabilitado con `En desarrollo` (`docs/CONTRATO_API_MOBILE.md:19,136`) |
| `/login/mfa` | `/mfa` (`mobile/src/app/mfa.tsx:124`) | **Parcial** | Web muestra QR en canvas (`mfa-panel.tsx:19,23`); móvil muestra la clave manual del mismo panel (`mfa.tsx:139`, `mfa-panel.tsx:24`). Los textos de verificación, enrolamiento y códigos coinciden (`mfa.tsx:41-58,163,177,215`; `mfa-panel.tsx:89-99`). La gestión posterior sigue en `/seguridad` (`mfa-panel.tsx:105-110`) |
| `/registro` | `/registro` (`mobile/src/app/registro.tsx:58`) | **Parcial** | Mismo `POST /auth/register` y mismos textos de título, intro, campos, hint y enlace (`registro/page.tsx:9-10`, `auth-form.tsx:38-42`; `mobile/registro.tsx:58,74,88,103,107-111`); federado deshabilitado con etiqueta `En desarrollo` |
| `/recuperar`, `/recuperar/confirmar` | `/recuperar` (`mobile/src/app/recuperar.tsx:52`) | **Parcial** | La solicitud usa `POST /auth/password-reset/request` y el texto del web (`mobile/recuperar.tsx:27-45,58-74`; `password-recovery-form.tsx:29,41`; `openapi.json:2104`). La confirmación sigue ligada al enlace web con token en el hash (`password-recovery-form.tsx:20`) y al enlace nativo pendiente (`CONTRATO_API_MOBILE.md:80`); no se simula |
| `/sesion/renovar` | No (refresh implícito) | **Parcial** | Web pantalla explícita (`session-renewal.tsx:16-22`); móvil renueva en cliente (`mobile/src/lib/api/client.ts:213`) sin UI |
| `/inicio` | `/inicio` (`mobile/src/app/inicio.tsx:11`) | **Parcial** | Web: 3 tarjetas estáticas + acciones (`inicio/page.tsx:10-12`); móvil: lista real de hasta 5 materias (`mobile/inicio.tsx:95-106`). Móvil tiene más datos; web tiene más copy |
| `/materias` | `/materias` (`mobile/src/app/materias/index.tsx:14`) | **Parcial** | Web: búsqueda, 3 filtros, grilla, estados vacíos (`subjects-list.tsx:27-38`); móvil: 2 filtros, sin búsqueda, lista (`mobile/materias/index.tsx:51-89`) |
| `/materias/nueva` | `/materias/nueva` (`mobile/src/app/materias/nueva.tsx:11`) | **Parcial** | Mismo `POST /subjects`; web `Nombre de la materia` + hint (`subject-form.tsx:36-37`), móvil `Nombre` + `Descripción (opcional)` (`mobile/features/subjects/SubjectForm.tsx:58-69`) |
| Edición en `Dialog` dentro de `/materias/[id]` (`subject-workspace.tsx:5,49`) | `/materias/[id]/editar` (`mobile/src/app/materias/[id]/editar.tsx:9`) | **Parcial** | Mismo `PATCH /subjects/{id}`; móvil necesita ruta propia por navegación nativa |
| `/materias/[id]` workspace de 3 columnas (`subject-workspace.tsx:4,45-54`) | `/materias/[id]` detalle + documentos (`mobile/src/app/materias/[id]/index.tsx:15`) | **Parcial** | Web expone Fuentes/Aprendizaje/Estudio y herramientas (`workspace-shell.tsx:10`, `subject-workspace.tsx:54`); móvil solo detalle y lista de documentos (`:104-163`). Faltan lectura, banco, quiz, crucigrama, intentos y recuperación académica |
| Visor de texto embebido (`subject-documents.tsx:104`) | `/materias/[id]/documento/[documentId]` (`mobile/.../[documentId].tsx:13`) | **Parcial** | Mismo `GET /documents/{id}/text`; móvil separa la ruta y no tiene descarga ni preview de fragmentos con citas |
| `/seguridad` | `/seguridad` (`mobile/src/app/seguridad.tsx:3`) | **En desarrollo** | Web MFA + identidades (`seguridad/page.tsx:11-14`); la ruta móvil es placeholder honesto, sin acciones simuladas |
| `/sesiones` | `/sesiones` (`mobile/src/app/sesiones.tsx:3`) | **En desarrollo** | Web `GET /users/me/sessions` y revocaciones (`sessions-panel.tsx:20,42,43,51`); la ruta móvil es placeholder honesto |
| `/administracion` | `/administracion` (`mobile/src/app/administracion.tsx:3`) | **En desarrollo** | Web `GET /admin/overview` y panel (`administracion/page.tsx:8`, `administration-panel.tsx:30`); solo se ofrece en el panel de cuenta a `ADMIN`/`SUPERADMIN` |
| `/configuracion/apariencia` | `/configuracion/apariencia` (`mobile/src/app/configuracion/apariencia.tsx:3`); `/configuracion` sigue siendo la API (`mobile/src/app/configuracion.tsx:15`) | **Pendiente** | Web controla tema/fondo/cristal/velo (`appearance-settings.tsx:17-36`); móvil solo cambia la URL de la API (`:83-131`). Factible con almacenamiento local; no se implementa en esta fase |
| Error global y 404 | No | **No (rutas aún no creadas)** | Web `error.tsx:11`, `not-found.tsx:5`. Se crearán como pantallas normales con esos textos, sin etiqueta `En desarrollo` |
| Sin equivalente | `/` gate de sesión (`mobile/src/app/index.tsx:12`) | **No (solo móvil)** | Necesario por arranque nativo; no es pantalla de contenido |
| Sin equivalente | `Configuración de la API` en login e inicio (`mobile/src/app/login.tsx:112`, `mobile/src/app/inicio.tsx:118`) | **No (solo móvil)** | Requerido para distribuir el APK sin PC |
| Calendario / notificaciones / logros / gamificación | No en ninguno | **Fuera de alcance** | No existen en la web; no se agregan ni se marcan `En desarrollo` (decisión del usuario 23/11/2026); ver Parte 4 |

## Prioridad derivada de la matriz (para las fases siguientes)

1. **Fase 1 — sistema visual base**: corregir los valores de la Parte 3.2, incorporar escena/cristal/pasteles
   de la Parte 3.3 sin blur y alinear botones con la Parte 3.4. El fondo usa `expo-linear-gradient`
   con los valores resueltos del perfil por defecto y `locations` `0.03 / 0.48 / 1`.
2. **Autenticación — aplicada**: textos/estados de `/login`, `/registro` y `/login/mfa` traídos sin
   tocar `session.tsx`, `SecureStore` ni el cliente HTTP. Login federado deshabilitado y etiquetado
   `En desarrollo`, sin acción. `/recuperar` agregado solo para la solicitud.
3. **Inicio y navegación**: decidir si el `/inicio` web estático se replica como **En desarrollo** o se
   conserva el panel de materias real; no inventar datos.
4. **Materias**: búsqueda/filtros de `subjects-list.tsx:27-38` y estados de `subject-documents.tsx:11`.
5. **Documentos**: vista de texto, estados y warnings, sin inventar fragmentos ni descarga simulada.
6. **Pantallas restantes**: seguridad, sesiones y administración como **Funcional** según
   Parte 4.1; recuperar con solicitud funcional y confirmación ligada al enlace web; apariencia
   **Pendiente** (factible local); error/404 como pantallas normales con los textos del web;
   actividades/quiz **En desarrollo** sin contrato aprobado para móvil. Calendario,
   notificaciones y logros quedan **fuera de alcance**. Entrega: 25/11/2026.

Fase 1 implementada en `mobile/**`: tokens exactos, `SceneBackground` con la foto del web,
primitivas ajustadas y catálogo `__DEV__`. Lint, typecheck y tests se ejecutan como
verificación del cambio.
