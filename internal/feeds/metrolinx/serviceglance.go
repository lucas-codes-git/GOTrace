package metrolinx

import (
	"context"
	"fmt"
)

type ServiceAtGlanceTrainsResponse struct {
	Metadata APIResponseMetadata `json:"Metadata"`
	Trips    ServiceTrainGroup   `json:"Trips"`
}

type ServiceTrainGroup struct {
	Trip []ServiceTrain `json:"Trip"`
}

type ServiceTrain struct {
	Cars                string  `json:"Cars"`
	TripNumber          string  `json:"TripNumber"`
	StartTime           string  `json:"StartTime"`
	EndTime             string  `json:"EndTime"`
	LineCode            string  `json:"LineCode"`
	RouteNumber         string  `json:"RouteNumber"`
	VariantDir          string  `json:"VariantDir"`
	Display             string  `json:"Display"`
	Latitude            float64 `json:"Latitude"`
	Longitude           float64 `json:"Longitude"`
	IsInMotion          bool    `json:"IsInMotion"`
	DelaySeconds        int     `json:"DelaySeconds"`
	Course              float64 `json:"Course"`
	FirstStopCode       string  `json:"FirstStopCode"`
	LastStopCode        string  `json:"LastStopCode"`
	PrevStopCode        string  `json:"PrevStopCode"`
	NextStopCode        string  `json:"NextStopCode"`
	AtStationCode       string  `json:"AtStationCode"`
	ModifiedDate        string  `json:"ModifiedDate"`
	OccupancyPercentage int     `json:"OccupancyPercentage"`
}

func (c *Client) FetchServiceTrains(ctx context.Context) (*ServiceAtGlanceTrainsResponse, error) {
	var result ServiceAtGlanceTrainsResponse
	if err := c.Get(ctx, "ServiceataGlance/Trains/All", &result); err != nil {
		return nil, fmt.Errorf("service trains data: %w", err)
	}

	return &result, nil
}
