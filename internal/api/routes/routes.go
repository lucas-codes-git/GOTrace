package routes

import (
	"net/http"
	"sort"
)

type RoutesResponse struct {
	Routes []Route `json:"routes"`
}

type Route struct {
	ID        string `json:"id"`
	ShortName string `json:"short_name,omitempty"`
	LongName  string `json:"long_name,omitempty"`
	Color     string `json:"color,omitempty"`
	TextColor string `json:"text_color,omitempty"`
}

type FeatureCollection struct {
	Type     string    `json:"type"`
	Features []Feature `json:"features"`
}

type Feature struct {
	Type       string             `json:"type"`
	Properties ShapeProperties    `json:"properties"`
	Geometry   LineStringGeometry `json:"geometry"`
}

type ShapeProperties struct {
	RouteID   string `json:"route_id"`
	ShapeID   string `json:"shape_id"`
	ShortName string `json:"short_name,omitempty"`
	LongName  string `json:"long_name,omitempty"`
	Color     string `json:"color,omitempty"`
}

type LineStringGeometry struct {
	Type        string       `json:"type"`
	Coordinates [][2]float64 `json:"coordinates"`
}

func (h *Handler) getRoutes(w http.ResponseWriter, _ *http.Request) {
	routeIDs := make([]string, 0, len(h.staticData.RoutesByID))
	for routeID, route := range h.staticData.RoutesByID {
		if !route.IsRail {
			continue
		}
		routeIDs = append(routeIDs, routeID)
	}
	sort.Strings(routeIDs)

	routes := make([]Route, 0, len(routeIDs))
	for _, routeID := range routeIDs {
		staticRoute := h.staticData.RoutesByID[routeID]
		routes = append(routes, Route{
			ID:        staticRoute.ID,
			ShortName: staticRoute.ShortName,
			LongName:  staticRoute.LongName,
			Color:     staticRoute.Color,
			TextColor: staticRoute.TextColor,
		})
	}

	writeJSON(w, RoutesResponse{Routes: routes})
}

func (h *Handler) getRouteShapes(w http.ResponseWriter, r *http.Request) {
	routeID := r.PathValue("routeID")
	staticRoute, ok := h.staticData.RoutesByID[routeID]
	if !ok {
		http.NotFound(w, r)
		return
	}

	shapeIDs := h.shapeIDsByRoute[routeID]
	features := make([]Feature, 0, len(shapeIDs))
	for _, shapeID := range shapeIDs {
		points := h.staticData.ShapesByID[shapeID]
		coordinates := make([][2]float64, 0, len(points))
		for _, point := range points {
			coordinates = append(coordinates, [2]float64{point.Longitude, point.Latitude})
		}

		features = append(features, Feature{
			Type: "Feature",
			Properties: ShapeProperties{
				RouteID:   routeID,
				ShapeID:   shapeID,
				ShortName: staticRoute.ShortName,
				LongName:  staticRoute.LongName,
				Color:     staticRoute.Color,
			},
			Geometry: LineStringGeometry{
				Type:        "LineString",
				Coordinates: coordinates,
			},
		})
	}

	writeJSON(w, FeatureCollection{
		Type:     "FeatureCollection",
		Features: features,
	})
}
