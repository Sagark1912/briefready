FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV BRIEFREADY_HOST=0.0.0.0
ENV BRIEFREADY_BROWSER_STORAGE=true
ENV TRUST_PROXY_HOPS=1
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/docs/benchmark-*.json ./docs/
USER node
EXPOSE 8080
CMD ["npm","start"]
