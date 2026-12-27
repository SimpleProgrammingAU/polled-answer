# The API's image, which compose.yml builds (docs/deployment.md).
#
# There's no build step: Node runs the TypeScript as it is, stripping its types. It refuses to for a
# file under node_modules, so the image keeps the workspace's layout, where node_modules only links to
# the engine and the schemas in packages/, and Node resolves each link to the real file. `pnpm deploy`
# would copy them into node_modules instead.
#
# .dockerignore lets in only what's copied here, so a package that the API starts to depend on needs a
# line in both.

FROM node:26-alpine AS build
WORKDIR /app
# npm rather than Corepack, which Node no longer brings from 25. packageManager pins the version, so
# it's written once.
COPY package.json ./
RUN npm install --global "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")"
# The manifests first, so that the install runs again only when a dependency changes. The design
# system's, the verifier's and the website's are here because pnpm checks the lockfile against every
# package in the workspace.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/api/package.json packages/api/
COPY packages/design-system/package.json packages/design-system/
COPY packages/engine/package.json packages/engine/
COPY packages/schemas/package.json packages/schemas/
COPY packages/verifier/package.json packages/verifier/
COPY packages/website/package.json packages/website/
# The API's dependencies and its workspace packages', without the development ones. --ignore-scripts
# leaves out the repository's own `prepare`, which installs git hooks.
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter '@polledanswer/api...'
COPY packages packages/
# A copy keeps each file's mode, and a clone made under a strict umask has files only their owner can
# read, which `node` isn't.
RUN chmod -R a+rX packages

FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY LICENSE package.json ./
COPY --from=build /app/node_modules node_modules/
COPY --from=build /app/packages/api packages/api/
COPY --from=build /app/packages/engine packages/engine/
COPY --from=build /app/packages/schemas packages/schemas/
USER node
EXPOSE 3000
# 127.0.0.1 rather than localhost, which can mean ::1, where the API doesn't listen. Each check is a
# request that no limit applies to and that isn't logged. `-Y off` keeps it from going through an HTTP
# proxy: Docker gives the container the one its client is set up with, and this wget ignores no_proxy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --start-interval=1s --retries=3 \
	CMD wget -Y off --quiet --output-document=/dev/null "http://127.0.0.1:${PORT:-3000}/health"
# Node itself, rather than `pnpm start`, so that it's the process Docker sends SIGTERM to, which lets
# requests in flight finish (packages/api/README.md).
CMD ["node", "packages/api/src/main.ts"]
