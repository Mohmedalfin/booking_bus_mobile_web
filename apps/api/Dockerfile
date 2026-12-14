# Build dari root repo:  docker build -f apps/api/Dockerfile -t mahendra-api .
FROM node:24-slim AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @mahendra/api --include-workspace-root=false
COPY apps/api apps/api
RUN npm run build -w @mahendra/api

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @mahendra/api --include-workspace-root=false --omit=dev
COPY --from=build /repo/apps/api/dist apps/api/dist
USER node
WORKDIR /repo/apps/api
# Cloud Run mengisi PORT; kredensial datang dari service account (ADC), bukan file.
CMD ["node", "dist/server.js"]
