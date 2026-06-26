import { Application, Container, Graphics, TilingSprite } from 'pixi.js';
import { AssetGenerator, PAL } from './assets/AssetGenerator';
import { MenuScene } from './scenes/MenuScene';
import { LobbyScene } from './scenes/LobbyScene';
import { GameScene } from './scenes/GameScene';
import { AudioSystem } from './systems/AudioSystem';
import { AnimationManager } from './systems/AnimationManager';
import { LayoutManager } from './systems/LayoutManager';
import { WSClient } from './systems/WSClient';
import { TableState, ServerMessage } from './types';

class Game {
  private app: Application;
  private assets!: AssetGenerator;
  private audio: AudioSystem;
  private anim: AnimationManager;
  private layoutMgr: LayoutManager;
  private ws: WSClient;
  private menuScene?: MenuScene;
  private lobbyScene?: LobbyScene;
  private gameScene?: GameScene;
  private currentScene?: Container;
  private overlay?: Container;
  private scanlines?: TilingSprite;
  private vignette?: Graphics;
  private time = 0;
  private mySeat = -1;
  private mode = 'local';
  private numBots = 4;
  private lastState?: TableState;
  private playerName = '';
  private playerId = '';
  private nameChip?: HTMLDivElement;
  private optionsBtn?: HTMLDivElement;
  private sfxOn = true;
  private crtOn = true;

  constructor() {
    this.app = new Application();
    this.audio = new AudioSystem();
    this.anim = new AnimationManager();
    this.layoutMgr = new LayoutManager(this.app);
    // Connect to the backend WebSocket on the same host (ws:// or wss:// to match
    // the page protocol so it works behind HTTPS too).
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${proto}://${window.location.host}/ws`;
    this.ws = new WSClient(wsUrl);
  }

  public async init(): Promise<void> {
    const loadingEl = document.getElementById('loading');
    const log = (msg: string) => { console.log('[init]', msg); };

    try {
      log('Initializing PixiJS app...');
      await this.app.init({
        resizeTo: window,
        background: PAL.bg,
        antialias: false,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
        roundPixels: true,
      });
      // Append the canvas to the #app container (not body). The #app div is
      // sized to 100vw/100vh in index.html; appending to body would place the
      // canvas *after* #app in normal flow, pushing it below the viewport
      // (body has overflow:hidden) and resulting in a black screen.
      const appEl = document.getElementById('app') ?? document.body;
      appEl.appendChild(this.app.canvas);
      this.app.canvas.style.imageRendering = 'pixelated';
      log('PixiJS app initialized.');

      // Load the UI webfont BEFORE rendering any text (PixiJS caches the font at
      // first render). Falls back to Courier if the network is unavailable.
      log('Loading fonts...');
      try {
        await Promise.race([
          Promise.all([
            (document as any).fonts.load('700 24px "Pixelify Sans"'),
            (document as any).fonts.load('400 24px "Pixelify Sans"'),
          ]).then(() => (document as any).fonts.ready),
          new Promise((r) => setTimeout(r, 2500)),
        ]);
      } catch { /* use fallback font */ }

      // Generate assets
      log('Generating assets...');
      this.assets = new AssetGenerator(this.app);
      await this.assets.generate();
      log('Assets generated.');

      // WebSocket handlers
      this.ws.onMessage_((msg) => this.onServerMessage(msg));

      // Load (or create) the player's identity: a chosen name + stable unique id.
      this.loadIdentity();

      // Start in menu (offline practice mode works even if backend is down)
      log('Showing menu...');
      this.showMenu();
      log('Menu shown.');

      // Global CRT overlay (scanlines + vignette), always on top.
      this.buildOverlay();

      // Name chip (always visible) + first-time sign-in modal.
      this.buildNameChip();
      this.buildOptionsButton();
      if (!this.playerName) this.showNameModal(true);

      // Game loop
      this.app.ticker.add((ticker) => {
        const dt = ticker.deltaMS / 1000;
        this.time += dt;
        this.anim.update(dt);
        (this.currentScene as any)?.update?.(dt);
      });

      // Responsive
      window.addEventListener('resize', () => this.onResize());
      this.onResize();

      // Keyboard: menu navigation when on the menu, action shortcuts in-game.
      window.addEventListener('keydown', (e) => {
        const k = e.key.toLowerCase();
        if (this.menuScene) {
          if (['arrowleft', 'arrowright', 'enter'].includes(k)) {
            e.preventDefault();
            this.menuScene.keyNav(k);
          }
          return;
        }
        if (this.gameScene && ['f', 'c', 'r', 'a', 'enter', ' '].includes(k)) {
          e.preventDefault();
          this.gameScene.keyAction(k);
        }
      });

      // Remove loading screen
      if (loadingEl) loadingEl.remove();
      log('Loading screen removed. Init complete.');

      // Debug hook for inspection during development.
      (window as any).__game = this;

      // Browsers require a user gesture before audio can play — unlock + start
      // the background music on the first interaction.
      const unlockAudio = () => {
        this.audio.unlock();
        window.removeEventListener('pointerdown', unlockAudio);
        window.removeEventListener('keydown', unlockAudio);
      };
      window.addEventListener('pointerdown', unlockAudio);
      window.addEventListener('keydown', unlockAudio);

      // Try connecting to backend (non-blocking; menu works offline)
      this.ws.connect().catch(() => {
        console.log('Backend not available — running in offline practice mode');
      });
    } catch (e) {
      console.error('Failed to init game', e);
      if (loadingEl) {
        loadingEl.innerHTML = `Failed to load:<br><span style="font-size:14px;color:#ff6666">${String(e)}</span>`;
      }
    }
  }

