import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { AssetGenerator, PAL } from '../assets/AssetGenerator';
import { AudioSystem } from '../systems/AudioSystem';

interface Ember { spr: Sprite; vx: number; vy: number; life: number; max: number; }

// A believable casino back-room the poker table sits inside. Renders behind the
// table so floor furniture tucks behind the players. Pieces are chunky 2.5D /
// isometric objects with cast shadows, placed where they'd really stand — signs
// and art on the back wall; jukebox, bar, slot machine, clock, plant and lamp on
// the floor, some angled so we see their sides. Furniture scales up on big
// screens. Neon, jukebox and bar are clickable.
export class RoomAmbiance extends Container {
  private assets: AssetGenerator;
  private audio: AudioSystem;

  private backdrop: Graphics;
  private floorGlow: Sprite;

  private neon: Container;
  private neonChains: Graphics;
  private neonGlow: Sprite;
  private neonFrame: Graphics;
  private neonText: Text;
  private neonOn = true;
  private flick = 1;

  private picture: Container;
  private pictureGlint: Graphics;

  private plant: Container;
  private plantLeaves: Container;

  private lamp: Container;
  private lampGlow: Sprite;

  private juke: Container;
  private jukeEq: Graphics;
  private jukeLights: Graphics;
  private jukePlaying = true;

  private bar: Container;
  private barShine: Graphics;

  private slot: Container;
  private slotLights: Graphics;
  private slotReels: Graphics;

  private clock: Container;
  private clockPend: Container;

  private emberLayer: Container;
  private embers: Ember[] = [];
  private spawnAcc = 0;

  private t = 0;
  private w = 0;
  private h = 0;

  constructor(assets: AssetGenerator, audio: AudioSystem) {
    super();
    this.assets = assets;
    this.audio = audio;
    this.eventMode = 'passive';

    this.backdrop = new Graphics();
    this.backdrop.eventMode = 'none';
    this.addChild(this.backdrop);

    this.floorGlow = new Sprite(assets.get('glow'));
    this.floorGlow.anchor.set(0.5);
    this.floorGlow.tint = 0xffe6a0;
    this.floorGlow.blendMode = 'add';
    this.floorGlow.alpha = 0.2;
    this.floorGlow.eventMode = 'none';
    this.addChild(this.floorGlow);

    // --- build static furniture (local coords) ---
    this.lampGlow = new Sprite(assets.get('glow'));
    this.lampGlow.anchor.set(0.5);
    this.lampGlow.tint = 0xffce7a;
    this.lampGlow.blendMode = 'add';
    this.lampGlow.alpha = 0.32;
    this.lampGlow.eventMode = 'none';
    this.addChild(this.lampGlow);

    this.picture = new Container(); this.picture.eventMode = 'none';
    this.pictureGlint = new Graphics(); this.pictureGlint.eventMode = 'none';
    this.buildPicture();
    this.addChild(this.picture);

    this.plant = new Container(); this.plant.eventMode = 'none';
    this.plantLeaves = new Container();
    this.buildPlant();
    this.addChild(this.plant);

    this.lamp = new Container(); this.lamp.eventMode = 'none';
    this.buildLamp();
    this.addChild(this.lamp);

    this.clock = new Container(); this.clock.eventMode = 'none';
    this.clockPend = new Container();
    this.buildClock();
    this.addChild(this.clock);

    this.slot = new Container(); this.slot.eventMode = 'static'; this.slot.cursor = 'pointer';
    this.slotLights = new Graphics(); this.slotLights.eventMode = 'none';
    this.slotReels = new Graphics(); this.slotReels.eventMode = 'none';
    this.buildSlot();
    this.slot.on('pointertap', () => this.audio.buttonClick());
    this.addChild(this.slot);

    this.juke = new Container(); this.juke.eventMode = 'static'; this.juke.cursor = 'pointer';
    this.jukeEq = new Graphics(); this.jukeEq.eventMode = 'none';
    this.jukeLights = new Graphics(); this.jukeLights.eventMode = 'none';
    this.buildJukebox();
    this.juke.on('pointertap', () => { this.jukePlaying = this.audio.toggleMusic(); this.audio.buttonClick(); });
    this.jukePlaying = this.audio.isMusicOn();
    this.addChild(this.juke);

    this.bar = new Container(); this.bar.eventMode = 'static'; this.bar.cursor = 'pointer';
    this.barShine = new Graphics(); this.barShine.eventMode = 'none';
    this.buildBar();
    this.bar.on('pointertap', () => this.audio.chipBet());
    this.addChild(this.bar);

    this.neon = new Container(); this.neon.eventMode = 'static'; this.neon.cursor = 'pointer';
    this.neonGlow = new Sprite(assets.get('glow'));
    this.neonGlow.anchor.set(0.5);
    this.neonGlow.tint = 0xff4f9d; this.neonGlow.blendMode = 'add'; this.neonGlow.alpha = 0.5;
    this.neonFrame = new Graphics();
    this.neonText = new Text({
      text: '♠ ROYALE ♦',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 20, fill: 0xffd0e8, fontWeight: 'bold', letterSpacing: 1 },
    });
    this.neonText.anchor.set(0.5); this.neonText.resolution = 2;
    this.neon.addChild(this.neonGlow, this.neonFrame, this.neonText);
    this.buildNeonFrame();
    this.neon.on('pointertap', () => { this.neonOn = !this.neonOn; this.audio.buttonClick(); });
    this.addChild(this.neon);

