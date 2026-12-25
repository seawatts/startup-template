# The API server as one container: Bun, the workspace, and the workflow
# bundle (docs/agents/server.md). Build from the repository root:
#
#   docker build -f apps/server/Dockerfile -t api .
#   docker run -p 3001:3001 --env-file <(infisical export …) api
#
# No secrets in the image: the host passes them as environment at start.
FROM oven/bun:1.4.4 AS build
WORKDIR /repo
COPY . .
RUN bun install --frozen-lockfile --ignore-scripts
RUN cd apps/server && bun run build

FROM oven/bun:1.4.4-slim
WORKDIR /repo
COPY --from=build /repo /repo
WORKDIR /repo/apps/server
ENV NODE_ENV=production API_PORT=3001
EXPOSE 3001
HEALTHCHECK CMD bun -e "fetch('http://127.0.0.1:3001/api/health').then(r => process.exit(r.ok ? 0 : 1))"
# SIGTERM lets in-flight work finish (src/main.ts).
CMD ["bun", "src/main.ts"]
