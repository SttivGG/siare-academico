FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY client ./client
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY package*.json ./
COPY server ./server
COPY client/src/data ./client/src/data
COPY --from=build /app/client/dist ./client/dist
USER node
EXPOSE 4173
CMD ["node", "server/index.js"]
