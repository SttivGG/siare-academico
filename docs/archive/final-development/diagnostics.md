# Notas de recuperación

## ClickHouse

En el diagnóstico histórico el código 241 aparecía durante las fusiones de `system.metric_log`. El servidor tenía un límite explícito de 768 MiB y el contenedor, un límite de 1 GiB y una CPU. La contabilidad interna del motor, el RSS y la memoria del cgroup se miden por separado. Los errores confirmaron presión sobre el límite interno. Los contadores de cgroup y el estado de Docker se revisaron por separado para distinguir ese caso de una terminación por falta de memoria.

Las partes anchas podían estar por debajo del umbral de 131.072 filas para activar fusiones verticales. Para evaluar esa hipótesis, reproducir el esquema con datos sintéticos y partes comparables en una instancia aislada. Cambiar únicamente el umbral de la tabla de métricas, observar el algoritmo elegido y comparar picos de memoria, duración, errores, conteo de filas y sumas de comprobación. La propuesta quedó como experimento pendiente.

## Ingreso de documentos

El diagnóstico histórico diferenció el rechazo de adjuntos del 404 de enrutamiento. Un PDF incremental podía asociar un manifiesto de credenciales de contenido desde el catálogo activo. La relación declarada y el tipo MIME eran insuficientes para verificar la firma, su vínculo con los bytes del documento y la confianza del firmante.

La prueba de navegador recuperada cubre el rechazo de un tipo antiguo y de un PDF dañado, la extracción de texto de una muestra sintética y la descarga. La prueba opcional aporta una muestra sintética de credenciales de contenido y comprueba la descarga byte a byte una vez completado el flujo de aislamiento. Los identificadores de documentos y el origen pueden aparecer en el registro de diagnóstico de 404 si se aplica el parche histórico. Revisar privacidad y retención antes de activar esa instrumentación.

## Continuidad de despliegue y progreso

Las comprobaciones históricas comparaban las imágenes realmente seleccionadas por Compose con las identificadas en el manifiesto de despliegue. La prueba HTTP confirma la comunicación desde Next.js hasta Spring. La aceptación funcional de progreso necesita además observar aplicación de eventos, entrega analítica, invalidación y reconciliación. Una diferencia en el contador de cuota por una prueba sintética se debe revisar aparte de posibles pérdidas de filas de negocio.

Cassandra mantiene la confirmación durable de progreso. Los indicadores de ClickHouse deben deduplicarse por identificador de evento cuando hay acuses ambiguos. Redis conserva resultados regenerables y la verificación funcional debe cubrir tanto invalidación como consulta a la fuente. Usar migraciones nuevas para modificar un esquema existente y conservar el historial de Flyway.
