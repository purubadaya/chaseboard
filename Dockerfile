FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost/build npm run build && mkdir -p /app/document-store && chown -R node:node /app
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npm","start"]
