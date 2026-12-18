package game

import (
	"math/rand"
	"testing"
)

func TestStartHand(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	tbl := NewTable(rng)
	tbl.SeatPlayer(NewPlayer("p1", "Alice", 0, 1000, true, 0))
	tbl.SeatPlayer(NewPlayer("p2", "Bob", 1, 1000, true, 1))

	// Disable callbacks to avoid panics during test.
	tbl.OnStateChange = nil
	tbl.OnPlayerAction = nil
	tbl.OnBotAction = nil

	ok := tbl.StartHand()
	if !ok {
		t.Fatal("StartHand failed with 2 players")
	}
	if tbl.Stage != StagePreflop {
		t.Errorf("expected StagePreflop, got %v", tbl.Stage)
	}
	// Blinds posted: SB=10, BB=20.
	if tbl.CurrentBet != 20 {
		t.Errorf("expected current bet 20, got %d", tbl.CurrentBet)
	}
}

func TestFoldingToEnd(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	tbl := NewTable(rng)
	tbl.SeatPlayer(NewPlayer("p1", "Alice", 0, 1000, true, 0))
	tbl.SeatPlayer(NewPlayer("p2", "Bob", 1, 1000, true, 1))

	tbl.OnStateChange = func() {}
	tbl.OnPlayerAction = func(seat int) {}
	tbl.OnBotAction = func(seat int) {}

	tbl.StartHand()

	// Current player folds, leaving one winner.
	ok := tbl.PlayerAction(tbl.CurrentIndex, ActionFold, 0)
	if !ok {
		t.Fatal("fold action failed")
	}
	if tbl.Stage != StageHandOver {
		t.Errorf("expected StageHandOver, got %v", tbl.Stage)
	}
	if len(tbl.Winners) != 1 {
		t.Errorf("expected 1 winner, got %d", len(tbl.Winners))
	}
}

func TestSimpleCallToShowdown(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	tbl := NewTable(rng)
	tbl.SeatPlayer(NewPlayer("p1", "Alice", 0, 1000, true, 0))
	tbl.SeatPlayer(NewPlayer("p2", "Bob", 1, 1000, true, 1))

	tbl.OnStateChange = func() {}
	tbl.OnPlayerAction = func(seat int) {}
	tbl.OnBotAction = func(seat int) {}

	// Fix the cards so the hand can't end in a tie: Alice's aces beat Bob's kings.
	tbl.CheatHole = map[int][]Card{
		0: {NewCard(Ace, Spades), NewCard(Ace, Hearts)},
		1: {NewCard(King, Spades), NewCard(King, Hearts)},
	}
	tbl.CheatBoard = dryBoard()

	tbl.StartHand()

	// Heads-up: SB (dealer) acts first preflop. SB calls 10 more, BB checks.
	// Continue through all rounds by having everyone check/call.
	for i := 0; i < 100 && tbl.Stage != StageHandOver; i++ {
		if tbl.CurrentIndex < 0 {
			break
		}
		p := tbl.Players[tbl.CurrentIndex]
		if p == nil || !p.CanAct() {
			break
		}
		toCall := tbl.CurrentBet - p.BetThisRound
		if toCall > 0 {
			tbl.PlayerAction(tbl.CurrentIndex, ActionCall, toCall)
		} else {
			tbl.PlayerAction(tbl.CurrentIndex, ActionCheck, 0)
		}
	}

	if tbl.Stage != StageHandOver {
		t.Errorf("expected StageHandOver, got %v", tbl.Stage)
	}
	if len(tbl.CommunityCards) != 5 {
		t.Errorf("expected 5 community cards at showdown, got %d", len(tbl.CommunityCards))
	}
	if len(tbl.Winners) != 1 || tbl.Winners[0] != 0 {
		t.Errorf("expected Alice (seat 0) as the only winner, got %v", tbl.Winners)
	}
}

func TestSidePotAllIn(t *testing.T) {
	rng := rand.New(rand.NewSource(1))
	tbl := NewTable(rng)
	tbl.SeatPlayer(NewPlayer("p1", "Alice", 0, 100, true, 0))  // short stack
	tbl.SeatPlayer(NewPlayer("p2", "Bob", 1, 1000, true, 1))   // big stack
	tbl.SeatPlayer(NewPlayer("p3", "Carol", 2, 1000, true, 2)) // big stack

	tbl.OnStateChange = func() {}
	tbl.OnPlayerAction = func(seat int) {}
	tbl.OnBotAction = func(seat int) {}

	tbl.StartHand()

	// Force Alice all-in, Bob and Carol call.
	// We'll directly manipulate via PlayerAction.
	for i := 0; i < 100 && tbl.Stage != StageHandOver; i++ {
		if tbl.CurrentIndex < 0 {
			break
		}
		p := tbl.Players[tbl.CurrentIndex]
		if p == nil || !p.CanAct() {
			break
		}
		if p.ID == "p1" {
			// Alice goes all-in.
			tbl.PlayerAction(tbl.CurrentIndex, ActionAllIn, p.Chips)
		} else {
			toCall := tbl.CurrentBet - p.BetThisRound
			if toCall > 0 {
				tbl.PlayerAction(tbl.CurrentIndex, ActionCall, toCall)
			} else {
				tbl.PlayerAction(tbl.CurrentIndex, ActionCheck, 0)
			}
		}
	}

	// Should have reached showdown or hand over with side pots.
	if tbl.Stage != StageHandOver {
		t.Errorf("expected StageHandOver, got %v", tbl.Stage)
	}
	// Alice's max win from main pot is limited by her stack.
	alice := tbl.Players[0]
	if alice.WinAmount > 300 {
		t.Errorf("Alice should win at most 300 (100 from each), got %d", alice.WinAmount)
	}
}