    this.neonChains = new Graphics(); this.neonChains.eventMode = 'none';
    this.addChild(this.neonChains);

    this.emberLayer = new Container(); this.emberLayer.eventMode = 'none';
    this.addChild(this.emberLayer);

    // Wall décor (chains, neon, picture) sits BEHIND the floor furniture so the
    // plant and other pieces correctly occlude it.
    this.setChildIndex(this.picture, 3);
    this.setChildIndex(this.neonChains, 4);
    this.setChildIndex(this.neon, 5);
  }

  // ---- isometric box: (x,y) front-bottom-left in local coords -------------
  private isoBox(g: Graphics, x: number, y: number, w: number, h: number, depth: number, front: number, side: number, top: number, flip = false): void {
    const dx = flip ? -depth : depth;
    const dy = depth * 0.55;
    g.ellipse(x + w / 2 + dx / 2, y + 3, w * 0.62 + depth, 8).fill({ color: 0x000000, alpha: 0.4 });
    g.poly([x, y - h, x + w, y - h, x + w + dx, y - h - dy, x + dx, y - h - dy]).fill(top);
    if (flip) g.poly([x, y - h, x + dx, y - h - dy, x + dx, y - dy, x, y]).fill(side);
    else g.poly([x + w, y - h, x + w + dx, y - h - dy, x + w + dx, y - dy, x + w, y]).fill(side);
    g.rect(x, y - h, w, h).fill(front);
  }

  // ---- builders (local coords; floor pieces anchored at bottom-center) -----
  private buildPicture(): void {
    const g = new Graphics();
    const w = 70, h = 52;
    g.roundRect(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 3).fill(0x3a2a14);
    g.roundRect(-w / 2 - 5, -h / 2 - 5, w + 10, h + 10, 3).stroke({ width: 2, color: PAL.goldDeep });
    g.rect(-w / 2, -h / 2, w, h).fill(0x16243a);
    g.rect(-w / 2, 4, w, h / 2 - 4).fill(0x14492f);
    g.circle(14, -12, 7).fill(0xffe08a);
    g.poly([-w / 2, 8, -8, -10, 6, 8]).fill(0x0c3a22);
    this.pictureGlint.position.set(0, 0);
    this.picture.addChild(g, this.pictureGlint);
  }

  private buildPlant(): void {
    const leaves = new Graphics();
    const greens = [0x2e7d32, 0x49d17a, 0x1f6e3a, 0x3aa35c];
    for (let i = 0; i < 9; i++) {
      const ang = -Math.PI / 2 + (i - 4) * 0.36;
      const len = 46 + (i % 2) * 14;
      const tx = Math.cos(ang) * len, ty = Math.sin(ang) * len - 30;
      leaves.poly([0, -30, tx - 6, ty + 5, tx, ty, tx + 6, ty + 5]).fill(greens[i % greens.length]);
      leaves.moveTo(0, -30).lineTo(tx, ty).stroke({ width: 1.2, color: 0x0c3a22, alpha: 0.5 });
    }
    this.plantLeaves.addChild(leaves);
    const pot = new Graphics();
    pot.ellipse(0, 4, 22, 7).fill({ color: 0x000000, alpha: 0.4 });
    pot.poly([-20, -30, 20, -30, 14, 0, -14, 0]).fill(0x8a4a2e);
    pot.poly([-20, -30, 20, -30, 14, 0, -14, 0]).stroke({ width: 1.5, color: 0x5a2e18 });
    pot.rect(-22, -34, 44, 6, ).fill(0x9a5436);
    pot.rect(-22, -34, 44, 2).fill({ color: 0xffffff, alpha: 0.12 });
    this.plant.addChild(this.plantLeaves, pot);
  }

  private buildLamp(): void {
    const g = new Graphics();
    g.ellipse(0, 2, 18, 5).fill({ color: 0x000000, alpha: 0.4 });
    g.roundRect(-12, -6, 24, 7, 2).fill(0x2a2030);
    g.rect(-2.5, -96, 5, 92).fill(0x3a2c1e);
    g.rect(-1.5, -96, 1.5, 92).fill({ color: 0xffffff, alpha: 0.15 });
    g.poly([-20, -96, 20, -96, 13, -124, -13, -124]).fill(0x7a4a2a);
    g.poly([-20, -96, 20, -96, 13, -124, -13, -124]).stroke({ width: 1.5, color: PAL.gold, alpha: 0.6 });
    g.rect(-19, -99, 38, 4).fill({ color: 0xffd98a, alpha: 0.8 });
    this.lamp.addChild(g);
  }

  private buildClock(): void {
    const g = new Graphics();
    const w = 48, hh = 156;
    // window geometry (the pendulum must stay inside this)
    const winX = -17, winY = -hh + 54, winW = 34, winH = hh - 74;
    g.ellipse(0, 3, 26, 7).fill({ color: 0x000000, alpha: 0.4 });
    // case
    g.roundRect(-w / 2, -hh, w, hh, 6).fill(0x4a2e18);
    g.roundRect(-w / 2, -hh, w, hh, 6).stroke({ width: 2, color: 0x2a1a0e });
    g.roundRect(-w / 2 + 3, -hh + 3, w - 6, hh - 6, 4).stroke({ width: 1, color: 0x6a4a2a });
    // crown
    g.poly([-w / 2 - 3, -hh, w / 2 + 3, -hh, w / 2 - 4, -hh - 12, -w / 2 + 4, -hh - 12]).fill(0x5a3a1e);
    // face
    g.circle(0, -hh + 28, 16).fill(0xf3ead0);
    g.circle(0, -hh + 28, 16).stroke({ width: 2, color: PAL.goldDeep });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.circle(Math.cos(a) * 12, -hh + 28 + Math.sin(a) * 12, 1).fill(0x2a1a0e);
    }
    g.moveTo(0, -hh + 28).lineTo(0, -hh + 19).stroke({ width: 1.5, color: 0x2a1a0e });
    g.moveTo(0, -hh + 28).lineTo(7, -hh + 30).stroke({ width: 1.5, color: 0x2a1a0e });
    // pendulum window (recessed)
    g.roundRect(winX, winY, winW, winH, 4).fill(0x140d08);
    g.roundRect(winX, winY, winW, winH, 4).stroke({ width: 1, color: 0x6a4a2a, alpha: 0.6 });
    this.clock.addChild(g);
    // pendulum: short rod so the bob's arc stays well within the window
    const rod = new Graphics();
    const rodLen = 50;
    rod.rect(-1.5, 0, 3, rodLen).fill(0xc9a24a);
    rod.circle(0, rodLen + 6, 7).fill(PAL.gold);
    rod.circle(0, rodLen + 6, 7).stroke({ width: 1.5, color: PAL.goldDeep });
    this.clockPend.addChild(rod);
    this.clockPend.position.set(0, winY + 4); // pivot just inside the window top
    // mask the pendulum to the window as a hard guarantee it never spills out
    const mask = new Graphics();
    mask.roundRect(winX + 1, winY + 1, winW - 2, winH - 2, 3).fill(0xffffff);
    this.clock.addChild(mask);
    this.clockPend.mask = mask;
    this.clock.addChild(this.clockPend);
  }

  private buildSlot(): void {
    const g = new Graphics();
    // angled cabinet (we see its left side) — body
    this.isoBox(g, -28, 0, 56, 92, 20, 0x9e1f2c, 0x6a1018, 0xc23b4a, true);
    // top crown
    g.roundRect(-26, -104, 52, 14, 4).fill(0xffcf4d);
    g.roundRect(-26, -104, 52, 14, 4).stroke({ width: 1.5, color: PAL.goldDeep });
    // screen / reels window
    g.roundRect(-22, -86, 44, 30, 4).fill(0x0b0710);
    g.roundRect(-22, -86, 44, 30, 4).stroke({ width: 1.5, color: PAL.gold });
    // payout tray
    g.roundRect(-24, -22, 48, 8, 3).fill(0x2a0a10);
    // lever (right side)
    g.rect(26, -78, 3, 30).fill(0x6a6a78);
    g.circle(27, -80, 5).fill(0xe5404e);
    this.slot.addChild(g, this.slotReels, this.slotLights);
  }

  private buildJukebox(): void {
    const g = new Graphics();
    // cabinet
    this.isoBox(g, -34, 0, 68, 150, 18, 0x3a1d2a, 0x281017, 0x52273a);
    // domed top
    g.poly([-30, -150, 30, -150, 22, -168, -22, -168]).fill(0x5a2a3e);
    g.poly([-30, -150, 30, -150, 22, -168, -22, -168]).stroke({ width: 2, color: 0xc4708e });
    g.roundRect(-30, -150, 60, 5, 2).fill(0xff4f9d);
    // gold body trims
    g.roundRect(-34, -96, 68, 4, 1).fill(PAL.gold);
    g.roundRect(-34, -40, 68, 4, 1).fill(PAL.gold);
    // screen bezel (EQ contained here: y -144 .. -104)
    g.roundRect(-26, -146, 52, 44, 6).fill(0x0b0710);
    g.roundRect(-26, -146, 52, 44, 6).stroke({ width: 1.5, color: 0x24405a });
    // speaker grille
    g.roundRect(-26, -88, 52, 44, 5).fill(0x241019);
    for (let r = 0; r < 5; r++) g.rect(-22, -82 + r * 8, 44, 2.5).fill({ color: 0x4a2030, alpha: 0.9 });
    this.juke.addChild(g, this.jukeEq, this.jukeLights);
  }

  private buildBar(): void {
    const g = new Graphics();
    // counter cabinet (flipped — side faces left toward the room)
    this.isoBox(g, -40, 0, 80, 64, 20, 0x2a1d3a, 0x1c1228, 0x3b2c54, true);
    // counter sheen
    g.rect(-40, -64, 80, 4).fill({ color: 0x6a4a9e, alpha: 0.5 });
    // back shelf
    g.rect(-38, -118, 76, 40).fill(0x140d22);
    g.rect(-38, -118, 76, 40).stroke({ width: 1.5, color: 0x3b2c54 });
    g.rect(-38, -100, 76, 2).fill(0x3b2c54);
    g.rect(-38, -82, 76, 2).fill(0x3b2c54);
    // bottles on shelves
    const cols = [0x49d17a, 0xe5404e, 0x4ea8de, 0xffcf4d, 0x9b6cff, 0xff8a3d];
    for (let i = 0; i < 6; i++) {
      const bx = -30 + i * 11;
      g.roundRect(bx - 3.5, -116, 7, 16, 2).fill(cols[i]);
      g.rect(bx - 1.5, -120, 3, 5).fill(0x2a2030);
    }
    for (let i = 0; i < 5; i++) {
      const bx = -26 + i * 12;
      g.roundRect(bx - 3.5, -98, 7, 14, 2).fill(cols[(i + 2) % cols.length]);
    }
    // glasses on counter
    g.poly([22, -62, 32, -62, 29, -50, 25, -50]).fill({ color: 0xbfe0ff, alpha: 0.55 });
    g.rect(24, -58, 6, 3).fill({ color: 0xffcf4d, alpha: 0.7 });
    this.bar.addChild(g, this.barShine);
  }

  private buildNeonFrame(): void {
    const tw = this.neonText.width + 30;
    this.neonFrame.clear();
    this.neonFrame.roundRect(-tw / 2, -20, tw, 40, 9).fill({ color: 0x1a0a14, alpha: 0.92 });
    this.neonFrame.roundRect(-tw / 2, -20, tw, 40, 9).stroke({ width: 3, color: 0xff4f9d });
    this.neonFrame.roundRect(-tw / 2 + 5, -15, tw - 10, 30, 6).stroke({ width: 1, color: 0xffa6cf, alpha: 0.6 });
    this.neonFrame.rect(-2, 20, 4, 12).fill(0x3a2230);
    this.neonGlow.scale.set(tw / 64, 0.9);
  }

  // ---- layout -------------------------------------------------------------
  public layout(w: number, h: number, tableCx: number, tableCy: number, tableRy: number): void {
    this.w = w; this.h = h;
    const horizon = Math.round(h * 0.24);
    // Furniture scales up generously on bigger screens.
    const fs = Math.max(1.0, Math.min(2.0, Math.min(w, h) / 460));

    // On phones the room furniture would crowd the table — keep only the
    // backdrop and the soft floor glow under the table.
    const compact = w < 768 || h < 560;
    for (const o of [this.picture, this.plant, this.lamp, this.lampGlow, this.clock,
      this.slot, this.juke, this.bar, this.neon, this.neonChains]) {
      o.visible = !compact;
    }

    // Backdrop
    const g = this.backdrop;
    g.clear();
    g.rect(0, 0, w, horizon + 30).fill(0x191325);
    for (let x = 0; x < w; x += 28) g.rect(x, 0, 14, horizon).fill({ color: 0xffffff, alpha: 0.015 });
    g.rect(0, 0, w, horizon * 0.5).fill({ color: 0x000000, alpha: 0.25 });
    g.rect(0, horizon - 14, w, 5).fill(0x2c2138);
    g.rect(0, horizon - 9, w, 9).fill(0x120c1d);
    g.rect(0, horizon, w, h - horizon).fill(0x241a20);
    for (let i = 0; i < 26; i++) {
      const yy = horizon + Math.pow(i / 26, 1.6) * (h - horizon);
      g.rect(0, yy, w, 2).fill({ color: 0x000000, alpha: 0.12 });
    }
    g.rect(0, horizon, w, h - horizon).stroke({ width: 60, color: 0x000000, alpha: 0.05, alignment: 0 });

    this.floorGlow.position.set(tableCx, tableCy - tableRy * 0.15);
    this.floorGlow.scale.set((tableCx / 64) * 1.0, (tableRy / 64) * 2.0);

    // Wall décor — neon hangs from chains anchored near the ceiling
    const nx = Math.max(120 * fs, w * 0.14);
    const ny = horizon * 0.5;
    this.neon.position.set(nx, ny);
    this.neon.scale.set(fs);
    const nc = this.neonChains;
    nc.clear();
    const frameTop = ny - 20 * fs;
    const cxo = (this.neonText.width / 2 - 6) * fs;
    for (const sgn of [-1, 1]) {
      const ax = nx + sgn * cxo;
      nc.circle(ax, 5, 3.5).fill(0x4a3a2a); // ceiling bolt
      nc.circle(ax, 5, 3.5).stroke({ width: 1, color: 0x2a2018 });
      for (let y = 6; y < frameTop - 2; y += 7) {
        nc.ellipse(ax, y + 3.5, 2.4, 3.6).stroke({ width: 1.6, color: 0xb9a06a, alpha: 0.9 });
      }
    }
    this.picture.position.set(Math.min(w - 110 * fs, w * 0.8), horizon * 0.52);
    this.picture.scale.set(fs);

    // Floor furniture
    this.plant.position.set(34 + 26 * fs, horizon + 30 + 4 * fs);
    this.plant.scale.set(fs);
    this.lamp.position.set(w - (30 + 22 * fs), horizon + 26 + 2 * fs);
    this.lamp.scale.set(fs);
    this.lampGlow.position.set(this.lamp.x, this.lamp.y - 110 * fs);
    this.lampGlow.scale.set(2.0 * fs, 2.2 * fs);

    this.slot.position.set(30 + 30 * fs, h * 0.52);
    this.slot.scale.set(fs);
    this.clock.position.set(w - (28 + 22 * fs), h * 0.52);
    this.clock.scale.set(fs);

    this.juke.position.set(40 + 38 * fs, h - 20);
    this.juke.scale.set(fs);
    this.bar.position.set(w - (44 + 44 * fs), h - 24);
    this.bar.scale.set(fs);
  }

  // ---- update -------------------------------------------------------------
  public update(dt: number): void {
    this.t += dt;
    this.floorGlow.alpha = 0.16 + Math.sin(this.t * 0.9) * 0.05;
    this.lampGlow.alpha = 0.3 + Math.sin(this.t * 1.7) * 0.05;
    this.plantLeaves.rotation = Math.sin(this.t * 1.2) * 0.05;
    this.clockPend.rotation = Math.sin(this.t * 1.7) * 0.16;

    // Picture glint
    const gl = this.pictureGlint;
    gl.clear();
    const p = (this.t * 0.25) % 2.4;
    if (p < 1) { const gx = -35 + p * 70; gl.poly([gx - 6, -26, gx + 6, -26, gx, 26]).fill({ color: 0xffffff, alpha: 0.07 }); }

    // Neon flicker
    const target = this.neonOn ? (Math.random() > 0.04 ? 1 : 0.4) : 0.1;
    this.flick += (target - this.flick) * Math.min(1, dt * 18);
    this.neonGlow.alpha = (this.neonOn ? 0.55 : 0.06) * this.flick;
    this.neonText.alpha = 0.3 + this.flick * 0.7;
    this.neonFrame.alpha = 0.5 + this.flick * 0.5;

    // Jukebox EQ (contained in bezel: baseline -106, max height 38) — driven by
    // the real music spectrum when playing, with a synthetic fallback.
    this.jukePlaying = this.audio.isMusicOn();
    const eq = this.jukeEq;
    eq.clear();
    const bars = 8, bw = 4.4, gap = 1.6, total = bars * bw + (bars - 1) * gap, x0 = -total / 2;
    const cols = [0xff4f5e, 0xffcf4d, 0x49d17a, 0x4ea8de, 0x9b6cff, 0xff8a3d, 0xff4f9d, 0x5ad1c4];
    const spectrum = this.jukePlaying ? this.audio.getMusicLevels(bars) : null;
    for (let i = 0; i < bars; i++) {
      const synth = 0.5 + 0.5 * Math.sin(this.t * (6 + i) + i * 1.3);
      const lv = this.jukePlaying ? Math.max(spectrum![i], synth * 0.55) : 0.08;
      const hgt = 4 + lv * 38;
      eq.roundRect(x0 + i * (bw + gap), -106 - hgt, bw, hgt, 1).fill(cols[i]);
    }
    const jl = this.jukeLights;
    jl.clear();
    for (let i = 0; i < 10; i++) {
      const on = (Math.floor(this.t * 6) + i) % 3 === 0;
      jl.circle(-30 + i * 6.7, -152, 1.8).fill({ color: on ? 0xfff0a0 : 0x6a4a2a, alpha: on ? 1 : 0.5 });
    }

    // Bar bottle shine
    const bs = this.barShine;
    bs.clear();
    for (let i = 0; i < 6; i++) {
      const a = 0.2 + 0.5 * Math.max(0, Math.sin(this.t * 2 + i * 1.7));
      bs.rect(-30 + i * 11 - 2, -114, 1.6, 10).fill({ color: 0xffffff, alpha: a * 0.6 });
    }

    // Slot machine: chasing marquee + flickering reel symbols
    const sl = this.slotLights;
    sl.clear();
    const ring = 18;
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2;
      const on = (Math.floor(this.t * 8) + i) % 4 === 0;
      sl.circle(Math.cos(a) * 30, -52 + Math.sin(a) * 50, 1.6).fill({ color: on ? 0xffe08a : 0x5a3a1e, alpha: on ? 1 : 0.5 });
    }
    const reels = this.slotReels;
    reels.clear();
    const symCols = [0xe5404e, 0x1a1222, 0xffcf4d, 0xe5404e, 0x49d17a];
    for (let r = 0; r < 3; r++) {
      const idx = (Math.floor(this.t * 3 + r * 1.7)) % symCols.length;
      const rx = -14 + r * 14;
      reels.roundRect(rx - 6, -82, 12, 22, 2).fill(0xf3ead0);
      reels.circle(rx, -71, 4).fill(symCols[idx]);
    }

    // Embers
    this.spawnAcc += dt;
    if (this.spawnAcc > 0.24 && this.embers.length < 24 && this.w > 0) {
      this.spawnAcc = 0;
      const spr = new Sprite(this.assets.get('glow'));
      spr.anchor.set(0.5);
      spr.tint = Math.random() > 0.5 ? 0xffcf6a : 0xff8a5a;
      spr.blendMode = 'add';
      spr.eventMode = 'none';
      spr.scale.set(0.1 + Math.random() * 0.16);
      spr.x = Math.random() * this.w;
      spr.y = this.h + 10;
      this.emberLayer.addChild(spr);
      const max = 4 + Math.random() * 4;
      this.embers.push({ spr, vx: (Math.random() - 0.5) * 14, vy: 16 + Math.random() * 22, life: max, max });
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life -= dt;
      if (e.life <= 0) { this.emberLayer.removeChild(e.spr); e.spr.destroy(); this.embers.splice(i, 1); continue; }
      e.spr.x += (e.vx + Math.sin(this.t * 2 + e.life) * 6) * dt;
      e.spr.y -= e.vy * dt;
      e.spr.alpha = Math.min(1, e.life / e.max) * 0.5;
    }
  }
}
