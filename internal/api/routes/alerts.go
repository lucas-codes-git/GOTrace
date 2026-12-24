package routes

import (
	"net/http"
	"time"
)

type ServiceAlert struct {
	ID          string     `json:"id"`
	Header      string     `json:"header,omitempty"`
	Description string     `json:"description,omitempty"`
	Effect      string     `json:"effect,omitempty"`
	Severity    string     `json:"severity,omitempty"`
	RouteIDs    []string   `json:"route_ids,omitempty"`
	StopIDs     []string   `json:"stop_ids,omitempty"`
	Start       *time.Time `json:"start,omitempty"`
	End         *time.Time `json:"end,omitempty"`
}

func (h *Handler) UpdateAlerts(alerts []ServiceAlert) {
	alerts = append([]ServiceAlert(nil), alerts...)

	h.mu.Lock()
	h.alerts = alerts
	h.mu.Unlock()
}

func (h *Handler) getAlerts(w http.ResponseWriter, _ *http.Request) {
	h.mu.RLock()
	alerts := append([]ServiceAlert{}, h.alerts...)
	h.mu.RUnlock()

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, struct {
		Alerts []ServiceAlert `json:"alerts"`
	}{Alerts: alerts})
}
