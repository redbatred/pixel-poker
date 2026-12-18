package game

// PlayerStatus represents the current state of a player in a hand.
type PlayerStatus int

const (
	StatusWaiting PlayerStatus = iota
	StatusActive
	StatusFolded
	StatusAllIn
	StatusSittingOut
)

func (s PlayerStatus) String() string {
	switch s {
	case StatusWaiting:
		return "waiting"
	case StatusActive:
		return "active"
	case StatusFolded:
		return "folded"
	case StatusAllIn:
		return "allin"
	case StatusSittingOut:
		return "sittingout"
	default:
		return "unknown"
	}
}

// PlayerAction is the last action a player took this round.
type PlayerAction int

const (
	ActionNone PlayerAction = iota
	ActionFold
	ActionCheck
	ActionCall
	ActionRaise
	ActionBet
	ActionAllIn
	ActionBlind
)

func (a PlayerAction) String() string {
	switch a {
	case ActionFold:
		return "fold"
	case ActionCheck:
		return "check"
	case ActionCall:
		return "call"
	case ActionRaise:
		return "raise"
	case ActionBet:
		return "bet"
	case ActionAllIn:
		return "allin"
	case ActionBlind:
		return "blind"
	default:
		return "none"
	}
}

// MarshalJSON serializes the status as its lowercase string name so the
// TypeScript client can compare against string literals (e.g. "folded").
// Without this, Go would marshal the underlying int (0,1,2...).
func (s PlayerStatus) MarshalJSON() ([]byte, error) {
	return []byte(`"` + s.String() + `"`), nil
}

// MarshalJSON serializes the action as its lowercase string name.
func (a PlayerAction) MarshalJSON() ([]byte, error) {
	return []byte(`"` + a.String() + `"`), nil
}

// Player represents a seat at the table.
type Player struct {
	ID        string       `json:"id"`
	Name      string       `json:"name"`
	Avatar    int          `json:"avatar"`
	IsBot     bool         `json:"isBot"`
	IsHuman   bool         `json:"isHuman"`
	SeatIndex int          `json:"seatIndex"`
	Chips     int          `json:"chips"`
	HoleCards []Card       `json:"holeCards"`
	Status    PlayerStatus `json:"status"`
	Action    PlayerAction `json:"action"`
	// Betting state for the current round.
	BetThisRound int   `json:"betThisRound"`
	TotalBet     int   `json:"totalBet"` // total committed this hand (for side pots)
	HasActed     bool  `json:"hasActed"` // has acted in the current betting round
	LastActionAt int64 `json:"lastActionAt"`
	// Bot personality, used by DecideAction.
	Aggression float64 `json:"-"`
	Tightness  float64 `json:"-"`
	// Showdown result (filled at reveal).
	HandResult *HandResult `json:"handResult,omitempty"`
	// Win amount this hand.
	WinAmount int `json:"winAmount"`
}

// NewPlayer creates a player at the given seat.
func NewPlayer(id, name string, seat int, chips int, isHuman bool, avatar int) *Player {
	return &Player{
		ID:        id,
		Name:      name,
		Avatar:    avatar,
		IsHuman:   isHuman,
		IsBot:     !isHuman,
		SeatIndex: seat,
		Chips:     chips,
		Status:    StatusWaiting,
		HoleCards: []Card{},
	}
}

// ResetForHand clears per-hand state.
func (p *Player) ResetForHand() {
	p.HoleCards = []Card{}
	p.Status = StatusWaiting
	p.Action = ActionNone
	p.BetThisRound = 0
	p.TotalBet = 0
	p.HasActed = false
	p.HandResult = nil
	p.WinAmount = 0
}

// ResetForRound clears per-betting-round state.
func (p *Player) ResetForRound() {
	p.Action = ActionNone
	p.BetThisRound = 0
	p.HasActed = false
}

// CanAct reports whether the player can take an action (not folded/all-in/sitting out).
func (p *Player) CanAct() bool {
	return p.Status == StatusActive || p.Status == StatusWaiting
}

// IsInHand reports whether the player is still in the current hand.
func (p *Player) IsInHand() bool {
	return p.Status == StatusActive || p.Status == StatusAllIn || p.Status == StatusWaiting
}

// Bet moves chips from the player's stack into the pot, capping at their remaining chips.
func (p *Player) Bet(amount int) int {
	if amount > p.Chips {
		amount = p.Chips
	}
	p.Chips -= amount
	p.BetThisRound += amount
	p.TotalBet += amount
	if p.Chips == 0 {
		p.Status = StatusAllIn
	}
	return amount
}
