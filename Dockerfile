FROM node:24-bookworm-slim AS deps
WORKDIR /srv
COPY package*.json ./
RUN npm ci --no-audit --no-fund
FROM deps AS build
ENV NEXT_TELEMETRY_DISABLED=1 NODE_OPTIONS=--max-old-space-size=1536
COPY app app
COPY next.config.mjs postcss.config.mjs tsconfig.json ./
RUN npm run build
FROM nginx:alpine AS web
LABEL org.opencontainers.image.source="https://github.com/lakshya85664/InsureCore"
COPY --from=build /srv/out /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
FROM deps AS api
LABEL org.opencontainers.image.source="https://github.com/lakshya85664/InsureCore"
COPY *.mjs *.jsx *.sql ./
COPY app app
RUN mkdir -p node_modules/.vite node_modules/.vite-temp && chown node:node node_modules/.vite node_modules/.vite-temp
USER node
CMD ["node","server.mjs"]
FROM api AS worker
CMD ["node","worker.mjs"]
FROM node:24-bookworm-slim AS sandbox
LABEL org.opencontainers.image.source="https://github.com/lakshya85664/InsureCore"
WORKDIR /srv
COPY sandbox.mjs signed.mjs engine.mjs ./
RUN mkdir /store && chown node:node /store
USER node
CMD ["node","sandbox.mjs"]
