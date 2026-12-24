package main

import (
	"context"
	"log/slog"
	"time"

	"gotrace/internal/api"
	"gotrace/internal/feeds/metrolinx"
	"gotrace/internal/gtfs"
)

const (
	vehiclePollInterval = 1 * time.Second
	alertsPollInterval  = 30 * time.Second
)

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

func pollAlerts(ctx context.Context, client *metrolinx.Client, handler *api.Handler) {
	ticker := time.NewTicker(alertsPollInterval)
	defer ticker.Stop()

	for {
		feed, err := client.FetchAlerts(ctx)
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			slog.Error("fetching service alerts", "error", err)
		} else {
			handler.UpdateAlerts(joinAlerts(feed))
		}

		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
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
