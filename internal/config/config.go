package config

import (
	"fmt"
	"os"

	"github.com/joho/godotenv"
)

func Load() (Config, error) {
	err := godotenv.Load(".env")
	if err != nil {
		return Config{},
			fmt.Errorf("loading .env file: %w", err)
	}

	key := os.Getenv("METROLINX_KEY")
	if key == "" {
		return Config{},
			fmt.Errorf("Missing key var: %s", key)
	}

	return Config{
		MetrolinxKey:     key,
		MetrolinxBaseURL: "https://api.openmetrolinx.com/OpenDataAPI",
	}, nil
}
