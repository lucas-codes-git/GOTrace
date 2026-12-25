package main

import (
	"errors"
	"fmt"
	"io/fs"
	"net/http"
	"path"
	"path/filepath"
	"strings"
)

func newHTTPHandler(apiHandler http.Handler, webDirectory string) (http.Handler, error) {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	mux.Handle("/api", apiHandler)
	mux.Handle("/api/", apiHandler)

	if webDirectory == "" {
		mux.Handle("/", http.NotFoundHandler())
		return mux, nil
	}

	root := http.Dir(webDirectory)
	index, err := root.Open("index.html")
	if err != nil {
		return nil, fmt.Errorf("opening frontend index in %q: %w", webDirectory, err)
	}
	if err := index.Close(); err != nil {
		return nil, fmt.Errorf("closing frontend index in %q: %w", webDirectory, err)
	}

	files := http.FileServer(root)
	mux.Handle("/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name == "." {
			name = "index.html"
		}
		file, err := root.Open(name)
		if err == nil {
			info, statErr := file.Stat()
			closeErr := file.Close()
			if statErr != nil {
				http.Error(w, "Unable to read frontend asset", http.StatusInternalServerError)
				return
			}
			if closeErr != nil {
				http.Error(w, "Unable to read frontend asset", http.StatusInternalServerError)
				return
			}
			if !info.IsDir() {
				files.ServeHTTP(w, r)
				return
			}
		}
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			http.Error(w, "Unable to read frontend asset", http.StatusInternalServerError)
			return
		}
		http.ServeFile(w, r, filepath.Join(webDirectory, "index.html"))
	}))
	return mux, nil
}
