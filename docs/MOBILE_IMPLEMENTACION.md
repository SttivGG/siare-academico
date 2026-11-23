# Implementación móvil — SIARE Académico

Estado del entregable del integrante 2. El cliente vive en `mobile/`; este documento describe cómo
arrancarlo, cómo verificarlo y qué falta para darlo por terminado. La URL de la API es la única
configuración pública que se distribuye en la APK.

## 1. Alcance implementado

| Bloque | Qué quedó en el código |
| --- | --- |
| Sesión | Registro, login local, refresh rotatorio con una sola renovación en curso, logout con revocación remota y limpieza local. |
| MFA | Verificación TOTP durante el login, alta del factor desde la app muestra la semilla `otpauth://`, confirmación con códigos de recuperación de un solo uso y recuperación por código. |
| Materias | Lista activa/archivada, alta, edición y archivado. No existe DELETE ni desarchivado en el contrato. |
| Documentos | Lista por materia, selección y carga multipart, estado (`UPLOADED`/`PROCESSING`/`READY`/`FAILED`), extracción con clave de idempotencia y lectura de texto por fragmentos. |
| Errores | Manejo de 400/401/403/404/409/413/415/429/500/503 desde `status` y `code`, nunca desde el texto. |
| Diseño | Tokens visuales y copy derivados de `frontend/`, fuente Urbanist, panel único con navegación inferior fija (breakpoint `≤700px` del web) y targets táctiles de 44 dp. |

Fuera de alcance, por decisión de equipo: OIDC nativo, actividades/quiz, progreso/ML, modo offline y
gestión MFA posterior desde ajustes.

## 2. Frontera de integración

El cliente habla **directamente con Spring**, con `Authorization: Bearer`. No usa `/api/bff`, no
envía cookies ni cabeceras CSRF de Next. Los contratos de referencia son `docs/openapi.json` (v0.5.0)
y `docs/CONTRATO_API_MOBILE.md`; el frontend web se usó solo como referencia visual.

### Endpoints que consume la app

| Método y ruta | Uso en la app |
| --- | --- |
| `POST /api/v1/auth/register` | Alta de cuenta; no abre sesión. |
| `POST /api/v1/auth/login` | Devuelve sesión o desafío MFA. |
| `POST /api/v1/auth/refresh` | Rotación del refresh, sin Bearer. |
| `POST /api/v1/auth/logout` | Revoca la sesión actual. |
| `POST /api/v1/auth/mfa/enroll`, `.../confirm`, `.../verify`, `.../recover` | Alta, confirmación, verificación y recuperación del segundo factor. |
| `GET /api/v1/users/me`, `/users/me/identity` | Perfil y rol tras login o restauración. |
| `GET /api/v1/subjects` | Lista de materias, incluidas archivadas. |
| `POST /api/v1/subjects` | Crear materia. |
| `GET /api/v1/subjects/{id}` | Detalle de materia. |
| `PATCH /api/v1/subjects/{id}`, `PATCH /api/v1/subjects/{id}/archive` | Editar y archivar. |
| `POST /api/v1/subjects/{subjectId}/documents` | Subida multipart, parte `file`. |
| `GET /api/v1/subjects/{subjectId}/documents` | Lista de documentos. |
| `GET /api/v1/documents/{documentId}` | Estado del documento. |
| `POST /api/v1/documents/{documentId}/process` | Extracción, con `Idempotency-Key`. |
| `GET /api/v1/documents/{documentId}/text` | Texto y fragmentos. |

## 3. Requisitos y versiones

- Node `24.22.2` (guía de Expo SDK 58: `^22.13.0 || ^24.3.0 || >=26.0.0`). En esta máquina está aislado
  en `%LOCALAPPDATA%\node24\node-v24.22.2-win-x64`; el Node global no se tocó.
- Expo SDK 58 (`expo ~58.0.26`), React Native 0.88.1, Expo Router, TypeScript estricto.
- Android: emulador con `adb` o dispositivo físico. Para la APK de preview hace falta una cuenta de Expo.

## 4. Arrancar la app en desarrollo

```powershell
cd mobile
npm install
cp .env.example .env           # opcional: el valor por defecto ya es http://127.0.0.1:8180
npm start
```

En otra terminal, con el stack levantado y un dispositivo conectado:

```powershell
adb devices
adb -s SERIAL reverse tcp:8180 tcp:8180
adb -s SERIAL reverse --list
```

Levantar el stack con los controles oficiales del repo (sin borrar volúmenes ni regenerar claves):

```powershell
./scripts/Start-Siare.ps1 -SkipBuild
./scripts/Test-Siare.ps1
```

### Configuración de `EXPO_PUBLIC_API_URL`

`mobile/src/lib/config.ts` valida y normaliza el valor. Reglas:

- Sin variable, usa `http://127.0.0.1:8180` (pensado para `adb reverse`).
- HTTPS se acepta en cualquier host; HTTP **solo** en `127.0.0.1`, `localhost`, `::1` o `10.0.2.2`.
- Se rechazan credenciales en la URL, parámetros de consulta, fragmentos y espacios internos.
- El valor se incrusta en el bundle. Nunca pongas tokens, contraseñas ni secretos en `EXPO_PUBLIC_*`.

Para un teléfono físico **no** sirve `127.0.0.1`: necesitas un endpoint HTTPS con certificado válido,
por ejemplo un túnel temporal hacia el puerto publicado del PC:

