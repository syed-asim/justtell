# Build from the top folder: docker build -f server/Dockerfile -t justtell-server .
FROM node:22-slim
WORKDIR /srv
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY server/package.json server/
COPY app/package.json app/
RUN npm ci --omit=dev --workspace @justtell/server --workspace @justtell/core && npm cache clean --force
COPY core/src core/src
COPY server/src server/src
COPY server/migrations server/migrations
USER node
WORKDIR /srv/server
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "src/index.ts"]
