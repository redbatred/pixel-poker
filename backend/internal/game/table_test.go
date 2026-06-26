package game

import (
	"math/rand"
	"testing"
	"time"
)

func TestStartHand(t *testing.T) {
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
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
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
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
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
	tbl := NewTable(rng)
	tbl.SeatPlayer(NewPlayer("p1", "Alice", 0, 1000, true, 0))
	tbl.SeatPlayer(NewPlayer("p2", "Bob", 1, 1000, true, 1))

	tbl.OnStateChange = func() {}
	tbl.OnPlayerAction = func(seat int) {}
	tbl.OnBotAction = func(seat int) {}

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
	if len(tbl.Winners) != 1 {
		t.Errorf("expected 1 winner, got %d", len(tbl.Winners))
	}
}

func TestSidePotAllIn(t *testing.T) {
	rng := rand.New(rand.NewSource(time.Now().UnixNano()))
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