```powershell
cloudflared tunnel --url http://127.0.0.1:8180
# usa el https://<host>.trycloudflare.com que imprima como EXPO_PUBLIC_API_URL
```

No se habilitó `cleartextTraffic` global: una APK de release no debe enviar credenciales por HTTP.

## 5. Verificaciones ejecutadas

```powershell
cd mobile
npm run typecheck    # tsc --noEmit
npm run lint         # eslint .
npm test             # 27 pruebas, 3 suites
npx expo export --platform android --output-dir .export-check
```

Última ejecución: **27/27 pruebas en verde**, lint y typecheck sin errores y export Android correcto
(el export se borra después; no se versiona).

Las pruebas cubren, con `fetch` y almacenamiento **simulados**:

- orden de petición y persistencia del refresh al hacer login;
- 401 → refresh → reintento con el nuevo access y el nuevo refresh ya guardado;
- renovación única compartida por tres peticiones concurrentes;
- refresh rechazado, refresh con almacenamiento fallido y aviso de pérdida de sesión;
- logout con revocación confirmada y sin red;
- mapeo de errores y campos de validación;
- validación de URL de la API;
- políticas de documentos (tamaño, extensiones, MIME, mensajes y claves de idempotencia).

### Lo que NO se verificó

| Ítem | Situación real |
| --- | --- |
| Login/MFA/materias/documentos contra Spring desde React Native | **No ejecutado.** Las peticiones de las pruebas son mocks; no hubo credenciales ni cuenta sintética creada para este bloque. |
| Stack Docker al cierre de este bloque | Los contenedores estaban apagados: `compose ps` sin servicios y `127.0.0.1:3100` / `:8180` sin respuesta. En revisiones anteriores estuvo healthy, pero eso no acredita este código. |
| APK generada e instalada | **Pendiente.** No hay build de EAS todavía. |
| Dispositivo real, permisos de selección de archivos y túnel HTTPS | **Pendiente.** |
| Subida de un archivo real y extracción de texto real | **Pendiente.** |

## 6. APK con EAS cloud (perfil preview)

`mobile/eas.json` define el perfil `preview` con `android.buildType: "apk"` y el entorno `preview`.
`mobile/app.json` ya fija el paquete `com.siare.academico` y `versionCode: 1`. No se crearon los
directorios `android/` ni `ios/`: Expo los genera.

**Estos comandos los ejecutás vos**, porque requieren tu cuenta de Expo:

```powershell
cd mobile
npm ci
npx eas-cli@latest login
npx eas-cli@latest init                      # si el proyecto aún no está vinculado; actualiza app.json

# 1) Dejá corriendo el túnel HTTPS en otra terminal y copiá su URL:
#    cloudflared tunnel --url http://127.0.0.1:8180

# 2) Cargá la URL en el entorno preview de Expo (no en un archivo del repo):
npx eas-cli@latest env:set --name EXPO_PUBLIC_API_URL --value "https://TU-HOST-TUNNEL" --environment preview --visibility plaintext
npx eas-cli@latest env:list --environment preview

# 3) Compilar la APK en la nube:
npx eas-cli@latest build --profile preview --platform android
```

Si no seteás la variable, la APK lleva el valor por defecto `http://127.0.0.1:8180` y **no va a
conectar** desde un teléfono. Después de cada cambio de túnel hay que repetir `env:set` y el build.

Instalación:

- Emulador: `npx eas-cli@latest build:run -p android --latest`.
- Teléfono: abrir en el dispositivo la URL de descarga que imprime EAS, o `adb install archivo.apk`.

## 7. Pendientes para cerrar el entregable

1. Ejecutar los comandos de EAS y conservar el enlace de la APK y el build ID.
2. Prueba en dispositivo real con el túnel HTTPS: login, MFA (si aplica), alta/edición/archivado de
   materia, subida de PDF/DOCX/PPTX/PNG, estado y texto.
3. Verificar el reintento del refresh tras cerrar y reabrir la app, y el logout sin red.
4. Revisión de diseño e integración con el líder antes del PR a `main`.

## 8. Propuestas para el líder (backend / contrato)

- Publicar un **endpoint HTTPS de desarrollo** documentado (o un procedimiento de túnel aprobado) para
  que las APK preview puedan conectarse sin habilitar cleartext global ni certificados permisivos.
- Documentar el estado exacto de `GET /documents/{id}/text` mientras el documento no está `READY` y el
  significado de un 409, para que el cliente pueda distinguir "esperar" de "reprocésalo".
- Confirmar que repetir `POST /documents/{id}/process` con el mismo `Idempotency-Key` es seguro y
  devuelve el mismo resultado, tal como presupone el reintento de la pantalla de documento.
- Aceptar `Retry-After` en 429 para que el cliente espere el tiempo indicado en vez de un valor fijo.
- Si se quiere desarchivar desde la app, hace falta un endpoint nuevo: hoy `PATCH .../archive` es
  definitivo.
- Las rutas de actividades ya existen en `openapi.json` 0.5.0; quedaron fuera del MVP móvil y conviene
  planear su incorporación en una siguiente entrega.

## 9. Seguridad y repositorio

- Solo se versiona `mobile/.env.example`. `mobile/.env` está ignorado por `.gitignore` del repo.
- El access token vive en memoria; el refresh token se guarda con `expo-secure-store` (Keystore en
  Android). No hay logs de tokens ni credenciales en URL.
- No se agregaron secretos, claves, certificados ni `.env` al repositorio.