// dryBoard is a board that makes no straight or flush with the hole cards used
// in these tests, so the best pair wins.
func dryBoard() []Card {
	return []Card{NewCard(Two, Clubs), NewCard(Seven, Diamonds), NewCard(Nine, Clubs), NewCard(Jack, Diamonds), NewCard(Four, Spades)}
}

// play makes the player at seat act, failing the test if it isn't their turn
// or the action is refused.
func play(t *testing.T, tbl *Table, seat int, action PlayerAction, amount int) {
	t.Helper()
	if tbl.CurrentIndex != seat {
		t.Fatalf("expected seat %d to act, but it is seat %d's turn (stage %v)", seat, tbl.CurrentIndex, tbl.Stage)
	}
	if !tbl.PlayerAction(seat, action, amount) {
		t.Fatalf("seat %d: %v %d was refused", seat, action, amount)
	}
}

// A player who wins the main pot and a side pot is one winner, not two. Before
// this was fixed the seat was listed once per pot, which the client showed as a
// split pot.
func TestOnePlayerWinsSeveralPotLayers(t *testing.T) {
	tbl := NewTable(rand.New(rand.NewSource(1)))
	tbl.SeatPlayer(NewPlayer("p1", "Alice", 0, 100, true, 0)) // short stack
	tbl.SeatPlayer(NewPlayer("p2", "Bob", 1, 1000, true, 1))
	tbl.SeatPlayer(NewPlayer("p3", "Carol", 2, 1000, true, 2))
	tbl.OnStateChange = func() {}
	tbl.OnPlayerAction = func(seat int) {}
	tbl.OnBotAction = func(seat int) {}

	// Bob's aces beat Alice's kings and Carol's queens.
	tbl.CheatHole = map[int][]Card{
		0: {NewCard(King, Spades), NewCard(King, Hearts)},
		1: {NewCard(Ace, Spades), NewCard(Ace, Hearts)},
		2: {NewCard(Queen, Spades), NewCard(Queen, Hearts)},
	}
	tbl.CheatBoard = dryBoard()
	tbl.StartHand() // Alice deals, Bob posts 10, Carol posts 20.

	// Preflop: Alice is all in for 100, and both others call.
	play(t, tbl, 0, ActionAllIn, 0)
	play(t, tbl, 1, ActionCall, 0)
	play(t, tbl, 2, ActionCall, 0)
	// Flop: Bob bets 200 and Carol calls, which builds a side pot Alice can't win.
	play(t, tbl, 1, ActionBet, 200)
	play(t, tbl, 2, ActionCall, 0)
	// Turn and river: both check.
	for i := 0; i < 2; i++ {
		play(t, tbl, 1, ActionCheck, 0)
		play(t, tbl, 2, ActionCheck, 0)
	}

	if tbl.Stage != StageHandOver {
		t.Fatalf("expected StageHandOver, got %v", tbl.Stage)
	}
	if len(tbl.Pots) != 2 {
		t.Fatalf("expected a main pot and a side pot, got %d pots", len(tbl.Pots))
	}
	if tbl.Pots[0].Amount != 300 || tbl.Pots[1].Amount != 400 {
		t.Errorf("expected pots of 300 and 400, got %d and %d", tbl.Pots[0].Amount, tbl.Pots[1].Amount)
	}
	if len(tbl.Winners) != 1 || tbl.Winners[0] != 1 {
		t.Errorf("expected Bob (seat 1) as the only winner, got %v", tbl.Winners)
	}
	if bob := tbl.Players[1]; bob.WinAmount != 700 || bob.Chips != 1400 {
		t.Errorf("expected Bob to win 700 and hold 1400, got %d and %d", bob.WinAmount, bob.Chips)
	}
}

// When both players' best hand is the same five cards, the pot is split and
// both are listed as winners.
func TestTieSplitsThePot(t *testing.T) {
	tbl := NewTable(rand.New(rand.NewSource(1)))
	tbl.SeatPlayer(NewPlayer("p1", "Alice", 0, 1000, true, 0))
	tbl.SeatPlayer(NewPlayer("p2", "Bob", 1, 1000, true, 1))
	tbl.OnStateChange = func() {}
	tbl.OnPlayerAction = func(seat int) {}
	tbl.OnBotAction = func(seat int) {}

	// A royal flush on the board: both players play the board.
	tbl.CheatHole = map[int][]Card{
		0: {NewCard(Two, Hearts), NewCard(Three, Hearts)},
		1: {NewCard(Four, Diamonds), NewCard(Five, Diamonds)},
	}
	tbl.CheatBoard = []Card{NewCard(Ace, Spades), NewCard(King, Spades), NewCard(Queen, Spades), NewCard(Jack, Spades), NewCard(Ten, Spades)}
	tbl.StartHand()

	for i := 0; i < 100 && tbl.Stage != StageHandOver; i++ {
		p := tbl.Players[tbl.CurrentIndex]
		if toCall := tbl.CurrentBet - p.BetThisRound; toCall > 0 {
			play(t, tbl, tbl.CurrentIndex, ActionCall, toCall)
		} else {
			play(t, tbl, tbl.CurrentIndex, ActionCheck, 0)
		}
	}

	if tbl.Stage != StageHandOver {
		t.Fatalf("expected StageHandOver, got %v", tbl.Stage)
	}
	if len(tbl.Winners) != 2 {
		t.Errorf("expected both players as winners, got %v", tbl.Winners)
	}
	for _, seat := range []int{0, 1} {
		if p := tbl.Players[seat]; p.WinAmount != 20 || p.Chips != 1000 {
			t.Errorf("seat %d: expected to win back 20 and hold 1000, got %d and %d", seat, p.WinAmount, p.Chips)
		}
	}
}
