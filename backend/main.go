package main

import (
	"embed"
	"flag"
	"io/fs"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/redjonmezani/test_game/backend/internal/api"
	"github.com/redjonmezani/test_game/backend/internal/hub"
)

// The client build is written to assets/dist (see frontend/vite.config.ts) and
// is not committed. assets/.gitignore is, so this pattern always matches and the
// server still compiles before the client has been built.
//
//go:embed all:assets
var frontendFS embed.FS

func main() {
	// Default to the PORT env var (used by most hosting platforms), else 8080.
	defaultPort := os.Getenv("PORT")
	if defaultPort == "" {
		defaultPort = "8080"
	}
	port := flag.String("port", defaultPort, "server port")
	flag.Parse()

	h := hub.New()
	go h.Run()

	server := api.NewServer(h)

	mux := http.NewServeMux()
	mux.HandleFunc("/ws", server.HandleWS)

	// Serve embedded frontend (production build).
	assetsSub, err := fs.Sub(frontendFS, "assets/dist")
	if err == nil {
		_, err = fs.Stat(assetsSub, "index.html")
	}
	if err != nil {
		log.Printf("warning: client not built (run npm run build in frontend/): %v", err)
	} else {
		mux.Handle("/", cacheControl(http.FileServer(http.FS(assetsSub))))
	}

	addr := ":" + *port
	log.Printf("Pixel Poker server starting on http://localhost%s", addr)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Printf("server error: %v", err)
		os.Exit(1)
	}
}

// cacheControl serves hashed assets as long-lived/immutable and HTML as
// no-cache, so a redeploy never leaves a client on a stale index.html.
func cacheControl(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		h.ServeHTTP(w, r)
	})
}