package metrolinx

import (
	"context"
	"fmt"
)

type TripUpdatesFeedMessage struct {
	Header FeedHeader         `json:"header"`
	Entity []TripUpdateEntity `json:"entity"`
}

type TripUpdateEntity struct {
	ID         string      `json:"id"`
	TripUpdate *TripUpdate `json:"trip_update,omitempty"`
}

type TripUpdate struct {
	Trip            *TripDescriptor    `json:"trip,omitempty"`
	Vehicle         *VehicleDescriptor `json:"vehicle,omitempty"`
	StopTimeUpdates []StopTimeUpdate   `json:"stop_time_update,omitempty"`
	Timestamp       *uint64            `json:"timestamp,omitempty"`
	Delay           *int32             `json:"delay,omitempty"`
}

type StopTimeUpdate struct {
	StopSequence         *uint32        `json:"stop_sequence,omitempty"`
	Arrival              *StopTimeEvent `json:"arrival,omitempty"`
	Departure            *StopTimeEvent `json:"departure,omitempty"`
	StopID               string         `json:"stop_id,omitempty"`
	ScheduleRelationship string         `json:"schedule_relationship,omitempty"`
}

type StopTimeEvent struct {
	Delay       *int32  `json:"delay,omitempty"`
	Time        *int64  `json:"time,omitempty"`
	Uncertainty *uint32 `json:"uncertainty,omitempty"`
}

func (c *Client) FetchTripUpdates(ctx context.Context) (*TripUpdatesFeedMessage, error) {
	var result TripUpdatesFeedMessage
	err := c.Get(ctx, "Gtfs/Feed/TripUpdates", &result)
	if err != nil {
		return nil,
			fmt.Errorf("trip updates data: %w", err)
	}

	return &result, nil
}
