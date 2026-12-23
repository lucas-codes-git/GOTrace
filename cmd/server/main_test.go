package main

import (
	"testing"

	"gotrace/internal/feeds/metrolinx"
	"gotrace/internal/gtfs"
)

func TestJoinVehiclePositionsMapsTripToStaticShape(t *testing.T) {
	bearing := float32(90)
	speed := float32(12.5)
	feedTimestamp := uint64(1_800_000_000)
	positionTimestamp := uint64(1_799_999_995)
	feed := &metrolinx.FeedMessage{
		Header: metrolinx.FeedHeader{Timestamp: &feedTimestamp},
		Entity: []metrolinx.FeedEntity{
			{
				ID: "entity-1",
				Vehicle: &metrolinx.VehiclePosition{
					Trip:                &metrolinx.TripDescriptor{TripID: "trip-1", RouteID: "route-realtime"},
					Timestamp:           &positionTimestamp,
					CurrentStatus:       "IN_TRANSIT_TO",
					StopID:              "stop-1",
					CurrentStopSequence: sequencePointer(4),
					Position: &metrolinx.Position{
						Latitude:  43.5,
						Longitude: -79.5,
						Bearing:   &bearing,
						Speed:     &speed,
					},
				},
			},
			{ID: "entity-without-vehicle"},
		},
	}
	arrivalTimestamp := int64(1_800_000_100)
	departureTimestamp := int64(1_800_000_200)
	tripUpdatesTimestamp := uint64(1_800_000_050)
	directionID := uint32(1)
	tripUpdates := &metrolinx.TripUpdatesFeedMessage{
		Header: metrolinx.FeedHeader{Timestamp: &tripUpdatesTimestamp},
		Entity: []metrolinx.TripUpdateEntity{
			{
				TripUpdate: &metrolinx.TripUpdate{
					Trip: &metrolinx.TripDescriptor{TripID: "trip-1"},
					StopTimeUpdates: []metrolinx.StopTimeUpdate{
						{
							StopSequence: sequencePointer(6),
							StopID:       "stop-3",
							Departure:    &metrolinx.StopTimeEvent{Time: &departureTimestamp},
						},
						{
							StopSequence: sequencePointer(5),
							StopID:       "stop-2",
							Arrival:      &metrolinx.StopTimeEvent{Time: &arrivalTimestamp},
						},
						{
							StopSequence:         sequencePointer(7),
							StopID:               "stop-3",
							ScheduleRelationship: "SKIPPED",
						},
						{
							StopSequence: sequencePointer(3),
							StopID:       "stop-1",
							Arrival:      &metrolinx.StopTimeEvent{Time: &arrivalTimestamp},
						},
					},
				},
			},
		},
	}
	staticData := &gtfs.StaticData{
		TripsByID: map[string]gtfs.Trip{
			"trip-1": {
				ID: "trip-1", RouteID: "route-static", ShapeID: "shape-1",
				Headsign: "Lakeshore West", DirectionID: &directionID,
			},
		},
		ShapesByID: map[string][]gtfs.ShapePoint{
			"shape-1": {
				{Latitude: 43.5, Longitude: -79.5, Sequence: 1},
				{Latitude: 43.6, Longitude: -79.6, Sequence: 2},
			},
		},
		RoutesByID: map[string]gtfs.Route{
			"route-static": {ID: "route-static", ShortName: "GO"},
		},
		StopsByID: map[string]gtfs.Stop{
			"stop-1": {ID: "stop-1", Name: "Union Station"},
			"stop-2": {ID: "stop-2", Name: "Exhibition"},
			"stop-3": {ID: "stop-3", Name: "Mimico"},
		},
	}

	snapshot := joinVehiclePositions(feed, tripUpdates, staticData)
	if len(snapshot.Trains) != 1 {
		t.Fatalf("got %d trains, want 1", len(snapshot.Trains))
	}
	train := snapshot.Trains[0]
	if train.TripID != "trip-1" || train.RouteID != "route-static" || train.RouteName != "GO" {
		t.Fatalf("got trip/route/name %q/%q/%q", train.TripID, train.RouteID, train.RouteName)
	}
	if train.ShapeID != "shape-1" {
		t.Fatalf("got shape %q, want shape-1", train.ShapeID)
	}
	if train.DirectionName != "Lakeshore West" ||
		train.DirectionID == nil || *train.DirectionID != directionID {
		t.Fatalf("got direction %q/%v, want Lakeshore West/%d", train.DirectionName, train.DirectionID, directionID)
	}
	if train.PositionTimestamp == nil || train.PositionTimestamp.Unix() != int64(positionTimestamp) {
		t.Fatalf("got position timestamp %v, want unix timestamp %d", train.PositionTimestamp, positionTimestamp)
	}
	if train.SpeedMPS == nil || *train.SpeedMPS != speed || train.CurrentStatus != "IN_TRANSIT_TO" {
		t.Fatalf("got speed/status %v/%q, want %v/IN_TRANSIT_TO", train.SpeedMPS, train.CurrentStatus, speed)
	}
	if train.StopID != "stop-1" || train.StopName != "Union Station" ||
		train.CurrentStopSequence == nil || *train.CurrentStopSequence != 4 {
		t.Fatalf("got stop details %q/%q/%v, want stop-1/Union Station/4", train.StopID, train.StopName, train.CurrentStopSequence)
	}
	if snapshot.MatchedTrips != 1 || snapshot.MatchedShapes != 1 {
		t.Fatalf("got %d matched trips and %d matched shapes", snapshot.MatchedTrips, snapshot.MatchedShapes)
	}
	if snapshot.TripUpdatesTimestamp == nil ||
		snapshot.TripUpdatesTimestamp.Unix() != int64(tripUpdatesTimestamp) {
		t.Fatalf("got trip updates timestamp %v, want unix timestamp %d", snapshot.TripUpdatesTimestamp, tripUpdatesTimestamp)
	}
	if len(train.UpcomingStops) != 2 {
		t.Fatalf("got %d upcoming stops, want 2", len(train.UpcomingStops))
	}
	if train.UpcomingStops[0].StopID != "stop-2" ||
		train.UpcomingStops[0].StopName != "Exhibition" ||
		train.UpcomingStops[0].ArrivalTime == nil ||
		train.UpcomingStops[0].ArrivalTime.Unix() != arrivalTimestamp {
		t.Fatalf("first upcoming stop = %+v, want stop-2/Exhibition at %d", train.UpcomingStops[0], arrivalTimestamp)
	}
	if train.UpcomingStops[1].StopID != "stop-3" ||
		train.UpcomingStops[1].DepartureTime == nil ||
		train.UpcomingStops[1].DepartureTime.Unix() != departureTimestamp {
		t.Fatalf("second upcoming stop = %+v, want stop-3 departing at %d", train.UpcomingStops[1], departureTimestamp)
	}
}

func TestJoinVehiclePositionsWithoutTripUpdatesHasNoEstimatedStops(t *testing.T) {
	feed := &metrolinx.FeedMessage{
		Entity: []metrolinx.FeedEntity{
			{
				ID: "entity-1",
				Vehicle: &metrolinx.VehiclePosition{
					Trip: &metrolinx.TripDescriptor{TripID: "trip-1"},
					Position: &metrolinx.Position{
						Latitude: 43.5, Longitude: -79.5,
					},
				},
			},
		},
	}

	snapshot := joinVehiclePositions(feed, nil, &gtfs.StaticData{})
	if len(snapshot.Trains) != 1 {
		t.Fatalf("got %d trains, want 1", len(snapshot.Trains))
	}
	if len(snapshot.Trains[0].UpcomingStops) != 0 {
		t.Fatalf("got upcoming stops without trip updates: %+v", snapshot.Trains[0].UpcomingStops)
	}
	if snapshot.TripUpdatesTimestamp != nil {
		t.Fatalf("got trip updates timestamp without trip updates: %v", snapshot.TripUpdatesTimestamp)
	}
}

func sequencePointer(sequence uint32) *uint32 {
	return &sequence
}
