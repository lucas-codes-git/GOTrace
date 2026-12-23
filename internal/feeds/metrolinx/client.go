package metrolinx

import (
	"context"
	"encoding/json"
	"fmt"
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

func (c *Client) Get(ctx context.Context, endpoint string, result any) error {
	url := fmt.Sprintf("%s/api/V1/%s?key=%s", c.BaseURL, endpoint, c.MetrolinxKey)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return fmt.Errorf("making request: %w", err)
	}

	resp, err := c.HTTPClient.Do(req)
	if err != nil {
		return fmt.Errorf("response error: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("unexpected status code: %d", resp.StatusCode)
	}

	if err := json.NewDecoder(resp.Body).Decode(result); err != nil {
		return fmt.Errorf("decoding response: %w", err)
	}

	return nil

}
