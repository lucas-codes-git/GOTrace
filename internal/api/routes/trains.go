package routes

import "net/http"

func (h *Handler) getTrains(w http.ResponseWriter, _ *http.Request) {
	h.mu.RLock()
	if h.snapshot == nil {
		h.mu.RUnlock()
		http.Error(w, "train snapshot is not available yet", http.StatusServiceUnavailable)
		return
	}
	snapshot := *h.snapshot
	snapshot.Trains = append([]Train(nil), h.snapshot.Trains...)
	h.mu.RUnlock()

	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, snapshot)
}
