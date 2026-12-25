package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestListenAddressUsesRenderPortAndLocalDefault(t *testing.T) {
	tests := []struct {
		name string
		port string
		want string
	}{
		{name: "local default", want: ":8080"},
		{name: "render port", port: "10000", want: ":10000"},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got, err := listenAddress(test.port)
			if err != nil {
				t.Fatalf("listenAddress() error = %v", err)
			}
			if got != test.want {
				t.Fatalf("listenAddress() = %q, want %q", got, test.want)
			}
		})
	}
}

func TestListenAddressRejectsInvalidPort(t *testing.T) {
	for _, port := range []string{"abc", "0", "65536"} {
		if _, err := listenAddress(port); err == nil {
			t.Errorf("listenAddress(%q) returned no error", port)
		}
	}
}

func TestNewHTTPHandlerServesAPIHealthAndFrontend(t *testing.T) {
	webDirectory := t.TempDir()
	if err := os.WriteFile(filepath.Join(webDirectory, "index.html"), []byte("app shell"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(webDirectory, "assets"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(webDirectory, "assets", "app.js"), []byte("bundle"), 0600); err != nil {
		t.Fatal(err)
	}

	apiHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/test" {
			t.Errorf("API handler received path %q", r.URL.Path)
		}
		w.WriteHeader(http.StatusNoContent)
	})
	handler, err := newHTTPHandler(apiHandler, webDirectory)
	if err != nil {
		t.Fatalf("newHTTPHandler() error = %v", err)
	}

	tests := []struct {
		path       string
		statusCode int
		body       string
	}{
		{path: "/healthz", statusCode: http.StatusOK},
		{path: "/api/test", statusCode: http.StatusNoContent},
		{path: "/", statusCode: http.StatusOK, body: "app shell"},
		{path: "/assets/app.js", statusCode: http.StatusOK, body: "bundle"},
		{path: "/client/route", statusCode: http.StatusOK, body: "app shell"},
	}
	for _, test := range tests {
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, test.path, nil))
		if response.Code != test.statusCode {
			t.Errorf("GET %s status = %d, want %d", test.path, response.Code, test.statusCode)
		}
		if test.body != "" && response.Body.String() != test.body {
			t.Errorf("GET %s body = %q, want %q", test.path, response.Body.String(), test.body)
		}
	}
}

func TestNewHTTPHandlerRequiresFrontendIndex(t *testing.T) {
	if _, err := newHTTPHandler(http.NotFoundHandler(), t.TempDir()); err == nil {
		t.Fatal("newHTTPHandler() returned no error for a missing frontend index")
	}
}
