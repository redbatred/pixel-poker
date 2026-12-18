package game

import (
	"math/rand"
	"slices"
	"sort"
	"time"
)

// Stage represents a betting round in Texas Hold'em.
type Stage int

const (
	StageIdle Stage = iota
	StagePreflop
	StageFlop
	StageTurn
	StageRiver
	StageShowdown
	StageHandOver
)

func (s Stage) String() string {
	switch s {
	case StageIdle:
		return "idle"
	case StagePreflop:
		return "preflop"
	case StageFlop:
		return "flop"
	case StageTurn:
		return "turn"
	case StageRiver:
		return "river"
	case StageShowdown:
		return "showdown"
	case StageHandOver:
		return "handover"
	default:
		return "unknown"
	}
}

// MarshalJSON serializes the stage as its lowercase string name so the
// TypeScript client can compare against string literals (e.g. "preflop").
// Without this, Go would marshal the underlying int (0,1,2...).
func (s Stage) MarshalJSON() ([]byte, error) {
	return []byte(`"` + s.String() + `"`), nil
}

// Pot represents the main pot or a side pot.
type Pot struct {
	Amount   int   `json:"amount"`
	Eligible []int `json:"eligible"` // seat indices eligible to win this pot
	Winners  []int `json:"winners"`
}

// TableState is a serializable snapshot of the table for clients.
type TableState struct {
	Stage           Stage      `json:"stage"`
	Players         []*Player  `json:"players"`
	CommunityCards  []Card     `json:"communityCards"`
	Pots            []Pot      `json:"pots"`
	CurrentPot      int        `json:"currentPot"`
	CurrentBet      int        `json:"currentBet"`
	MinRaise        int        `json:"minRaise"`
	DealerIndex     int        `json:"dealerIndex"`
	CurrentIndex    int        `json:"currentIndex"` // seat whose turn it is
	SmallBlindIndex int        `json:"smallBlindIndex"`
	BigBlindIndex   int        `json:"bigBlindIndex"`
	SmallBlind      int        `json:"smallBlind"`
	BigBlind        int        `json:"bigBlind"`
	HandNumber      int        `json:"handNumber"`
	LastAction      *ActionMsg `json:"lastAction,omitempty"`
	Winners         []int      `json:"winners"`
	Message         string     `json:"message"`
	HandHint        string     `json:"handHint,omitempty"`
	GameOver        bool       `json:"gameOver,omitempty"`
	Champion        int        `json:"champion"`
}

// ActionMsg describes a player action for broadcast.
type ActionMsg struct {
	SeatIndex int          `json:"seatIndex"`
	Action    PlayerAction `json:"action"`
	Amount    int          `json:"amount"`
}

// Table manages a single poker table with up to 9 seats.
type Table struct {
	Players         [9]*Player
	Deck            *Deck
	CommunityCards  []Card
	Pots            []Pot
	CurrentPot      int
	CurrentBet      int
	MinRaise        int
	DealerIndex     int
	CurrentIndex    int
	SmallBlindIndex int
	BigBlindIndex   int
	SmallBlind      int
	BigBlind        int
	Stage           Stage
	HandNumber      int
	GameOver        bool
	Champion        int
	rng             *rand.Rand
	LastAction      *ActionMsg
	Winners         []int
	Message         string
	// Local "cheats": forced cards. CheatHole[seat] holds up to 2 cards and
	// CheatBoard holds up to 5; a Card with Rank 0 means "leave random". These
	// persist across hands until changed/cleared (local mode only).
	CheatHole  map[int][]Card
	CheatBoard []Card
	// Callbacks for the hub to broadcast state and request actions.
	OnStateChange  func()
	OnPlayerAction func(seat int) // called when it's a human player's turn
	OnBotAction    func(seat int) // called to schedule a bot action
}

