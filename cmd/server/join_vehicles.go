package main

import (
	"time"

	"gotrace/internal/api"
	"gotrace/internal/feeds/metrolinx"
	"gotrace/internal/gtfs"
)

func joinVehiclePositions(
	feed *metrolinx.FeedMessage,
	tripUpdates *metrolinx.TripUpdatesFeedMessage,
	staticData *gtfs.StaticData,
) api.Snapshot {
	snapshot := api.Snapshot{
		ObservedAt: time.Now().UTC(),
		Trains:     make([]api.Train, 0, len(feed.Entity)),
	}
	updatesByTripID := make(map[string][]metrolinx.StopTimeUpdate)
	if feed.Header.Timestamp != nil {
		timestamp := time.Unix(int64(*feed.Header.Timestamp), 0).UTC()
		snapshot.FeedTimestamp = &timestamp
	}
	if tripUpdates != nil {
		if tripUpdates.Header.Timestamp != nil {
			timestamp := time.Unix(int64(*tripUpdates.Header.Timestamp), 0).UTC()
			snapshot.TripUpdatesTimestamp = &timestamp
		}
		for _, entity := range tripUpdates.Entity {
			if entity.TripUpdate == nil || entity.TripUpdate.Trip == nil {
				continue
			}
			tripID := entity.TripUpdate.Trip.TripID
			if tripID != "" {
				updatesByTripID[tripID] = append(
					updatesByTripID[tripID],
					entity.TripUpdate.StopTimeUpdates...,
				)
			}
		}
	}

	for _, entity := range feed.Entity {
		if entity.Vehicle == nil || entity.Vehicle.Position == nil {
			continue
		}

		position := entity.Vehicle.Position
		train := api.Train{
			EntityID:            entity.ID,
			Latitude:            float64(position.Latitude),
			Longitude:           float64(position.Longitude),
			Bearing:             position.Bearing,
			SpeedMPS:            position.Speed,
			CurrentStatus:       entity.Vehicle.CurrentStatus,
			StopID:              entity.Vehicle.StopID,
			CurrentStopSequence: entity.Vehicle.CurrentStopSequence,
		}
		if entity.Vehicle.Timestamp != nil {
			timestamp := time.Unix(int64(*entity.Vehicle.Timestamp), 0).UTC()
			train.PositionTimestamp = &timestamp
		}
		if stop, ok := staticData.StopsByID[train.StopID]; ok {
			train.StopName = stop.Name
		}

		if trip := entity.Vehicle.Trip; trip != nil {
			train.TripID = trip.TripID
			train.RouteID = trip.RouteID
			train.DirectionID = trip.DirectionID
			if staticTrip, ok := staticData.TripsByID[trip.TripID]; ok {
				snapshot.MatchedTrips++
				if len(updatesByTripID[trip.TripID]) == 0 {
					updatesByTripID[trip.TripID] = scheduledStopUpdates(
						staticData, trip.TripID, staticTrip.ServiceID, snapshot.ObservedAt, entity.Vehicle,
					)
				}
				train.RouteID = staticTrip.RouteID
				train.ShapeID = staticTrip.ShapeID
				applyTripStops(&train, staticData, trip.TripID)
				train.DirectionName = staticTrip.Headsign
				if train.DirectionID == nil {
					train.DirectionID = staticTrip.DirectionID
				}
				if len(staticData.ShapesByID[staticTrip.ShapeID]) >= 2 {
					snapshot.MatchedShapes++
				}
			}
			train.UpcomingStops = upcomingStops(
				updatesByTripID[trip.TripID],
				entity.Vehicle,
				staticData.StopsByID,
			)
		}

		if route, ok := staticData.RoutesByID[train.RouteID]; ok {
			train.RouteName = route.ShortName
			if train.RouteName == "" {
				train.RouteName = route.LongName
			}
		}
		// The map shows trains only, so buses and unidentified vehicles are dropped here.
		if route, ok := staticData.RoutesByID[train.RouteID]; !ok || !route.IsRail {
			continue
		}

		snapshot.Trains = append(snapshot.Trains, train)
	}

	return snapshot
}
