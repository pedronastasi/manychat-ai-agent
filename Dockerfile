# syntax=docker/dockerfile:1

# ---- manifests --------------------------------------------------------------
FROM node:26-alpine AS manifests
WORKDIR /app
# Node 25+ no longer bundles corepack; install it so `packageManager` pins pnpm.
RUN npm install -g corepack@latest && corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# ---- production dependencies ------------------------------------------------
# A stage of its own, never `--prod` over the full install below: that leaves
# the dev packages in node_modules/.pnpm, and they reach the runtime image.
FROM manifests AS prod-deps
RUN pnpm install --frozen-lockfile --prod

# ---- build ------------------------------------------------------------------
FROM manifests AS build
RUN pnpm install --frozen-lockfile

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN pnpm build

# ---- runtime ----------------------------------------------------------------
FROM node:26-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Runs as an unprivileged user. node:alpine ships a `node` user for this.
# ffmpeg splits an inbound video into frames and a soundtrack (specs/020);
# without it every video gets the media fallback.
RUN apk add --no-cache tini ffmpeg && chown -R node:node /app

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
# Migrations are applied at startup, so they must ship with the image.
COPY --chown=node:node db/migrations ./db/migrations
# A plugin copied into node_modules imports the bare `manychat-ai-agent`
# (specs/036); this link resolves it to the agent itself.
RUN ln -s /app /app/node_modules/manychat-ai-agent

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# tini reaps zombies and forwards signals, so SIGTERM reaches the graceful
# shutdown path instead of the container being killed outright.
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/main.js"]