// NewTable creates a table with default blinds.
func NewTable(rng *rand.Rand) *Table {
	if rng == nil {
		rng = rand.New(rand.NewSource(time.Now().UnixNano()))
	}
	return &Table{
		Deck:        NewDeck(rng),
		rng:         rng,
		SmallBlind:  10,
		BigBlind:    20,
		Stage:       StageIdle,
		DealerIndex: -1,
		Champion:    -1,
	}
}

// SeatPlayer places a player at a seat.
func (t *Table) SeatPlayer(p *Player) bool {
	if p.SeatIndex < 0 || p.SeatIndex >= 9 {
		return false
	}
	if t.Players[p.SeatIndex] != nil {
		return false
	}
	t.Players[p.SeatIndex] = p
	return true
}

// ActivePlayers returns players who are seated and have chips.
func (t *Table) ActivePlayers() []*Player {
	var out []*Player
	for _, p := range t.Players {
		if p != nil && p.Chips > 0 {
			out = append(out, p)
		}
	}
	return out
}

// PlayersInHand returns players still in the current hand.
func (t *Table) PlayersInHand() []*Player {
	var out []*Player
	for _, p := range t.Players {
		if p != nil && p.IsInHand() {
			out = append(out, p)
		}
	}
	return out
}

// PlayersWhoCanAct returns players who can still take an action.
func (t *Table) PlayersWhoCanAct() []*Player {
	var out []*Player
	for _, p := range t.Players {
		if p != nil && p.CanAct() && p.Chips > 0 {
			out = append(out, p)
		}
	}
	return out
}

// CountActive returns the number of players with chips.
func (t *Table) CountActive() int {
	return len(t.ActivePlayers())
}

// StartHand begins a new hand if there are at least 2 players.
func (t *Table) StartHand() bool {
	active := t.ActivePlayers()
	if len(active) < 2 {
		t.Message = "Need at least 2 players to start."
		return false
	}

	t.HandNumber++
	t.Stage = StagePreflop
	t.CommunityCards = []Card{}
	t.Pots = []Pot{}
	t.CurrentPot = 0
	t.CurrentBet = 0
	// Rising blinds ("ante up"): step up gently every 6 hands.
	level := (t.HandNumber - 1) / 6
	t.SmallBlind = 10 + level*10
	t.BigBlind = t.SmallBlind * 2
	t.MinRaise = t.BigBlind
	t.Winners = nil
	t.Message = ""
	t.GameOver = false
	t.Champion = -1

	// Reset all players for the hand.
	for _, p := range t.Players {
		if p != nil {
			p.ResetForHand()
		}
	}

	// Move dealer button to next active player.
	t.DealerIndex = t.nextActiveSeat(t.DealerIndex)

	// Build and shuffle deck.
	t.Deck.Reset()
	t.Deck.Shuffle()
	// Local cheats: pull any forced cards out of the deck so they aren't also
	// dealt at random elsewhere.
	if len(t.CheatHole) > 0 || len(t.CheatBoard) > 0 {
		var forced []Card
		for _, cs := range t.CheatHole {
			forced = append(forced, cs...)
		}
		forced = append(forced, t.CheatBoard...)
		t.Deck.Remove(forced)
	}

	// Post blinds.
	sbSeat := t.nextActiveSeat(t.DealerIndex)
	bbSeat := t.nextActiveSeat(sbSeat)
	t.SmallBlindIndex = sbSeat
	t.BigBlindIndex = bbSeat
	t.postBlind(sbSeat, t.SmallBlind)
	t.postBlind(bbSeat, t.BigBlind)
	t.CurrentBet = t.BigBlind

	// Deal 2 hole cards to each active player (honoring any forced cards).
	for round := 0; round < 2; round++ {
		seat := t.nextActiveSeat(t.DealerIndex)
		for i := 0; i < len(active); i++ {
			c, ok := t.forcedHole(seat, round)
			if !ok {
				c, ok = t.Deck.Draw()
				if !ok {
					break
				}
			}
			t.Players[seat].HoleCards = append(t.Players[seat].HoleCards, c)
			t.Players[seat].Status = StatusActive
			seat = t.nextActiveSeat(seat)
		}
	}

	// First to act preflop is after the big blind.
	t.CurrentIndex = t.nextActiveSeat(bbSeat)

	if t.OnStateChange != nil {
		t.OnStateChange()
	}
	t.notifyTurn()
	return true
}

