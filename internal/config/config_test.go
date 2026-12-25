package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLoadUsesEnvironmentWithoutDotEnv(t *testing.T) {
	directory := t.TempDir()
	workingDirectory, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(directory); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.Chdir(workingDirectory); err != nil {
			t.Errorf("restoring working directory: %v", err)
		}
	})
	t.Setenv("METROLINX_KEY", "render-secret")

	cfg, err := Load()
	if err != nil {
		t.Fatalf("Load() error = %v", err)
	}
	if cfg.MetrolinxKey != "render-secret" {
		t.Fatalf("MetrolinxKey = %q, want environment value", cfg.MetrolinxKey)
	}
}

func TestLoadRequiresMetrolinxKey(t *testing.T) {
	directory := t.TempDir()
	workingDirectory, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Chdir(directory); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := os.Chdir(workingDirectory); err != nil {
			t.Errorf("restoring working directory: %v", err)
		}
	})
	t.Setenv("METROLINX_KEY", "")

	_, err = Load()
	if err == nil || !strings.Contains(err.Error(), "METROLINX_KEY is required") {
		t.Fatalf("Load() error = %v, want missing-key error", err)
	}
	if _, err := os.Stat(filepath.Join(directory, ".env")); !os.IsNotExist(err) {
		t.Fatalf("test .env unexpectedly exists: %v", err)
	}
}
