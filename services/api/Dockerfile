FROM node:26-alpine
WORKDIR /srv
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev 2>/dev/null || npm install --omit=dev
COPY src ./src
EXPOSE 8094
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8094/healthz || exit 1
USER 65532:65532
CMD ["node", "src/index.js"]
