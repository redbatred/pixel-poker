package api

import (
	"crypto/rand"
	"encoding/hex"
	"log"
	"net/http"

	"github.com/gorilla/websocket"
	"github.com/redbatred/pixel-poker/backend/internal/hub"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		return true // allow all origins for this game
	},
}

// Server bundles the hub and HTTP handlers.
type Server struct {
	Hub *hub.Hub
}

// NewServer creates an API server.
func NewServer(h *hub.Hub) *Server {
	return &Server{Hub: h}
}

func randomID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// HandleWS upgrades the connection and pumps messages.
func (s *Server) HandleWS(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("upgrade error: %v", err)
		return
	}

	client := hub.NewClient(randomID(), s.Hub)
	s.Hub.Register(client)

	// Writer goroutine.
	go func() {
		defer conn.Close()
		for data := range client.Send() {
			if err := conn.WriteMessage(websocket.TextMessage, data); err != nil {
				return
			}
		}
	}()

	// Reader loop.
	defer func() {
		s.Hub.Unregister(client)
		conn.Close()
	}()
	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			break
		}
		s.Hub.HandleMessage(client, data)
	}
}
