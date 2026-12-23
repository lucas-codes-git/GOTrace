package metrolinx

import (
	"context"
	"fmt"
)

type APIResponseMetadata struct {
	TimeStamp    string `json:"TimeStamp"`
	ErrorCode    string `json:"ErrorCode"`
	ErrorMessage string `json:"ErrorMessage"`
}

type StopsResponse struct {
	Metadata APIResponseMetadata `json:"Metadata"`
	Stations StationCollection   `json:"Stations"`
}

type StationCollection struct {
	Station []Station `json:"Station"`
}

type Station struct {
	LocationCode string `json:"LocationCode"`
	PublicStopID string `json:"PublicStopId"`
	LocationName string `json:"LocationName"`
	LocationType string `json:"LocationType"`
}

func (c *Client) FetchAllStops(ctx context.Context) (*StopsResponse, error) {
	var result StopsResponse
	if err := c.Get(ctx, "Stop/All", &result); err != nil {
		return nil, fmt.Errorf("stops data: %w", err)
	}

	return &result, nil
}
