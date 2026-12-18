package game

import (
	"math/rand"
	"time"
)

// BotNames are the names given to bot opponents.
var BotNames = []string{
	"Rex", "Luna", "Vex", "Nyx", "Zed", "Kai", "Mira", "Jax", "Dax",
}

// NewBot creates a bot opponent with a randomized personality.
func NewBot(name string, seat, chips int, rng *rand.Rand) *Player {
	p := NewPlayer("bot-"+name, name, seat, chips, false, rng.Intn(8))
	p.Aggression = 0.2 + rng.Float64()*0.6 // 0.2..0.8
	p.Tightness = 0.2 + rng.Float64()*0.6  // 0.2..0.8
	return p
}

// DecideAction determines what a bot should do given the table state.
// Returns (action, amount).
func DecideAction(t *Table, seat int, rng *rand.Rand) (PlayerAction, int) {
	p := t.Players[seat]
	if p == nil || !p.CanAct() {
		return ActionFold, 0
	}

	toCall := t.CurrentBet - p.BetThisRound
	potOdds := 0.0
	if toCall > 0 {
		pot := 0
		for _, pp := range t.Pots {
			pot += pp.Amount
		}
		pot += t.CurrentBet
		potOdds = float64(toCall) / float64(pot+toCall)
	}

	// Estimate hand strength.
	strength := estimateStrength(p, t.CommunityCards)

	// Adjust by personality.
	aggr := p.Aggression
	tight := p.Tightness

	// Effective strength threshold for continuing.
	threshold := 0.3 + tight*0.25 // tighter bots need stronger hands

	// Preflop vs postflop.
	if len(t.CommunityCards) == 0 {
		// Preflop: use simple hole card ranking.
		strength = preflopStrength(p.HoleCards)
	}

	// Decision logic.
	if toCall == 0 {
		// Can check or bet.
		if strength > 0.6+aggr*0.1 && rng.Float64() < aggr {
			// Bet.
			size := t.BigBlind * (2 + int(aggr*4))
			if size > p.Chips {
				size = p.Chips
			}
			amount := t.CurrentBet + size
			if amount <= t.CurrentBet {
				return ActionCheck, 0
			}
			return ActionBet, amount
		}
		return ActionCheck, 0
	}

	// Facing a bet.
	if strength < threshold {
		// Weak hand: fold (occasionally bluff-raise with high aggression).
		if aggr > 0.6 && rng.Float64() < aggr*0.1 {
			amount := t.CurrentBet + t.MinRaise*2
			if amount > p.BetThisRound+p.Chips {
				amount = p.BetThisRound + p.Chips
			}
			return ActionRaise, amount
		}
		return ActionFold, 0
	}

	// Decent hand: call or raise.
	if strength > 0.75 && rng.Float64() < aggr*0.7 {
		// Raise.
		multiplier := 2 + int(aggr*3)
		amount := t.CurrentBet + t.MinRaise*multiplier
		if amount > p.BetThisRound+p.Chips {
			amount = p.BetThisRound + p.Chips
		}
		if amount <= t.CurrentBet {
			return ActionCall, toCall
		}
		return ActionRaise, amount
	}

	// Call if pot odds are acceptable or hand is decent.
	if strength > potOdds || rng.Float64() < (1-tight)*0.3 {
		if toCall >= p.Chips {
			return ActionAllIn, p.Chips
		}
		return ActionCall, toCall
	}

	return ActionFold, 0
}

// preflopStrength returns a rough 0..1 strength for two hole cards.
func preflopStrength(cards []Card) float64 {
	if len(cards) < 2 {
		return 0
	}
	r1 := float64(cards[0].Rank)
	r2 := float64(cards[1].Rank)
	high := r1
	low := r2
	if r2 > r1 {
		high = r2
		low = r1
	}
	suited := cards[0].Suit == cards[1].Suit
	pair := r1 == r2

	// Base from high card (2..14 -> 0..1).
	score := (high - 2) / 12 * 0.4
	score += (low - 2) / 12 * 0.2

	if pair {
		score += 0.3 + (high-2)/12*0.2
	}
	if suited {
		score += 0.08
	}
	gap := high - low
	if !pair && gap == 1 {
		score += 0.05 // connectors
	}
	if !pair && gap <= 4 {
		score += 0.02
	}
	if score > 1 {
		score = 1
	}
	return score
}

// estimateStrength returns a rough 0..1 hand strength using current cards.
func estimateStrength(p *Player, community []Card) float64 {
	if len(community) == 0 {
		return preflopStrength(p.HoleCards)
	}
	all := append([]Card{}, p.HoleCards...)
	all = append(all, community...)
	if len(all) < 5 {
		// Not enough to evaluate; use preflop.
		return preflopStrength(p.HoleCards)
	}
	r := EvaluateBest(all)
	// Map hand rank to a base strength.
	base := float64(r.Rank) / 9.0 // 0..1
	// Add tiebreak influence (high card).
	if len(r.Tiebreaks) > 0 {
		base += (float64(r.Tiebreaks[0]) - 2) / 12 * 0.05
	}
	if base > 1 {
		base = 1
	}
	return base
}

// BotThinkDelay returns a random delay for bot "thinking".
func BotThinkDelay(rng *rand.Rand) time.Duration {
	return time.Duration(800+rng.Intn(2200)) * time.Millisecond
}
