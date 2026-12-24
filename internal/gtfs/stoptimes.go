package gtfs

import (
	"fmt"
	"strconv"
	"strings"
)

// ScheduledStop is one row of stop_times.txt. Rows are stored compactly because the file has millions of them.
type ScheduledStop struct {
	StopIndex    uint32
	StopSequence uint32
	// ArrivalSeconds and DepartureSeconds count from the service day's midnight. GTFS allows values past 24h.
	ArrivalSeconds   uint32
	DepartureSeconds uint32
}

func loadStopTimes(filename string, data *StaticData) error {
	stopIndexByID := make(map[string]uint32)
	return readCSV(
		filename,
		[]string{"trip_id", "arrival_time", "departure_time", "stop_id", "stop_sequence"},
		func(columns map[string]int, record []string) error {
			arrival, hasArrival, err := parseGTFSClock(csvValue(columns, record, "arrival_time"))
			if err != nil {
				return err
			}
			departure, hasDeparture, err := parseGTFSClock(csvValue(columns, record, "departure_time"))
			if err != nil {
				return err
			}
			// Empty times are allowed for non-timepoint stops, which cannot be scheduled.
			if !hasArrival || !hasDeparture {
				return nil
			}

			sequence, err := strconv.ParseUint(csvValue(columns, record, "stop_sequence"), 10, 32)
			if err != nil {
				return fmt.Errorf("invalid stop_sequence: %w", err)
			}

			stopID := csvValue(columns, record, "stop_id")
			index, ok := stopIndexByID[stopID]
			if !ok {
				index = uint32(len(data.StopIDs))
				stopIndexByID[stopID] = index
				data.StopIDs = append(data.StopIDs, stopID)
			}

			tripID := csvValue(columns, record, "trip_id")
			data.StopTimesByTrip[tripID] = append(data.StopTimesByTrip[tripID], ScheduledStop{
				StopIndex:        index,
				StopSequence:     uint32(sequence),
				ArrivalSeconds:   arrival,
				DepartureSeconds: departure,
			})
			return nil
		},
	)
}

// parseGTFSClock parses "HH:MM:SS", where HH may be 24 or more. It reports false for an empty value.
func parseGTFSClock(value string) (uint32, bool, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return 0, false, nil
	}
	parts := strings.Split(value, ":")
	if len(parts) != 3 {
		return 0, false, fmt.Errorf("invalid GTFS time %q", value)
	}
	var fields [3]uint32
	for index, part := range parts {
		parsed, err := strconv.ParseUint(part, 10, 32)
		if err != nil {
			return 0, false, fmt.Errorf("invalid GTFS time %q: %w", value, err)
		}
		fields[index] = uint32(parsed)
	}
	return fields[0]*3600 + fields[1]*60 + fields[2], true, nil
}
