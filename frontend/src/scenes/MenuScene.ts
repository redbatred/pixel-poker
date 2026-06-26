import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { AssetGenerator, PAL } from '../assets/AssetGenerator';
import { Card } from '../entities/Card';
import { PixiButton } from '../entities/Button';
import { AudioSystem } from '../systems/AudioSystem';
import { AnimationManager } from '../systems/AnimationManager';

interface Station {
  key: string;
  label: string;
  node: Container;
  animate: (dt: number, focused: boolean, t: number) => void;
}

const SPACING = 1000; // world distance between stations

// HSL (h in degrees, s/l in 0..1) → 0xRRGGBB, for colour-cycling visuals.
function hslToHex(h: number, s: number, l: number): number {
  h = (((h % 360) + 360) % 360) / 360;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number): number => {
    const k = (n + h * 12) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255);
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

// An interactive "casino lounge" main menu. Stations are laid out along a room;
// choosing an option pans/zooms a virtual camera to that station, and the focused
// object comes alive. The camera is implemented by transforming a world container.
export class MenuScene extends Container {
  public onPlay?: (mode: string, numBots: number) => void;
  private assets: AssetGenerator;
  private audio: AudioSystem;
  private anim: AnimationManager;

  private world: Container;
  private bg: Graphics;
  private stations: Station[] = [];
  private focusIndex = 0;

  // camera (current + target)
  private camX = 0; private camY = 0; private camScale = 1;
  private tgtX = 0; private tgtY = 0; private tgtScale = 1;

  // fixed overlay
  private overlay: Container;
  private titleText: Text;
  private stationLabel: Text;
  private hintText: Text;
  private leftArrow: PixiButton;
  private rightArrow: PixiButton;
  private dots: Graphics;

  private w = 0; private h = 0; private t = 0;
  private botCount = 4;
  private audioOn = true;

  // per-station live refs
  private fanCards: Card[] = [];
  private oppAvatars: Sprite[] = [];
  private oppCountText!: Text;
  private dealReadout!: Text;
  private jukeEq!: Graphics;
  private jukeDisc!: Container;
  private jukeBody!: Container;
  private jukeSpeaker!: Graphics;
  private audioGlow!: Sprite;
  private audioToggle!: PixiButton;
  private audioNotesLayer!: Container;
  private audioNotes: { spr: Text; vx: number; vy: number; life: number; max: number }[] = [];
  private audioNoteAcc = 0;
  private audioLevel = 0;

  constructor(assets: AssetGenerator, audio: AudioSystem, anim: AnimationManager) {
    super();
    this.assets = assets;
    this.audio = audio;
    this.anim = anim;

    this.world = new Container();
    this.addChild(this.world);
    this.bg = new Graphics();
    this.bg.eventMode = 'none';
    this.world.addChild(this.bg);

    this.buildDealStation();
    this.buildOpponentsStation();
    this.buildAudioStation();
    this.buildGuideStation();
    for (let i = 0; i < this.stations.length; i++) {
      const s = this.stations[i];
      s.node.x = i * SPACING;
      this.world.addChild(s.node);
    }
    this.drawRoom();

    // ---- fixed overlay UI ----
    this.overlay = new Container();
    this.addChild(this.overlay);

    this.titleText = new Text({
      text: 'PIXEL POKER',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 30, fontWeight: 'bold', fill: PAL.gold, letterSpacing: 3, stroke: { color: 0x2a1300, width: 5 } },
    });
    this.titleText.anchor.set(0.5);
    this.titleText.resolution = 2;
    this.overlay.addChild(this.titleText);

