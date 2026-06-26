package hub

import (
	"encoding/json"
	"log"
	"math/rand"
	"strconv"
	"sync"
	"time"

	"github.com/redjonmezani/test_game/backend/internal/game"
)

// ClientMessage is a message received from a client.
type ClientMessage struct {
	Type    string    `json:"type"`
	Seat    int       `json:"seat,omitempty"`
	Action  string    `json:"action,omitempty"`
	Amount  int       `json:"amount,omitempty"`
	Name    string    `json:"name,omitempty"`
	Id      string    `json:"id,omitempty"`
	Avatar  int       `json:"avatar,omitempty"`
	NumBots int       `json:"numBots,omitempty"`
	Mode    string    `json:"mode,omitempty"`
	Emoji   string    `json:"emoji,omitempty"`
	Cheat   *CheatMsg `json:"cheat,omitempty"`
}

// CheatMsg carries forced cards for local-only "cheats". Each card uses the
// frontend {rank,suit} shape; a slot may be omitted/zero to stay random.
type CheatMsg struct {
	Hole  []CheatHoleEntry `json:"hole"`
	Board []game.Card      `json:"board"`
}

type CheatHoleEntry struct {
	Seat  int         `json:"seat"`
	Cards []game.Card `json:"cards"`
}

// ServerMessage is a message sent to clients. Seat is always serialized (no
// omitempty) so that seat 0 and the unseated value -1 are transmitted correctly.
type ServerMessage struct {
	Type     string           `json:"type"`
	State    *game.TableState `json:"state,omitempty"`
	Seat     int              `json:"seat"`
	Message  string           `json:"message,omitempty"`
	YourTurn bool             `json:"yourTurn,omitempty"`
	ToCall   int              `json:"toCall,omitempty"`
	MinRaise int              `json:"minRaise,omitempty"`
	MaxBet   int              `json:"maxBet,omitempty"`
	Mode     string           `json:"mode,omitempty"`
	Started  bool             `json:"started,omitempty"`
	Emoji    string           `json:"emoji,omitempty"`
}

// Client represents a connected WebSocket client.
type Client struct {
	ID      string
	Seat    int // table seat index, or -1 if unseated (lobby/spectator)
	Name    string
	Avatar  int
	IsHuman bool
	send    chan []byte
	hub     *Hub
}

// Hub manages a single poker table shared by all connected clients.
type Hub struct {
	mu          sync.RWMutex
	table       *game.Table
	clients     map[*Client]bool
	register    chan *Client
	unregister  chan *Client
	broadcast   chan []byte
	rng         *rand.Rand
	mode        string // "local" | "online"
	gameStarted bool
	resetTimer  *time.Timer // grace window before an abandoned table resets
}

// New creates a new Hub.
func New() *Hub {
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	h := &Hub{
		table:      game.NewTable(rng),
		clients:    make(map[*Client]bool),
		register:   make(chan *Client, 8),
		unregister: make(chan *Client, 8),
		broadcast:  make(chan []byte, 256),
		rng:        rng,
		mode:       "local",
	}
	h.setupCallbacks()
	return h
}

// setupCallbacks wires the table's callbacks to the hub.
// IMPORTANT: callbacks assume the hub mutex is already held by the caller.
func (h *Hub) setupCallbacks() {
	h.table.OnStateChange = func() { h.broadcastStateLocked() }
	h.table.OnPlayerAction = func(seat int) { h.notifyTurnLocked(seat) }
	h.table.OnBotAction = func(seat int) { h.scheduleBotAction(seat) }
}

// Run is the main hub loop. Hands do NOT advance automatically — a seated player
// must press "Next Hand" after a hand ends.
func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client] = true
			h.mu.Unlock()
			h.handleJoin(client)
		case client := <-h.unregister:
			h.handleLeave(client)
		case msg := <-h.broadcast:
			h.mu.RLock()
			for client := range h.clients {
				select {
				case client.send <- msg:
				default:
					close(client.send)
					delete(h.clients, client)
				}
			}
			h.mu.RUnlock()
		}
	}
}

func (h *Hub) Register(client *Client)   { h.register <- client }
func (h *Hub) Unregister(client *Client) { h.unregister <- client }

// buyIn is the starting (and rebuy/rematch) stack for every player.
const buyIn = 1000

