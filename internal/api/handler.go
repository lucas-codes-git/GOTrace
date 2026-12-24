package api

import (
	"fmt"
	"net/http"

	"gotrace/internal/api/routes"
	"gotrace/internal/gtfs"
)

type Handler struct {
	routes *routes.Handler
}

type Snapshot = routes.Snapshot
type Train = routes.Train
type StopTime = routes.StopTime
type ServiceAlert = routes.ServiceAlert

func NewHandler(staticData *gtfs.StaticData) (*Handler, error) {
	routeHandler, err := routes.NewHandler(staticData)
	if err != nil {
		return nil, fmt.Errorf("creating API routes: %w", err)
	}

	return &Handler{routes: routeHandler}, nil
}

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h.routes.ServeHTTP(w, r)
}

func (h *Handler) UpdateSnapshot(snapshot Snapshot) {
	h.routes.UpdateSnapshot(snapshot)
}

func (h *Handler) UpdateAlerts(alerts []ServiceAlert) {
	h.routes.UpdateAlerts(alerts)
}