    this.stationLabel = new Text({
      text: '',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 24, fontWeight: 'bold', fill: 0xffffff, letterSpacing: 4, stroke: { color: 0x140d22, width: 5 } },
    });
    this.stationLabel.anchor.set(0.5);
    this.stationLabel.resolution = 2;
    this.overlay.addChild(this.stationLabel);

    this.hintText = new Text({
      text: '◄ ►  EXPLORE     ·     ENTER  DEAL',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 12, fill: 0x9b7ed0, letterSpacing: 1 },
    });
    this.hintText.anchor.set(0.5);
    this.hintText.resolution = 2;
    this.overlay.addChild(this.hintText);

    this.leftArrow = new PixiButton(assets, '◄', 54, 54, 'neutral');
    this.leftArrow.onClick = () => this.focus(this.focusIndex - 1);
    this.rightArrow = new PixiButton(assets, '►', 54, 54, 'neutral');
    this.rightArrow.onClick = () => this.focus(this.focusIndex + 1);
    this.overlay.addChild(this.leftArrow, this.rightArrow);

    this.dots = new Graphics();
    this.overlay.addChild(this.dots);

    this.focus(0, true);
  }

  // ---------- stations ----------
  private addStation(key: string, label: string, node: Container, animate: Station['animate']): void {
    this.stations.push({ key, label, node, animate });
  }

  private buildDealStation(): void {
    const node = new Container();
    // mini poker table
    const g = new Graphics();
    const rx = 240, ry = 132;
    g.ellipse(0, 60 + 12, rx + 26, ry + 26).fill({ color: 0x000000, alpha: 0.4 });
    g.ellipse(0, 60, rx + 22, ry + 22).fill(PAL.rail);
    g.ellipse(0, 60, rx + 10, ry + 10).fill(PAL.railHi);
    g.ellipse(0, 60, rx, ry).fill(PAL.feltDark);
    g.ellipse(0, 60, rx * 0.7, ry * 0.7).fill({ color: PAL.feltLight, alpha: 0.5 });
    g.ellipse(0, 60, rx, ry).stroke({ width: 2, color: 0x0c3a22 });
    node.addChild(g);
    // studs
    const studN = 30;
    for (let i = 0; i < studN; i++) {
      const a = (i / studN) * Math.PI * 2;
      const sp = new Sprite(this.assets.get('stud'));
      sp.anchor.set(0.5);
      sp.position.set(Math.cos(a) * (rx + 16), 60 + Math.sin(a) * (ry + 16));
      node.addChild(sp);
    }
    // a chip stack on felt
    const chips = new Graphics();
    for (let i = 0; i < 6; i++) chips.ellipse(0, 70 - i * 4, 16, 6).fill(i % 2 ? PAL.red : 0xf2f2f2);
    node.addChild(chips);

    // card fan above the table
    const deco: [number, number][] = [[14, 0], [13, 1], [14, 3], [12, 2], [11, 1]];
    for (let i = 0; i < deco.length; i++) {
      const card = new Card(deco[i][0], deco[i][1], this.assets);
      card.showFace();
      card.setBaseScale(0.92);
      card.position.set((i - 2) * 64, -70);
      card.rotation = (i - 2) * 0.12;
      node.addChild(card);
      this.fanCards.push(card);
    }

    // Local / Online buttons + readout (on the floor in front)
    const localBtn = new PixiButton(this.assets, 'PLAY LOCAL', 156, 54, 'gold');
    localBtn.position.set(-166, 185);
    localBtn.onClick = () => { this.audio.buttonClick(); this.onPlay?.('local', this.botCount); };
    const onlineBtn = new PixiButton(this.assets, 'PLAY ONLINE', 156, 54, 'primary');
    onlineBtn.position.set(10, 185);
    onlineBtn.onClick = () => { this.audio.buttonClick(); this.onPlay?.('online', this.botCount); };
    node.addChild(localBtn, onlineBtn);
    this.dealReadout = new Text({
      text: '', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 13, fill: 0xc9aaff, letterSpacing: 1 },
    });
    this.dealReadout.anchor.set(0.5);
    this.dealReadout.resolution = 2;
    this.dealReadout.position.set(0, 262);
    node.addChild(this.dealReadout);
    this.updateReadout();

    this.addStation('PLAY', 'TAKE A SEAT', node, (dt, focused, t) => {
      for (let i = 0; i < this.fanCards.length; i++) {
        const c = this.fanCards[i];
        c.y = -70 + Math.sin(t * 1.6 + i * 0.5) * (focused ? 7 : 2);
        c.rotation = (i - 2) * 0.12 + Math.sin(t * 0.8 + i) * (focused ? 0.03 : 0.01);
      }
    });
  }

  private buildOpponentsStation(): void {
    const node = new Container();
    // ledge
    const g = new Graphics();
    g.roundRect(-230, 96, 460, 20, 6).fill(PAL.rail);
    g.roundRect(-230, 96, 460, 6, 6).fill(PAL.railHi);
    node.addChild(g);
    // avatar lineup (max 8)
    for (let i = 0; i < 8; i++) {
      const av = new Sprite(this.assets.get(`avatar_${i}`));
      av.anchor.set(0.5, 1);
      av.scale.set(1.7);
      av.x = (i - 3.5) * 56;
      av.y = 100;
      node.addChild(av);
      this.oppAvatars.push(av);
    }
    // big count
    this.oppCountText = new Text({
      text: '4', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 64, fontWeight: 'bold', fill: 0xffffff, stroke: { color: 0x140d22, width: 6 } },
    });
    this.oppCountText.anchor.set(0.5);
    this.oppCountText.resolution = 2;
    this.oppCountText.position.set(0, -120);
    node.addChild(this.oppCountText);
    // -/+ buttons
    const minus = new PixiButton(this.assets, '−', 56, 56, 'neutral');
    minus.position.set(-120, -148);
    minus.onClick = () => { this.setBots(this.botCount - 1); this.audio.buttonClick(); };
    const plus = new PixiButton(this.assets, '+', 56, 56, 'neutral');
    plus.position.set(64, -148);
    plus.onClick = () => { this.setBots(this.botCount + 1); this.audio.buttonClick(); };
    node.addChild(minus, plus);

    this.addStation('OPPONENTS', 'THE TABLE', node, (dt, focused, t) => {
      for (let i = 0; i < this.oppAvatars.length; i++) {
        const av = this.oppAvatars[i];
        const active = i < this.botCount;
        av.visible = active;
        if (active) av.y = 100 + Math.sin(t * 2 + i * 0.7) * (focused ? 6 : 2);
      }
    });
    this.refreshOpponents();
  }

  private buildAudioStation(): void {
    const node = new Container();

    // soft reactive glow behind the cabinet
    this.audioGlow = new Sprite(this.assets.get('glow'));
    this.audioGlow.anchor.set(0.5);
    this.audioGlow.tint = 0xff4f9d;
    this.audioGlow.blendMode = 'add';
    this.audioGlow.alpha = 0.2;
    this.audioGlow.scale.set(4, 4);
    this.audioGlow.position.set(0, -40);
    node.addChild(this.audioGlow);

    // the cabinet body (bounces with the beat)
    this.jukeBody = new Container();
    node.addChild(this.jukeBody);
    const g = new Graphics();
    g.roundRect(-70, -140, 140, 250, 14).fill(0x3a1d2a);
    g.roundRect(-70, -140, 140, 250, 14).stroke({ width: 3, color: 0xc4708e });
    g.roundRect(-62, -150, 124, 24, 10).fill(0x5a2a3e);
    g.roundRect(-58, -120, 116, 70, 8).fill(0x0b0710);
    g.roundRect(-58, -120, 116, 70, 8).stroke({ width: 2, color: 0x24405a });
    g.roundRect(-58, -36, 116, 90, 8).fill(0x241019);
    for (let r = 0; r < 6; r++) g.rect(-50, -28 + r * 13, 100, 4).fill({ color: 0x4a2030, alpha: 0.9 });
    g.roundRect(-70, -52, 140, 6, 2).fill(PAL.gold);
    this.jukeBody.addChild(g);
    // pulsing speaker cone (lower grille)
    this.jukeSpeaker = new Graphics();
    this.jukeBody.addChild(this.jukeSpeaker);
    // EQ bars in the screen
    this.jukeEq = new Graphics();
    this.jukeBody.addChild(this.jukeEq);
    // spinning record on top
    this.jukeDisc = new Container();
    const disc = new Graphics();
    disc.circle(0, 0, 26).fill(0x16131f);
    disc.circle(0, 0, 26).stroke({ width: 2, color: 0x4a3a6e });
    disc.circle(0, 0, 16).stroke({ width: 1, color: 0x2a2440 });
    disc.circle(0, 0, 8).fill(PAL.gold);
    disc.rect(-1.5, -26, 3, 16).fill({ color: 0xff4f9d, alpha: 0.9 });
    this.jukeDisc.addChild(disc);
    this.jukeDisc.position.set(0, -185);
    this.jukeBody.addChild(this.jukeDisc);

    // floating musical notes
    this.audioNotesLayer = new Container();
    node.addChild(this.audioNotesLayer);

    // toggle — controls the background music
    this.audioToggle = new PixiButton(this.assets, this.audio.isMusicOn() ? 'MUSIC: ON' : 'MUSIC: OFF', 180, 50, this.audio.isMusicOn() ? 'primary' : 'neutral');
    this.audioToggle.position.set(-90, 150);
    this.audioToggle.onClick = () => {
      const on = this.audio.toggleMusic();
      this.audioToggle.setText(on ? 'MUSIC: ON' : 'MUSIC: OFF');
      this.audioToggle.setVariant(on ? 'primary' : 'neutral');
      this.audio.buttonClick();
    };
    node.addChild(this.audioToggle);

    this.addStation('AUDIO', 'THE JUKEBOX', node, (dt, focused, t) => this.animateJukebox(dt, focused, t));
  }

  private animateJukebox(dt: number, focused: boolean, t: number): void {
    const on = this.audio.isMusicOn();
    const bars = 11;
    const spectrum = this.audio.getMusicLevels(bars);
    let spSum = 0; for (const v of spectrum) spSum += v;
    // synthetic motion so the EQ always looks alive while music is "on"
    const synthOn = on ? 1 : 0;

    // smoothed overall energy
    const target = on ? Math.max(spSum / bars, 0.18 + 0.16 * Math.abs(Math.sin(t * 3.3))) : 0;
    this.audioLevel += (target - this.audioLevel) * Math.min(1, dt * 9);

    // EQ
    const eq = this.jukeEq;
    eq.clear();
    const bw = 7, gap = 3, total = bars * bw + (bars - 1) * gap, x0 = -total / 2;
    for (let i = 0; i < bars; i++) {
      const synth = 0.18 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin(t * (5 + i * 0.6) + i), 1.5);
      const lv = on ? Math.max(spectrum[i], synth * 0.7) : 0.04;
      const hgt = 5 + lv * 58;
      const hue = (t * 60 + i * 28) % 360;
      eq.roundRect(x0 + i * (bw + gap), -52 - hgt, bw, hgt, 2).fill(hslToHex(hue, 0.75, 0.58));
    }

    // record spins faster with energy
    this.jukeDisc.rotation += dt * (1 + (on ? 4 + this.audioLevel * 14 : 0));

    // cabinet bounce + tilt to the beat
    this.jukeBody.y = -this.audioLevel * 10;
    this.jukeBody.scale.set(1 + this.audioLevel * 0.05, 1 + this.audioLevel * 0.07);
    this.jukeBody.rotation = Math.sin(t * 5) * this.audioLevel * 0.03;

    // glow pulses + cycles colour
    this.audioGlow.alpha = (on ? 0.18 : 0.05) + this.audioLevel * 0.55;
    this.audioGlow.tint = hslToHex((t * 40) % 360, 0.7, 0.6);
    this.audioGlow.scale.set(4 + this.audioLevel * 1.2);

    // speaker cone pulse
    const sp = this.jukeSpeaker;
    sp.clear();
    const r = 22 + this.audioLevel * 10;
    sp.circle(0, 18, r).stroke({ width: 3, color: 0xff7ab0, alpha: 0.25 + this.audioLevel * 0.5 });
    sp.circle(0, 18, r * 0.6).fill({ color: 0xff4f9d, alpha: this.audioLevel * 0.3 });

    // floating notes
    if (on && synthOn) {
      this.audioNoteAcc += dt;
      const spawnEvery = focused ? 0.32 - this.audioLevel * 0.18 : 0.7;
      if (this.audioNoteAcc > spawnEvery && this.audioNotes.length < 18) {
        this.audioNoteAcc = 0;
        const glyph = Math.random() > 0.5 ? '♪' : '♫';
        const spr = new Text({ text: glyph, style: { fontFamily: 'Georgia, serif', fontSize: 22 + Math.random() * 14, fontWeight: 'bold', fill: hslToHex(Math.random() * 360, 0.7, 0.65) } });
        spr.anchor.set(0.5);
        spr.x = (Math.random() - 0.5) * 70;
        spr.y = -150;
        this.audioNotesLayer.addChild(spr);
        const max = 1.6 + Math.random() * 1.2;
        this.audioNotes.push({ spr, vx: (Math.random() - 0.5) * 30, vy: 44 + Math.random() * 34, life: max, max });
      }
    }
    for (let i = this.audioNotes.length - 1; i >= 0; i--) {
      const nt = this.audioNotes[i];
      nt.life -= dt;
      if (nt.life <= 0) { this.audioNotesLayer.removeChild(nt.spr); nt.spr.destroy(); this.audioNotes.splice(i, 1); continue; }
      nt.spr.x += (nt.vx + Math.sin(t * 3 + nt.life * 4) * 16) * dt;
      nt.spr.y -= nt.vy * dt;
      nt.spr.alpha = Math.min(1, nt.life / nt.max) * 0.9;
      nt.spr.rotation = Math.sin(t * 2 + nt.life) * 0.3;
    }
  }

  private buildGuideStation(): void {
    const node = new Container();
    const w = 360, h = 320;
    const g = new Graphics();
    g.roundRect(-w / 2 - 8, -h / 2 - 8, w + 16, h + 16, 10).fill(0x3a2a14);
    g.roundRect(-w / 2 - 8, -h / 2 - 8, w + 16, h + 16, 10).stroke({ width: 3, color: PAL.goldDeep });
    g.roundRect(-w / 2, -h / 2, w, h, 6).fill(0x161024);
    node.addChild(g);
    const title = new Text({ text: 'HAND RANKINGS', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 18, fontWeight: 'bold', fill: PAL.gold, letterSpacing: 2 } });
    title.anchor.set(0.5); title.resolution = 2; title.position.set(0, -h / 2 + 22);
    node.addChild(title);
    const ranks = ['Royal Flush', 'Straight Flush', 'Four of a Kind', 'Full House', 'Flush', 'Straight', 'Three of a Kind', 'Two Pair', 'One Pair', 'High Card'];
    for (let i = 0; i < ranks.length; i++) {
      const row = new Text({ text: `${i + 1}.  ${ranks[i]}`, style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 15, fill: i < 3 ? 0xffd0e8 : 0xd8d0ea } });
      row.anchor.set(0, 0.5); row.resolution = 2;
      row.position.set(-w / 2 + 26, -h / 2 + 58 + i * 25);
      node.addChild(row);
    }
    const glint = new Graphics();
    node.addChild(glint);
    this.addStation('GUIDE', 'HOW TO PLAY', node, (dt, focused, t) => {
      glint.clear();
      if (!focused) return;
      const p = (t * 0.35) % 2.6;
      if (p < 1) { const gx = -w / 2 + p * w; glint.poly([gx - 10, -h / 2, gx + 10, -h / 2, gx, h / 2]).fill({ color: 0xffffff, alpha: 0.06 }); }
    });
  }

  private drawRoom(): void {
    const g = this.bg;
    g.clear();
    const x0 = -SPACING, x1 = (this.stations.length - 1) * SPACING + SPACING;
    const wallTop = -460, floorY = -60, bottom = 520;
    // wall
    g.rect(x0, wallTop, x1 - x0, floorY - wallTop).fill(0x191325);
    for (let x = x0; x < x1; x += 30) g.rect(x, wallTop, 15, floorY - wallTop).fill({ color: 0xffffff, alpha: 0.015 });
    g.rect(x0, floorY - 10, x1 - x0, 6).fill(0x2c2138);
    g.rect(x0, floorY - 4, x1 - x0, 8).fill(0x120c1d);
    // floor
    g.rect(x0, floorY, x1 - x0, bottom - floorY).fill(0x241a20);
    for (let i = 0; i < 18; i++) {
      const yy = floorY + Math.pow(i / 18, 1.5) * (bottom - floorY);
      g.rect(x0, yy, x1 - x0, 2).fill({ color: 0x000000, alpha: 0.12 });
    }
    // pools of light on the floor directly under each station's object
    for (let i = 0; i < this.stations.length; i++) {
      g.ellipse(i * SPACING, 170, 330, 86).fill({ color: 0xffe6a0, alpha: 0.06 });
      g.ellipse(i * SPACING, 178, 230, 54).fill({ color: 0xffe6a0, alpha: 0.05 });
    }
  }

  // ---------- interaction / data ----------
  private setBots(n: number): void {
    this.botCount = Math.max(1, Math.min(8, n));
    this.refreshOpponents();
    this.updateReadout();
  }

  private refreshOpponents(): void {
    if (this.oppCountText) this.oppCountText.text = `${this.botCount}`;
  }

  private updateReadout(): void {
    if (this.dealReadout) this.dealReadout.text = `VS ${this.botCount} OPPONENTS  ·  $1,000 STACK`;
  }

  public focus(index: number, instant = false): void {
    this.focusIndex = Math.max(0, Math.min(this.stations.length - 1, index));
    for (let i = 0; i < this.stations.length; i++) {
      this.stations[i].node.interactiveChildren = i === this.focusIndex;
    }
    this.stationLabel.text = this.stations[this.focusIndex].label;
    this.recomputeCam();
    if (instant) { this.camX = this.tgtX; this.camY = this.tgtY; this.camScale = this.tgtScale; this.applyCam(); }
    this.audio.buttonClick();
    this.drawDots();
  }

  public keyNav(key: string): void {
    if (key === 'arrowleft') this.focus(this.focusIndex - 1);
    else if (key === 'arrowright') this.focus(this.focusIndex + 1);
    else if (key === 'enter') this.onPlay?.('local', this.botCount);
  }

  private recomputeCam(): void {
    // Landscape phones are short — reference a smaller design height so the
    // station isn't shrunk to a cramped size, and lift the camera so the
    // buttons/readout (which sit below the station origin) stay on-screen.
    const landscapeMobile = this.h < 560 && this.w > this.h;
    const refH = landscapeMobile ? 540 : 720;
    const focusScale = Math.max(0.5, Math.min(1.25, Math.min(this.w / 1040, this.h / refH)));
    this.tgtScale = focusScale;
    this.tgtX = this.w / 2 - this.focusIndex * SPACING * focusScale;
    this.tgtY = (landscapeMobile ? this.h * 0.42 : this.h * 0.52) - (landscapeMobile ? focusScale * 40 : 0);
  }

  private applyCam(): void {
    this.world.scale.set(this.camScale);
    this.world.x = this.camX;
    this.world.y = this.camY;
  }

  private drawDots(): void {
    const g = this.dots;
    g.clear();
    const n = this.stations.length;
    const gap = 22;
    const startX = this.w / 2 - ((n - 1) * gap) / 2;
    const y = this.h - 44;
    for (let i = 0; i < n; i++) {
      const on = i === this.focusIndex;
      g.circle(startX + i * gap, y, on ? 6 : 4).fill({ color: on ? PAL.gold : 0x5a4a7e, alpha: on ? 1 : 0.7 });
    }
  }

  public layout(width: number, height: number): void {
    this.w = width; this.h = height;
    this.titleText.position.set(width / 2, 34);
    this.stationLabel.position.set(width / 2, 70);
    this.hintText.position.set(width / 2, height - 70);
    this.leftArrow.position.set(20, height / 2 - 27);
    this.rightArrow.position.set(width - 74, height / 2 - 27);
    this.recomputeCam();
    this.camX = this.tgtX; this.camY = this.tgtY; this.camScale = this.tgtScale;
    this.applyCam();
    this.drawDots();
  }

  public update(dt: number): void {
    this.t += dt;
    // smooth camera follow
    const k = Math.min(1, dt * 6);
    this.camX += (this.tgtX - this.camX) * k;
    this.camY += (this.tgtY - this.camY) * k;
    this.camScale += (this.tgtScale - this.camScale) * k;
    this.applyCam();
    // dim unfocused stations
    for (let i = 0; i < this.stations.length; i++) {
      const s = this.stations[i];
      const focused = i === this.focusIndex;
      s.node.alpha += ((focused ? 1 : 0.4) - s.node.alpha) * k;
      s.animate(dt, focused, this.t);
    }
    // arrow availability
    this.leftArrow.setEnabled(this.focusIndex > 0);
    this.rightArrow.setEnabled(this.focusIndex < this.stations.length - 1);
  }
}
