# H7-E · Generación inteligente de actividades

La publicación autónoma reemplazó el flujo de revisión estudiantil descrito en este registro histórico. [Flujo vigente y matriz de permisos](H7_GENERACION_AUTONOMA.md)


1 de diciembre de 2026, America/Bogota. Rama `feature/h7-operational-integration` en `.worktrees/h7-operational`, sobre la base H7-D `b13a4ac`. Instalación habitual `siare-academico` en [Sorvo, puerto 3100](http://127.0.0.1:3100).

## Integración

| PR | Head verificado | Aporte incorporado |
| --- | --- | --- |
| [#8](https://github.com/SttivGG/siare-academico/pull/8) | `ca27a80` | Contrato H5, puerto y consumidor Spring. Commits locales `5ffeb6b` y `f1245cc`, autor original Sttiv. |
| [#9](https://github.com/SttivGG/siare-academico/pull/9) | `ff104c2` | V6, repositorio, revisión optimista y publicación idempotente. Commits locales `1694290` y `e6322c9`, autor original Sttiv. |
| [#19](https://github.com/SttivGG/siare-academico/pull/19) | `9ad547a` | `GeminiService` y Google Gen AI SDK 3.6.1 en `39d271d`, atribuido a Nicolas_Dev. El borrador conserva la revisión de H5 y la publicación usa H3. |

Spring autentica al estudiante y comprueba propiedad, materia activa y estado `READY` de hasta cinco documentos. Sorvo solicita autorización expresa para compartir el tema y los fragmentos. Spring selecciona hasta 32 fragmentos, acota el texto y registra las versiones de extracción. Spring descarta fragmentos con patrones de contacto o identificadores numéricos largos. Flask vuelve a comprobar el texto y envía el tema y los fragmentos con índices locales, sin nombres de archivos ni identificadores de aplicación. La instrucción del sistema trata los fragmentos y el tema como datos no confiables.

Flask recibe `POST /internal/v1/activity-bank-drafts` con Bearer dedicado y `X-Request-Id` correlacionado. Conserva la respuesta H5 v1 e incorpora códigos diferenciados de cuota y respuesta inválida. Valida estructura, cantidad, opciones, citas literales, respuestas sustentadas y duplicados. Para el Crucigrama, Gemini propone términos y pistas. El generador H3 comprueba que la cuadrícula es construible y genera las coordenadas. La revisión humana confirma exactitud y claridad. [Contrato público](openapi.json) · [Esquema H5](contracts/h5/activity-draft.schema.json)

El modelo activo es `gemini-3.5-flash-lite`, verificado con la credencial privada desde el contenedor de Flask. El presupuesto es de 21 s en Flask, 27 s en Spring y 35 s en el BFF para generación. Flask admite una generación concurrente y quince solicitudes por minuto, con un máximo de 16.384 tokens de salida. H7-E configura razonamiento bajo para Gemini 3. [Configuración de razonamiento de Gemini](https://ai.google.dev/gemini-api/docs/thinking)

Sorvo usa Spring a través del BFF. `POST /api/v1/subjects/{subjectId}/activity-drafts` registra el borrador con vigencia de 24 horas y conserva el modelo y la procedencia de cada ítem. `GET` y `PUT /api/v1/activity-drafts/{draftId}` consultan y guardan la revisión privada. Repetir la generación con el mismo `requestId` recupera el borrador persistido. `POST /api/v1/activity-drafts/{draftId}/publish` pide confirmación explícita y publica mediante H3 y Abstract Factory. La versión publicada muestra solo las preguntas, opciones, pistas y referencias aptas para la resolución.

## Pruebas y evidencia

Chrome en 3100 verificó el Quiz a 1440 × 950 y el Crucigrama a 375 × 812, con cuentas y PDF sintéticos. Los dos contratos de generación devolvieron borradores de Gemini Flash-Lite con citas verificadas. Sorvo guardó la edición como revisión 2, rechazó una edición con revisión 1 y exigió confirmación antes de publicar. Los reintentos devolvieron los mismos identificadores de borrador y actividad. Los reproductores ocultaron las claves de respuesta y ambas actividades devolvieron una evaluación real que se volvió a consultar desde MySQL.

| Actividad | Fuentes seleccionadas | Ítems | Borrador | Actividad publicada | Intento guardado | Nota |
| --- | ---: | ---: | --- | --- | --- | ---: |
| Quiz | 2 | 2 | `1ac6c34c-3a5b-4b6f-a092-463fcfe2ae00` | `da412a92-22b1-4e03-a0c6-6af9cf561391` | `e1f32a65-08b9-448e-b635-f0fb03c50cfb` | 100 % |
| Crucigrama | 1 | 2 | `45a089d7-0abc-4e17-847e-39ee3b52939a` | `9bb31f93-02d4-4684-8974-6b32a0588b81` | `311cc802-39b9-4ec6-9d8a-41b831566ed9` | 100 % |

La API devolvió 403 para un documento de otra cuenta, 409 para un documento pendiente y 400 cuando faltó el consentimiento.

| Control | Resultado |
| --- | --- |
| Flask en imagen final | 51 aprobadas, 1 omitida por requerir un original C2PA externo. Incluye OCR real y verificación de dependencias. |
| Spring en imagen final | 270 aprobadas y 4 omitidas por configuración. La primera compilación registró un fallo intermitente de concurrencia OIDC con H2. La nueva ejecución completó la suite. |
| Next.js | 52 aprobadas, compilación de producción y TypeScript correctos. |
| Verificador H5 | 24 pruebas de contrato aprobadas. |
| MySQL aislado | V5 a V6, restauración de V5, 20 pruebas del ciclo de vida y verificación tras reinicio aprobadas. |
| Flyway habitual | V1–V5 conservadas byte por byte y con sus checksums previos. V6 de #9 aplicada con checksum `-1855771422`. |
| Respaldo anterior a V6 | `mysql-pre-v6-20261201-162819.sql` en el overlay privado. Restaurado en MySQL sin red y verificado con SHA-256 `7EBCCF2E38028B3C31AEE56E08A0B84F5A00CD6C7A74992889F7FB1C9481419F`. |

El modelo inicial `gemini-3.5-flash` agotó el tiempo en Sorvo y en pruebas directas con datos sintéticos desde Docker y desde el host. MySQL confirmó cero borradores para esa solicitud. Se configuró explícitamente `gemini-3.5-flash-lite`. El mismo identificador produjo un único Quiz y ambos tipos completaron la prueba real. Las pruebas con fixtures ejercitaron respuesta inválida, cuota, indisponibilidad y concurrencia.

H7-C devolvió un intento por actividad y promedio 1 en los indicadores. MySQL, Cassandra y ClickHouse conciliaron los 192 eventos con cero pendientes, faltantes, duplicados o diferencias de contenido y proyección. Se conservaron los 190 eventos anteriores. H7-D incorporó los dos intentos al tema de astronomía y conservó las recomendaciones previas sobre los 16 intentos sintéticos de su prueba.

## Despliegue

Se recrearon selectivamente `content-ai`, `core-api` y `frontend`. Flask comprobó el modelo desde su red de salida antes de activar Spring. Flyway aplicó V6 después del respaldo, y Sorvo se actualizó al final. El manifiesto `.local/active-deployment.json` usa el overlay privado de H7-E. El arranque oficial y `Test-Siare.ps1` pasaron con los nueve IDs de contenedor e imagen. Se comprobó el hash del `.env` habitual, la clave MFA y el montaje JWT. Se conservaron el manifiesto anterior y las imágenes H7-D para una reversión que mantiene V6 y sus datos.

| Servicio | Contenedor | ID de imagen | Revisión o versión | Salud |
| --- | --- | --- | --- | --- |
| mysql | `a874a4f0ab46` | `a81d043930e5` | `8.4.13` | healthy |
| mongo | `c11e8984ca8b` | `b9924c330a8b` | `8.0.34` | healthy |
| cassandra | `274b64b24986` | `4d020740a849` | `4.1.12` | healthy |
| redis | `d7b516acd286` | `7b1753b4c5ad` | `7.4.12-alpine` | healthy |
| clickhouse | `f93db5993ddb` | `d426d2f612e1` | `26.8.36.3` | healthy |
| core-api | `67bc3d73a12a` | `30920a02ed01` | `0f1c20e` | healthy |
| content-ai | `e40592764b82` | `b38b152a2754` | `8acbc6d` | healthy |
| progress-api | `d36b07136c88` | `fd550842815e` | `b2ca5f0` | healthy |
| frontend | `c0306552a50b` | `d77d767bd7b9` | `12e81e7` | healthy |

Los commits de implementación incluyen `f201a99` y `e2ee9c9` para Flask, `0f1c20e` para Spring, `12e81e7` para Sorvo y `8acbc6d` para la latencia de Gemini. El respaldo, los manifiestos de despliegue y el inventario completo están en `.local/deployment-h7e`. Las pruebas y capturas quedaron en `.cache/h7e` del worktree operacional. [Control de despliegue](../scripts/Deploy-H7E.ps1) · [Prueba de navegador](../scripts/Test-H7E.mjs)

**Bloqueantes pendientes.** Ninguno para el flujo verificado con Gemini Flash-Lite.
