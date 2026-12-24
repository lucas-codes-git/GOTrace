package routes

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"sort"
	"sync"
	"time"

	"gotrace/internal/gtfs"
)

type Handler struct {
	mux             *http.ServeMux
	staticData      *gtfs.StaticData
	shapeIDsByRoute map[string][]string

	mu        sync.RWMutex
	snapshot  *Snapshot
	alerts    []ServiceAlert
	railStops []Stop
}

type Snapshot struct {
	ObservedAt           time.Time  `json:"observed_at"`
	FeedTimestamp        *time.Time `json:"feed_timestamp,omitempty"`
	TripUpdatesTimestamp *time.Time `json:"trip_updates_timestamp,omitempty"`
	MatchedTrips         int        `json:"matched_trips"`
	MatchedShapes        int        `json:"matched_shapes"`
	Trains               []Train    `json:"trains"`
}

type Train struct {
	EntityID            string     `json:"entity_id"`
	TripID              string     `json:"trip_id,omitempty"`
	RouteID             string     `json:"route_id,omitempty"`
	RouteName           string     `json:"route_name,omitempty"`
	DirectionID         *uint32    `json:"direction_id,omitempty"`
	DirectionName       string     `json:"direction_name,omitempty"`
	ShapeID             string     `json:"shape_id,omitempty"`
	Latitude            float64    `json:"latitude"`
	Longitude           float64    `json:"longitude"`
	Bearing             *float32   `json:"bearing,omitempty"`
	PositionTimestamp   *time.Time `json:"position_timestamp,omitempty"`
	SpeedMPS            *float32   `json:"speed_mps,omitempty"`
	CurrentStatus       string     `json:"current_status,omitempty"`
	StopID              string     `json:"stop_id,omitempty"`
	StopName            string     `json:"stop_name,omitempty"`
	CurrentStopSequence *uint32    `json:"current_stop_sequence,omitempty"`
	UpcomingStops       []StopTime `json:"upcoming_stops,omitempty"`
	OriginStopName      string     `json:"origin_stop_name,omitempty"`
	TerminalStopName    string     `json:"terminal_stop_name,omitempty"`
	// StopCount is every stop on the trip. RemainingStopCount counts stops after the current one.
	StopCount          int `json:"stop_count,omitempty"`
	RemainingStopCount int `json:"remaining_stop_count,omitempty"`
}

type StopTime struct {
	StopID               string     `json:"stop_id,omitempty"`
	StopName             string     `json:"stop_name,omitempty"`
	Latitude             *float64   `json:"latitude,omitempty"`
	Longitude            *float64   `json:"longitude,omitempty"`
	StopSequence         *uint32    `json:"stop_sequence,omitempty"`
	ArrivalTime          *time.Time `json:"arrival_time,omitempty"`
	DepartureTime        *time.Time `json:"departure_time,omitempty"`
	ScheduleRelationship string     `json:"schedule_relationship,omitempty"`
}

func NewHandler(staticData *gtfs.StaticData) (*Handler, error) {
	if staticData == nil {
		return nil, fmt.Errorf("static GTFS data is nil")
	}

	handler := &Handler{
		mux:             http.NewServeMux(),
		staticData:      staticData,
		shapeIDsByRoute: make(map[string][]string),
	}
	handler.indexRouteShapes()
	handler.indexRailStops()
	handler.mux.HandleFunc("GET /api/trains", handler.getTrains)
	handler.mux.HandleFunc("GET /api/routes", handler.getRoutes)
	handler.mux.HandleFunc("GET /api/stops", handler.getStops)
	handler.mux.HandleFunc("GET /api/alerts", handler.getAlerts)
	handler.mux.HandleFunc("GET /api/routes/{routeID}/shapes", handler.getRouteShapes)

	return handler, nil
}

func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h.mux.ServeHTTP(w, r)
}

func (h *Handler) UpdateSnapshot(snapshot Snapshot) {
	snapshot.Trains = append([]Train(nil), snapshot.Trains...)

	h.mu.Lock()
	h.snapshot = &snapshot
	h.mu.Unlock()
}

func (h *Handler) indexRouteShapes() {
	shapeIDsByRoute := make(map[string]map[string]struct{})
	for _, trip := range h.staticData.TripsByID {
		if trip.RouteID == "" || trip.ShapeID == "" {
			continue
		}
		if len(h.staticData.ShapesByID[trip.ShapeID]) < 2 {
			continue
		}

		if shapeIDsByRoute[trip.RouteID] == nil {
			shapeIDsByRoute[trip.RouteID] = make(map[string]struct{})
		}
		shapeIDsByRoute[trip.RouteID][trip.ShapeID] = struct{}{}
	}

	for routeID, shapeIDs := range shapeIDsByRoute {
		indexedIDs := make([]string, 0, len(shapeIDs))
		for shapeID := range shapeIDs {
			indexedIDs = append(indexedIDs, shapeID)
		}
		sort.Strings(indexedIDs)
		h.shapeIDsByRoute[routeID] = indexedIDs
	}
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if err := json.NewEncoder(w).Encode(value); err != nil {
		slog.Error("encoding HTTP JSON response", "error", err)
	}
}
