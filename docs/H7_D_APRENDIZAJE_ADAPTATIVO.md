# H7-D · Aprendizaje adaptativo operacional

1 de diciembre de 2026, America/Bogota. Rama `feature/h7-operational-integration`, worktree `.worktrees/h7-operational`. Base `a3c91b5`, proyecto Compose `siare-academico`.

**Dictamen funcional.** H7-D quedó operativo en Sorvo en el puerto 3100, con recomendaciones del baseline sobre intentos persistidos y continuidad de H7-C.

## Integración

Se verificó el head `9ad547a08e83f682950efdf3d07a63dd2f16cd39` del PR #19. Se integraron selectivamente el controlador y la vista Flask, el baseline, las características temporales, la regresión logística con su artefacto JSON y el entrenamiento y pruebas sintéticos. El commit `b158c10` conserva la atribución a Nicolás. La generación Gemini queda para H7-E. V1–V5 tienen los mismos blobs que `main` remoto, incluida V4. El historial de Flyway conserva las cinco migraciones y sus checksums. [PR #19](https://github.com/SttivGG/siare-academico/pull/19)

La operación `GET /api/v1/subjects/{subjectId}/learning/recommendations` obtiene el estudiante del JWT y comprueba la propiedad de la materia. Spring lee de MySQL las filas de `academic_attempts` y `academic_activities` en los últimos 90 días, con un máximo de 200 observaciones y un orden estable por fecha e ID. Quiz y Crucigrama filtran sus ítems por el único tema con el que se guarda la actividad. Los registros sin tema utilizable se omiten. Spring identifica el tema mediante SHA-256 del ámbito de la materia y del nombre normalizado, y asocia cada tema a su actividad más reciente en la muestra. El BFF admite exclusivamente el GET autenticado sin parámetros de consulta. [OpenAPI público](openapi.json)

## Contrato interno y modelos

- Spring envía `POST /internal/v1/learning/analyses` con `Authorization: Bearer` dedicado y `X-Request-Id` igual al `requestId` del cuerpo. El JSON v1 contiene `studentId`, `subjectId`, `modelVersion`, `maxRecommendations` y `observations`. Cada observación contiene `attemptId`, `topicId`, `score`, `durationMs` y `occurredAt`. Los tres UUID de datos se seudonimizan mediante HMAC-SHA-256 con una clave distinta del token. El motor recibe solo identificadores y datos de evaluación. Los nombres de tema se incorporan en Spring al responder al estudiante.
- Flask limita la lectura efectiva a 65.536 bytes y aplica un límite independiente de observaciones. Valida propiedades, UUID canónicos, correlación, versiones, fechas ISO con zona, números finitos, rango de nota [0, 1] y duración entera entre 0 y 86.400.000 ms. Rechaza campos JSON repetidos e IDs de intento duplicados en toda la solicitud. Normaliza fechas a UTC y devuelve evidencia por tema y hasta diez recomendaciones priorizadas. Sin observaciones devuelve 422. Spring resuelve localmente la materia sin intentos como evidencia insuficiente, comprueba tipos, campos, correlación, parámetros, alcance, conteos y coherencia del resultado de Flask, y devuelve 503 ante indisponibilidad o respuesta inválida. Los límites de conexión y respuesta son 800 y 3.000 ms.
- `baseline-error-rate-v1` usa un umbral inclusive de 0,70 y cinco observaciones como mínimo por tema. La dificultad observada es la proporción de intentos que quedaron debajo del umbral y se interpreta como una estadística descriptiva del historial. Con evidencia suficiente, cero fallos recomienda mantener, menos de la mitad de fallos recomienda repasar y al menos la mitad recomienda volver a practicar. Con pocas observaciones solicita más evidencia y deja la dificultad en `null`. Ventana, umbral, tamaño de muestra, límites y tiempos se configuran mediante las variables `LEARNING_*` de `.env.example`.
- `ml-v1` conserva regresión logística, entrenamiento fuera de HTTP e inferencia a partir de parámetros JSON versionados. El cargador valida formato, algoritmo, orden, dimensiones y finitud de parámetros. La inferencia valida características y rango del resultado. El artefacto permanece experimental y se carga al iniciar Flask solo con la selección explícita `LEARNING_EXPERIMENTAL_MODEL=ml-v1`. La instalación usa el baseline. De los 174 intentos previos, 172 proceden del historial anterior al ensayo de H7-C y dos de su prueba sintética. Los datos abarcan 139 estudiantes, 139 materias y cuatro fechas, con 107 intentos que alcanzan el umbral y 67 por debajo. Los 174 eventos tienen origen técnico `core-api`. Los 140 grupos por estudiante, materia y tema tienen como máximo dos intentos, por debajo de los cinco antecedentes más un intento posterior que requiere el etiquetado vigente. Falta acreditar representatividad y procedencia educativa para entrenar, y separar las particiones por estudiante y tiempo para controlar la fuga de información. Se conservó el artefacto sintético y solo se ejecutaron pruebas de entrenamiento con datos sintéticos.

## Evidencia con MySQL y Flask reales

