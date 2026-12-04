# Operación y mantenimiento de SIARE Académico

## Arquitectura

| Componente | Responsabilidad |
| --- | --- |
| Next.js y React | Cuaderno de Sorvo, visor PDF, catálogo, estudio y Apariencia. El BFF aplica controles de origen y CSRF, guarda la sesión en cookies HttpOnly y proyecta los datos de los reproductores. |
| Spring Boot y Java 21 | Backend hexagonal. Los puertos de entrada exponen casos de uso de identidad, materias, documentos, actividades y progreso. Los adaptadores implementan persistencia, HTTP y federación. Spring verifica permisos, publica actividades y evalúa intentos. |
| Flask y Python | MVC con controladores y vistas para extracción, OCR, Structured Output de Gemini y análisis adaptativo. Un proceso aislado ejecuta los parsers de documentos. |
| Express y TypeScript | MVC con rutas internas y controladores de progreso e indicadores. Los modelos coordinan Cassandra, ClickHouse y la caché Redis. Spring autoriza al usuario antes de consultar Express. |

| Motor | Datos |
| --- | --- |
| MySQL | Identidad, sesiones, materias, borradores, actividades publicadas, intentos y outbox. Flyway gestiona V1–V8. |
| MongoDB | Originales en GridFS, metadatos, estados de extracción, fragmentos y permiso documental de uso por IA. |
| Cassandra | Reclamaciones idempotentes de eventos, intentos, acuses y proyecciones de progreso. |
| ClickHouse | Eventos para indicadores analíticos por estudiante, materia y periodo. |
| Redis | Estado de federación OIDC y caché de progreso con TTL e invalidación. |

La Abstract Factory de Spring construye las familias Quiz y Crucigrama. Puerto y adaptador separan el transporte y el dominio, y el outbox transaccional desacopla la evaluación de la entrega a Express. [Decisiones de arquitectura](ARCHITECTURE.md)

## Flujos de estudio

1. Spring guarda el original y comprueba que pertenece a una materia del estudiante. Flask extrae texto estructurado de PDF, DOCX y PPTX y usa OCR para imágenes y páginas escaneadas. Sorvo abre los PDF autorizados para estudio en su visor.
2. El estudiante selecciona hasta cinco documentos procesados y autoriza el uso de sus fragmentos. Spring verifica el permiso vigente, envía a Flask una selección acotada y vuelve a consultar el permiso antes de publicar. Flask pide una respuesta estructurada a Gemini y puede efectuar una reparación acotada. Spring comprueba cantidades, duplicados y citas literales antes de construir la actividad.
3. MySQL confirma en una transacción el borrador, el consecutivo por materia y tipo y la publicación. El mismo `requestId` recupera la confirmación. La evaluación del intento propio muestra soluciones y explicaciones después de guardarse. [Generación y matriz de roles](H7_GENERACION_AUTONOMA.md) · [OpenAPI público](openapi.json) · [Contrato interno H5](contracts/h5/README.md)
4. Spring guarda el evento mediante el outbox y Express lo confirma de forma idempotente. Sorvo consulta progreso e indicadores y muestra recomendaciones del baseline `baseline-error-rate-v1` a partir de intentos persistidos. El baseline usa un umbral de 0,70 y exige cinco observaciones por tema con la configuración habitual. Con menos evidencia solicita más práctica. [Progreso y reconciliación](H7_C_INTEGRACION_PROGRESO_ANALITICA_20261130.md) · [Aprendizaje](H7_D_APRENDIZAJE_ADAPTATIVO.md)

La generación está reservada a `USER` y comprueba propiedad y materia activa. La administración exige el ámbito correspondiente y una sesión con MFA. Las rutas editoriales de borradores y creación manual se retiraron de la API pública. Los casos de uso internos y la evidencia de H5 documentan su comportamiento.

## Configuración

