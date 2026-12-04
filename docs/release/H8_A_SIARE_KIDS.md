# H8-A · SIARE Kids

TaskUP Aventura se abre en `/kids` bajo el layout autenticado de SIARE. El enlace Kids conserva su posición entre Mis materias y Sesiones, con colores por letra, gamepad, estrellas y movimiento opcional. El iframe muestra la interfaz original del juego.

## Autoría y procedencia

El desarrollo original es de **maicol438**. El autor autorizó expresamente al equipo de SIARE Académico a incorporar, reproducir, adaptar, distribuir y desplegar el código fuente y los recursos del juego, con reconocimiento de autoría. La autorización identifica al autor por su cuenta de GitHub. [Autorización en el PR #23](https://github.com/SttivGG/siare-academico/pull/23#issuecomment-7399400702).

La fuente fijada es `9070c1ec0b1bbbc1ab1ebf6f5df93ca27808a983`, con árbol `030e474beb55e359a9bf12fe2171f8d4312ddb61`. El commit de importación `83ad22c1b7d569785863add78707530cfe3eadfd` conserva el árbol completo. El árbol `client/` de la integración tiene el mismo hash que el import, `29777417023133cbd72e75ad4e4852b34a1602d2`. Las adaptaciones están en el servidor de TaskUP, el contenedor y el código de integración de SIARE. Chispa, sonidos, animaciones, vestuario, guías, misiones, biblioteca y reglas de progresión se sirven desde el cliente original. [Commit original](https://github.com/maicol438/TaskUP-AVENTURA/commit/9070c1ec0b1bbbc1ab1ebf6f5df93ca27808a983).

| Mundo | Niveles | Preguntas |
| --- | ---: | ---: |
| Matemáticas | 3 | 15 |
| Lenguaje | 3 | 15 |
| Ciencias | 3 | 15 |
| Optimización | 4 | 20 |
| Total | 13 | 65 |

Cada nivel tiene cuatro preguntas en Aventura y una en Auditoría. Quiz reutiliza las cuatro de Aventura con cronómetro.

## Arquitectura y límites de confianza

- Next.js autentica al estudiante con el mecanismo habitual de SIARE. Solo el servidor de Next genera una URL `http://k-<partición>.localhost:3147/`. La partición deriva del identificador interno con HMAC y una clave exclusiva del frontend. La URL lleva únicamente el identificador opaco. El iframe usa `sandbox` con permisos para scripts, formularios y su propio origen, y `referrerPolicy="no-referrer"`.
- Las cookies y credenciales de SIARE pertenecen a `127.0.0.1`. El juego usa hosts diferentes y accede únicamente a su propia API y WebSocket. SIARE restringe `frame-src` a los hosts de Kids y prohíbe que se enmarque `/kids`. TaskUP permite un único ancestro, el origen configurado de SIARE, y omite `X-Frame-Options` en el documento de entrada. Conserva los encabezados de Helmet en el resto de las respuestas.
- El navegador separa el progreso de invitado, caché y sesión de TaskUP por origen. Cerrar sesión desde el menú de SIARE retira el iframe de las otras pestañas abiertas de Kids mediante `BroadcastChannel`. Al volver con el mismo estudiante, su origen y progreso local se recuperan. Borrar datos del navegador elimina el progreso de invitado.
- Las cuentas de TaskUP siguen siendo independientes. El usuario elige un nombre y una contraseña de TaskUP. El registro importa el progreso de invitado de esa partición. El nombre queda indexado dentro de la partición y tanto la API como Socket.IO verifican la audiencia del JWT de TaskUP. MongoDB conserva progreso y texto extraído de los PDF vinculados al dueño. Cerrar SIARE desmonta Kids, pero no cierra la sesión propia de TaskUP dentro de la partición del estudiante. Esa sesión se puede cerrar en el perfil de TaskUP.
- La partición opaca separa las sesiones normales de estudiantes en un mismo perfil. Quien controla ese perfil del navegador puede inspeccionar o borrar sus datos locales. Para dispositivos compartidos que requieran aislamiento de administración se deben usar perfiles de navegador o del sistema distintos.

## Compose y persistencia

`compose.kids.yml` se agrega a la configuración oficial de SIARE. El frontend recibe únicamente la clave de partición. TaskUP recibe su secreto JWT y la contraseña de su usuario MongoDB con rol `readWrite` en `taskup`. MongoDB recibe además su propia contraseña de administración. `Initialize-SiareKids.ps1` crea estas cuatro credenciales si faltan y reutiliza las existentes. Se guardan como archivos fuera de Git en `.local/h8-a-kids/secrets`. La pérdida o rotación de la clave de partición cambia los orígenes y el alcance de las cuentas, por lo que la recuperación requiere conservarla junto al volumen de Kids.

MongoDB solo se conecta a la red interna de Kids. Los volúmenes `kids-mongo-data` y `kids-mongo-config` son propios. El juego tiene un puerto de loopback para el navegador y un healthcheck que comprueba MongoDB. Las imágenes de base y el árbol original están fijados. La configuración local usa `127.0.0.1:3100` como origen padre y `*.localhost:3147` como familia de orígenes del juego. Para una instalación remota se requieren un dominio separado con DNS y TLS para los hosts de Kids y los dos orígenes configurados en Compose.

En una instalación que ya usa las dos configuraciones oficiales, inicializa los secretos y agrega el overlay al final del modelo activo. Construye solo `kids-game` y `frontend` y conserva la imagen anterior del frontend antes de recrearlo. Levanta por separado `kids-mongo`, `kids-game` y `frontend` con `--no-deps --no-build --wait`, en ese orden. El manifiesto activo debe incluir el overlay y las referencias de imagen correspondientes. El control oficial de arranque inicia los componentes Kids como dependencias del frontend. Para detener solo Kids usa el modelo activo con `stop kids-game kids-mongo`.

La reversión restaura el manifiesto anterior, recrea solo `frontend` con su imagen previa y detiene los dos servicios Kids. Se conservan los volúmenes y las cuatro credenciales de Kids.

## Despliegue verificado el 3 de diciembre de 2026

Proyecto Compose `siare-academico`, rama `feature/h8-a-siare-kids` y revisión de producto `09cdfba2d00f82a5c16f13b6eaf1c63e6ea4e26e`. El frontend instalado se compiló aplicando el diff de H8-A sobre la fuente de la imagen habitual, `547a894935efbff890d54b021448c6371e39a526`. La base preserva los cambios del instalador de SIARE que no están en la rama del PR.

| Servicio | Contenedor en la instalación | Imagen activa |
| --- | --- | --- |
| Frontend | `siare-academico-frontend-1` (`72a5e7a1b56d`) | `siare-academico-frontend:h8-a-09cdfba2d00f`, `sha256:a1a06eb30eeadd603f07945329324ac7715113808fff83e89d5df3225525fd2d` |
| TaskUP | `siare-academico-kids-game-1` (`1470260e5b62`) | `siare-academico-kids:h8-a-09cdfba2d00f`, `sha256:38f7ade43bffed9701b43b7dc524f00d632f76b977ffcec53dc4c92daca77b0f` |
| MongoDB de Kids | `siare-academico-kids-mongo-1` (`7081108c496e`) | `mongo:8.0.34@sha256:b9924c330a8bbc5800fe9c69f04a84e221eca7b28fd049a0354147d9908fa142` |

El arranque añadió `kids-mongo` y `kids-game` y recreó solo `frontend`. Los 11 servicios quedaron `healthy`. Los ocho contenedores preexistentes distintos de frontend conservaron ID, imagen y montajes. El hash de `.env` coincidió antes y después. Pasó el control oficial `scripts/Test-Siare.ps1` con las comprobaciones autenticadas de los cinco motores, los tres backends y el frontend. El puerto de MongoDB de Kids permanece interno.

El manifiesto de la instalación apunta a los overlays de `.local/h8-a-kids/deployment-09cdfba2d00f/`. La imagen de reversión de frontend se verificó con ID `sha256:40b3435ecda970d58b73c3f590100c387e7ff70346537d138462c44a33cf59b5` y se conservó como `siare-academico-frontend:rollback-h8-a-40b3435ecda9`. Esa carpeta contiene `previous-deployment.json` y los inventarios `before-containers.txt` y `after-containers.txt`.

## Resultados de pruebas

| Entorno | Comprobación | Resultado |
| --- | --- | --- |
| TaskUP, imagen Node 22 | `npm test` y `npm run build` | 7/7 pruebas. Incluye los cuatro casos originales y tres de origen, nombres de cuenta y JWT por partición |
| Frontend de SIARE, imagen activa | `npm test`, `npm run build`, `npm run typecheck` | 53/53 pruebas y compilación correcta |
| Frontend SIARE, instancia aislada | `npm run test:integration:identity` | 8/8 pruebas de sesión, CSRF, redirección e identidad federada |
| Playwright, QA `127.0.0.1:3138` | `kids.spec.ts` y `taskup-kids.spec.ts` | 5 casos correctos. El recorrido de los 13 niveles se ejecutó una vez en escritorio |
| Playwright, instalación habitual `127.0.0.1:3100` | `kids.spec.ts`, `taskup-kids.spec.ts` e `identity.spec.ts` | 7 casos correctos, incluido el recorrido completo de TaskUP en iframe. Se omitió repetir ese recorrido en móvil, donde sí se ejecutaron acceso, navegación, recarga, movimiento reducido e identidad |
| Chrome, QA | Documento HTML en iframe desde un origen padre de prueba ajeno a SIARE | Chrome lo bloqueó por `frame-ancestors` y emitió `net::ERR_BLOCKED_BY_RESPONSE` |
| MongoDB de QA | Recreación del contenedor con los mismos dos volúmenes | Persistieron la cuenta de prueba, su PDF y 680 XP. TaskUP recuperó la conexión |
| Playwright de apariencia | `npm run test:e2e:appearance` | Pasaron 10 de 12. Los mismos dos casos fallaron en la base `c9a89bd` antes de H8-A |

En la prueba desplegada se cotejaron los 65 enunciados, sus opciones y explicaciones. También se verificaron Chispa, el control de sonido, una guía, el cobro de una misión, la compra y el equipamiento de una prenda, la recuperación de 39 estrellas tras recargar y una sincronización de +40 XP por Socket.IO. El primer estudiante conservó su partida al volver. El segundo empezó con cero estrellas en el mismo perfil de navegador, y las credenciales de TaskUP del primero no abrieron una cuenta en la segunda partición. Se subió un PDF sintético, se abrió tras recargar y no apareció en la sesión del segundo estudiante. Las solicitudes al juego se inspeccionaron para confirmar que no llevaban cookies de SIARE, su token de sesión ni el referrer de SIARE.

La regresión de apariencia conserva dos fallos previos en el cuaderno. El diálogo «Salir del cuaderno» no aparece en el caso probado y la transparencia del panel claro mide 6,37 frente al mínimo de 10. La aceptación de H8-A se hizo en Chrome para escritorio y con viewport móvil. La compatibilidad con navegadores que bloquean el almacenamiento de iframes de terceros queda fuera de esta comprobación.

Para repetir las pruebas de navegador con cuentas de prueba en la instalación habitual:

```powershell
Set-Location frontend
$env:E2E_BASE_URL = 'http://127.0.0.1:3100'
npm.cmd run test:e2e -- tests/e2e/kids.spec.ts tests/e2e/taskup-kids.spec.ts tests/e2e/identity.spec.ts
```
