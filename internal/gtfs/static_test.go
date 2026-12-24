package gtfs

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadStaticIndexesGTFSFiles(t *testing.T) {
	directory := t.TempDir()
	files := map[string]string{
		"routes.txt":     "route_id,route_short_name,route_long_name,route_color,route_text_color\nr1,R1,\"Rail, North\",123456,FFFFFF\n",
		"trips.txt":      "route_id,service_id,trip_id,shape_id,trip_headsign,direction_id\nr1,s1,t1,sh1,\"West Harbour\",1\n",
		"stops.txt":      "stop_id,stop_name,stop_lat,stop_lon,stop_code\nst1,\"West Harbour, GO\",43.266775,-79.866222,WH\n",
		"shapes.txt":     "shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\nsh1,43.2,-79.8,2\nsh1,43.1,-79.9,1\n",
		"stop_times.txt": "trip_id,arrival_time,departure_time,stop_id,stop_sequence\nt1,25:10:00,25:11:00,st1,1\nt1,,,st1,2\n",
	}
	for name, contents := range files {
		if err := os.WriteFile(filepath.Join(directory, name), []byte(contents), 0600); err != nil {
			t.Fatalf("writing fixture %s: %v", name, err)
		}
	}

	data, err := LoadStatic(directory)
	if err != nil {
		t.Fatalf("LoadStatic() error = %v", err)
	}

	trip, ok := data.TripsByID["t1"]
	if !ok || trip.RouteID != "r1" || trip.ShapeID != "sh1" ||
		trip.Headsign != "West Harbour" || trip.DirectionID == nil || *trip.DirectionID != 1 {
		t.Fatalf("TripsByID[t1] = %+v, want route r1 and shape sh1", trip)
	}

	points := data.ShapesByID["sh1"]
	if len(points) != 2 || points[0].Sequence != 1 || points[1].Sequence != 2 {
		t.Fatalf("ShapesByID[sh1] = %+v, want points ordered by sequence", points)
	}

	route := data.RoutesByID["r1"]
	if route.LongName != "Rail, North" {
		t.Fatalf("RoutesByID[r1].LongName = %q, want quoted CSV value", route.LongName)
	}

	stop := data.StopsByID["st1"]
	if stop.Name != "West Harbour, GO" || !stop.HasCoordinates {
		t.Fatalf("StopsByID[st1] = %+v, want name and coordinates", stop)
	}

	rows := data.StopTimesByTrip["t1"]
	if len(rows) != 1 || rows[0].StopSequence != 1 || rows[0].ArrivalSeconds != 25*3600+10*60 {
		t.Fatalf("StopTimesByTrip[t1] = %+v, want one timed row past 24h", rows)
	}
	if data.StopIDs[rows[0].StopIndex] != "st1" {
		t.Fatalf("stop index %d does not resolve to st1", rows[0].StopIndex)
	}
}
