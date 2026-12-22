package main

import (
	"context"
	"fmt"
	"gotrace/internal/config"
	"gotrace/internal/feeds/metrolinx"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		fmt.Errorf("loading config: %w", err)
	}

	client := metrolinx.NewClient(cfg)
	ctx := context.Background()

	data, err := client.FetchVehiclePositions(ctx)
	if err != nil {
		fmt.Errorf("fetching vehicle position data: %w", err)
	}

	fmt.Println(data)
}
