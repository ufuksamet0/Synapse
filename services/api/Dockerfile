FROM node:26-alpine
WORKDIR /srv
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8094
HEALTHCHECK --interval=15s --timeout=5s CMD wget -qO- http://127.0.0.1:8094/healthz || exit 1
CMD ["node", "src/index.js"]
