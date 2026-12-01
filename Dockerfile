# Estágio "web": estático do painel, servido pelo Caddy. Estágio "api": Node rodando o TypeScript
# direto (o Node 24 remove os tipos sozinho; nada de passo de compilação).
FROM node:24-bookworm-slim AS build
RUN corepack enable
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile && pnpm --filter @avalia/web build

FROM scratch AS web
COPY --from=build /app/apps/web/dist/ /

FROM node:24-bookworm-slim AS api
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY evals/package.json ./evals/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY --from=build /app/apps/web/dist ./web
RUN CI=true pnpm install --frozen-lockfile --prod --filter @avalia/api... && chown -R node:node /app
USER node
ENV NODE_ENV=production PORTA=8787 WEB_DIR=/app/web
EXPOSE 8787
HEALTHCHECK --interval=10s --timeout=3s --retries=10 \
  CMD node -e "fetch('http://127.0.0.1:8787/saude').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--conditions=development", "apps/api/src/main.ts"]
