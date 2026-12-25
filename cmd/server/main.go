package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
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
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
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
	httpHandler, err := newHTTPHandler(handler, os.Getenv("WEB_DIR"))
	if err != nil {
		return err
	}
	address, err := listenAddress(os.Getenv("PORT"))
	if err != nil {
		return err
	}

	client := metrolinx.NewClient(cfg)
	server := &http.Server{
		Addr:              address,
		Handler:           httpHandler,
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

	slog.Info("HTTP server listening", "address", server.Addr)
	err = server.ListenAndServe()
	if err != nil && !errors.Is(err, http.ErrServerClosed) {
		stop()
		<-shutdownDone
		return fmt.Errorf("serving HTTP API: %w", err)
	}

	<-shutdownDone
	return nil
}

func listenAddress(port string) (string, error) {
	port = strings.TrimSpace(port)
	if port == "" {
		port = "8080"
	}
	portNumber, err := strconv.Atoi(port)
	if err != nil || portNumber < 1 || portNumber > 65535 {
		return "", fmt.Errorf("invalid PORT %q: expected a number from 1 to 65535", port)
	}
	return net.JoinHostPort("", port), nil
}
