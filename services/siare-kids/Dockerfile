FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY client ./client
COPY server ./server
RUN npm test && npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb
LABEL org.opencontainers.image.source="https://github.com/maicol438/TaskUP-AVENTURA" \
      io.siare.kids.upstream-revision="9070c1ec0b1bbbc1ab1ebf6f5df93ca27808a983"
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