Se reutilizó la cuenta de H7-C y se crearon actividades identificadas como sintéticas. Spring evaluó y persistió 16 nuevos intentos. MySQL confirmó las notas y los 16 IDs devueltos por la API. Spring y el BFF devolvieron los mismos resultados.

| Tema de prueba | Intentos | Dificultad observada | Recomendación | Explicación |
| --- | ---: | ---: | --- | --- |
| Satisfactorio | 5 | 0 | Mantener el nivel | 5 de 5 alcanzaron el umbral. |
| Fallidos | 5 | 1 | Practicar nuevamente | 0 de 5 alcanzaron el umbral. |
| Mixtos | 5 | 0,4 | Repasar el tema | 3 de 5 alcanzaron el umbral. |
| Evidencia inicial | 1 | Sin estimación | Recopilar más evidencia | Se consideró un intento y el mínimo del tema es cinco. |

La materia vacía devolvió 200 con cero observaciones. Una segunda cuenta sintética comprobó el aislamiento en ambas direcciones con 403 y obtuvo cero observaciones en su propia materia. Spring y BFF devolvieron 401 sin sesión. El BFF rechazó `studentId` en la consulta con 400 y la ruta interna Flask con 404.

| Prueba | Resultado |
| --- | --- |
| Flask, imagen final | 43 aprobadas y 1 omitida, que requiere un PDF C2PA original externo. Pasaron OCR real, extracción, aislamiento del parser, casos por tema, NaN, infinitos, booleanos, versiones, duplicados, token incorrecto y tope de lectura. |
| Spring `mvn verify` | 187 aprobadas, 3 integraciones opcionales omitidas por configuración. El transporte probó respuestas inválidas, correlación y timeout después de recibir cabeceras. |
| Next.js | 51 aprobadas, compilación de producción y TypeScript correctos. |
| Extracción real | Se cargó un PDF sintético por Sorvo, Flask extrajo un fragmento, Spring reportó `READY` y se descargó el original byte por byte. |
| Progreso H7-C | Las dos evaluaciones guardadas de Quiz y Crucigrama conservaron nota 1. El BFF y Spring devolvieron el progreso y los indicadores de la materia H7-C. |
| Chrome en 3100 | Aprobado en 1440 × 950 y 375 × 812. Una sesión de la cuenta sintética permitió verificar los cuatro temas, las explicaciones, el foco del reproductor, la materia sin intentos y el reintento tras un 503 controlado en el navegador. Se volvieron a verificar Quiz, Crucigrama y los indicadores H7-C en ambos tamaños. |

## Despliegue

Se verificó capacidad y se construyeron las candidatas secuencialmente. Se verificó Flask antes de habilitar Spring y se actualizó Sorvo al final. La última revisión de Flask fijó dos dependencias transitivas y amplió las pruebas de parámetros inválidos. Los cinco motores y Express conservan sus contenedores. Los nueve servicios están `healthy`.

| Servicio | ID de contenedor | ID de imagen | Revisión OCI o versión |
| --- | --- | --- | --- |
| content-ai | `0152e0930ccd` | `f82a71a21bf0` | `c8cfb8a` |
| core-api | `2d9a17a6283b` | `1efaa625f098` | `444569c` |
| frontend | `d2e647f35819` | `66992795b415` | `4a3125b` |
| progress-api | `d36b07136c88` | `fd550842815e` | `b2ca5f0` |
| MySQL | `a874a4f0ab46` | `a81d043930e5` | 8.4.13 |
| MongoDB | `c11e8984ca8b` | `b9924c330a8b` | 8.0.34 |
| Cassandra | `274b64b24986` | `4d020740a849` | 4.1.12 |
| Redis | `d7b516acd286` | `7b1753b4c5ad` | 7.4.12-alpine |
| ClickHouse | `f93db5993ddb` | `d426d2f612e1` | 26.8.36.3 |

Los 174 eventos previos de H7-C conservaron sus IDs, intentos y estado. Se reconciliaron los 190 eventos finales con MySQL, Cassandra y ClickHouse, con cero pendientes, faltantes o diferencias de contenido o proyección. El dispatcher de H7-C sigue habilitado. Recovery sigue detenido.

El manifiesto `.local/active-deployment.json` apunta al overlay protegido `.local/deployment-h7d`. El arranque oficial conservó los nueve IDs e imágenes y pasó `Test-Siare.ps1`. El `.env` habitual, la clave MFA y el montaje JWT persistente se comprobaron. El token de aprendizaje y la clave de seudonimización se aprovisionaron en el overlay privado.

Se conservaron el manifiesto H7-C anterior y las referencias `siare-h7d-rollback-content-ai:212a8df4b689`, `siare-h7d-rollback-core-api:4b77b4654a5f` y `siare-h7d-rollback-frontend:8f6846eaf227`. Las verificaciones, capturas de Chrome y conciliación están en `.cache/h7d` del worktree operacional. El inventario con IDs completos está en `.local/deployment-h7d/after.json` de la instalación.

Commits locales de código `b158c10` (aporte Flask y ML), `444569c` (Spring), `4a3125b` (Sorvo y OpenAPI) y `c8cfb8a` (cierre de Flask).
