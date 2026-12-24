package main

import (
	"sort"
	"time"

	"gotrace/internal/api"
	"gotrace/internal/feeds/metrolinx"
	"gotrace/internal/gtfs"
)

// applyTripStops fills in the trip's first and last stops and how many stops remain.
func applyTripStops(train *api.Train, staticData *gtfs.StaticData, tripID string) {
	stops := staticData.StopTimesByTrip[tripID]
	if len(stops) == 0 {
		return
	}
	first, last := stops[0], stops[0]
	for _, stop := range stops[1:] {
		if stop.StopSequence < first.StopSequence {
			first = stop
		}
		if stop.StopSequence > last.StopSequence {
			last = stop
		}
	}
	train.OriginStopName = stopNameAt(staticData, first.StopIndex)
	train.TerminalStopName = stopNameAt(staticData, last.StopIndex)
	train.StopCount = len(stops)
	if train.CurrentStopSequence == nil {
		return
	}
	for _, stop := range stops {
		if stop.StopSequence > *train.CurrentStopSequence {
			train.RemainingStopCount++
		}
	}
}

func stopNameAt(staticData *gtfs.StaticData, index uint32) string {
	if int(index) >= len(staticData.StopIDs) {
		return ""
	}
	return staticData.StopsByID[staticData.StopIDs[index]].Name
}

// scheduledStopUpdates is the fallback used when a trip has no live stop updates.
// It only applies to trips whose service date is today in Toronto.
func scheduledStopUpdates(
	staticData *gtfs.StaticData,
	tripID string,
	serviceID string,
	observedAt time.Time,
	vehicle *metrolinx.VehiclePosition,
) []metrolinx.StopTimeUpdate {
	location, err := time.LoadLocation("America/Toronto")
	if err != nil {
		return nil
	}
	now := observedAt.In(location)
	if serviceID != now.Format("20060102") {
		return nil
	}
	serviceStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, location)

	rows := append([]gtfs.ScheduledStop(nil), staticData.StopTimesByTrip[tripID]...)
	sort.SliceStable(rows, func(i, j int) bool {
		return rows[i].StopSequence < rows[j].StopSequence
	})

	updates := make([]metrolinx.StopTimeUpdate, 0, len(rows))
	for _, row := range rows {
		departure := serviceStart.Add(time.Duration(row.DepartureSeconds) * time.Second)
		afterCurrentStop := vehicle.CurrentStopSequence != nil &&
			row.StopSequence > *vehicle.CurrentStopSequence
		if departure.Before(now) && !afterCurrentStop {
			continue
		}
		arrival := serviceStart.Add(time.Duration(row.ArrivalSeconds) * time.Second).Unix()
		departureUnix := departure.Unix()
		sequence := row.StopSequence
		updates = append(updates, metrolinx.StopTimeUpdate{
			StopSequence: &sequence,
			StopID:       staticData.StopIDs[row.StopIndex],
			Arrival:      &metrolinx.StopTimeEvent{Time: &arrival},
			Departure:    &metrolinx.StopTimeEvent{Time: &departureUnix},
		})
	}
	return updates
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
			if staticStop.HasCoordinates {
				latitude, longitude := staticStop.Latitude, staticStop.Longitude
				stop.Latitude = &latitude
				stop.Longitude = &longitude
			}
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
