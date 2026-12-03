FROM node:24-alpine
WORKDIR /app/vps-db/direct-api

COPY --chmod=0644 vps-db/direct-api/package.json vps-db/direct-api/package-lock.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi; npm ci --omit=dev

COPY --chmod=0644 vps-db/ats-api-workflow.json vps-db/check-request.sheets-api.js /app/vps-db/
RUN mkdir -p /app/vps-db/data-api
COPY --chmod=0644 vps-db/data-api/build.js vps-db/data-api/query.js vps-db/data-api/prepare.js /app/vps-db/data-api/
COPY --chmod=0644 vps-db/direct-api/*.mjs ./

USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
