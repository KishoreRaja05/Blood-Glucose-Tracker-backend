FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY src ./src

EXPOSE 8003

CMD ["sh", "-c", "npm run db:migrate && npm run db:seed && npm start"]
