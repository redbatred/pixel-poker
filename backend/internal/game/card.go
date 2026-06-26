package game

import "fmt"

// Suit represents a card suit.
// Ordering matches the frontend (Spades=0, Hearts=1, Diamonds=2, Clubs=3)
// so card textures render with the correct suit symbol/color.
type Suit int

const (
	Spades Suit = iota
	Hearts
	Diamonds
	Clubs
)

func (s Suit) String() string {
	switch s {
	case Clubs:
		return "clubs"
	case Diamonds:
		return "diamonds"
	case Hearts:
		return "hearts"
	case Spades:
		return "spades"
	default:
		return "unknown"
	}
}

// SuitSymbol returns a single-character symbol for the suit.
func (s Suit) Symbol() string {
	switch s {
	case Clubs:
		return "c"
	case Diamonds:
		return "d"
	case Hearts:
		return "h"
	case Spades:
		return "s"
	default:
		return "?"
	}
}

// Rank represents a card rank (2..14, where 11=J, 12=Q, 13=K, 14=A).
type Rank int

const (
	Two   Rank = 2
	Three Rank = 3
	Four  Rank = 4
	Five  Rank = 5
	Six   Rank = 6
	Seven Rank = 7
	Eight Rank = 8
	Nine  Rank = 9
	Ten   Rank = 10
	Jack  Rank = 11
	Queen Rank = 12
	King  Rank = 13
	Ace   Rank = 14
)

func (r Rank) String() string {
	switch r {
	case 11:
		return "J"
	case 12:
		return "Q"
	case 13:
		return "K"
	case 14:
		return "A"
	default:
		return fmt.Sprintf("%d", int(r))
	}
}

// Card represents a single playing card.
type Card struct {
	Rank Rank `json:"rank"`
	Suit Suit `json:"suit"`
}

// NewCard creates a card from rank and suit.
func NewCard(r Rank, s Suit) Card {
	return Card{Rank: r, Suit: s}
}

// Code returns a short code like "As", "Td", "2c".
func (c Card) Code() string {
	return fmt.Sprintf("%s%s", c.Rank.String(), c.Suit.Symbol())
}

func (c Card) String() string {
	return fmt.Sprintf("%s%s", c.Rank.String(), c.Suit.Symbol())
}

// IsRed reports whether the card is a red suit.
func (c Card) IsRed() bool {
	return c.Suit == Diamonds || c.Suit == Hearts
}
