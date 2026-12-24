FROM node:22-alpine
WORKDIR /service
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts
COPY api.mjs dispatch.mjs mail.mjs server.mjs ./
USER node
CMD ["node","server.mjs"]