  // ---- player identity (simple sign-in) ----
  private loadIdentity(): void {
    let id = '';
    try { id = localStorage.getItem('pp_id') || ''; } catch { /* ignore */ }
    if (!id) {
      id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { localStorage.setItem('pp_id', id); } catch { /* ignore */ }
    }
    this.playerId = id;
    try { this.playerName = localStorage.getItem('pp_name') || ''; } catch { /* ignore */ }
  }

  private setName(name: string): void {
    this.playerName = name.trim().slice(0, 12) || 'Player';
    try { localStorage.setItem('pp_name', this.playerName); } catch { /* ignore */ }
    if (this.nameChip) this.nameChip.textContent = '♠ ' + this.playerName + '  ✎';
  }

  private buildNameChip(): void {
    const chip = document.createElement('div');
    chip.style.cssText = [
      'position:fixed', 'left:14px', 'bottom:12px', 'z-index:50',
      'font-family:"Courier New",monospace', 'font-size:13px', 'font-weight:bold',
      'color:#ffd24d', 'background:rgba(20,13,34,0.85)', 'border:2px solid #4a3a66',
      'border-radius:10px', 'padding:6px 12px', 'cursor:pointer', 'user-select:none',
    ].join(';');
    chip.textContent = '♠ ' + (this.playerName || 'Sign in') + '  ✎';
    chip.onclick = () => this.showNameModal(false);
    document.body.appendChild(chip);
    this.nameChip = chip;
  }

