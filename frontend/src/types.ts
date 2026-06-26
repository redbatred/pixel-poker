// Shared types mirroring the backend game state.

export type Suit = 0 | 1 | 2 | 3; // Spades, Hearts, Diamonds, Clubs
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  rank: Rank;
  suit: Suit;
}

export type PlayerStatus = 'waiting' | 'active' | 'folded' | 'allin' | 'sittingout';
export type PlayerActionType = 'none' | 'fold' | 'check' | 'call' | 'raise' | 'bet' | 'allin' | 'blind';

export interface Player {
  id: string;
  name: string;
  avatar: number;
  isBot: boolean;
  isHuman: boolean;
  seatIndex: number;
  chips: number;
  holeCards: Card[];
  status: PlayerStatus;
  action: PlayerActionType;
  betThisRound: number;
  totalBet: number;
  hasActed: boolean;
  handResult?: HandResult;
  winAmount: number;
}

export interface HandResult {
  rank: string; // e.g. "One Pair", "Flush" (serialized by backend MarshalJSON)
  tiebreaks: number[];
  cards: Card[];
  score: number;
}

export type Stage = 'idle' | 'preflop' | 'flop' | 'turn' | 'river' | 'showdown' | 'handover';

export interface Pot {
  amount: number;
  eligible: number[];
  winners: number[];
}

export interface ActionMsg {
  seatIndex: number;
  action: PlayerActionType;
  amount: number;
}

export interface TableState {
  stage: Stage;
  players: (Player | null)[];
  communityCards: Card[];
  pots: Pot[];
  currentPot: number;
  currentBet: number;
  minRaise: number;
  dealerIndex: number;
  currentIndex: number;
  smallBlindIndex: number;
  bigBlindIndex: number;
  smallBlind: number;
  bigBlind: number;
  handNumber: number;
  lastAction?: ActionMsg;
  winners: number[];
  message: string;
  handHint?: string;
  gameOver?: boolean;
  champion: number;
}

export interface ServerMessage {
  type: 'welcome' | 'state' | 'yourTurn' | 'lobbyMsg' | 'emote';
  state?: TableState;
  seat?: number;
  message?: string;
  yourTurn?: boolean;
  toCall?: number;
  minRaise?: number;
  maxBet?: number;
  mode?: string;
  started?: boolean;
  emoji?: string;
}

// Forced-card "cheat" payload (local mode only). rank 0 / suit 0 means "leave
// this slot random".
export interface CheatCard { rank: number; suit: number; }
export interface CheatPayload {
  hole: { seat: number; cards: CheatCard[] }[];
  board: CheatCard[];
}

export interface ClientMessage {
  type: 'start' | 'action' | 'nextHand' | 'exit' | 'takeSeat' | 'leaveSeat' | 'emote' | 'rematch' | 'rebuy' | 'reconnect' | 'setCheat' | 'clearCheat';
  action?: string;
  amount?: number;
  numBots?: number;
  seat?: number;
  name?: string;
  id?: string;
  avatar?: number;
  mode?: string;
  emoji?: string;
  cheat?: CheatPayload;
}

export const HAND_RANK_NAMES = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
  'Royal Flush',
];

export const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'];
export const SUIT_COLORS = [0x1a1a2e, 0xe63946, 0xe63946, 0x1a1a2e];
export const RANK_LABELS: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};