// postBlind posts a blind for a seat.
func (t *Table) postBlind(seat, amount int) {
	p := t.Players[seat]
	if p == nil {
		return
	}
	p.Bet(amount)
	p.Action = ActionBlind
	t.LastAction = &ActionMsg{SeatIndex: seat, Action: ActionBlind, Amount: amount}
}

// nextActiveSeat returns the next seat index with an active player, starting after `from`.
func (t *Table) nextActiveSeat(from int) int {
	n := 9
	for i := 1; i <= n; i++ {
		seat := (from + i) % n
		p := t.Players[seat]
		if p != nil && p.Chips > 0 {
			return seat
		}
	}
	return from
}

// nextActingSeat returns the next seat that can act, starting after `from`.
func (t *Table) nextActingSeat(from int) int {
	n := 9
	for i := 1; i <= n; i++ {
		seat := (from + i) % n
		p := t.Players[seat]
		if p != nil && p.CanAct() && p.Chips > 0 {
			return seat
		}
	}
	return -1
}

// PlayerAction processes a player's action. Returns true if valid.
func (t *Table) PlayerAction(seat int, action PlayerAction, amount int) bool {
	p := t.Players[seat]
	if p == nil || !p.CanAct() {
		return false
	}
	if seat != t.CurrentIndex {
		return false
	}

	toCall := t.CurrentBet - p.BetThisRound

	switch action {
	case ActionFold:
		p.Status = StatusFolded
		p.Action = ActionFold
		t.LastAction = &ActionMsg{SeatIndex: seat, Action: ActionFold, Amount: 0}

	case ActionCheck:
		if toCall > 0 {
			return false
		}
		p.Action = ActionCheck
		p.HasActed = true
		t.LastAction = &ActionMsg{SeatIndex: seat, Action: ActionCheck, Amount: 0}

	case ActionCall:
		if toCall <= 0 {
			return false
		}
		actual := p.Bet(toCall)
		p.Action = ActionCall
		if p.Status == StatusAllIn {
			p.Action = ActionAllIn
		}
		p.HasActed = true
		t.LastAction = &ActionMsg{SeatIndex: seat, Action: p.Action, Amount: actual}

	case ActionBet, ActionRaise:
		// `amount` is the total bet this round (raise to).
		if amount <= t.CurrentBet {
			return false
		}
		raiseSize := amount - t.CurrentBet
		if raiseSize < t.MinRaise && p.Chips > raiseSize {
			return false
		}
		need := amount - p.BetThisRound
		if need > p.Chips {
			// All-in raise.
			actual := p.Bet(p.Chips)
			_ = actual
			p.Action = ActionAllIn
			// Update min raise only if it's a full raise.
			newRaise := p.BetThisRound - t.CurrentBet
			if newRaise >= t.MinRaise {
				t.MinRaise = newRaise
			}
			t.CurrentBet = p.BetThisRound
		} else {
			p.Bet(need)
			if t.CurrentBet == 0 {
				p.Action = ActionBet
			} else {
				p.Action = ActionRaise
			}
			t.MinRaise = raiseSize
			t.CurrentBet = p.BetThisRound
		}
		// Reset hasActed for all other active players (they must respond).
		for _, op := range t.Players {
			if op != nil && op != p && op.CanAct() {
				op.HasActed = false
			}
		}
		p.HasActed = true
		t.LastAction = &ActionMsg{SeatIndex: seat, Action: p.Action, Amount: p.BetThisRound}

	case ActionAllIn:
		actual := p.Bet(p.Chips)
		if p.BetThisRound > t.CurrentBet {
			newRaise := p.BetThisRound - t.CurrentBet
			if newRaise >= t.MinRaise {
				t.MinRaise = newRaise
			}
			t.CurrentBet = p.BetThisRound
			for _, op := range t.Players {
				if op != nil && op != p && op.CanAct() {
					op.HasActed = false
				}
			}
		}
		p.Action = ActionAllIn
		p.HasActed = true
		t.LastAction = &ActionMsg{SeatIndex: seat, Action: ActionAllIn, Amount: actual}

	default:
		return false
	}

	// Broadcast the action result (so clients can animate the bet/fold).
	if t.OnStateChange != nil {
		t.OnStateChange()
	}

	// Check if the betting round is complete.
	if t.isBettingRoundComplete() {
		t.advanceStage()
	} else {
		t.CurrentIndex = t.nextActingSeat(t.CurrentIndex)
		// Re-broadcast with the advanced turn pointer BEFORE notifying, so the
		// next player's client sees CurrentIndex pointing at them (this is what
		// enables the human's action buttons when their turn follows a bot).
		if t.OnStateChange != nil {
			t.OnStateChange()
		}
		t.notifyTurn()
	}
	return true
}

