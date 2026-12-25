FROM node:22-alpine AS frontend-build

WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM golang:1.27-alpine AS server-build

RUN apk add --no-cache ca-certificates curl unzip
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -o /out/gotrace ./cmd/server
RUN set -eux; \
    mkdir -p /out/data/gtfs/go; \
    curl -fSL 'https://assets.metrolinx.com/raw/upload/Documents/Metrolinx/Open%20Data/GO-GTFS.zip' -o /tmp/go-gtfs.zip; \
    unzip -jo /tmp/go-gtfs.zip routes.txt trips.txt stops.txt stop_times.txt shapes.txt -d /out/data/gtfs/go; \
    for file in routes.txt trips.txt stops.txt stop_times.txt shapes.txt; do test -s "/out/data/gtfs/go/$file"; done; \
    rm /tmp/go-gtfs.zip
COPY --from=frontend-build /src/frontend/dist /out/frontend/dist

FROM alpine:3.22

RUN apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=server-build /out/gotrace ./gotrace
COPY --from=server-build /out/data/gtfs/go ./data/gtfs/go
COPY --from=server-build /out/frontend/dist ./frontend/dist

ENV WEB_DIR=/app/frontend/dist
EXPOSE 10000
ENTRYPOINT ["/app/gotrace"]
