package metrolinx

import (
	"context"
	"fmt"
)

type AlertsFeedMessage struct {
	Header FeedHeader   `json:"header"`
	Entity []AlertEntity `json:"entity"`
}

type AlertEntity struct {
	ID    string `json:"id"`
	Alert *Alert `json:"alert,omitempty"`
}

type Alert struct {
	ActivePeriod          []TimeRange        `json:"active_period,omitempty"`
	InformedEntity        []EntitySelector   `json:"informed_entity,omitempty"`
	Cause                 string             `json:"cause,omitempty"`
	Effect                string             `json:"effect,omitempty"`
	URL                   *TranslatedString  `json:"url,omitempty"`
	HeaderText            *TranslatedString  `json:"header_text,omitempty"`
	DescriptionText       *TranslatedString  `json:"description_text,omitempty"`
	TTsHeaderText         *TranslatedString  `json:"tts_header_text,omitempty"`
	TTsDescriptionText    *TranslatedString  `json:"tts_description_text,omitempty"`
	SeverityLevel         string             `json:"severity_level,omitempty"`
	Image                 *TranslatedString  `json:"image,omitempty"`
	ImageAlternativeText  *TranslatedString  `json:"image_alternative_text,omitempty"`
	CauseDetail           *TranslatedString  `json:"cause_detail,omitempty"`
	EffectDetail          *TranslatedString  `json:"effect_detail,omitempty"`
}

type TimeRange struct {
	Start *uint64 `json:"start,omitempty"`
	End   *uint64 `json:"end,omitempty"`
}

type EntitySelector struct {
	AgencyID   string          `json:"agency_id,omitempty"`
	RouteID    string          `json:"route_id,omitempty"`
	RouteType  *int32          `json:"route_type,omitempty"`
	Trip       *TripDescriptor `json:"trip,omitempty"`
	StopID     string          `json:"stop_id,omitempty"`
	DirectionID *uint32        `json:"direction_id,omitempty"`
}

type TranslatedString struct {
	Translation []Translation `json:"translation"`
}

type Translation struct {
	Text     string `json:"text"`
	Language string `json:"language,omitempty"`
}

func (c *Client) FetchAlerts(ctx context.Context) (*AlertsFeedMessage, error) {
	var result AlertsFeedMessage
	err := c.Get(ctx, "Gtfs/Feed/Alerts", &result)
	if err != nil {
		return nil,
			fmt.Errorf("alerts data: %w", err)
	}

	return &result, nil
}