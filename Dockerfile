FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Sem scripts de instalação: pacote de terceiro não executa código aqui.
RUN npm ci --ignore-scripts
COPY . .
RUN npx vite build

FROM caddy:2.11.9-alpine
# A porta é 8080, então o Caddy dispensa o privilégio de abrir portas baixas.
RUN setcap -r /usr/bin/caddy
COPY server/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
USER 10001
EXPOSE 8080
