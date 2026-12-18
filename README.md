# Pixel Poker

![A hand of Pixel Poker: the flop is dealt and turned over, two bot opponents check, the player checks from the action bar, and the turn card flies out of the deck](docs/media/gameplay.gif)

Pixel Poker is a Texas Hold'em card game for the browser with a chunky pixel-art look. You sit down against up to eight bot opponents, each with its own playing style, or open the table to friends and play each other in real time. A Go server deals every hand and enforces the rules, and a PixiJS client animates it: cards fly out of the deck to each seat, chips slide into the pot, and the cards that won the hand light up at showdown. There are no image files. Every card, chip, avatar and piece of the room is drawn in code when the game loads, and the music and sound effects are synthesised in the browser with the Web Audio API.

## Features

- **Texas Hold'em rules.** Blinds, preflop, flop, turn, river and showdown, with fold, check, call, bet, raise and all-in. Side pots are built from what each player put in, so several all-ins at different stack sizes pay out correctly. Everyone starts with 1,000 chips, and the blinds start at 10/20 and rise every six hands.
- **Bot opponents.** Play against 1 to 8 bots. Each bot gets its own aggression and tightness, then weighs its hand (a preflop rating of its hole cards, or its made hand after the flop) against the pot odds. Loose, aggressive bots sometimes bluff-raise. Bots take 0.8 to 3 seconds to act.
- **Online table.** In online mode only people play. At least two players pick seats and start the game. If someone drops out mid-game, a bot takes their seat so the hand keeps moving, and refreshing the page gives the seat back.
- **Game flow.** A 30-second turn clock checks or folds for you when it runs out. A readout shows your best hand as the board comes out, and a dealer button slides from seat to seat. When one player has all the chips, the game ends with a rematch option, and a busted player can rebuy.
- **Card presets for practice.** In local games, the Cheats panel lets you choose your own, the bots' and the board's cards, to replay a spot. The server only accepts presets in local mode.
- **Presentation.** The menu is a room that the camera pans and zooms across. There are emotes, a music loop with a jukebox visualiser, sound effects for every action and a CRT scanline overlay. Music, sound and the overlay can each be switched off. The layout adapts to desktop and to phones in portrait or landscape, and the keyboard works too: F folds, C or Space checks or calls, R raises, A goes all-in and Enter deals the next hand.

## Stack

- **Client:** TypeScript, PixiJS 8 and Vite. Textures are drawn with PixiJS Graphics and baked once at startup. The UI font is Pixelify Sans from Google Fonts.
- **Server:** Go 1.26 with gorilla/websocket. The built client is embedded in the server binary with `go:embed`.
- **Tests:** Go unit tests for the hand evaluator and for the betting, showdown and side-pot logic.
- **Hosting:** a multi-stage `Dockerfile` builds the client and the server into one small Alpine image, and `render.yaml` deploys it to Render.

## How it's built

```
frontend/src
  main.ts          Starts PixiJS, switches scenes, handles server messages, options and sign-in
  scenes/          The menu room, the seat picker and the game table
  entities/        Cards, seats, chip stacks, buttons, particles and the room around the table
  systems/         Tweens and easing, responsive layout, the WebSocket client, music and sound
  assets/          AssetGenerator, which draws every texture in code
backend
  main.go          Serves the embedded client and the /ws endpoint
  internal/api     WebSocket upgrade and the read and write loops
  internal/hub     The table everyone shares: seats, modes, turn prompts and bot timing
  internal/game    Cards, deck, hand evaluator, player state, the table state machine and bots
```

- **The server is the authority.** Clients only send intents: take a seat, start, fold, call, raise. The hub checks that the sender holds the seat whose turn it is, and the table state machine validates the amount, moves the chips, deals and moves to the next street. A modified client can't act out of turn or see other players' hole cards before the showdown.
- **A snapshot for each seat.** After every change the server sends each client a full table snapshot built for its seat. Other players' hole cards are blanked until showdown, and the best-hand readout is worked out for that seat only. The client compares each snapshot with the last one to decide what to animate: a new street, a bet, a reveal.
- **One table, one lock.** The hub runs one table. Joins, leaves and broadcasts go through channels to a single goroutine, and message handling and timers take the hub's mutex, so only one goroutine touches the table at a time. A bot's move is scheduled with `time.AfterFunc`, and the bot checks that it is still its turn before acting.
- **Hand evaluation.** The evaluator scores every five-card combination of the seven cards and packs the hand rank and its tiebreakers into one `int64`. Comparing two hands, including the ties that split a pot, is then a single integer comparison.
- **One binary.** Vite writes the client to `backend/assets/dist`, which the Go binary embeds. Hashed assets are served as immutable and `index.html` as no-cache, so a redeploy never leaves a browser running stale code.

## Run locally

You need Node 20 or later and Go 1.26.

```bash
cd frontend
npm ci
npm run build   # writes the client to backend/assets/dist
cd ../backend
go run .        # the game on http://localhost:8080
```

Open http://localhost:8080, choose a name and pick **Play local**. To play online, open the game in a second browser window, then have both players pick **Play online** and take a seat.

`scripts/build-and-run.sh` does both builds and starts the server in one step. For hot reload, run `npm run dev` in `frontend/` while the Go server is running. Vite serves the client on http://localhost:5173 and passes `/ws` through to the server.

`go test ./...` in `backend/` runs the tests. [DEPLOY.md](DEPLOY.md) covers hosting on Render or on your own machine.

## Play

Play it at https://pixel-poker.onrender.com. It runs on a free Render instance that sleeps when idle, so the first visit can take up to a minute to load. The server runs one shared table, so if someone is already mid-game you wait in the lobby until they leave.

## Licence

Copyright © 2026 Redjon Mezani. All rights reserved. The source is published so it can be read and evaluated. See [LICENSE](LICENSE).
