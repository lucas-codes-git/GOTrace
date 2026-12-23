Vehicle Positions
GET /api/V1/Gtfs/Feed/VehiclePosition

GET /api/V1/Gtfs/Feed/TripUpdates

GET /api/V1/Gtfs/Feed/Alerts

Train map support
GET /api/V1/ServiceataGlance/Trains/All
GET /api/V1/Stop/All
GET /api/V1/Schedule/Line/All/{Date}
GET /api/V1/Schedule/Line/Stop/{Date}/{LineCode}/{LineDirection}

Local map API
GET /api/trains
GET /api/routes
GET /api/routes/{routeID}/shapes
Server listens on http://localhost:8080

api key is a query param "key"

Frontend development
On Git Bash, WSL, Linux, or macOS, run `bash ./start-dev.sh` from the repository
root to start both servers in one terminal. It builds the Go API, runs `npm ci`
if frontend dependencies are missing, and stops the API when you press Ctrl+C.
On Windows PowerShell, use `.\start-dev.ps1` to open separate server terminals.
Open http://127.0.0.1:5173 when Vite is ready.

The launcher expects `.env` with `METROLINX_KEY` and the four static GTFS files
under `data\gtfs\go` (`routes.txt`, `trips.txt`, `stops.txt`, and `shapes.txt`).

Vite proxies `/api` requests to the Go server on port 8080. The map uses OpenFreeMap
tiles. Train coordinates, bearings, timestamps, speeds, and statuses come from
the vehicle-position feed; the UI does not interpolate positions between reports.
Upcoming-stop times are shown only when reported by GTFS-Realtime TripUpdates, and
train direction labels come from static GTFS trip headsigns. The 3D train markers
are schematic, while their anchors use the reported coordinates.

