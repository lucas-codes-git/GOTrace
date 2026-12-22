package metrolinx

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
)

type FeedMessage struct {
	Header FeedHeader   `json:"header"`
	Entity []FeedEntity `json:"entity"`
}

type FeedHeader struct {
	GTFSRealtimeVersion string  `json:"gtfs_realtime_version"`
	Incrementality      string  `json:"incrementality"`
	Timestamp           *uint64 `json:"timestamp,omitempty"`
	FeedVersion         string  `json:"feed_version,omitempty"`
}

type FeedEntity struct {
	ID      string           `json:"id"`
	Vehicle *VehiclePosition `json:"vehicle,omitempty"`
}

type VehiclePosition struct {
	Trip                *TripDescriptor    `json:"trip,omitempty"`
	Position            *Position          `json:"position,omitempty"`
	CurrentStopSequence *uint32            `json:"current_stop_sequence,omitempty"`
	CurrentStatus       string             `json:"current_status,omitempty"`
	Timestamp           *uint64            `json:"timestamp,omitempty"`
	CongestionLevel     string             `json:"congestion_level,omitempty"`
	StopID              string             `json:"stop_id,omitempty"`
	OccupancyStatus     string             `json:"occupancy_status,omitempty"`
	Vehicle             *VehicleDescriptor `json:"vehicle,omitempty"`
}

type TripDescriptor struct {
	TripID               string  `json:"trip_id,omitempty"`
	RouteID              string  `json:"route_id,omitempty"`
	DirectionID          *uint32 `json:"direction_id,omitempty"`
	StartTime            string  `json:"start_time,omitempty"`
	StartDate            string  `json:"start_date,omitempty"`
	ScheduleRelationship string  `json:"schedule_relationship,omitempty"`
}

type Position struct {
	Latitude  float32  `json:"latitude"`
	Longitude float32  `json:"longitude"`
	Bearing   *float32 `json:"bearing,omitempty"`
	Odometer  *float64 `json:"odometer,omitempty"`
	Speed     *float32 `json:"speed,omitempty"`
}

type VehicleDescriptor struct {
	ID           string `json:"id,omitempty"`
	Label        string `json:"label,omitempty"`
	LicensePlate string `json:"license_plate,omitempty"`
}

func (c *Client) FetchVehiclePositions(ctx context.Context) (*FeedMessage, error) {
	url := fmt.Sprintf("%s//api/V1/Gtfs/Feed/VehiclePosition?key=%s", c.BaseURL, c.MetrolinxKey)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil,
			fmt.Errorf("making vehicle position requeest: %w", err)
	}

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return nil,
			fmt.Errorf("making request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil,
			fmt.Errorf("unexpected status code: %d", resp.StatusCode)
	}

	var result FeedMessage
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return nil,
			fmt.Errorf("decoding vehicle positions: %w", err)
	}

	return &result, nil
}
