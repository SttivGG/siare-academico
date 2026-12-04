# H8-A · SIARE Kids

## Alcance del borrador

La rama `feature/h8-a-siare-kids` parte de `c9a89bd913aa11a38095bcdb04821f83ee206424`. Incluye el enlace Kids entre Mis materias y Sesiones y la página `/kids` bajo el layout autenticado de estudiantes. La página indica que el juego está pendiente. La navegación conserva el control de temas, el menú móvil y la barra contraída. El enlace tiene un nombre accesible, un indicador de página actual y una animación breve al pasar el puntero o usar el teclado. La animación respeta `prefers-reduced-motion`.

## Autoría y autorización

Git atribuye a `maicol438` el commit original `9070c1ec0b1bbbc1ab1ebf6f5df93ca27808a983`. El árbol de ese commit carece de archivo de licencia y el README no concede permiso de redistribución. La incorporación del código y de los recursos del juego queda pendiente de una autorización verificable de sus titulares. La auditoría usó una copia temporal del original fuera de la rama de SIARE. [Commit de TaskUP Aventura](https://github.com/maicol438/TaskUP-AVENTURA/commit/9070c1ec0b1bbbc1ab1ebf6f5df93ca27808a983).

| Mundo | Niveles | Preguntas |
| --- | ---: | ---: |
| Matemáticas | 3 | 15 |
| Lenguaje | 3 | 15 |
| Ciencias | 3 | 15 |
| Optimización | 4 | 20 |
| Total | 13 | 65 |

El recuento usa los datos del commit fijado. Cada nivel tiene cuatro preguntas en Aventura y una en Auditoría. [Contenido original](https://github.com/maicol438/TaskUP-AVENTURA/blob/9070c1ec0b1bbbc1ab1ebf6f5df93ca27808a983/client/src/data/content.js).

## Integración pendiente

TaskUP sirve la interfaz, la API y Socket.IO desde el mismo origen. Sus cuentas tienen autenticación propia y usan un JWT de 30 días. MongoDB guarda el progreso y el texto extraído de los PDF, accesible desde su cuenta propietaria. El registro importa los eventos de la partida de invitado. El cierre de sesión de SIARE y el de TaskUP son operaciones independientes. [Persistencia y cuentas en el original](https://github.com/maicol438/TaskUP-AVENTURA/blob/9070c1ec0b1bbbc1ab1ebf6f5df93ca27808a983/README.md).

El juego guarda el progreso invitado bajo `taskup.v1.guest` en `localStorage`. Dos pestañas del mismo perfil y origen muestran la misma partida. Cambiar de estudiante de SIARE con un iframe de origen fijo dejaría esa partida disponible al siguiente estudiante y permitiría importarla al registrar otra cuenta. La sesión de TaskUP también usa almacenamiento del navegador. El aislamiento debe cubrir ambos estados y verificarse con dos estudiantes de SIARE que alternen sesión en un mismo perfil, con recarga y pestañas simultáneas. [Almacenamiento de TaskUP](https://github.com/maicol438/TaskUP-AVENTURA/blob/9070c1ec0b1bbbc1ab1ebf6f5df93ca27808a983/client/src/store/player.js).

El iframe requiere un hostname independiente del de SIARE porque las cookies no se aíslan por puerto. La respuesta HTML de TaskUP debe restringir `frame-ancestors` al origen exacto de SIARE y retirar el `X-Frame-Options` incompatible solo para esa respuesta. La política del padre debe autorizar únicamente el origen de juego, con una política de referrer que omita la URL de SIARE. La API y el transporte de Socket.IO permanecerían en el origen de TaskUP. La validación del navegador debe comprobar las solicitudes del iframe, del API y de Socket.IO para garantizar que no reciben cookies, tokens ni credenciales de SIARE.

La configuración reproducible de Docker queda pendiente. Debe fijar el commit anterior, comprobar `/api/health` con MongoDB disponible y usar un servicio MongoDB propio, con autenticación, volumen separado y red privada. El MongoDB habitual de SIARE carece de relación con el juego.

## Pruebas ejecutadas

| Entorno | Prueba | Resultado |
| --- | --- | --- |
| Frontend SIARE | `npm test`, `npm run build`, `npm run typecheck` | 53 pruebas unitarias y ambas comprobaciones correctas |
| Chrome, frontend SIARE en `127.0.0.1:3138` | `tests/e2e/kids.spec.ts` con el Core de pruebas de apariencia | 4/4. Acceso autenticado, orden, teclado, recarga, navegación, tema, móvil y movimiento reducido |
| Chrome, frontend SIARE | `npm run test:e2e:appearance` | 10 de 12 casos correctos. Los dos fallos se reprodujeron en la revisión base de `main` y en el candidato |
| TaskUP original, Node 22 | `npm test` y `npm run build` | 4/4 pruebas y compilación correcta en contenedor efímero |
| Chrome, TaskUP original en `127.0.0.1:34173` | Recorrido de Aventura y Auditoría contra datos del commit | 4 mundos, 13 niveles y 65 preguntas. Se cotejaron enunciados, opciones y explicaciones |
| Chrome, TaskUP original | Guía de estudio, Chispa, cobro de misión, vestuario y recarga | Correcto. Una segunda pestaña del mismo perfil vio las mismas 39 estrellas. Un contexto nuevo empezó con cero |
| Chrome, TaskUP original | Registro con migración de invitado, cierre e inicio de sesión, PDF y Socket.IO | La cuenta recuperó sus 39 estrellas desde otro contexto. El PDF sobrevivió a la recarga y solo apareció en la biblioteca de su propietario. Un Quiz en móvil actualizó el XP en el otro contexto |

Los dos casos de apariencia que fallaron comprueban el diálogo «Salir del cuaderno» y la transparencia del panel claro del cuaderno. La comprobación de transparencia midió 6,37 frente al mínimo de 10 en ambas revisiones. Los resultados del juego corresponden a la ejecución autónoma del original. La prueba integrada en `/kids` sigue pendiente.

## Instalación habitual y reversión

La verificación del 3 de diciembre de 2026 consultó el proyecto Compose `siare-academico` y sus contenedores activos. Chrome recibió HTTP 200 en `http://127.0.0.1:3100/`, comprobó la redirección anónima de `/inicio` a `/login` y recibió estado `UP` en `/api/health`. La ruta Kids solo existe en el candidato y la instalación habitual devolvió HTTP 404.

| Contenedor activo | Imagen activa al verificar |
| --- | --- |
| `siare-academico-frontend-1` | `siare-v101-frontend:installer-candidate` (`sha256:40b3435ecda970d58b73c3f590100c387e7ff70346537d138462c44a33cf59b5`) |
| `siare-academico-core-api-1` | `siare-direct-core:1452a83029aa3ef30abb6aa0c17e8e0a4f3f7b98` |
| `siare-academico-content-ai-1` | `siare-direct-content-ai:1452a83029aa3ef30abb6aa0c17e8e0a4f3f7b98` |
| `siare-academico-progress-api-1` | `siare-h7c-candidate-progress-api:b2ca5f07b24e8ec8e005075fb566dad0b39b59ee` |
| `siare-academico-mysql-1` | `mysql:8.4.13` |
| `siare-academico-cassandra-1` | `cassandra:4.1.12` |
| `siare-academico-redis-1` | `redis:7.4.12-alpine` |
| `siare-academico-clickhouse-1` | `clickhouse/clickhouse-server:26.8.36.3` |
| `siare-academico-mongo-1` | `mongo:8.0.34` |

Los nueve contenedores estaban `healthy`. El juego de auditoría y su MongoDB se levantaron temporalmente en `siare-h8-audit-original` con un puerto de loopback distinto, base efímera y credenciales de prueba propias.

El despliegue de H8-A queda pendiente. Al activar el candidato completo se debe conservar una referencia de la imagen de frontend activa para reversión, resolver los archivos Compose de la instalación efectiva y recrear solo los servicios del juego y el frontend. La aceptación requiere verificar el juego completo, el cambio de usuario y la salud de los servicios habituales en el navegador desde el puerto 3100.
