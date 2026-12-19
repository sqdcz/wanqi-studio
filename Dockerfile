FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev
FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/node_modules/ws ./node_modules/ws
COPY --from=build /app/dist ./dist
COPY package.json games.js fan-rules.js variants.js chess.js stones.js ./
COPY server/arena.mjs server/private.mjs server/welcome.html server/thread.mjs server/assist.mjs server/public-room.mjs server/compute.mjs server/service.mjs ./server/
COPY --from=build /app/server/runtime ./server/runtime
RUN mkdir /data && chown node:node /data
USER node
ENV ARENA_HOST=0.0.0.0 ARENA_FILE=/data/players.json
EXPOSE 8790
CMD ["node","server/arena.mjs"]