// HandleMessage processes a message from a client.
func (h *Hub) HandleMessage(client *Client, data []byte) {
	var msg ClientMessage
	if err := json.Unmarshal(data, &msg); err != nil {
		log.Printf("error unmarshaling message: %v", err)
		return
	}

	h.mu.Lock()
	defer h.mu.Unlock()

	switch msg.Type {
	case "takeSeat":
		h.takeSeat(client, msg)
	case "leaveSeat", "exit":
		h.releaseSeat(client)
	case "start":
		h.startGame(client, msg)
	case "action":
		h.handleAction(client, msg)
	case "nextHand":
		if h.gameStarted && h.table.Stage == game.StageHandOver && !h.table.GameOver {
			h.table.StartHand()
		}
	case "rematch":
		h.handleRematch()
	case "rebuy":
		h.handleRebuy(client)
	case "reconnect":
		h.reconnectSeat(client, msg)
	case "setCheat":
		h.handleSetCheat(msg)
	case "clearCheat":
		h.table.CheatHole = nil
		h.table.CheatBoard = nil
	case "emote":
		h.relayEmote(client, msg)
	}
}

// handleSetCheat stores forced cards for the next/ongoing hands. Local mode
// only; duplicate or out-of-range cards are dropped so the table stays valid.
func (h *Hub) handleSetCheat(msg ClientMessage) {
	if h.mode != "local" || msg.Cheat == nil {
		return
	}
	used := map[game.Card]bool{}
	keep := func(c game.Card) game.Card {
		if c.Rank < 2 || c.Rank > 14 || c.Suit < 0 || c.Suit > 3 || used[c] {
			return game.Card{}
		}
		used[c] = true
		return c
	}
	hole := map[int][]game.Card{}
	for _, e := range msg.Cheat.Hole {
		if e.Seat < 0 || e.Seat >= 9 {
			continue
		}
		cs := make([]game.Card, len(e.Cards))
		for i, c := range e.Cards {
			cs[i] = keep(c)
		}
		hole[e.Seat] = cs
	}
	board := make([]game.Card, len(msg.Cheat.Board))
	for i, c := range msg.Cheat.Board {
		board[i] = keep(c)
	}
	h.table.CheatHole = hole
	h.table.CheatBoard = board
}

// handleRematch resets every seated player's stack and deals a fresh game.
func (h *Hub) handleRematch() {
	if !h.gameStarted {
		return
	}
	for _, p := range h.table.Players {
		if p != nil {
			p.Chips = buyIn
		}
	}
	h.table.HandNumber = 0
	h.table.GameOver = false
	h.table.Champion = -1
	h.table.StartHand()
}

// handleRebuy tops a busted human back up to the buy-in so they can keep playing.
func (h *Hub) handleRebuy(client *Client) {
	if client.Seat < 0 {
		return
	}
	p := h.table.Players[client.Seat]
	if p == nil || !p.IsHuman || p.Chips > 0 {
		return
	}
	p.Chips = buyIn
	h.broadcastStateLocked()
}

// reconnectSeat lets a returning client (same player id) reclaim its seat, even
// if it was handed to the AI on disconnect.
func (h *Hub) reconnectSeat(client *Client, msg ClientMessage) {
	if msg.Id == "" {
		return
	}
	for i, p := range h.table.Players {
		if p == nil || p.ID != msg.Id {
			continue
		}
		// Don't steal a seat another live client already holds.
		for c := range h.clients {
			if c != client && c.Seat == i {
				return
			}
		}
		h.cancelResetTimer()
		p.IsHuman = true
		p.IsBot = false
		client.Seat = i
		client.Name = p.Name
		client.IsHuman = true
		h.sendTo(client, ServerMessage{Type: "welcome", Seat: i, Mode: h.mode, Started: h.gameStarted})
		h.broadcastStateLocked()
		if h.gameStarted && h.table.CurrentIndex == i && p.CanAct() {
			h.notifyTurnLocked(i)
		}
		return
	}
}

// relayEmote broadcasts a seated player's emote to everyone at the table.
func (h *Hub) relayEmote(client *Client, msg ClientMessage) {
	if client.Seat < 0 {
		return
	}
	e := msg.Emoji
	if len(e) > 8 {
		e = e[:8]
	}
	if e == "" {
		return
	}
	out := ServerMessage{Type: "emote", Seat: client.Seat, Emoji: e}
	for c := range h.clients {
		h.sendTo(c, out)
	}
}

