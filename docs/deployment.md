# Render deployment

GOTrace is deployed as one Docker web service. The Go server serves the built
frontend and API from the same origin, and reads the port assigned by Render.

## Deploy

1. Connect the repository to Render and create a Blueprint from `render.yaml`.
2. Set `METROLINX_KEY` in the service's environment settings.
3. Deploy and open the generated `onrender.com` URL. `/healthz` is the service
   health-check endpoint.

The Docker build downloads the current GO Transit GTFS archive from the
[official Metrolinx developer page](https://www.gotransit.com/en/partner-with-us/software-developers)
and includes only the five files the server uses. Do not commit the local
`data/gtfs/go` files; `stop_times.txt` exceeds GitHub's 100 MB per-file limit.
The archive is updated every few weeks. To refresh it, redeploy with Render's
build cache cleared so Docker downloads the latest feed.

The Metrolinx Access and Use Agreement requires this notice to be displayed in
the app's About section:

> Data used in this product or service is provided with the permission of
> Metrolinx. Metrolinx makes no representations or warranties of any kind,
> express or implied, with respect to the Data and assumes no responsibility
> for the accuracy or currency of the data used in this product or service.

The agreement and download links are on the [official developer page](https://www.gotransit.com/en/partner-with-us/software-developers).

## Local production run

Build the frontend with `npm --prefix frontend run build`, set `WEB_DIR` to
`frontend/dist`, set `METROLINX_KEY`, and run `go run ./cmd/server` from the
repository root. For local development, the frontend dev server continues to
proxy `/api` to port 8080.