Sigue la [instalación rápida en Windows](../README.md#instalación-rápida-en-windows). El instalador utiliza `compose.datos.yml`, `compose.apps.yml` y `compose.kids.yml`. Configura los valores en archivos privados según `.env.example` y valida el modelo efectivo con `docker compose config --quiet`.

- Para habilitar la entrega del outbox en una instancia nueva, configura `PROGRESS_*` y verifica los esquemas de Cassandra y ClickHouse con `scripts/Initialize-SiareProgressSchema.ps1`. Usa `-Apply` únicamente para aplicar el DDL revisado a la instancia identificada. Habilita `PROGRESS_DELIVERY_ENABLED` al confirmar que Express puede leer y escribir.
- Para aprendizaje configura `LEARNING_ENABLED`, `LEARNING_SERVICE_TOKEN` y `LEARNING_PSEUDONYM_KEY` privados. El token debe coincidir en Spring y Flask. El baseline es la configuración de operación. El modelo logístico `ml-v1` usa un artefacto sintetizado y queda para experimentación controlada.
- Para Gemini añade un overlay Compose privado con `DRAFT_GENERATION_ENABLED` y `DRAFT_SERVICE_TOKEN` en Spring y el mismo token en Flask. Pasa `GEMINI_API_KEY` a Flask mediante un archivo privado y configura `GEMINI_MODEL`. Conecta solo Flask a una red con salida al proveedor, conservando su conexión a `data`. El [procedimiento histórico H7-E](H7_E_GENERACION_INTELIGENTE.md#despliegue) registra la configuración que se comprobó en la instalación habitual.

Un overlay para una instalación nueva puede usar la siguiente configuración. Guarda el ejemplo rellenado bajo `.local`, con permisos restringidos. Define `DRAFT_SERVICE_TOKEN` en el archivo de variables Compose que ya utiliza la instalación y coloca la clave del proveedor en `.local/gemini.env`.

```yaml
services:
  core-api:
    environment:
      DRAFT_GENERATION_ENABLED: "true"
      DRAFT_SERVICE_TOKEN: ${DRAFT_SERVICE_TOKEN:?Required}
  content-ai:
    environment:
      DRAFT_SERVICE_TOKEN: ${DRAFT_SERVICE_TOKEN:?Required}
      GEMINI_MODEL: ${GEMINI_MODEL:-gemini-3.5-flash-lite}
    env_file:
      - path: .local/gemini.env
        format: raw
    networks:
      data: {}
      gemini_egress:
        gw_priority: 1
networks:
  gemini_egress:
    driver: bridge
    labels:
      io.siare.instance: ${SIARE_INSTANCE_ID:?Required}
```

Incluye el overlay después de las composiciones base. Si la instancia usa un manifiesto activo, añade el overlay a ese manifiesto y conserva el resto de su configuración privada.

### SIARE Kids

Cada estudiante usa un origen opaco estable, derivado en el servidor de SIARE con una clave de partición. El navegador lo usa para separar almacenamiento y sesiones del juego. El acceso a la cuenta, al progreso registrado y a los PDF requiere autenticación propia de TaskUP. Antes de publicar el servicio, valida la autorización efectiva de acceso, la expiración y revocación de sesiones, el DNS y TLS de los orígenes separados. [Arquitectura y autoría de SIARE Kids](release/H8_A_SIARE_KIDS.md).

El instalador genera cuatro secretos independientes en `KIDS_SECRET_DIR`, por defecto `.local/h8-a-kids/secrets`. La clave de partición conserva el origen de los estudiantes. Los otros tres archivos corresponden al JWT de TaskUP y a las cuentas administrativa y de aplicación de MongoDB. Respalda los cuatro archivos, el registro `.local/h8-a-kids/identity.json` y la marca `.local/h8-a-kids/storage.ready` junto con los volúmenes `kids-mongo-data` y `kids-mongo-config`. Guarda esas copias fuera de Git con acceso restringido. Si falta un archivo o un volumen ya aprovisionado, restaura los originales antes de reanudar.

## Despliegue y recuperación

Ejecuta `scripts/Start-Siare.ps1` y `scripts/Test-Siare.ps1` desde la raíz. Confirma los once servicios saludables, el BFF en `127.0.0.1:3100/api/health`, Spring en `127.0.0.1:8180/health` y TaskUP en `127.0.0.1:3147/api/health` con el puerto habitual. Usa `-SkipBuild` cuando las imágenes aprobadas ya estén disponibles.

Para actualizar una instancia existente, inventaría los contenedores, las imágenes y los montajes. Conserva las referencias de reversión, el manifiesto anterior y sus archivos privados. Valida los hashes del modelo Compose y usa `up -d --no-deps --wait` para los servicios que requieran recreación. Confirma la salud y el flujo afectado antes de dar por aprobado el cambio. El manifiesto local `.local/active-deployment.json` fija imágenes por ID y resuelve sus archivos desde la raíz.

En instalaciones sin imágenes fijadas, `Install-Siare.ps1 -Update` incorpora el overlay de Kids y registra los builds. Si ya hay un manifiesto con imágenes fijadas, conserva sus overlays y agrega el de Kids al candidato. Construye `kids-game` y el frontend desde la fuente con los cambios de la instalación y registra los IDs aprobados de `kids-mongo`, `kids-game` y `frontend`. Tras activar el manifiesto, ejecuta `Initialize-SiareKids.ps1` y arranca MongoDB Kids, TaskUP y frontend en ese orden. Si falla la activación, restaura el manifiesto anterior y la referencia de reversión del frontend. Detén solo los servicios de Kids que añadió la actualización y conserva sus archivos y volúmenes.

### Validación de la candidata v1.0.1

`Test-SiareInstaller.ps1` comprueba aprovisionamiento, reanudación, continuidad de Kids y configuración independiente de proveedores con un modelo Compose real y credenciales de prueba. Ejecútalo con Windows PowerShell 5.1 y PowerShell 7. La suite `frontend/tests/e2e/oidc.spec.ts` verifica el acceso en escritorio y móvil con disponibilidad controlada.

La certificación requiere una instalación independiente en Windows con Docker Desktop y WSL2, con los puertos 3100, 8180 y el de Kids libres.

1. Clona la rama candidata. Instala con `-SkipProviders`, verifica los once contenedores, Flyway V1–V8 y el acceso web. Conserva el log sin secretos.
2. Repite el comando en la misma copia y compara la identidad, los volúmenes y los hashes de `.env`, MFA y JWT. En una segunda prueba de alta, interrumpe la primera ejecución durante la construcción y reanuda con el mismo comando.
3. Crea una cuenta descartable en ese entorno. Completa una actividad para comprobar la entrega del outbox, la consulta de progreso y las recomendaciones del baseline. Conserva la evidencia de esa cuenta de prueba.
4. En el mismo entorno activa Google y GitLab uno a uno. Comprueba registro, inicio de sesión, vinculación y conservación de la sesión tras reejecutar el configurador. Activa Gemini con una clave de prueba propia y genera un borrador usando material autorizado de prueba.
5. Con dos estudiantes de prueba, comprueba el recorrido de TaskUP, Socket.IO y el acceso privado a un PDF. Reinicia Kids conservando sus dos volúmenes y confirma que el primer estudiante recupera el progreso y que el segundo mantiene una cuenta y una biblioteca independientes.
6. Adjunta los resultados al PR antes de decidir si se fusiona.

Conserva las redes, los volúmenes externos, `.env`, el volumen JWT y la clave AES de MFA. Comprueba Flyway antes y después de actualizar. V4 conserva el esquema binario aplicado y el checksum `1208215097`. Si falla el cambio, restaura el manifiesto y las referencias aprobadas, recrea solo los servicios afectados y repite `Test-Siare.ps1`. Para recuperar persistencia sigue el ensayo documentado y verifica el respaldo en una instancia aislada. [Continuidad y respaldo](MIGRACION_H1.md) · [Reconciliación de los almacenes](H7_C2_CIERRE_OPERACIONAL_20261130.md)

## Pruebas

| Control | Ejecución |
| --- | --- |
| Spring | `mvn -B -ntp verify` con JDK 21 en `services/core-api/siare-core`. El Dockerfile ejecuta el mismo objetivo. |
| Flask | `python -m unittest discover -s tests -v` en `services/content-ai`. El Dockerfile comprueba dependencias, OCR y parsers Linux. |
| Express | `npm ci` y `npm test` en `services/progress-api`. Incluye compilación TypeScript. |
| Next.js | `npm ci`, `npm test`, `npm run typecheck` y `npm run build` en `frontend`. |
| Contratos | Suite Python aislada con los [esquemas y fixtures H5](contracts/h5/README.md). |
| Navegador | Usa Playwright y Chromium con `notebook-generation.spec.ts`. El caso real requiere `SIARE_LIVE_GENERATION=1`, la instalación habitual y una credencial Gemini configurada. Usa cuentas y PDF sintéticos. |

## Límites de la entrega

- El OCR extrae texto. El análisis multimodal de imágenes y **Reportar pregunta** quedan pendientes. La validación de Gemini comprueba estructura y evidencia textual y requiere criterio académico al estudiar las respuestas.
- El modelo logístico se evaluó con datos sintéticos. El baseline descriptivo sigue a cargo de las recomendaciones operacionales.
- SIARE conserva el PDF original y reconoce asociaciones C2PA estructurales. La verificación criptográfica de firma, identidad, vínculo y confianza queda pendiente. [Compatibilidad documental](DOCUMENT_COMPATIBILITY_FIX.md)
- El cliente React Native y el APK instalable siguen pendientes. La guía y el contrato móvil están disponibles para el equipo. La matriz académica exige un APK para acreditar ese requisito. [Android](ONBOARDING_MOBILE.md) · [Matriz académica](MATRIZ_REQUISITOS_EQUIPO.md)
- La entrega SMTP depende de un proveedor configurado. Las pruebas de recuperación incluyen captura de correo en un entorno controlado. [Identidad y recuperación](H2B1_MFA_RECUPERACION.md)