// isBettingRoundComplete checks if the current betting round is done.
func (t *Table) isBettingRoundComplete() bool {
	acting := t.PlayersWhoCanAct()
	if len(acting) <= 1 {
		// If only one player can act and everyone else is all-in/folded, round is done.
		// But the last actor may still need to call.
		if len(acting) == 1 {
			p := acting[0]
			if p.BetThisRound < t.CurrentBet && !p.HasActed {
				return false
			}
		}
		return true
	}
	for _, p := range acting {
		if !p.HasActed {
			return false
		}
		if p.BetThisRound < t.CurrentBet {
			return false
		}
	}
	return true
}

// advanceStage moves to the next betting round or showdown.
func (t *Table) advanceStage() {
	// Collect bets into pot.
	t.collectBets()

	// Reset per-round state.
	for _, p := range t.Players {
		if p != nil {
			p.ResetForRound()
		}
	}
	t.CurrentBet = 0
	t.MinRaise = t.BigBlind

	// Check if only one player remains (hand ends early).
	inHand := t.PlayersInHand()
	if len(inHand) <= 1 {
		t.goToShowdown()
		return
	}

	switch t.Stage {
	case StagePreflop:
		t.Stage = StageFlop
		t.dealCommunity(3)
	case StageFlop:
		t.Stage = StageTurn
		t.dealCommunity(1)
	case StageTurn:
		t.Stage = StageRiver
		t.dealCommunity(1)
	case StageRiver:
		t.goToShowdown()
		return
	}

	// First to act post-flop is the first active player after the dealer.
	t.CurrentIndex = t.nextActingSeat(t.DealerIndex)
	if t.CurrentIndex == -1 {
		// Everyone is all-in; run out the board.
		t.runOutBoard()
		return
	}

	if t.OnStateChange != nil {
		t.OnStateChange()
	}
	t.notifyTurn()
}

// dealCommunity deals n community cards (honoring any forced board cards).
func (t *Table) dealCommunity(n int) {
	for i := 0; i < n; i++ {
		c, ok := t.forcedBoard(len(t.CommunityCards))
		if !ok {
			c, ok = t.Deck.Draw()
			if !ok {
				break
			}
		}
		t.CommunityCards = append(t.CommunityCards, c)
	}
}

// forcedHole returns the cheat card for a seat's hole-card slot, if set.
func (t *Table) forcedHole(seat, idx int) (Card, bool) {
	cs, ok := t.CheatHole[seat]
	if !ok || idx >= len(cs) || cs[idx].Rank == 0 {
		return Card{}, false
	}
	return cs[idx], true
}

// forcedBoard returns the cheat card for a community-card position, if set.
func (t *Table) forcedBoard(pos int) (Card, bool) {
	if pos >= len(t.CheatBoard) || t.CheatBoard[pos].Rank == 0 {
		return Card{}, false
	}
	return t.CheatBoard[pos], true
}

