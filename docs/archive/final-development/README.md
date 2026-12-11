# Archivo de desarrollo de SIARE Académico

El contenido se archivó para recuperar trabajo local después de retirar la instalación de Windows. La base es el commit de `main` `ca236e03966a68c8b5248d4768cd399333aefd8d`. Las rutas de producción de esa base se conservan.

## Qué se puede recuperar

| Material | Cómo usarlo |
| --- | --- |
| `document-route-diagnostics.patch` | Guarda los cambios del stash en las rutas JSON y de archivos, el registro de 404 y su prueba. La base del parche es `acba2808ad0908ff05d6852cedb6eba5cb281171`. En un checkout de esa revisión, comprobar con `git apply --check` y aplicar el parche si se quiere reproducir la propuesta. Comparar con el código actual antes de recuperar partes. |
| `browser/` | Prueba histórica de carga, procesamiento, lectura, descarga y archivo de una materia con Playwright. Para recuperarla, copiar ambos archivos a `frontend/tests/archive`, ajustar expectativas al producto y usar una instancia de pruebas. El PDF académico sintético está en `frontend/tests/fixtures/documents/academic.pdf`. La comprobación opcional de credenciales de contenido necesita una muestra de prueba indicada por `SIARE_TEST_PDF`. |
| `persistence/compare.mjs` | Compara inventarios de huellas de MySQL y MongoDB e informa los conteos de Redis. El argumento es el sufijo de `rows-<fase>.json`. Reconstruir insumos sintéticos en el mismo directorio junto a `rows-before.json` y `throttle-explanation.json`. El código espera matrices de huellas, organizadas por tabla o colección, y una bandera booleana `explained` para el caso histórico del contador de cuota. |
| `artifacts/qa-audit` | Procedimiento y herramientas para reconstruir un laboratorio a partir de `v1.0.0`, ejecutar QA y regenerar informes. Los comandos de reproducción se conservan en el README de ese directorio. |
| `diagnostics.md` | Hallazgos históricos de ClickHouse, las rutas de documentos y la integración de progreso. |

Los resultados de las pruebas dependen de la revisión elegida, sus dependencias y las muestras sintéticas. Mantener las salidas de QA, credenciales y datos de las pruebas fuera de Git.
