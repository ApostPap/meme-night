FROM node:22-slim

ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=3001

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY scripts ./scripts

VOLUME /data
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s \
  CMD node -e "fetch('http://localhost:3001/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "src/index.js"]