// runOutBoard deals remaining community cards when all players are all-in.
func (t *Table) runOutBoard() {
	for len(t.CommunityCards) < 5 {
		c, ok := t.forcedBoard(len(t.CommunityCards))
		if !ok {
			c, ok = t.Deck.Draw()
			if !ok {
				break
			}
		}
		t.CommunityCards = append(t.CommunityCards, c)
	}
	if t.OnStateChange != nil {
		t.OnStateChange()
	}
	t.goToShowdown()
}

// collectBets moves all BetThisRound into the current pot.
func (t *Table) collectBets() {
	total := 0
	for _, p := range t.Players {
		if p != nil && p.BetThisRound > 0 {
			total += p.BetThisRound
		}
	}
	if len(t.Pots) == 0 {
		t.Pots = append(t.Pots, Pot{Amount: 0})
	}
	t.Pots[0].Amount += total
}

// goToShowdown evaluates hands and distributes pots.
func (t *Table) goToShowdown() {
	t.Stage = StageShowdown

	// Build side pots based on TotalBet.
	t.buildSidePots()

	inHand := t.PlayersInHand()
	if len(inHand) == 1 {
		// Everyone folded; give pot to last player.
		winner := inHand[0]
		for i := range t.Pots {
			winner.WinAmount += t.Pots[i].Amount
			t.Pots[i].Winners = []int{winner.SeatIndex}
		}
		winner.Chips += winner.WinAmount
		t.Winners = []int{winner.SeatIndex}
		t.Message = winner.Name + " wins (everyone folded)"
	} else {
		// Evaluate each player's best hand.
		for _, p := range inHand {
			cards := append([]Card{}, p.HoleCards...)
			cards = append(cards, t.CommunityCards...)
			r := EvaluateBest(cards)
			p.HandResult = &r
		}
		// Award each pot to the best hand among eligible.
		t.Winners = []int{}
		for i := range t.Pots {
			pot := &t.Pots[i]
			var best *Player
			var bestScore int64 = -1
			for _, seat := range pot.Eligible {
				p := t.Players[seat]
				if p == nil || p.HandResult == nil {
					continue
				}
				if p.HandResult.Score > bestScore {
					bestScore = p.HandResult.Score
					best = p
					pot.Winners = []int{seat}
				} else if p.HandResult.Score == bestScore {
					pot.Winners = append(pot.Winners, seat)
				}
			}
			if best != nil {
				share := pot.Amount / len(pot.Winners)
				remainder := pot.Amount - share*len(pot.Winners)
				for idx, seat := range pot.Winners {
					w := t.Players[seat]
					amt := share
					if idx == 0 {
						amt += remainder
					}
					w.WinAmount += amt
					w.Chips += amt
				}
				// A player who takes several pot layers (main pot and side pots)
				// is still one winner of the hand.
				for _, seat := range pot.Winners {
					if !slices.Contains(t.Winners, seat) {
						t.Winners = append(t.Winners, seat)
					}
				}
			}
		}
		// Build message.
		if len(t.Winners) > 0 {
			w := t.Players[t.Winners[0]]
			if w != nil && w.HandResult != nil {
				t.Message = w.Name + " wins with " + w.HandResult.Rank.String()
			}
		}
	}

	t.Stage = StageHandOver

	// End of game: if at most one seated player still has chips, crown them.
	seated, funded, last := 0, 0, -1
	for _, p := range t.Players {
		if p == nil {
			continue
		}
		seated++
		if p.Chips > 0 {
			funded++
			last = p.SeatIndex
		}
	}
	if seated >= 2 && funded <= 1 {
		t.GameOver = true
		t.Champion = last
		if last >= 0 && t.Players[last] != nil {
			t.Message = t.Players[last].Name + " wins it all!"
		}
	}

	if t.OnStateChange != nil {
		t.OnStateChange()
	}
}

