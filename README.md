# 🃏 Pixel Poker — Texas Hold'em (Balatro-inspired)

A pixelated Texas Hold'em poker card game for up to **9 players** (1 human + up to 8 bots), with a Balatro-inspired visual style, juicy animations, and full mobile responsiveness.

- **Frontend:** PixiJS v8 + TypeScript + Vite
- **Backend:** Go (Golang) with WebSocket real-time communication
- **Style:** Pixel-art assets generated programmatically, CRT shader, particle effects
- **Deployment:** Single self-contained Go binary with embedded frontend

---

## 🎮 Features

### Gameplay
- Full Texas Hold'em rules: preflop → flop → turn → river → showdown
- Up to 9 players at the table (1 human + 8 bots)
- Bots with personality-based decision making (tight, loose, aggressive, passive)
- Side-pot calculation for all-in scenarios
- Dealer button, small blind, big blind rotation
- Fold / Check / Call / Raise / All-In actions
- Hand evaluator supporting all 10 poker hand ranks (royal flush through high card)

### Visuals & Animation (Balatro-style)
- Pixel-art card backs, faces, chips, and UI generated at runtime (no external assets)
- Card deal animations with arc trajectory
- Card flip animations (3D-style scale trick)
- Chip stack rendering with denominations
- Player seat pulse on action
- Winner confetti particle bursts
- CRT scanline shader overlay
- Smooth easing functions (outBack, outElastic, outCubic)
- Screen shake on big events

### Audio
- Procedurally generated sound effects (Web Audio API)
- Card deal/flip, chip bet, fold, check, raise, win, timer tick sounds

### Mobile & Responsive
- Adaptive layout for portrait/landscape phones, tablets, and desktop
- Touch-optimized controls with larger tap targets
- Responsive seat positioning around an elliptical table
- Resize handling with live re-layout

---

## 🚀 Quick Start

### Prerequisites
- **Go** 1.21+
- **Node.js** 18+ and npm

### Development

**1. Build the frontend:**
```bash
cd frontend
npm install
npm run build
```
This outputs the production bundle into `backend/assets/`.

**2. Run the backend (serves frontend + WebSocket):**
```bash
cd backend
go run .
```
Open `http://localhost:8080` in your browser.

### Frontend Dev Server (hot reload)
```bash
cd frontend
npm run dev
```
Then run the backend separately (`cd backend && go run .`) and open the Vite dev URL. The frontend will connect to `ws://localhost:8080/ws` by default.

### Single Binary (Production)
```bash
cd frontend && npm run build
cd ../backend && go build -o pixel-poker .
./pixel-poker --port=8080
```
The resulting `pixel-poker` binary contains the entire game (frontend embedded) — just ship one file.

---

## 🏗️ Architecture

```
Test_Game/
├── backend/
│   ├── main.go                    # Entry point, embeds frontend, serves HTTP + WS
│   ├── go.mod
│   ├── assets/                    # Frontend build output (embedded via go:embed)
│   └── internal/
│       ├── api/handlers.go        # WebSocket upgrade + connection handling
│       ├── hub/hub.go             # Game orchestration, bot scheduling, state broadcast
│       └── game/
│           ├── card.go            # Card type + JSON
│           ├── deck.go            # 52-card deck, shuffle
│           ├── evaluator.go       # 7-card best hand evaluator
│           ├── player.go          # Player state, chips, bets
│           ├── table.go           # Table state machine, betting rounds, side pots
│           ├── evaluator_test.go  # Unit tests
│           └── table_test.go      # Side pot / betting tests
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   └── src/
│       ├── main.ts                # App bootstrap, Pixi app, scene management
│       ├── types.ts               # Shared TS types matching backend protocol
│       ├── assets/AssetGenerator.ts  # Procedural pixel-art texture generation
│       ├── entities/
│       │   ├── Card.ts            # Card sprite + flip/deal animations
│       │   ├── PlayerSeat.ts      # Player avatar, cards, chips, timer ring
│       │   ├── ChipStack.ts       # Stacked chip rendering
│       │   ├── Button.ts          # Pixel-style buttons
│       │   └── ParticleSystem.ts  # Confetti / burst particles
│       ├── systems/
│       │   ├── AnimationManager.ts # Tween engine with easings
│       │   ├── LayoutManager.ts    # Responsive seat/table layout
│       │   ├── WSClient.ts         # WebSocket client + reconnect
│       │   └── AudioSystem.ts      # Procedural Web Audio SFX
│       ├── scenes/
│       │   ├── MenuScene.ts        # Title screen, bot count selection
│       │   └── GameScene.ts        # Main poker table
│       └── shaders/crt.ts          # CRT scanline filter
```

### Communication Protocol

**Client → Server (`ClientMessage`):**
| type | fields | description |
|------|--------|-------------|
| `start` | `numBots` | Start a new game with N bots |
| `action` | `action`, `amount` | Player action (fold/check/call/raise/allin) |
| `nextHand` | — | Request next hand after handover |

**Server → Client (`ServerMessage`):**
| type | fields | description |
|------|--------|-------------|
| `welcome` | `seat`, `message` | Initial seat assignment |
| `state` | `state` (TableState) | Full table snapshot |
| `yourTurn` | `toCall`, `minRaise`, `maxBet` | Prompt player to act |

---

## 🎨 Asset Generation

All pixel-art assets are generated **programmatically** at runtime via `AssetGenerator.ts` — no image files needed. This includes:
- 52 card faces (rank + suit glyphs in pixel font)
- Card backs with crosshatch pattern
- 6 chip denominations (white/red/blue/green/black/gold)
- Felt texture (tiling noise)
- Button states (normal/hover/pressed/disabled)
- Player avatars (9 unique pixel faces)

---

## 📱 Mobile Support

- Responsive `LayoutManager` recomputes seat positions on resize
- Touch events wired for all buttons and the raise slider
- Portrait mode stacks UI vertically; landscape uses the full table
- Pixel ratios handled for crisp rendering on retina displays

---

## 🧪 Testing

```bash
# Backend unit tests
cd backend && go test ./...
```

Tests cover:
- Hand evaluation (all 10 ranks, tiebreakers, kickers)
- Side pot calculation with multiple all-ins
- Betting round progression

---

## ⚙️ Configuration

| Flag | Default | Description |
|------|---------|-------------|
| `--port` | `8080` | Server listen port |
