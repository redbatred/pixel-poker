package game

import "sort"

// HandRank is the category of a poker hand.
type HandRank int

const (
	HighCard HandRank = iota
	OnePair
	TwoPair
	ThreeOfAKind
	Straight
	Flush
	FullHouse
	FourOfAKind
	StraightFlush
	RoyalFlush
)

func (h HandRank) String() string {
	switch h {
	case HighCard:
		return "High Card"
	case OnePair:
		return "One Pair"
	case TwoPair:
		return "Two Pair"
	case ThreeOfAKind:
		return "Three of a Kind"
	case Straight:
		return "Straight"
	case Flush:
		return "Flush"
	case FullHouse:
		return "Full House"
	case FourOfAKind:
		return "Four of a Kind"
	case StraightFlush:
		return "Straight Flush"
	case RoyalFlush:
		return "Royal Flush"
	default:
		return "Unknown"
	}
}

// HandResult is the evaluated best hand from a set of cards.
type HandResult struct {
	Rank      HandRank `json:"rank"`      // category
	Tiebreaks []int    `json:"tiebreaks"` // descending tiebreakers for comparison
	Cards     []Card   `json:"cards"`     // the best 5 cards
	Score     int64    `json:"score"`     // single comparable score (higher = better)
}

// MarshalJSON serializes the hand rank as its human-readable name so the
// TypeScript client can display the winning hand category.
func (h HandRank) MarshalJSON() ([]byte, error) {
	return []byte(`"` + h.String() + `"`), nil
}

// EvaluateBest takes 5-7 cards and returns the best 5-card hand result.
func EvaluateBest(cards []Card) HandResult {
	if len(cards) < 5 {
		return HandResult{}
	}
	best := HandResult{Score: -1}
	combos := combinations5(cards)
	for _, combo := range combos {
		r := evaluate5(combo)
		if r.Score > best.Score {
			best = r
		}
	}
	return best
}

// evaluate5 evaluates exactly 5 cards.
func evaluate5(cards []Card) HandResult {
	ranks := make([]int, 5)
	suits := make([]Suit, 5)
	for i, c := range cards {
		ranks[i] = int(c.Rank)
		suits[i] = c.Suit
	}
	sort.Sort(sort.Reverse(sort.IntSlice(ranks)))

	isFlush := suits[0] == suits[1] && suits[1] == suits[2] && suits[2] == suits[3] && suits[3] == suits[4]

	// Count rank occurrences.
	counts := map[int]int{}
	for _, r := range ranks {
		counts[r]++
	}

	// Build (count, rank) pairs sorted by count desc then rank desc.
	type cr struct {
		count int
		rank  int
	}
	var crs []cr
	for r, c := range counts {
		crs = append(crs, cr{c, r})
	}
	sort.Slice(crs, func(i, j int) bool {
		if crs[i].count != crs[j].count {
			return crs[i].count > crs[j].count
		}
		return crs[i].rank > crs[j].rank
	})

	// Detect straight (including wheel A-2-3-4-5).
	isStraight := false
	straightHigh := 0
	if len(counts) == 5 {
		// Normal straight: consecutive descending.
		if ranks[0]-ranks[4] == 4 {
			isStraight = true
			straightHigh = ranks[0]
		}
		// Wheel: A,5,4,3,2
		if ranks[0] == 14 && ranks[1] == 5 && ranks[2] == 4 && ranks[3] == 3 && ranks[4] == 2 {
			isStraight = true
			straightHigh = 5
		}
	}

	var hr HandRank
	var tiebreaks []int

	switch {
	case isStraight && isFlush && straightHigh == 14:
		hr = RoyalFlush
		tiebreaks = []int{14}
	case isStraight && isFlush:
		hr = StraightFlush
		tiebreaks = []int{straightHigh}
	case crs[0].count == 4:
		hr = FourOfAKind
		tiebreaks = []int{crs[0].rank, crs[1].rank}
	case crs[0].count == 3 && crs[1].count == 2:
		hr = FullHouse
		tiebreaks = []int{crs[0].rank, crs[1].rank}
	case isFlush:
		hr = Flush
		tiebreaks = ranks
	case isStraight:
		hr = Straight
		tiebreaks = []int{straightHigh}
	case crs[0].count == 3:
		hr = ThreeOfAKind
		tiebreaks = []int{crs[0].rank, crs[1].rank, crs[2].rank}
	case crs[0].count == 2 && crs[1].count == 2:
		hr = TwoPair
		tiebreaks = []int{crs[0].rank, crs[1].rank, crs[2].rank}
	case crs[0].count == 2:
		hr = OnePair
		tiebreaks = []int{crs[0].rank, crs[1].rank, crs[2].rank, crs[3].rank}
	default:
		hr = HighCard
		tiebreaks = ranks
	}

	score := computeScore(hr, tiebreaks)
	return HandResult{
		Rank:      hr,
		Tiebreaks: tiebreaks,
		Cards:     cards,
		Score:     score,
	}
}

// computeScore packs the hand rank and tiebreakers into a single int64.
// Layout: [rank 4 bits][tiebreak1 4 bits][tiebreak2 4 bits]... padded.
func computeScore(rank HandRank, tiebreaks []int) int64 {
	var score int64
	score = int64(rank) << 40
	for i, tb := range tiebreaks {
		if i >= 9 {
			break
		}
		shift := uint(36 - i*4)
		score |= int64(tb) << shift
	}
	return score
}

// combinations5 returns all 5-card combinations from the input slice.
func combinations5(cards []Card) [][]Card {
	n := len(cards)
	var result [][]Card
	indices := []int{0, 1, 2, 3, 4}
	if n < 5 {
		return result
	}
	for {
		combo := make([]Card, 5)
		for i, idx := range indices {
			combo[i] = cards[idx]
		}
		result = append(result, combo)
		// Advance the last index.
		i := 4
		for i >= 0 && indices[i] == n-5+i {
			i--
		}
		if i < 0 {
			break
		}
		indices[i]++
		for j := i + 1; j < 5; j++ {
			indices[j] = indices[j-1] + 1
		}
	}
	return result
}

// CompareHands returns positive if a > b, negative if a < b, 0 if equal.
func CompareHands(a, b HandResult) int64 {
	return a.Score - b.Score
}
