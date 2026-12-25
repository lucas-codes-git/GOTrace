package config

import (
	"errors"
	"fmt"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

func Load() (Config, error) {
	err := godotenv.Load(".env")
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return Config{},
			fmt.Errorf("loading .env file: %w", err)
	}

	key := strings.TrimSpace(os.Getenv("METROLINX_KEY"))
	if key == "" {
		return Config{}, fmt.Errorf("METROLINX_KEY is required")
	}

	return Config{
		MetrolinxKey:     key,
		MetrolinxBaseURL: "https://api.openmetrolinx.com/OpenDataAPI",
	}, nil
}