// handleJoin places a new client in the lobby (unseated) and sends the current
// table state so they can render the seating screen.
func (h *Hub) handleJoin(client *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	client.Seat = -1
	h.sendTo(client, ServerMessage{Type: "welcome", Seat: -1, Mode: h.mode, Started: h.gameStarted})
	h.sendTo(client, ServerMessage{Type: "state", Seat: -1, State: h.table.Snapshot(-1)})
}

// handleLeave removes a client and frees/automates their seat.
func (h *Hub) handleLeave(client *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.clients[client]; !ok {
		return
	}
	h.releaseSeat(client)
	delete(h.clients, client)
	close(client.send)
}

// takeSeat claims a free seat for the client (authoritative). Seats cannot be
// changed once the game has started.
func (h *Hub) takeSeat(client *Client, msg ClientMessage) {
	// A game everyone has left is abandoned — reset it so new players can sit.
	if h.gameStarted && h.humanCount() == 0 {
		h.resetTable()
	}
	if h.gameStarted {
		return
	}
	h.cancelResetTimer()
	seat := msg.Seat
	if seat < 0 || seat >= 9 {
		return
	}
	if h.table.Players[seat] != nil {
		return // already occupied — reject (authoritative)
	}
	// Free any seat the client currently holds.
	if client.Seat >= 0 && h.table.Players[client.Seat] != nil {
		h.table.Players[client.Seat] = nil
	}
	name := h.uniqueName(msg.Name, seat)
	id := msg.Id
	if id == "" {
		id = client.ID
	}
	p := game.NewPlayer(id, name, seat, buyIn, true, msg.Avatar)
	h.table.SeatPlayer(p)
	client.Seat = seat
	client.Name = name
	client.IsHuman = true
	h.sendTo(client, ServerMessage{Type: "welcome", Seat: seat, Mode: h.mode, Started: h.gameStarted})
	h.broadcastStateLocked()
}

// releaseSeat frees a client's seat. Mid-hand, the seat is converted to a bot so
// play continues without stalling; in the lobby the seat is simply emptied.
func (h *Hub) releaseSeat(client *Client) {
	seat := client.Seat
	client.Seat = -1
	if seat < 0 {
		return
	}
	p := h.table.Players[seat]
	if p != nil {
		if h.gameStarted {
			// Hand in progress — hand the seat to the AI so the table keeps moving.
			p.IsHuman = false
			p.IsBot = true
			p.Aggression = 0.3 + h.rng.Float64()*0.5
			p.Tightness = 0.3 + h.rng.Float64()*0.5
			if h.table.CurrentIndex == seat && p.CanAct() {
				h.scheduleBotAction(seat)
			}
		} else {
			h.table.Players[seat] = nil
		}
	}
	if h.humanCount() == 0 {
		// Nobody human left — give a short grace window for a refresh/reconnect
		// before wiping the table.
		h.scheduleReset()
	}
	h.broadcastStateLocked()
}

// scheduleReset wipes an abandoned table after a grace period, unless a human
// (re)joins first and cancels it.
func (h *Hub) scheduleReset() {
	h.cancelResetTimer()
	h.resetTimer = time.AfterFunc(12*time.Second, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		h.resetTimer = nil
		if h.humanCount() == 0 {
			h.resetTable()
			h.broadcastStateLocked()
		}
	})
}

func (h *Hub) cancelResetTimer() {
	if h.resetTimer != nil {
		h.resetTimer.Stop()
		h.resetTimer = nil
	}
}

// startGame begins a hand. In local mode empty seats are filled with bots; in
// online mode only the seated humans play (needs at least two).
func (h *Hub) startGame(client *Client, msg ClientMessage) {
	if h.gameStarted {
		return
	}
	if msg.Mode == "online" {
		h.mode = "online"
	} else {
		h.mode = "local"
	}

	// Make sure the requester is seated.
	if client.Seat < 0 {
		seat := h.firstFreeSeat()
		if seat >= 0 {
			h.takeSeat(client, ClientMessage{Seat: seat, Name: msg.Name, Avatar: msg.Avatar})
		}
	}

	if h.mode == "local" {
		numBots := msg.NumBots
		if numBots < 1 {
			numBots = 1
		}
		if numBots > 8 {
			numBots = 8
		}
		filled := 0
		for i := 0; i < 9 && filled < numBots; i++ {
			if h.table.Players[i] == nil {
				bot := game.NewBot(game.BotNames[i%len(game.BotNames)], i, buyIn, h.rng)
				h.table.SeatPlayer(bot)
				filled++
			}
		}
	}

	if h.table.CountActive() < 2 {
		h.sendTo(client, ServerMessage{Type: "lobbyMsg", Seat: client.Seat, Message: "Need at least 2 players to start."})
		return
	}

	h.gameStarted = true
	h.table.StartHand()
}

