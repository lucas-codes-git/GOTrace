package metrolinx

import (
	"gotrace/internal/config"
	"net/http"
	"time"
)

type Client struct {
	HTTPClient   *http.Client
	BaseURL      string
	MetrolinxKey string
}

func NewClient(cfg config.Config) *Client {
	return &Client{
		HTTPClient: &http.Client{
			Timeout: 120 * time.Second,
		},
		MetrolinxKey: cfg.MetrolinxKey,
		BaseURL:      cfg.MetrolinxBaseURL,
	}
}
