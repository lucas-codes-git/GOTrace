package gtfs

import (
	"encoding/csv"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

type StaticData struct {
	TripsByID       map[string]Trip
	ShapesByID      map[string][]ShapePoint
	RoutesByID      map[string]Route
	StopsByID       map[string]Stop
	StopIDs         []string
	StopTimesByTrip map[string][]ScheduledStop
}

type Trip struct {
	ID          string
	RouteID     string
	ServiceID   string
	ShapeID     string
	Headsign    string
	DirectionID *uint32
}

type ShapePoint struct {
	Latitude  float64
	Longitude float64
	Sequence  int
}

type Route struct {
	ID        string
	ShortName string
	LongName  string
	Color     string
	TextColor string
	// IsRail is true for GTFS rail-type routes (0 tram, 1 subway, 2 rail). Buses are 3.
	IsRail bool
}

type Stop struct {
	ID             string
	Code           string
	Name           string
	Latitude       float64
	Longitude      float64
	HasCoordinates bool
}

func LoadStatic(directory string) (*StaticData, error) {
	data := &StaticData{
		TripsByID:  make(map[string]Trip),
		ShapesByID: make(map[string][]ShapePoint),
		RoutesByID: make(map[string]Route),
		StopsByID:  make(map[string]Stop),

		StopTimesByTrip: make(map[string][]ScheduledStop),
	}

	if err := loadRoutes(filepath.Join(directory, "routes.txt"), data); err != nil {
		return nil, fmt.Errorf("loading routes: %w", err)
	}
	if err := loadTrips(filepath.Join(directory, "trips.txt"), data); err != nil {
		return nil, fmt.Errorf("loading trips: %w", err)
	}
	if err := loadStops(filepath.Join(directory, "stops.txt"), data); err != nil {
		return nil, fmt.Errorf("loading stops: %w", err)
	}
	if err := loadShapes(filepath.Join(directory, "shapes.txt"), data); err != nil {
		return nil, fmt.Errorf("loading shapes: %w", err)
	}
	if err := loadStopTimes(filepath.Join(directory, "stop_times.txt"), data); err != nil {
		return nil, fmt.Errorf("loading stop times: %w", err)
	}

	for shapeID := range data.ShapesByID {
		sort.Slice(data.ShapesByID[shapeID], func(i, j int) bool {
			return data.ShapesByID[shapeID][i].Sequence < data.ShapesByID[shapeID][j].Sequence
		})
	}

	return data, nil
}

func loadRoutes(filename string, data *StaticData) error {
	return readCSV(filename, []string{"route_id"}, func(columns map[string]int, record []string) error {
		routeID := csvValue(columns, record, "route_id")
		if routeID == "" {
			return fmt.Errorf("route_id is empty")
		}

		data.RoutesByID[routeID] = Route{
			ID:        routeID,
			ShortName: csvValue(columns, record, "route_short_name"),
			LongName:  csvValue(columns, record, "route_long_name"),
			Color:     csvValue(columns, record, "route_color"),
			TextColor: csvValue(columns, record, "route_text_color"),
			IsRail:    isRailRouteType(csvValue(columns, record, "route_type")),
		}
		return nil
	})
}

func isRailRouteType(routeType string) bool {
	switch routeType {
	case "0", "1", "2":
		return true
	default:
		return false
	}
}

func loadTrips(filename string, data *StaticData) error {
	return readCSV(filename, []string{"trip_id", "route_id"}, func(columns map[string]int, record []string) error {
		tripID := csvValue(columns, record, "trip_id")
		if tripID == "" {
			return fmt.Errorf("trip_id is empty")
		}

		var directionID *uint32
		directionValue := csvValue(columns, record, "direction_id")
		if directionValue != "" {
			parsedDirectionID, err := strconv.ParseUint(directionValue, 10, 32)
			if err != nil {
				return fmt.Errorf("invalid direction_id %q: %w", directionValue, err)
			}
			value := uint32(parsedDirectionID)
			directionID = &value
		}

		data.TripsByID[tripID] = Trip{
			ID:          tripID,
			RouteID:     csvValue(columns, record, "route_id"),
			ServiceID:   csvValue(columns, record, "service_id"),
			ShapeID:     csvValue(columns, record, "shape_id"),
			Headsign:    csvValue(columns, record, "trip_headsign"),
			DirectionID: directionID,
		}
		return nil
	})
}

func loadStops(filename string, data *StaticData) error {
	return readCSV(filename, []string{"stop_id"}, func(columns map[string]int, record []string) error {
		stopID := csvValue(columns, record, "stop_id")
		if stopID == "" {
			return fmt.Errorf("stop_id is empty")
		}

		stop := Stop{
			ID:   stopID,
			Code: csvValue(columns, record, "stop_code"),
			Name: csvValue(columns, record, "stop_name"),
		}

		latitude := csvValue(columns, record, "stop_lat")
		longitude := csvValue(columns, record, "stop_lon")
		if latitude != "" && longitude != "" {
			var err error
			stop.Latitude, err = strconv.ParseFloat(latitude, 64)
			if err != nil {
				return fmt.Errorf("invalid stop_lat %q: %w", latitude, err)
			}
			stop.Longitude, err = strconv.ParseFloat(longitude, 64)
			if err != nil {
				return fmt.Errorf("invalid stop_lon %q: %w", longitude, err)
			}
			stop.HasCoordinates = true
		} else if latitude != "" || longitude != "" {
			return fmt.Errorf("stop_lat and stop_lon must both be present or empty")
		}

		data.StopsByID[stopID] = stop
		return nil
	})
}

func loadShapes(filename string, data *StaticData) error {
	return readCSV(filename, []string{"shape_id", "shape_pt_lat", "shape_pt_lon", "shape_pt_sequence"}, func(columns map[string]int, record []string) error {
		shapeID := csvValue(columns, record, "shape_id")
		if shapeID == "" {
			return fmt.Errorf("shape_id is empty")
		}

		latitude, err := strconv.ParseFloat(csvValue(columns, record, "shape_pt_lat"), 64)
		if err != nil {
			return fmt.Errorf("invalid shape_pt_lat: %w", err)
		}
		longitude, err := strconv.ParseFloat(csvValue(columns, record, "shape_pt_lon"), 64)
		if err != nil {
			return fmt.Errorf("invalid shape_pt_lon: %w", err)
		}
		sequence, err := strconv.Atoi(csvValue(columns, record, "shape_pt_sequence"))
		if err != nil {
			return fmt.Errorf("invalid shape_pt_sequence: %w", err)
		}

		data.ShapesByID[shapeID] = append(data.ShapesByID[shapeID], ShapePoint{
			Latitude:  latitude,
			Longitude: longitude,
			Sequence:  sequence,
		})
		return nil
	})
}

func readCSV(filename string, requiredColumns []string, visit func(map[string]int, []string) error) error {
	file, err := os.Open(filename)
	if err != nil {
		return fmt.Errorf("opening %s: %w", filename, err)
	}
	defer file.Close()

	reader := csv.NewReader(file)
	header, err := reader.Read()
	if err != nil {
		return fmt.Errorf("reading header from %s: %w", filename, err)
	}
	if len(header) > 0 {
		header[0] = strings.TrimPrefix(header[0], "\ufeff")
	}

	columns := make(map[string]int, len(header))
	for index, name := range header {
		columns[strings.TrimSpace(name)] = index
	}
	for _, name := range requiredColumns {
		if _, ok := columns[name]; !ok {
			return fmt.Errorf("%s is missing required column %q", filename, name)
		}
	}

	reader.FieldsPerRecord = len(header)
	rowNumber := 1
	for {
		record, err := reader.Read()
		if err == io.EOF {
			return nil
		}
		rowNumber++
		if err != nil {
			return fmt.Errorf("reading %s row %d: %w", filename, rowNumber, err)
		}
		if err := visit(columns, record); err != nil {
			return fmt.Errorf("processing %s row %d: %w", filename, rowNumber, err)
		}
	}
}

func csvValue(columns map[string]int, record []string, name string) string {
	index, ok := columns[name]
	if !ok {
		return ""
	}
	return strings.TrimSpace(record[index])
}
