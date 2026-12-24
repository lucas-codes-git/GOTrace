package routes

import (
	"net/http"
	"sort"
)

type StopsResponse struct {
	Stops []Stop `json:"stops"`
}

type Stop struct {
	ID        string  `json:"id"`
	Name      string  `json:"name"`
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
	// RouteID is the lowest-sorted rail route serving the stop, used to colour its marker.
	RouteID string `json:"route_id"`
	// RouteIDs lists every rail route serving the stop, sorted.
	RouteIDs []string `json:"route_ids"`
}

// indexRailStops keeps stops that at least one rail trip serves, so bus-only stops stay off the map.
func (h *Handler) indexRailStops() {
	servedBy := make(map[string]map[string]struct{})
	for tripID, stopTimes := range h.staticData.StopTimesByTrip {
		trip, ok := h.staticData.TripsByID[tripID]
		if !ok {
			continue
		}
		route, ok := h.staticData.RoutesByID[trip.RouteID]
		if !ok || !route.IsRail {
			continue
		}
		for _, stopTime := range stopTimes {
			if int(stopTime.StopIndex) >= len(h.staticData.StopIDs) {
				continue
			}
			stopID := h.staticData.StopIDs[stopTime.StopIndex]
			if servedBy[stopID] == nil {
				servedBy[stopID] = make(map[string]struct{})
			}
			servedBy[stopID][trip.RouteID] = struct{}{}
		}
	}

	stops := make([]Stop, 0, len(servedBy))
	for stopID, routeSet := range servedBy {
		stop, ok := h.staticData.StopsByID[stopID]
		if !ok || !stop.HasCoordinates {
			continue
		}
		routeIDs := make([]string, 0, len(routeSet))
		for routeID := range routeSet {
			routeIDs = append(routeIDs, routeID)
		}
		sort.Strings(routeIDs)
		stops = append(stops, Stop{
			ID:        stop.ID,
			Name:      stop.Name,
			Latitude:  stop.Latitude,
			Longitude: stop.Longitude,
			RouteID:   routeIDs[0],
			RouteIDs:  routeIDs,
		})
	}
	sort.Slice(stops, func(i, j int) bool { return stops[i].ID < stops[j].ID })
	h.railStops = stops
}

func (h *Handler) getStops(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, StopsResponse{Stops: h.railStops})
}
