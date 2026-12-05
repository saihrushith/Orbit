FROM node:24-alpine
WORKDIR /app/vps-db/email-outreach
COPY vps-db/email-outreach/package*.json ./
RUN npm ci --omit=dev
COPY vps-db/email-outreach/*.mjs vps-db/email-outreach/*.sql ./
COPY dashboard/src/lib/outreachEmail.js dashboard/src/lib/outreachAutomation.js dashboard/src/lib/attachments.js /app/dashboard/src/lib/
COPY dashboard/api/_lib/outreachConnections.mjs /app/dashboard/api/_lib/
COPY dashboard/package.json /app/dashboard/
USER node
CMD ["npm", "start"]
