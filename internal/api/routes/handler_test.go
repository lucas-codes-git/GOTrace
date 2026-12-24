package routes

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"gotrace/internal/gtfs"
)

func TestRoutesAndShapesEndpoints(t *testing.T) {
	staticData := &gtfs.StaticData{
		TripsByID: map[string]gtfs.Trip{
			"trip-1": {ID: "trip-1", RouteID: "route-1", ShapeID: "shape-1"},
		},
		ShapesByID: map[string][]gtfs.ShapePoint{
			"shape-1": {
				{Latitude: 43.5, Longitude: -79.5, Sequence: 1},
				{Latitude: 43.6, Longitude: -79.6, Sequence: 2},
			},
		},
		RoutesByID: map[string]gtfs.Route{
			"route-1": {ID: "route-1", ShortName: "GO", Color: "123456", IsRail: true},
		},
	}
	handler, err := NewHandler(staticData)
	if err != nil {
		t.Fatalf("NewHandler() error = %v", err)
	}

	routesResponse := httptest.NewRecorder()
	handler.ServeHTTP(routesResponse, httptest.NewRequest(http.MethodGet, "/api/routes", nil))
	if routesResponse.Code != http.StatusOK {
		t.Fatalf("GET /api/routes status = %d, want %d", routesResponse.Code, http.StatusOK)
	}
	var routes RoutesResponse
	if err := json.Unmarshal(routesResponse.Body.Bytes(), &routes); err != nil {
		t.Fatalf("decoding routes response: %v", err)
	}
	if len(routes.Routes) != 1 || routes.Routes[0].ID != "route-1" {
		t.Fatalf("routes response = %+v, want route-1", routes.Routes)
	}

	shapesResponse := httptest.NewRecorder()
	handler.ServeHTTP(shapesResponse, httptest.NewRequest(http.MethodGet, "/api/routes/route-1/shapes", nil))
	if shapesResponse.Code != http.StatusOK {
		t.Fatalf("GET route shapes status = %d, want %d", shapesResponse.Code, http.StatusOK)
	}
	var collection FeatureCollection
	if err := json.Unmarshal(shapesResponse.Body.Bytes(), &collection); err != nil {
		t.Fatalf("decoding shape response: %v", err)
	}
	if len(collection.Features) != 1 || collection.Features[0].Geometry.Coordinates[0] != [2]float64{-79.5, 43.5} {
		t.Fatalf("shape response = %+v, want [longitude, latitude] coordinates", collection)
	}
}

func TestTrainsEndpointReturnsLatestSnapshot(t *testing.T) {
	handler, err := NewHandler(&gtfs.StaticData{})
	if err != nil {
		t.Fatalf("NewHandler() error = %v", err)
	}

	unavailable := httptest.NewRecorder()
	handler.ServeHTTP(unavailable, httptest.NewRequest(http.MethodGet, "/api/trains", nil))
	if unavailable.Code != http.StatusServiceUnavailable {
		t.Fatalf("GET /api/trains before first snapshot status = %d, want %d", unavailable.Code, http.StatusServiceUnavailable)
	}

	handler.UpdateSnapshot(Snapshot{
		ObservedAt: time.Date(2026, time.December, 22, 19, 0, 0, 0, time.UTC),
		Trains:     []Train{{EntityID: "entity-1", Latitude: 43.5, Longitude: -79.5}},
	})
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/api/trains", nil))
	if response.Code != http.StatusOK {
		t.Fatalf("GET /api/trains status = %d, want %d", response.Code, http.StatusOK)
	}
	var snapshot Snapshot
	if err := json.Unmarshal(response.Body.Bytes(), &snapshot); err != nil {
		t.Fatalf("decoding train response: %v", err)
	}
	if len(snapshot.Trains) != 1 || snapshot.Trains[0].EntityID != "entity-1" {
		t.Fatalf("train response = %+v, want entity-1", snapshot.Trains)
	}
}
