package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sort"
	"time"

	"gotrace/internal/api"
	"gotrace/internal/config"
	"gotrace/internal/feeds/metrolinx"
	"gotrace/internal/gtfs"
)

const vehiclePollInterval = 5 * time.Second

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return err
	}

	staticData, err := gtfs.LoadStatic(filepath.Join("data", "gtfs", "go"))
	if err != nil {
		return err
	}
	slog.Info(
		"loaded static GTFS",
		"trips", len(staticData.TripsByID),
		"shapes", len(staticData.ShapesByID),
		"routes", len(staticData.RoutesByID),
		"stops", len(staticData.StopsByID),
	)

	handler, err := api.NewHandler(staticData)
	if err != nil {
		return fmt.Errorf("creating HTTP handler: %w", err)
	}

	client := metrolinx.NewClient(cfg)
	server := &http.Server{
		Addr:              ":8080",
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	shutdownDone := make(chan struct{})
	go func() {
		defer close(shutdownDone)
		<-ctx.Done()

		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			slog.Error("shutting down HTTP server", "error", err)
		}
	}()

	go pollVehiclePositions(ctx, client, staticData, handler)

	slog.Info("HTTP API listening", "address", server.Addr)
	err = server.ListenAndServe()
	if err != nil && !errors.Is(err, http.ErrServerClosed) {
		stop()
		<-shutdownDone
		return fmt.Errorf("serving HTTP API: %w", err)
	}

	<-shutdownDone
	return nil
}

func pollVehiclePositions(
	ctx context.Context,
	client *metrolinx.Client,
	staticData *gtfs.StaticData,
	handler *api.Handler,
) {
	for {
		type positionResult struct {
			feed *metrolinx.FeedMessage
			err  error
		}
		type tripUpdatesResult struct {
			feed *metrolinx.TripUpdatesFeedMessage
			err  error
		}
		positionResults := make(chan positionResult, 1)
		tripUpdatesResults := make(chan tripUpdatesResult, 1)
		go func() {
			feed, err := client.FetchVehiclePositions(ctx)
			positionResults <- positionResult{feed: feed, err: err}
		}()
		go func() {
			feed, err := client.FetchTripUpdates(ctx)
			tripUpdatesResults <- tripUpdatesResult{feed: feed, err: err}
		}()

		var positions positionResult
		var updates tripUpdatesResult
		for received := 0; received < 2; received++ {
			select {
			case positions = <-positionResults:
				positionResults = nil
			case updates = <-tripUpdatesResults:
				tripUpdatesResults = nil
			case <-ctx.Done():
				return
			}
		}

		if updates.err != nil && ctx.Err() == nil {
			slog.Error("fetching trip updates", "error", updates.err)
		}
		if positions.err != nil {
			if ctx.Err() != nil {
				return
			}
			slog.Error("fetching vehicle positions", "error", positions.err)
		} else {
			snapshot := joinVehiclePositions(positions.feed, updates.feed, staticData)
			handler.UpdateSnapshot(snapshot)
			logSnapshot(snapshot)
		}

		timer := time.NewTimer(vehiclePollInterval)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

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
				train.RouteID = staticTrip.RouteID
				train.ShapeID = staticTrip.ShapeID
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

		snapshot.Trains = append(snapshot.Trains, train)
	}

	return snapshot
}

func upcomingStops(
	updates []metrolinx.StopTimeUpdate,
	vehicle *metrolinx.VehiclePosition,
	staticStops map[string]gtfs.Stop,
) []api.StopTime {
	orderedUpdates := append([]metrolinx.StopTimeUpdate(nil), updates...)
	sort.SliceStable(orderedUpdates, func(i, j int) bool {
		left, right := orderedUpdates[i].StopSequence, orderedUpdates[j].StopSequence
		if left == nil {
			return false
		}
		if right == nil {
			return true
		}
		return *left < *right
	})

	stops := make([]api.StopTime, 0, len(orderedUpdates))
	for _, update := range orderedUpdates {
		if update.ScheduleRelationship == "SKIPPED" {
			continue
		}
		if vehicle.CurrentStopSequence != nil && update.StopSequence != nil {
			if vehicle.CurrentStatus == "STOPPED_AT" {
				if *update.StopSequence <= *vehicle.CurrentStopSequence {
					continue
				}
			} else if *update.StopSequence < *vehicle.CurrentStopSequence {
				continue
			}
		}
		if vehicle.CurrentStatus == "STOPPED_AT" &&
			vehicle.StopID != "" && update.StopID == vehicle.StopID {
			continue
		}

		stop := api.StopTime{
			StopID:               update.StopID,
			StopSequence:         update.StopSequence,
			ScheduleRelationship: update.ScheduleRelationship,
		}
		if staticStop, ok := staticStops[update.StopID]; ok {
			stop.StopName = staticStop.Name
		}
		if update.Arrival != nil && update.Arrival.Time != nil {
			arrival := time.Unix(*update.Arrival.Time, 0).UTC()
			stop.ArrivalTime = &arrival
		}
		if update.Departure != nil && update.Departure.Time != nil {
			departure := time.Unix(*update.Departure.Time, 0).UTC()
			stop.DepartureTime = &departure
		}
		stops = append(stops, stop)
	}
	return stops
}

func logSnapshot(snapshot api.Snapshot) {
	attributes := []any{
		"observed_at", snapshot.ObservedAt.Format(time.RFC3339),
		"vehicles", len(snapshot.Trains),
		"matched_trips", snapshot.MatchedTrips,
		"matched_shapes", snapshot.MatchedShapes,
	}
	if snapshot.FeedTimestamp != nil {
		attributes = append(attributes, "feed_timestamp", snapshot.FeedTimestamp.Format(time.RFC3339))
	}
	slog.Info("vehicle positions joined with static GTFS", attributes...)
}