// handleAction processes a seated player's action; only the player whose turn it
// is may act (authoritative).
func (h *Hub) handleAction(client *Client, msg ClientMessage) {
	if !h.gameStarted || client.Seat < 0 {
		return
	}
	if h.table.CurrentIndex != client.Seat {
		return
	}
	p := h.table.Players[client.Seat]
	if p == nil || !p.IsHuman {
		return
	}

	var action game.PlayerAction
	switch msg.Action {
	case "fold":
		action = game.ActionFold
	case "check":
		action = game.ActionCheck
	case "call":
		action = game.ActionCall
	case "raise", "bet":
		action = game.ActionRaise
	case "allin":
		action = game.ActionAllIn
	default:
		return
	}
	h.table.PlayerAction(client.Seat, action, msg.Amount)
}

// scheduleBotAction schedules a bot's action after a thinking delay.
func (h *Hub) scheduleBotAction(seat int) {
	delay := game.BotThinkDelay(h.rng)
	time.AfterFunc(delay, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		if !h.gameStarted || h.table.CurrentIndex != seat {
			return
		}
		p := h.table.Players[seat]
		if p == nil || p.IsHuman || !p.CanAct() {
			return
		}
		action, amount := game.DecideAction(h.table, seat, h.rng)
		h.table.PlayerAction(seat, action, amount)
	})
}

// broadcastStateLocked sends a per-seat state snapshot to every client.
func (h *Hub) broadcastStateLocked() {
	for client := range h.clients {
		h.sendTo(client, ServerMessage{Type: "state", Seat: client.Seat, State: h.table.Snapshot(client.Seat)})
	}
}

// notifyTurnLocked tells the client occupying `seat` that it's their turn.
func (h *Hub) notifyTurnLocked(seat int) {
	p := h.table.Players[seat]
	if p == nil || !p.IsHuman {
		return
	}
	toCall := h.table.CurrentBet - p.BetThisRound
	msg := ServerMessage{
		Type:     "yourTurn",
		Seat:     seat,
		YourTurn: true,
		ToCall:   toCall,
		MinRaise: h.table.MinRaise,
		MaxBet:   p.Chips + p.BetThisRound,
	}
	for client := range h.clients {
		if client.Seat == seat {
			h.sendTo(client, msg)
		}
	}
}

// ---- helpers ----

func (h *Hub) sendTo(client *Client, msg ServerMessage) {
	data, err := json.Marshal(msg)
	if err != nil {
		return
	}
	select {
	case client.send <- data:
	default:
	}
}

func (h *Hub) humanCount() int {
	n := 0
	for c := range h.clients {
		if c.Seat >= 0 {
			n++
		}
	}
	return n
}

// uniqueName ensures a non-empty, table-unique display name (appends a number
// if another seated player already uses it).
func (h *Hub) uniqueName(raw string, exceptSeat int) string {
	base := raw
	if base == "" {
		base = "Player"
	}
	if len(base) > 12 {
		base = base[:12]
	}
	taken := func(n string) bool {
		for i, p := range h.table.Players {
			if i == exceptSeat || p == nil {
				continue
			}
			if p.Name == n {
				return true
			}
		}
		return false
	}
	if !taken(base) {
		return base
	}
	for i := 2; i < 100; i++ {
		cand := base + " " + strconv.Itoa(i)
		if !taken(cand) {
			return cand
		}
	}
	return base
}

func (h *Hub) firstFreeSeat() int {
	for i := 0; i < 9; i++ {
		if h.table.Players[i] == nil {
			return i
		}
	}
	return -1
}

func (h *Hub) resetTable() {
	h.table = game.NewTable(h.rng)
	h.setupCallbacks()
	h.gameStarted = false
}

// NewClient creates a new client.
func NewClient(id string, hub *Hub) *Client {
	return &Client{
		ID:      id,
		Seat:    -1,
		IsHuman: true,
		send:    make(chan []byte, 256),
		hub:     hub,
	}
}

// Send returns the client's send channel.
func (c *Client) Send() <-chan []byte { return c.send }

// SendBytes writes raw bytes to the client's send channel.
func (c *Client) SendBytes(data []byte) {
	select {
	case c.send <- data:
	default:
	}
}
