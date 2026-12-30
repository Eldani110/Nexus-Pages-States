# Stage 1: Build client & server + compile native SQLite bindings
FROM node:22-alpine AS builder
WORKDIR /app

RUN apk add --no-cache python3 make g++

COPY package*.json ./
RUN npm install --ignore-scripts=false

COPY . .
RUN npm run build

# Stage 2: Production runtime
FROM node:22-alpine AS production
WORKDIR /app

RUN apk add --no-cache python3 make g++ \
  && mkdir -p /data

ENV NODE_ENV=production
ENV PORT=4100
ENV DB_PATH=/data/states.db

COPY package*.json ./
RUN npm install --omit=dev --ignore-scripts=false \
  && apk del python3 make g++

COPY --from=builder /app/dist ./dist

VOLUME ["/data"]
EXPOSE 4100

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/health || exit 1

CMD ["npm", "run", "start"]
