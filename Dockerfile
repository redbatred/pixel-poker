# ---- Build the frontend (outputs to ../backend/assets/dist) ----
FROM node:20-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- Build the Go server (embeds the built frontend) ----
FROM golang:1.26-alpine AS backend
WORKDIR /app/backend
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
# Bring in the freshly built frontend (assets/dist), which //go:embed picks up.
COPY --from=frontend /app/backend/assets ./assets
RUN CGO_ENABLED=0 go build -o /pixel-poker .

# ---- Minimal runtime image ----
FROM alpine:latest
RUN adduser -D -u 10001 app
USER app
COPY --from=backend /pixel-poker /pixel-poker
# Hosting platforms inject $PORT; the server reads it (defaults to 8080).
ENV PORT=8080
EXPOSE 8080
ENTRYPOINT ["/pixel-poker"]
