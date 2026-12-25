# Local development

## Requirements

- Go (matching `go.mod`)
- Node.js with npm
- A Metrolinx API key
- Static GTFS files for GO Transit in `data/gtfs/go`: `routes.txt`, `trips.txt`, `stops.txt`, `stop_times.txt`, and `shapes.txt`

## Setup

1. Create `.env` in the repository root:

   ```
   METROLINX_KEY=your-key-here
   ```

   Do not commit this file.

2. Make sure the GTFS files are in `data/gtfs/go`.

## Run

On macOS, Linux, WSL, or Git Bash:

```bash
bash ./start-dev.sh
```

This builds the Go API, runs `npm ci` if frontend dependencies are missing, and stops the API when you press Ctrl+C.

On Windows PowerShell, use `.\start-dev.ps1`, which opens separate terminals for the API and the frontend.

Then open http://127.0.0.1:5173.

To run the two halves yourself:

- API: `go run ./cmd/server` (listens on `:8080`)
- Frontend: `cd frontend && npm run dev` (Vite on `127.0.0.1:5173`)

## How the pieces connect

- Vite proxies `/api` requests to the Go server on port 8080.
- The Go server polls the Metrolinx vehicle-position, trip-update, and alert feeds, then joins them with the static GTFS data.
- Frontend endpoints: `/api/trains`, `/api/stops`, `/api/alerts`, `/api/routes`, and `/api/routes/{routeID}/shapes`.
- The map uses CARTO Voyager tiles.
- The frontend polls `/api/trains` about once per second. Trains move smoothly between updates, and motion never runs past the next stop.

## Useful checks

```bash
# Go
go vet ./...
go test ./...

# Frontend
cd frontend
npx tsc --noEmit
npm run build
```

## Code layout

- `cmd/server/`: API entry point and the feed polling and joining code.
- `internal/`: API handlers, GTFS loading, and feed clients.
- `frontend/src/api/`: types and fetch functions.
- `frontend/src/hooks/`: live train polling and reference data.
- `frontend/src/map/`: MapLibre setup, layers, stop pins, map controls, and motion.
- `frontend/src/components/`: search, stop card, train card, and panels.
- `frontend/src/styles/`: CSS partials, imported in order by `index.css`.

## Related docs

- [deployment.md](./deployment.md): deploying the app to Render.
- [3d-train-model.md](./3d-train-model.md): why the 3D GLB train model was dropped, and what to check if it is revisited.
