package game

import "math/rand"

// Deck represents a standard 52-card deck.
type Deck struct {
	cards []Card
	rng   *rand.Rand
}

// NewDeck creates a fresh, ordered 52-card deck.
func NewDeck(rng *rand.Rand) *Deck {
	d := &Deck{rng: rng}
	d.Reset()
	return d
}

// Reset restores the deck to a full 52 cards in order.
func (d *Deck) Reset() {
	d.cards = make([]Card, 0, 52)
	for suit := Spades; suit <= Clubs; suit++ {
		for rank := Two; rank <= Ace; rank++ {
			d.cards = append(d.cards, Card{Rank: rank, Suit: suit})
		}
	}
}

// Shuffle performs a Fisher-Yates shuffle.
func (d *Deck) Shuffle() {
	for i := len(d.cards) - 1; i > 0; i-- {
		j := d.rng.Intn(i + 1)
		d.cards[i], d.cards[j] = d.cards[j], d.cards[i]
	}
}

// Remove deletes the given cards from the deck (used by local "cheats" so a
// forced card is never also dealt at random). Cards not present are ignored.
func (d *Deck) Remove(cards []Card) {
	for _, rc := range cards {
		if rc.Rank == 0 {
			continue
		}
		for i, c := range d.cards {
			if c == rc {
				d.cards = append(d.cards[:i], d.cards[i+1:]...)
				break
			}
		}
	}
}

// Draw removes and returns the top card. Returns ok=false if empty.
func (d *Deck) Draw() (Card, bool) {
	if len(d.cards) == 0 {
		return Card{}, false
	}
	c := d.cards[len(d.cards)-1]
	d.cards = d.cards[:len(d.cards)-1]
	return c, true
}

// DrawN removes and returns n cards from the top.
func (d *Deck) DrawN(n int) []Card {
	out := make([]Card, 0, n)
	for i := 0; i < n; i++ {
		c, ok := d.Draw()
		if !ok {
			break
		}
		out = append(out, c)
	}
	return out
}

// Len returns the number of remaining cards.
func (d *Deck) Len() int {
	return len(d.cards)
}
