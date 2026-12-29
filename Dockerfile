# WareTrack: the built app, the warehouse's reference backend and, for each model named in WARETRACK_TWINS, its
# gateway, served from one port. None of it has authentication: see SECURITY.md before exposing this container
# beyond your own machine.

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Read by Vite at build time; all three are optional.
#   VITE_WORLD_SOURCE=live   follow the backend without ?source=live in the URL
#   VITE_API_BASE            where the backend is (default /api/v1, this server)
#   VITE_EMBED_ORIGINS       comma-separated origins allowed to drive the view from a frame
ARG VITE_WORLD_SOURCE=""
ARG VITE_API_BASE=""
ARG VITE_EMBED_ORIGINS=""

RUN npm run build && npm run build:api

# ---- runtime ----
FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# The server bundle imports nothing but node: built-ins, so the image needs no
# node_modules: just the two build outputs.
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-api ./dist-api

# Where a gateway keeps what it was told, once WARETRACK_DATA=/data is set; mount a volume there to keep it.
RUN mkdir /data && chown node:node /data

USER node
EXPOSE 8787
# The server listens on this machine only unless told otherwise. Inside a container that would be the
# container itself, so it listens on every interface here; publish it with `-p 127.0.0.1:8787:8787` to keep
# it on the host alone. It answers to localhost and IP addresses; to reach it by a name, pass that name in
# ALLOWED_HOSTS (`-e ALLOWED_HOSTS=yard.example.com`). A gateway for a model of your own (docs/MODELS.md):
#   -v ./models:/models:ro -v twin-data:/data -e WARETRACK_TWINS=/models/plant.json -e WARETRACK_DATA=/data
# Reports reach a container from outside it, so they need WARETRACK_INGEST_TOKEN.
CMD ["node", "dist-api/standalone.js", "--static", "dist", "--host", "0.0.0.0"]
