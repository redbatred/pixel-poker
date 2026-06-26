package main

import (
	"embed"
	"flag"
	"io/fs"
	"log"
	"net/http"
	"os"

	"github.com/redjonmezani/test_game/backend/internal/api"
	"github.com/redjonmezani/test_game/backend/internal/hub"
)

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
	assetsSub, err := fs.Sub(frontendFS, "assets")
	if err != nil {
		log.Printf("warning: frontend assets not found: %v", err)
	} else {
		mux.Handle("/", http.FileServer(http.FS(assetsSub)))
	}

	addr := ":" + *port
	log.Printf("Pixel Poker server starting on http://localhost%s", addr)
	if err := http.ListenAndServe(addr, mux); err != nil {
		log.Printf("server error: %v", err)
		os.Exit(1)
	}
}