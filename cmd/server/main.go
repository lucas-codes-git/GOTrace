package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"time"
	_ "time/tzdata"

	"gotrace/internal/api"
	"gotrace/internal/config"
	"gotrace/internal/feeds/metrolinx"
	"gotrace/internal/gtfs"
)

func main() {
	if err := run(); err != nil {
		slog.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()

	cfg, err := config.Load()
	if err != nil {
		return err
	}

	staticData, err := gtfs.LoadStatic(filepath.Join("data", "gtfs", "go"))
	if err != nil {
		return err
	}
	slog.Info(
		"loaded static GTFS",
		"trips", len(staticData.TripsByID),
		"shapes", len(staticData.ShapesByID),
		"routes", len(staticData.RoutesByID),
		"stops", len(staticData.StopsByID),
	)

	handler, err := api.NewHandler(staticData)
	if err != nil {
		return fmt.Errorf("creating HTTP handler: %w", err)
	}

	client := metrolinx.NewClient(cfg)
	server := &http.Server{
		Addr:              ":8080",
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	shutdownDone := make(chan struct{})
	go func() {
		defer close(shutdownDone)
		<-ctx.Done()

		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			slog.Error("shutting down HTTP server", "error", err)
		}
	}()

	go pollVehiclePositions(ctx, client, staticData, handler)
	go pollAlerts(ctx, client, handler)

	slog.Info("HTTP API listening", "address", server.Addr)
	err = server.ListenAndServe()
	if err != nil && !errors.Is(err, http.ErrServerClosed) {
		stop()
		<-shutdownDone
		return fmt.Errorf("serving HTTP API: %w", err)
	}

	<-shutdownDone
	return nil
}
