package metrolinx

import (
	"context"
	"fmt"
	"net/url"
)

type ScheduleLinesResponse struct {
	Metadata APIResponseMetadata `json:"Metadata"`
	AllLines ScheduleLineGroup   `json:"AllLines"`
}

type ScheduleLineGroup struct {
	Line []ScheduleLine `json:"Line"`
}

type ScheduleLine struct {
	Name    string            `json:"Name"`
	Code    string            `json:"Code"`
	IsBus   bool              `json:"IsBus"`
	IsTrain bool              `json:"IsTrain"`
	Variant []ScheduleVariant `json:"Variant"`
}

type ScheduleVariant struct {
	Code      string `json:"Code"`
	Display   string `json:"Display"`
	Direction string `json:"Direction"`
}

type ScheduleLineStopsResponse struct {
	Metadata APIResponseMetadata `json:"Metadata"`
	Lines    ScheduleLineStops   `json:"Lines"`
}

type ScheduleLineStops struct {
	Code      string         `json:"Code"`
	Direction string         `json:"Direction"`
	Display   string         `json:"Display"`
	Stop      []ScheduleStop `json:"Stop"`
}

type ScheduleStop struct {
	Code    string `json:"Code"`
	Order   int    `json:"Order"`
	Name    string `json:"Name"`
	Type    string `json:"Type"`
	IsMajor bool   `json:"IsMajor"`
}

func (c *Client) FetchScheduleLines(ctx context.Context, date string) (*ScheduleLinesResponse, error) {
	var result ScheduleLinesResponse
	endpoint := fmt.Sprintf("Schedule/Line/All/%s", url.PathEscape(date))
	if err := c.Get(ctx, endpoint, &result); err != nil {
		return nil, fmt.Errorf("schedule lines data: %w", err)
	}

	return &result, nil
}

func (c *Client) FetchScheduleLineStops(ctx context.Context, date, lineCode, lineDirection string) (*ScheduleLineStopsResponse, error) {
	var result ScheduleLineStopsResponse
	endpoint := fmt.Sprintf(
		"Schedule/Line/Stop/%s/%s/%s",
		url.PathEscape(date),
		url.PathEscape(lineCode),
		url.PathEscape(lineDirection),
	)
	if err := c.Get(ctx, endpoint, &result); err != nil {
		return nil, fmt.Errorf("schedule line stops data: %w", err)
	}

	return &result, nil
}
