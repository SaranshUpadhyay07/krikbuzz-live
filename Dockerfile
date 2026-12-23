FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci && npx prisma generate
COPY . .
RUN npm run build
ENV HOST=0.0.0.0 PORT=3000
USER node
EXPOSE 3000
CMD ["sh","-c","if [ \"$KRIKBUZZ_INIT_SCHEMA\" = 1 ]; then ./node_modules/.bin/prisma db push --skip-generate || exit $?; fi; exec node build/server.js"]
