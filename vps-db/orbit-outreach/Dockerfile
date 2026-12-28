FROM node:22-alpine
WORKDIR /service
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY api.mjs dispatch.mjs safeguards.mjs mail.mjs server.mjs ./
USER node
CMD ["node","server.mjs"]