  private showNameModal(first: boolean): void {
    const overlay = document.createElement('div');
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:100', 'display:flex',
      'align-items:center', 'justify-content:center', 'background:rgba(8,5,16,0.78)',
      'font-family:"Courier New",monospace',
    ].join(';');
    const box = document.createElement('div');
    box.style.cssText = [
      'background:#1a1330', 'border:3px solid #6a4a9e', 'border-radius:16px',
      'padding:26px 30px', 'text-align:center', 'box-shadow:0 10px 40px rgba(0,0,0,0.6)',
      'min-width:300px',
    ].join(';');
    box.innerHTML =
      '<div style="color:#ffd24d;font-size:22px;font-weight:bold;letter-spacing:2px;margin-bottom:6px">PIXEL POKER</div>' +
      '<div style="color:#c9aaff;font-size:13px;margin-bottom:16px">' + (first ? 'Choose your player name' : 'Change your name') + '</div>';
    const input = document.createElement('input');
    input.maxLength = 12;
    input.value = this.playerName || '';
    input.placeholder = 'Your name';
    input.style.cssText = [
      'width:100%', 'box-sizing:border-box', 'font-family:inherit', 'font-size:18px',
      'text-align:center', 'padding:10px', 'border-radius:10px', 'border:2px solid #4a3a66',
      'background:#0e0a18', 'color:#fff', 'outline:none', 'margin-bottom:16px',
    ].join(';');
    const btn = document.createElement('button');
    btn.textContent = 'CONTINUE';
    btn.style.cssText = [
      'font-family:inherit', 'font-size:16px', 'font-weight:bold', 'letter-spacing:1px',
      'color:#2a1300', 'background:linear-gradient(#ffd95e,#c28a16)', 'border:2px solid #fff0b8',
      'border-radius:10px', 'padding:10px 28px', 'cursor:pointer',
    ].join(';');
    const submit = () => {
      this.setName(input.value);
      document.body.removeChild(overlay);
      this.audio.unlock();
    };
    btn.onclick = submit;
    input.onkeydown = (e) => { if (e.key === 'Enter') submit(); };
    box.appendChild(input);
    box.appendChild(btn);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    setTimeout(() => input.focus(), 30);
  }

  // ---- options panel ----
  private buildOptionsButton(): void {
    const btn = document.createElement('div');
    btn.style.cssText = [
      'position:fixed', 'right:14px', 'bottom:12px', 'z-index:50',
      'font-size:18px', 'color:#ffd24d', 'background:rgba(20,13,34,0.85)',
      'border:2px solid #4a3a66', 'border-radius:10px', 'padding:5px 11px',
      'cursor:pointer', 'user-select:none',
    ].join(';');
    btn.textContent = '⚙';
    btn.title = 'Options';
    btn.onclick = () => this.showOptionsModal();
    document.body.appendChild(btn);
    this.optionsBtn = btn;
    this.placeChrome();
  }

  // Reposition the always-on DOM controls (name chip + options gear) so they
  // never sit on top of the canvas UI. On phones the bottom is the control deck
  // and the top corners are taken, so the gear moves to the top-left and the
  // name chip (redundant with the seat label) is hidden — name editing stays
  // reachable from the Options panel.
  private placeChrome(): void {
    const w = this.app?.screen.width ?? window.innerWidth;
    const h = this.app?.screen.height ?? window.innerHeight;
    const mobile = w < 768 || h < 560;
    if (this.optionsBtn) {
      const s = this.optionsBtn.style;
      if (mobile) { s.top = '8px'; s.left = '8px'; s.right = 'auto'; s.bottom = 'auto'; }
      else { s.bottom = '12px'; s.right = '14px'; s.top = 'auto'; s.left = 'auto'; }
    }
    if (this.nameChip) this.nameChip.style.display = mobile ? 'none' : '';
  }

  private showOptionsModal(): void {
    this.audio.unlock();
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:100;display:flex;align-items:center;justify-content:center;background:rgba(8,5,16,0.78);font-family:"Pixelify Sans","Courier New",monospace';
    const box = document.createElement('div');
    box.style.cssText = 'background:#1a1330;border:3px solid #6a4a9e;border-radius:16px;padding:24px 28px;min-width:280px;box-shadow:0 10px 40px rgba(0,0,0,0.6)';
    box.innerHTML = '<div style="color:#ffd24d;font-size:20px;font-weight:bold;letter-spacing:2px;text-align:center;margin-bottom:18px">OPTIONS</div>';

    const row = (label: string, getOn: () => boolean, toggle: () => void) => {
      const r = document.createElement('div');
      r.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:12px';
      const l = document.createElement('span');
      l.textContent = label;
      l.style.cssText = 'color:#d8d0ea;font-size:15px';
      const t = document.createElement('button');
      const paint = () => {
        const on = getOn();
        t.textContent = on ? 'ON' : 'OFF';
        t.style.cssText = 'font-family:inherit;font-size:14px;font-weight:bold;width:64px;padding:7px 0;border-radius:8px;cursor:pointer;border:2px solid ' +
          (on ? '#fff0b8;color:#2a1300;background:linear-gradient(#ffd95e,#c28a16)' : '#4a4a5e;color:#9b7ed0;background:#26262f');
      };
      t.onclick = () => { toggle(); paint(); };
      paint();
      r.appendChild(l); r.appendChild(t);
      box.appendChild(r);
    };

    row('Music', () => this.audio.isMusicOn(), () => this.audio.toggleMusic());
    row('Sound FX', () => this.sfxOn, () => { this.sfxOn = !this.sfxOn; this.audio.setEnabled(this.sfxOn); });
    row('CRT effect', () => this.crtOn, () => { this.crtOn = !this.crtOn; if (this.overlay) this.overlay.visible = this.crtOn; });

    // Change-name (the standalone name chip is hidden on mobile).
    const nameRow = document.createElement('div');
    nameRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:12px';
    const nl = document.createElement('span');
    nl.textContent = 'Name';
    nl.style.cssText = 'color:#d8d0ea;font-size:15px';
    const nb = document.createElement('button');
    nb.textContent = (this.playerName || 'Set') + ' ✎';
    nb.style.cssText = 'font-family:inherit;font-size:13px;font-weight:bold;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:7px 12px;border-radius:8px;cursor:pointer;border:2px solid #6a4a9e;color:#ffd24d;background:#26262f';
    nb.onclick = () => { document.body.removeChild(overlay); this.showNameModal(false); };
    nameRow.appendChild(nl); nameRow.appendChild(nb);
    box.appendChild(nameRow);

    const close = document.createElement('button');
    close.textContent = 'CLOSE';
    close.style.cssText = 'margin-top:14px;width:100%;font-family:inherit;font-size:15px;font-weight:bold;color:#fff;background:#4a3a66;border:2px solid #6a4a9e;border-radius:10px;padding:9px 0;cursor:pointer';
    close.onclick = () => document.body.removeChild(overlay);
    box.appendChild(close);
    overlay.appendChild(box);
    overlay.onclick = (e) => { if (e.target === overlay) document.body.removeChild(overlay); };
    document.body.appendChild(overlay);
  }

  private clearScenes(): void {
    for (const s of [this.menuScene, this.lobbyScene, this.gameScene]) {
      if (s) { this.app.stage.removeChild(s); s.destroy({ children: true }); }
    }
    this.menuScene = undefined;
    this.lobbyScene = undefined;
    this.gameScene = undefined;
  }

  private showMenu(): void {
    // Leaving any table frees our seat on the backend.
    this.ws.send({ type: 'leaveSeat' });
    this.mySeat = -1;
    this.clearScenes();
    this.menuScene = new MenuScene(this.assets, this.audio, this.anim);
    this.menuScene.onPlay = (mode, numBots) => this.showLobby(mode, numBots);
    this.app.stage.addChild(this.menuScene);
    this.currentScene = this.menuScene;
    this.menuScene.layout(this.app.screen.width, this.app.screen.height);
  }

  // Seat-selection lobby for the chosen mode.
  private showLobby(mode: string, numBots: number): void {
    this.mode = mode;
    this.numBots = numBots;
    this.clearScenes();
    this.lobbyScene = new LobbyScene(this.assets, this.audio, this.layoutMgr);
    this.lobbyScene.onTakeSeat = (seat) => this.ws.send({ type: 'takeSeat', seat, name: this.playerName || 'Player', id: this.playerId });
    this.lobbyScene.onStart = () => this.ws.send({ type: 'start', mode: this.mode, numBots: this.numBots, name: this.playerName || 'Player', id: this.playerId });
    this.lobbyScene.onBack = () => { this.forgetSeat(); this.showMenu(); };
    this.app.stage.addChild(this.lobbyScene);
    this.currentScene = this.lobbyScene;
    this.lobbyScene.setMode(mode, numBots);
    this.lobbyScene.setMySeat(this.mySeat);
    if (this.lastState) this.lobbyScene.setState(this.lastState);
    this.lobbyScene.layout_();
  }

  private showGame(): void {
    this.clearScenes();
    this.gameScene = new GameScene(this.assets, this.audio, this.anim, this.layoutMgr);
    this.gameScene.onAction = (action, amount) => this.ws.send({ type: 'action', action, amount });
    this.gameScene.onNextHand = () => this.ws.send({ type: 'nextHand' });
    this.gameScene.onExit = () => { this.forgetSeat(); this.showMenu(); };
    this.gameScene.onEmote = (emoji) => this.ws.send({ type: 'emote', emoji });
    this.gameScene.onRematch = () => this.ws.send({ type: 'rematch' });
    this.gameScene.onRebuy = () => this.ws.send({ type: 'rebuy' });
    this.gameScene.setMySeat(this.mySeat);
    this.app.stage.addChild(this.gameScene);
    this.currentScene = this.gameScene;
    this.gameScene.layout_();
    this.onResize();
  }

  private reconnectTried = false;
  // Forget our saved seat so a later refresh won't try to reclaim a seat we
  // intentionally left.
  private forgetSeat(): void {
    try { localStorage.removeItem('pp_seat'); } catch { /* ignore */ }
    this.reconnectTried = true;
  }

  // After a page refresh, ask the server to restore the seat we held last (by id).
  private tryReconnect(): void {
    if (this.reconnectTried) return;
    this.reconnectTried = true;
    let saved = '';
    try { saved = localStorage.getItem('pp_seat') || ''; } catch { /* ignore */ }
    if (saved !== '' && this.playerId) {
      this.ws.send({ type: 'reconnect', id: this.playerId });
    }
  }

  private onServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'welcome':
        if (msg.seat !== undefined) {
          this.mySeat = msg.seat;
          this.lobbyScene?.setMySeat(this.mySeat);
          this.gameScene?.setMySeat(this.mySeat);
          if (msg.seat >= 0) {
            try { localStorage.setItem('pp_seat', String(msg.seat)); } catch { /* ignore */ }
          } else {
            // Initial lobby welcome — if we were seated before a refresh, try to
            // reclaim that seat (same player id).
            this.tryReconnect();
          }
        }
        break;
      case 'state':
        if (!msg.state) break;
        this.lastState = msg.state;
        if (msg.state.stage === 'idle') {
          // Lobby/seating state — only the lobby cares. If we're stuck in a game
          // view (e.g. the table was reset out from under a spectator), bail out.
          if (this.gameScene && !this.lobbyScene) { this.forgetSeat(); this.showMenu(); break; }
          this.lobbyScene?.setState(msg.state);
        } else {
          // A hand is running. Only enter the game if we actually hold a seat —
          // otherwise (e.g. we just exited to the menu while bots play on) the
          // broadcast would wrongly drag us back into a spectator view.
          if (!this.gameScene) {
            if (this.mySeat < 0) break;
            this.showGame();
          }
          this.gameScene!.setState(msg.state);
        }
        break;
      case 'yourTurn':
        this.gameScene?.setMyTurn(
          msg.yourTurn ?? false,
          msg.toCall ?? 0,
          msg.minRaise ?? 0,
          msg.maxBet ?? 0,
        );
        break;
      case 'lobbyMsg':
        this.lobbyScene?.showMessage(msg.message ?? '');
        break;
      case 'emote':
        if (msg.seat !== undefined && msg.seat >= 0 && msg.emoji) {
          this.gameScene?.showEmote(msg.seat, msg.emoji);
        }
        break;
    }
  }

  // Build the always-on-top CRT overlay: subtle scanlines + edge vignette.
  private buildOverlay(): void {
    this.app.stage.sortableChildren = true;
    this.overlay = new Container();
    this.overlay.zIndex = 1000;
    this.overlay.eventMode = 'none';
    this.scanlines = new TilingSprite({ texture: this.assets.get('scanline'), width: 10, height: 10 });
    this.scanlines.alpha = 0.55;
    this.scanlines.eventMode = 'none';
    this.overlay.addChild(this.scanlines);
    this.vignette = new Graphics();
    this.vignette.eventMode = 'none';
    this.overlay.addChild(this.vignette);
    this.app.stage.addChild(this.overlay);
    this.updateOverlay();
  }

  private updateOverlay(): void {
    if (!this.overlay) return;
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    if (this.scanlines) { this.scanlines.width = w; this.scanlines.height = h; }
    if (this.vignette) {
      const v = this.vignette;
      v.clear();
      // Soft darkened frame, built from inward-aligned strokes.
      for (let i = 0; i < 10; i++) {
        v.rect(0, 0, w, h).stroke({ width: (10 - i) * 10, color: 0x000000, alpha: 0.04, alignment: 0 });
      }
    }
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.app.renderer.resize(w, h);
    if (this.menuScene) this.menuScene.layout(w, h);
    if (this.lobbyScene) this.lobbyScene.layout_();
    if (this.gameScene) this.gameScene.layout_();
    this.placeChrome();
    this.updateOverlay();
  }
}

// Entry point
const game = new Game();
game.init().catch((e) => {
  console.error('Failed to init game', e);
  document.body.innerHTML = '<div style="color:#ffcc00;font-family:monospace;padding:20px">Failed to load. Check console.</div>';
});