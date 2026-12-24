package main

import (
	"sort"
	"time"

	"gotrace/internal/api"
	"gotrace/internal/feeds/metrolinx"
)

func joinAlerts(feed *metrolinx.AlertsFeedMessage) []api.ServiceAlert {
	alerts := make([]api.ServiceAlert, 0, len(feed.Entity))
	for _, entity := range feed.Entity {
		if entity.Alert == nil {
			continue
		}
		alert := entity.Alert
		serviceAlert := api.ServiceAlert{
			ID:          entity.ID,
			Header:      englishText(alert.HeaderText),
			Description: englishText(alert.DescriptionText),
			Effect:      alert.Effect,
			Severity:    alert.SeverityLevel,
		}
		if len(alert.ActivePeriod) > 0 {
			period := alert.ActivePeriod[0]
			if period.Start != nil {
				start := time.Unix(int64(*period.Start), 0).UTC()
				serviceAlert.Start = &start
			}
			if period.End != nil {
				end := time.Unix(int64(*period.End), 0).UTC()
				serviceAlert.End = &end
			}
		}
		routeIDs := make(map[string]struct{})
		stopIDs := make(map[string]struct{})
		for _, selector := range alert.InformedEntity {
			if selector.RouteID != "" {
				routeIDs[selector.RouteID] = struct{}{}
			}
			if selector.StopID != "" {
				stopIDs[selector.StopID] = struct{}{}
			}
		}
		serviceAlert.RouteIDs = sortedKeys(routeIDs)
		serviceAlert.StopIDs = sortedKeys(stopIDs)
		alerts = append(alerts, serviceAlert)
	}
	return alerts
}

func englishText(text *metrolinx.TranslatedString) string {
	if text == nil || len(text.Translation) == 0 {
		return ""
	}
	for _, translation := range text.Translation {
		if translation.Language == "en" || translation.Language == "" {
			return translation.Text
		}
	}
	return text.Translation[0].Text
}

func sortedKeys(set map[string]struct{}) []string {
	keys := make([]string, 0, len(set))
	for key := range set {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}
