# Generación autónoma en el Cuaderno

El estudiante elige de uno a cinco documentos procesados y autorizados, configura un Quiz o Crucigrama y pulsa Generar. Cuando Spring confirma la publicación, Sorvo muestra el diálogo de actividad lista y permite abrir el reproductor o continuar en el Cuaderno. El selector ofrece 5, 10 y 15 preguntas para Quiz y 4, 6 y 8 términos para Crucigrama. El sistema asigna el consecutivo por materia y tipo al publicar. El nombre puede personalizarse.

## Roles y permisos efectivos

Spring verifica el JWT y su sesión revocable. La autoridad se consulta en `user_access` y se comprueba bajo bloqueo durante la publicación. El modelo define `USER` (estudiante), `ADMIN` y `SUPERADMIN`. SIARE carece de un rol docente y de una autoridad editorial pública.

| Operación | USER / estudiante | ADMIN | SUPERADMIN |
| --- | --- | --- | --- |
| Generar, consultar nombre sugerido y recuperar publicación | Materia propia y activa para iniciar una generación. Documentos propios de esa materia con autorización vigente. La publicación confirmada puede recuperarse tras archivar la materia. | Denegado | Denegado |
| Catálogo y reproductor | Materia propia | Materia propia, si existe | Materia propia, si existe |
| Enviar un intento y recuperar evaluación | Actividad propia. Spring evalúa y autoriza el resultado guardado. | Mismos controles de propiedad para actividades existentes | Mismos controles de propiedad para actividades existentes |
| Leer borradores o bancos, editar preguntas o claves, publicar manualmente | Denegado | Denegado | Denegado |
| Funciones administrativas | Denegado | Operaciones autorizadas en su ámbito | Operaciones administrativas globales según la política vigente |

Spring Security deniega las rutas H5 editoriales y la creación manual H3. Sus controladores públicos se retiraron y el BFF excluye esas rutas. Los casos de uso internos de revisión y edición siguen disponibles dentro de Spring. El reproductor recibe opciones, pistas y referencias documentales mediante DTO de lectura y una proyección explícita del BFF. Spring devuelve claves y explicaciones en la evaluación del intento propio guardado.

## Validación y persistencia

Flask conserva Structured Output y la reparación acotada. Spring verifica cantidad, duplicados, opciones, evidencia literal, correspondencia de la explicación y que las pistas no contengan el término exacto. Abstract Factory debe construir un tablero evaluable con el contenido validado. Las comprobaciones automáticas cubren consistencia y evidencia textual. No constituyen una certificación pedagógica de cada ejercicio.

La transacción MySQL guarda el borrador H5, el consecutivo y la actividad antes de confirmar la publicación. La migración V8 registra `AUTOMATIC` con `review_confirmed=false` y conserva `HUMAN_REVIEW` para publicaciones de revisión confirmada. H5 retiene el modelo, la extracción y las evidencias. Spring verifica el consentimiento documental antes de llamar a Gemini y vuelve a comprobar extracción y autorización antes de confirmar la publicación.

`POST /api/v1/subjects/{subjectId}/activity-generation` devuelve 201 al publicar y 200 al repetir la misma solicitud con el mismo `requestId`. `GET /api/v1/subjects/{subjectId}/activity-generation/{requestId}` recupera la actividad publicada. Si un fallo impidió confirmar la transacción, el mismo identificador permite reintentar. El cliente conserva configuración y clave durante ese reintento. [Contrato HTTP](openapi.json)

Los intentos siguen pasando por la evaluación de Spring y el outbox. H7-C consume el evento para progreso e indicadores. H7-D lee el historial de intentos para actualizar la evidencia adaptativa.

## Verificación de navegador

Con `SIARE_LIVE_GENERATION=1`, la prueba `frontend/tests/e2e/notebook-generation.spec.ts` usa documentos sintéticos y el despliegue real en 3100. Reparte Quiz de 5 y 15 preguntas en escritorio, Quiz de 10 y Crucigrama en móvil. Comprueba además autorización, visor PDF, nombre editable, pérdida de respuesta posterior a la publicación, reintento y resultados.
