package game

import "testing"

func c(rank int, suit int) Card {
	return Card{Rank: Rank(rank), Suit: Suit(suit)}
}

func TestRoyalFlush(t *testing.T) {
	cards := []Card{
		c(14, 3), c(13, 3), c(12, 3), c(11, 3), c(10, 3),
	}
	r := EvaluateBest(cards)
	if r.Rank != RoyalFlush {
		t.Errorf("expected RoyalFlush, got %v", r.Rank)
	}
}

func TestStraightFlush(t *testing.T) {
	cards := []Card{
		c(9, 1), c(8, 1), c(7, 1), c(6, 1), c(5, 1),
	}
	r := EvaluateBest(cards)
	if r.Rank != StraightFlush {
		t.Errorf("expected StraightFlush, got %v", r.Rank)
	}
}

func TestFourOfAKind(t *testing.T) {
	cards := []Card{
		c(9, 0), c(9, 1), c(9, 2), c(9, 3), c(5, 0), c(2, 1),
	}
	r := EvaluateBest(cards)
	if r.Rank != FourOfAKind {
		t.Errorf("expected FourOfAKind, got %v", r.Rank)
	}
}

func TestFullHouse(t *testing.T) {
	cards := []Card{
		c(9, 0), c(9, 1), c(9, 2), c(5, 3), c(5, 0), c(2, 1),
	}
	r := EvaluateBest(cards)
	if r.Rank != FullHouse {
		t.Errorf("expected FullHouse, got %v", r.Rank)
	}
}

func TestFlush(t *testing.T) {
	cards := []Card{
		c(14, 0), c(10, 0), c(7, 0), c(4, 0), c(2, 0), c(3, 1),
	}
	r := EvaluateBest(cards)
	if r.Rank != Flush {
		t.Errorf("expected Flush, got %v", r.Rank)
	}
}

func TestStraight(t *testing.T) {
	cards := []Card{
		c(9, 0), c(8, 1), c(7, 2), c(6, 3), c(5, 0), c(2, 1),
	}
	r := EvaluateBest(cards)
	if r.Rank != Straight {
		t.Errorf("expected Straight, got %v", r.Rank)
	}
}

func TestWheelStraight(t *testing.T) {
	cards := []Card{
		c(14, 0), c(2, 1), c(3, 2), c(4, 3), c(5, 0),
	}
	r := EvaluateBest(cards)
	if r.Rank != Straight {
		t.Errorf("expected Straight (wheel), got %v", r.Rank)
	}
	if r.Tiebreaks[0] != 5 {
		t.Errorf("expected wheel high 5, got %d", r.Tiebreaks[0])
	}
}

func TestThreeOfAKind(t *testing.T) {
	cards := []Card{
		c(9, 0), c(9, 1), c(9, 2), c(5, 3), c(2, 0), c(3, 1),
	}
	r := EvaluateBest(cards)
	if r.Rank != ThreeOfAKind {
		t.Errorf("expected ThreeOfAKind, got %v", r.Rank)
	}
}

func TestTwoPair(t *testing.T) {
	cards := []Card{
		c(9, 0), c(9, 1), c(5, 2), c(5, 3), c(2, 0), c(3, 1),
	}
	r := EvaluateBest(cards)
	if r.Rank != TwoPair {
		t.Errorf("expected TwoPair, got %v", r.Rank)
	}
}

func TestOnePair(t *testing.T) {
	cards := []Card{
		c(9, 0), c(9, 1), c(5, 2), c(4, 3), c(2, 0), c(3, 1),
	}
	r := EvaluateBest(cards)
	if r.Rank != OnePair {
		t.Errorf("expected OnePair, got %v", r.Rank)
	}
}

func TestHighCard(t *testing.T) {
	cards := []Card{
		c(14, 0), c(10, 1), c(7, 2), c(4, 3), c(2, 0),
	}
	r := EvaluateBest(cards)
	if r.Rank != HighCard {
		t.Errorf("expected HighCard, got %v", r.Rank)
	}
}

func TestCompareHands(t *testing.T) {
	flush := []Card{c(14, 0), c(10, 0), c(7, 0), c(4, 0), c(2, 0)}
	straight := []Card{c(9, 0), c(8, 1), c(7, 2), c(6, 3), c(5, 0)}
	rf := EvaluateBest(flush)
	rs := EvaluateBest(straight)
	if CompareHands(rf, rs) <= 0 {
		t.Error("flush should beat straight")
	}
}

func TestBestOf7(t *testing.T) {
	// 7 cards: should find the flush among them.
	cards := []Card{
		c(14, 0), c(10, 0), c(7, 0), c(4, 0), c(2, 0), c(3, 1), c(5, 2),
	}
	r := EvaluateBest(cards)
	if r.Rank != Flush {
		t.Errorf("expected Flush from 7 cards, got %v", r.Rank)
	}
}

func TestPairBeatsHighCard(t *testing.T) {
	pair := []Card{c(2, 0), c(2, 1), c(5, 2), c(7, 3), c(9, 0)}
	high := []Card{c(14, 0), c(10, 1), c(7, 2), c(4, 3), c(2, 0)}
	rp := EvaluateBest(pair)
	rh := EvaluateBest(high)
	if CompareHands(rp, rh) <= 0 {
		t.Error("pair of 2s should beat ace high")
	}
}
