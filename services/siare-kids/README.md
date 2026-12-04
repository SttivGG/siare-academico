# TaskUp · Aventura

Plataforma educativa en español con Chispa, un robot SVG que acompaña al jugador. Los cuatro mundos incluyen **Matemáticas, Lenguaje, Ciencias y Optimización**. Hay 13 niveles y 65 preguntas. Optimización cubre programación lineal, método gráfico, Gauss–Jordan y Simplex.

## Ejecutar en Windows o Linux

Se recomienda **Node.js 22.3 o posterior**. `pdf-parse` también admite Node 20.16 o posterior de la rama 20. El servidor usa MongoDB Community local o un clúster de MongoDB Atlas.

1. Abre esta carpeta como proyecto en VS Code y ejecuta `npm ci`.
2. Crea `.env` copiando `.env.example`. En PowerShell puedes usar `Copy-Item .env.example .env`. Genera el secreto con `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"` y pégalo como valor de `JWT_SECRET`. Si usas Atlas, pon la URI en `MONGODB_URI`.
3. Si usas MongoDB local, inicia tu servicio de MongoDB en el puerto 27017. Si usas un `mongod` portátil, configura un directorio de datos escribible y ejecútalo con `mongod --dbpath <directorio-de-datos> --bind_ip 127.0.0.1 --port 27017`.
4. Ejecuta `npm run build` y después `npm start`. Abre [TaskUp en el navegador](http://127.0.0.1:4173/). En esta misma instalación puedes abrir `http://127.0.0.1:4173/#/perfil`.

Para editar con recarga automática, ejecuta `npm run dev` con MongoDB activo y abre [Vite](http://127.0.0.1:5173/). Detén primero cualquier instancia anterior de la API que ocupe el puerto 4173. Usa siempre la misma dirección si quieres conservar el progreso de invitado en ese navegador.

## Docker Compose

Con Docker Desktop o Docker Engine activo y `.env` creado, ejecuta `docker compose up --build -d` y abre [TaskUp](http://127.0.0.1:4173/). Detén primero una instancia local de TaskUp que esté usando ese puerto. Compose levanta la aplicación y un servidor MongoDB interno. Los datos del contenedor se conservan en el volumen `taskup_data`.

## Cómo se juega

- **Guía de estudio:** lee una ficha de cualquiera de los 13 temas, revela un ejemplo paso a paso y practica con retroalimentación. Incluye cuatro actividades interactivas y enlaces al juego.
- **Aventura:** Chispa presenta las reglas y explica cada respuesta. El XP total abre los niveles 2, 3 y 4 al llegar a 60, 140 y 230 XP. También puedes abrir el siguiente nivel de una materia con dos estrellas en la etapa anterior. Un nivel perfecto otorga tres estrellas.
- **Quiz y Auditoría:** practica contra el reloj o identifica un error. Las actividades terminadas registran el día en la racha. El perfil muestra el historial de siete días y el récord.
- **Misiones:** cobra premios por la práctica diaria, por practicar tres días distintos durante la semana y por reunir estrellas. La semana comienza el lunes.
- **Vestuario:** prueba prendas sobre el SVG de Chispa, compra con monedas y equipa o quita una capa por categoría. La capa de héroe cuesta 140 monedas.
- **Reto sorpresa:** se ofrece aproximadamente cada 55 segundos en Inicio y da 20 XP al acertar. Puedes tocar a Chispa para que te cuente un dato curioso.
- **Biblioteca PDF:** con una cuenta, sube un PDF de hasta 5 MB con texto seleccionable. El servidor guarda el texto extraído de hasta 30 páginas en MongoDB y lo muestra solamente al dueño de la cuenta.

## Persistencia y estructura

El progreso de invitado se guarda en `localStorage`. Al registrarte, el servidor reconstruye esa aventura a partir de sus actividades y la vincula a la nueva cuenta. El JWT dura 30 días y las contraseñas se almacenan con bcrypt. Los cambios de una cuenta se envían después de 1.5 segundos sin actividad de guardado. Los cambios pendientes se retoman al volver a conectarse. Socket.IO comunica las actualizaciones a las pestañas de esa misma cuenta.

- `server/` contiene la API Express, autenticación, Socket.IO y los modelos Mongoose.
- `client/src/components/` contiene el SVG original de Chispa, el mapa y los controles visuales.
- `client/src/views/` contiene las pantallas React y `client/src/store/` maneja el estado con Zustand.
- `client/src/data/content.js` contiene las preguntas, explicaciones y prendas. Conserva el orden de niveles y preguntas existentes al añadir contenido para que el historial siga siendo reproducible.
- `client/src/data/progress.js` contiene las reglas de progresión que usan tanto el navegador como el servidor.

Verificaciones locales: `npm test`, `npm run build` y `GET /api/health`. La ruta de salud devuelve `200` cuando MongoDB responde.