// buildSidePots constructs main and side pots from TotalBet values.
func (t *Table) buildSidePots() {
	// Collect all-in levels.
	type contrib struct {
		seat int
		bet  int
	}
	var contribs []contrib
	for _, p := range t.Players {
		if p != nil && p.TotalBet > 0 {
			contribs = append(contribs, contrib{p.SeatIndex, p.TotalBet})
		}
	}
	sort.Slice(contribs, func(i, j int) bool {
		return contribs[i].bet < contribs[j].bet
	})

	t.Pots = []Pot{}
	prevLevel := 0
	for i := 0; i < len(contribs); i++ {
		level := contribs[i].bet
		if level <= prevLevel {
			continue
		}
		amount := 0
		eligible := []int{}
		for _, c := range contribs {
			if c.bet >= level {
				amount += level - prevLevel
			} else if c.bet > prevLevel {
				amount += c.bet - prevLevel
			}
			if c.bet >= level {
				p := t.Players[c.seat]
				if p != nil && p.IsInHand() {
					eligible = append(eligible, c.seat)
				}
			}
		}
		if amount > 0 {
			t.Pots = append(t.Pots, Pot{Amount: amount, Eligible: eligible})
		}
		prevLevel = level
	}

	// If no pots were built (edge case), create a main pot from total bets.
	if len(t.Pots) == 0 {
		total := 0
		eligible := []int{}
		for _, p := range t.Players {
			if p != nil && p.TotalBet > 0 {
				total += p.TotalBet
				if p.IsInHand() {
					eligible = append(eligible, p.SeatIndex)
				}
			}
		}
		if total > 0 {
			t.Pots = append(t.Pots, Pot{Amount: total, Eligible: eligible})
		}
	}
}

// notifyTurn triggers the callback for the current player's turn.
func (t *Table) notifyTurn() {
	if t.CurrentIndex < 0 || t.CurrentIndex >= 9 {
		return
	}
	p := t.Players[t.CurrentIndex]
	if p == nil {
		return
	}
	if p.IsBot && t.OnBotAction != nil {
		t.OnBotAction(t.CurrentIndex)
	} else if p.IsHuman && t.OnPlayerAction != nil {
		t.OnPlayerAction(t.CurrentIndex)
	}
}

// Snapshot returns a serializable state for clients.
func (t *Table) Snapshot(humanSeat int) *TableState {
	state := &TableState{
		Stage:           t.Stage,
		CommunityCards:  t.CommunityCards,
		Pots:            t.Pots,
		CurrentPot:      t.CurrentPot,
		CurrentBet:      t.CurrentBet,
		MinRaise:        t.MinRaise,
		DealerIndex:     t.DealerIndex,
		CurrentIndex:    t.CurrentIndex,
		SmallBlindIndex: t.SmallBlindIndex,
		BigBlindIndex:   t.BigBlindIndex,
		SmallBlind:      t.SmallBlind,
		BigBlind:        t.BigBlind,
		HandNumber:      t.HandNumber,
		LastAction:      t.LastAction,
		Winners:         t.Winners,
		Message:         t.Message,
		GameOver:        t.GameOver,
		Champion:        t.Champion,
	}
	// Copy players, hiding hole cards unless showdown or it's the human's own cards.
	players := make([]*Player, 0, 9)
	for _, p := range t.Players {
		if p == nil {
			players = append(players, nil)
			continue
		}
		cp := *p
		if t.Stage != StageShowdown && t.Stage != StageHandOver {
			if p.SeatIndex != humanSeat {
				cp.HoleCards = []Card{}
			}
		}
		players = append(players, &cp)
	}
	state.Players = players

	// Hand hint: the requesting player's current best 5-card hand (post-flop).
	if humanSeat >= 0 && humanSeat < 9 {
		me := t.Players[humanSeat]
		if me != nil && len(me.HoleCards) == 2 && len(t.CommunityCards) >= 3 {
			all := append(append([]Card{}, me.HoleCards...), t.CommunityCards...)
			state.HandHint = EvaluateBest(all).Rank.String()
		}
	}
	return state
}
