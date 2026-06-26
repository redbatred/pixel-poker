import { Container, Graphics, Sprite, Text, TilingSprite } from 'pixi.js';
import { AssetGenerator, PAL } from '../assets/AssetGenerator';
import { Card } from '../entities/Card';
import { ChipStack } from '../entities/ChipStack';
import { ParticleSystem } from '../entities/ParticleSystem';
import { PixiButton } from '../entities/Button';
import { PlayerSeat } from '../entities/PlayerSeat';
import { RoomAmbiance } from '../entities/RoomAmbiance';
import { AudioSystem } from '../systems/AudioSystem';
import { AnimationManager, Easings } from '../systems/AnimationManager';
import { Layout, LayoutManager } from '../systems/LayoutManager';
import { TableState, HandResult, Card as CardData } from '../types';

export class GameScene extends Container {
  public onAction?: (action: string, amount: number) => void;
  public onNextHand?: () => void;
  public onExit?: () => void;
  public onEmote?: (emoji: string) => void;
  private emoteBar!: Container;
  private dealerPuck!: Sprite;
  private dealerPuckSeat = -1;
  private shakeT = 0;
  private shakeMag = 0;
  private sliderW = 320;
  private presetsAllowed = true;

  private assets: AssetGenerator;
  private audio: AudioSystem;
  private anim: AnimationManager;
  private layoutMgr: LayoutManager;
  private layout!: Layout;

  private room: RoomAmbiance;
  private tableBase: Graphics;
  private felt: TilingSprite;
  private feltMask: Graphics;
  private tableTop: Graphics;
  private studsLayer: Container;
  private deck: Container;
  private deckPos = { x: 0, y: 0 };
  private flyingCards: Card[] = [];
  private chipFlyLayer: Container;
  private dealing = false;
  private dealId = 0;
  private winShown = false;
  private seats: PlayerSeat[] = [];
  private communityCards: Card[] = [];
  private potStack: ChipStack;
  private potPanel: Graphics;
  private potLabel: Text;
  private messageText: Text;
  private stagePill: Graphics;
  private stageText: Text;
  private handNumText: Text;
  private handHintText: Text;
  private winnerBanner: Container;
  private winnerBannerBg: Graphics;
  private winnerBannerText: Text;
  private winnerSubText: Text;

  private controlBar: Graphics;
  private foldBtn: PixiButton;
  private checkBtn: PixiButton;
  private callBtn: PixiButton;
  private raiseBtn: PixiButton;
  private allinBtn: PixiButton;
  private nextHandBtn: PixiButton;
  private rebuyBtn!: PixiButton;
  private rematchBtn!: PixiButton;
  public onRematch?: () => void;
  public onRebuy?: () => void;
  private exitBtn: PixiButton;
  private raiseSlider: Graphics;
  private raiseSliderFill: Graphics;
  private raiseKnob: Graphics;
  private raiseAmountText: Text;
  private raiseAmount = 0;
  private isDraggingSlider = false;
  private presets: PixiButton[] = [];
  private potAmount = 0;

  private particles: ParticleSystem;
  private state?: TableState;
  private mySeat = 0;
  private isMyTurn = false;
  private toCall = 0;
  private minRaise = 0;
  private maxBet = 0;
  private timer = 0;
  private timerActive = false;

  private prevStage = 'idle';
  private prevActionSeat = -1;
  private activeSeat = -1;
  private activeElapsed = 0;

  constructor(assets: AssetGenerator, audio: AudioSystem, anim: AnimationManager, layoutMgr: LayoutManager) {
    super();
    this.assets = assets;
    this.audio = audio;
    this.anim = anim;
    this.layoutMgr = layoutMgr;

    // Ambient room life (behind everything)
    this.room = new RoomAmbiance(assets, audio);
    this.addChild(this.room);

    // Table layers
    this.tableBase = new Graphics();
    this.addChild(this.tableBase);
    this.felt = new TilingSprite({ texture: assets.get('felt'), width: 10, height: 10 });
    this.felt.alpha = 0.5;
    this.addChild(this.felt);
    this.feltMask = new Graphics();
    this.addChild(this.feltMask);
    this.felt.mask = this.feltMask;
    this.tableTop = new Graphics();
    this.addChild(this.tableTop);
    this.studsLayer = new Container();
    this.addChild(this.studsLayer);

    // Deck of cards resting on the table (the deal flies out of it)
    this.deck = new Container();
    this.deck.visible = false;
    for (let i = 0; i < 6; i++) {
      const s = new Sprite(assets.get('cardBack'));
      s.anchor.set(0.5);
      s.x = i * 0.5;
      s.y = -i * 1.4;
      this.deck.addChild(s);
    }
    this.addChild(this.deck);

    // Pot (the chip stack's own amount label is hidden — we show a styled
    // "POT $x" label separately so the two don't overlap).
    this.potStack = new ChipStack(assets);
    this.potStack.setLabelVisible(false);
    this.addChild(this.potStack);
    this.potPanel = new Graphics();
    this.addChild(this.potPanel);
    this.potLabel = new Text({
      text: 'POT $0',
      style: {
        fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 18, fill: PAL.gold,
        align: 'center', fontWeight: 'bold', stroke: { color: 0x000000, width: 4 },
      },
    });
    this.potLabel.anchor.set(0.5);
    this.potLabel.resolution = 2;
    this.addChild(this.potLabel);

    this.stagePill = new Graphics();
    this.addChild(this.stagePill);
    this.stageText = new Text({
      text: '',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 15, fill: 0xc9aaff, align: 'center', fontWeight: 'bold', letterSpacing: 2 },
    });
    this.stageText.anchor.set(0.5);
    this.stageText.resolution = 2;
    this.addChild(this.stageText);

    this.handNumText = new Text({
      text: '',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 12, fill: 0x7a6a9e, align: 'center' },
    });
    this.handNumText.anchor.set(0.5);
    this.handNumText.resolution = 2;
    this.addChild(this.handNumText);

    // "Your current hand" readout (post-flop), shown above the control deck.
    this.handHintText = new Text({
      text: '',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 15, fill: PAL.gold, fontWeight: 'bold', letterSpacing: 1, stroke: { color: 0x000000, width: 4 } },
    });
    this.handHintText.anchor.set(0.5);
    this.handHintText.resolution = 2;
    this.addChild(this.handHintText);

    this.messageText = new Text({
      text: '',
      style: {
        fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 16, fill: 0xffffff,
        align: 'center', stroke: { color: 0x000000, width: 4 },
      },
    });
    this.messageText.anchor.set(0.5);
    this.messageText.resolution = 2;
    this.addChild(this.messageText);

    // Seats
    for (let i = 0; i < 9; i++) {
      const seat = new PlayerSeat(i, assets);
      this.addChild(seat);
      this.seats.push(seat);
    }

    // Particles
    this.particles = new ParticleSystem(assets);
    this.addChild(this.particles);

    // Flying chips (bets to pot, pot to winner)
    this.chipFlyLayer = new Container();
    this.chipFlyLayer.eventMode = 'none';
    this.addChild(this.chipFlyLayer);

    // Control deck (HUD panel behind the action bar)
    this.controlBar = new Graphics();
    this.addChild(this.controlBar);

    // Action buttons
    this.foldBtn = new PixiButton(assets, 'FOLD', 90, 38, 'danger');
    this.foldBtn.onClick = () => { this.audio.fold(); this.commit('fold', 0); };
    this.checkBtn = new PixiButton(assets, 'CHECK', 90, 38, 'neutral');
    this.checkBtn.onClick = () => { this.audio.check(); this.commit('check', 0); };
    this.callBtn = new PixiButton(assets, 'CALL', 90, 38, 'primary');
    this.callBtn.onClick = () => { this.audio.chipBet(); this.commit('call', this.toCall); };
    this.raiseBtn = new PixiButton(assets, 'RAISE', 90, 38, 'gold');
    this.raiseBtn.onClick = () => { this.audio.raise(); this.commit('raise', this.raiseAmount); };
    this.allinBtn = new PixiButton(assets, 'ALL-IN', 90, 38, 'gold');
    this.allinBtn.onClick = () => { this.audio.raise(); this.commit('allin', 0); };
    this.addChild(this.foldBtn, this.checkBtn, this.callBtn, this.raiseBtn, this.allinBtn);

    this.nextHandBtn = new PixiButton(assets, 'NEXT HAND', 160, 44, 'gold');
    this.nextHandBtn.onClick = () => { this.audio.buttonClick(); this.onNextHand?.(); };
    this.nextHandBtn.visible = false;
    this.addChild(this.nextHandBtn);

    this.rebuyBtn = new PixiButton(assets, 'REBUY $1000', 160, 44, 'primary');
    this.rebuyBtn.onClick = () => { this.audio.buttonClick(); this.onRebuy?.(); };
    this.rebuyBtn.visible = false;
    this.addChild(this.rebuyBtn);

    this.rematchBtn = new PixiButton(assets, 'REMATCH', 160, 44, 'gold');
    this.rematchBtn.onClick = () => { this.audio.buttonClick(); this.onRematch?.(); };
    this.rematchBtn.visible = false;
    this.addChild(this.rematchBtn);

    this.exitBtn = new PixiButton(assets, 'EXIT', 70, 32, 'neutral');
    this.exitBtn.onClick = () => { this.audio.buttonClick(); this.onExit?.(); };
    this.addChild(this.exitBtn);

    // Raise slider
    this.raiseSlider = new Graphics();
    this.raiseSlider.eventMode = 'static';
    this.raiseSlider.cursor = 'pointer';
    this.addChild(this.raiseSlider);
    this.raiseSliderFill = new Graphics();
    this.addChild(this.raiseSliderFill);
    this.raiseKnob = new Graphics();
    this.addChild(this.raiseKnob);
    this.raiseAmountText = new Text({
      text: '$0',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 13, fill: PAL.gold, fontWeight: 'bold', stroke: { color: 0x000000, width: 3 } },
    });
    this.raiseAmountText.anchor.set(0.5);
    this.raiseAmountText.resolution = 2;
    this.addChild(this.raiseAmountText);

    this.raiseSlider.on('pointerdown', (e: any) => { this.isDraggingSlider = true; this.updateSliderFromPointer(e.global.x); });
    this.raiseSlider.on('globalpointermove', (e: any) => { if (this.isDraggingSlider) this.updateSliderFromPointer(e.global.x); });
    this.raiseSlider.on('pointerup', () => { this.isDraggingSlider = false; });
    this.raiseSlider.on('pointerupoutside', () => { this.isDraggingSlider = false; });

    // Bet-size presets
    const presetDefs: [string, () => number][] = [
      ['½ POT', () => this.toCall + Math.round(this.potAmount / 2)],
      ['POT', () => this.toCall + this.potAmount],
      ['MAX', () => this.maxBet],
    ];
    for (const [label, calc] of presetDefs) {
      const b = new PixiButton(assets, label, 70, 26, 'neutral');
      b.onClick = () => { this.audio.buttonClick(); this.setRaiseAmount(calc()); };
      this.presets.push(b);
      this.addChild(b);
    }

    // Single dealer button that slides between seats.
    this.dealerPuck = new Sprite(assets.get('dealer'));
    this.dealerPuck.anchor.set(0.5);
    this.dealerPuck.visible = false;
    this.addChild(this.dealerPuck);

    // Emote bar (vertical column on the right edge)
    this.emoteBar = new Container();
    const emojis = ['👍', '😎', '😂', '😱', '🤔', '🔥'];
    for (let i = 0; i < emojis.length; i++) {
      const btn = new Container();
      btn.eventMode = 'static';
      btn.cursor = 'pointer';
      const bg = new Graphics();
      bg.circle(0, 0, 18).fill({ color: 0x1a1330, alpha: 0.9 });
      bg.circle(0, 0, 18).stroke({ width: 2, color: PAL.railHi });
      const t = new Text({ text: emojis[i], style: { fontFamily: 'Georgia, serif', fontSize: 20 } });
      t.anchor.set(0.5);
      btn.addChild(bg, t);
      btn.y = i * 42;
      const e = emojis[i];
      btn.on('pointertap', () => { this.audio.buttonClick(); this.onEmote?.(e); });
      btn.on('pointerover', () => { bg.tint = 0xffffff; });
      btn.on('pointerout', () => { bg.tint = 0xcfc6e0; });
      bg.tint = 0xcfc6e0;
      this.emoteBar.addChild(btn);
    }
    this.addChild(this.emoteBar);

    // Winner banner (hidden until showdown)
    this.winnerBanner = new Container();
    this.winnerBanner.visible = false;
    this.winnerBannerBg = new Graphics();
    this.winnerBannerText = new Text({
      text: '', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 30, fontWeight: 'bold', fill: PAL.gold, letterSpacing: 2, stroke: { color: 0x2a1300, width: 6 } },
    });
    this.winnerBannerText.anchor.set(0.5);
    this.winnerBannerText.resolution = 2;
    this.winnerSubText = new Text({
      text: '', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 16, fontWeight: 'bold', fill: 0xffffff, letterSpacing: 1 },
    });
    this.winnerSubText.anchor.set(0.5);
    this.winnerSubText.resolution = 2;
    this.winnerBanner.addChild(this.winnerBannerBg, this.winnerBannerText, this.winnerSubText);
    this.addChild(this.winnerBanner);
  }

  private setRaiseAmount(amount: number): void {
    const lo = this.toCall + this.minRaise;
    this.raiseAmount = Math.max(lo, Math.min(this.maxBet, Math.round(amount)));
    this.raiseBtn.setText(`RAISE $${this.raiseAmount}`);
    this.updateSliderFill();
  }

  public layout_(): void {
    this.layout = this.layoutMgr.compute();
    const l = this.layout;
    const cx = l.centerX, cy = l.centerY;
    const rx = l.tableRadiusX, ry = l.tableRadiusY;

    this.room.layout(l.width, l.height, cx, cy, ry);
    this.drawTable(cx, cy, rx, ry);

    // Seats
    for (let i = 0; i < this.seats.length; i++) {
      const s = this.seats[i];
      const sl = l.seats[i];
      s.x = sl.x;
      s.y = sl.y;
      s.scale.set(sl.scale);
    }

    // Stage + hand info pinned to the very top edge, clear of the seats.
    this.stageText.x = cx;
    this.stageText.y = l.isMobile ? 15 : 24;
    this.handNumText.x = cx;
    this.handNumText.y = l.isMobile ? 32 : 46;

    // Pot label high in the felt; the chip pile sits well below it (the badge
    // and chips never overlap).
    const potY = cy - ry * 0.56;
    this.potLabel.x = cx;
    this.potLabel.y = potY;
    this.potStack.x = cx;
    this.potStack.y = potY + 42;

    // Status message sits in the lower felt, above the human seat.
    this.messageText.x = cx;
    this.messageText.y = cy + ry * 0.54;

    this.layoutCommunityCards();

    // ---- Bottom control deck (fills the reserved controlsTop..bottom band) ----
    const deckTop = l.controlsTop;
    const deckH = l.height - deckTop;
    const deckW = Math.min(l.width - (l.isMobile ? 8 : 40), l.isMobile ? 480 : 560);
    const deckLeft = cx - deckW / 2;
    this.controlBar.clear();
    this.controlBar.roundRect(deckLeft, deckTop, deckW, deckH + 10, 18).fill({ color: 0x120c1f, alpha: 0.9 });
    this.controlBar.roundRect(deckLeft, deckTop, deckW, 16, 18).fill({ color: 0xffffff, alpha: 0.03 });
    this.controlBar.roundRect(deckLeft, deckTop, deckW, deckH + 10, 18).stroke({ width: 2, color: PAL.railHi });

    const innerW = deckW - (l.isMobile ? 14 : 30);
    // Action buttons row at the very bottom: [FOLD] [CHECK/CALL] [RAISE] [ALL-IN]
    const btnY = l.buttonBarY;
    const gap = l.isMobile ? 7 : 14;
    const slots = 4;
    const btnW = (innerW - gap * (slots - 1)) / slots;
    const startX = cx - innerW / 2;
    const slotX = (i: number) => startX + i * (btnW + gap);
    this.foldBtn.x = slotX(0);
    this.checkBtn.x = slotX(1);
    this.callBtn.x = slotX(1);
    this.raiseBtn.x = slotX(2);
    this.allinBtn.x = slotX(3);
    for (const b of [this.foldBtn, this.checkBtn, this.callBtn, this.raiseBtn, this.allinBtn]) {
      b.y = btnY;
      b.bg.width = btnW;
    }

    // Bet-size presets + slider live between the deck top and the buttons.
    // Presets are dropped in landscape-mobile where vertical space is scarce.
    this.presetsAllowed = !l.isMobile || l.isPortrait;
    this.sliderW = Math.min(innerW, l.isMobile ? 240 : 340);
    const pGap = 8;
    const pW = (this.sliderW - pGap * 2) / 3;
    const presetX = cx - this.sliderW / 2;
    const presetY = deckTop + (l.isMobile ? 8 : 12);
    for (let i = 0; i < this.presets.length; i++) {
      this.presets[i].x = presetX + i * (pW + pGap);
      this.presets[i].y = presetY;
      this.presets[i].bg.width = pW;
    }
    this.drawSlider();

    // End-of-hand buttons share the action-row slot (centred).
    const eobX = cx - 80;
    this.nextHandBtn.x = eobX; this.nextHandBtn.y = btnY - 2;
    this.rebuyBtn.x = eobX; this.rebuyBtn.y = btnY - 2;
    this.rematchBtn.x = eobX; this.rematchBtn.y = btnY - 2;

    // Exit button (compact on mobile), pinned top-right.
    const exW = l.isMobile ? 54 : 70;
    this.exitBtn.bg.width = exW;
    this.exitBtn.x = l.width - exW - 10;
    this.exitBtn.y = 10;

    this.layoutEmoteBar(l);

    // "Your hand" readout: above the deck normally, but tucked INSIDE the deck
    // in landscape-mobile (no presets there) so it clears the low bottom seat.
    this.handHintText.x = cx;
    this.handHintText.y = (l.isMobile && !l.isPortrait) ? deckTop + 14 : deckTop - (l.isMobile ? 11 : 16);
    this.handHintText.style.fontSize = l.isMobile ? 13 : 15;

    // Winner banner, floated near the top (above the table).
    this.winnerBanner.position.set(cx, Math.max(l.topBarH + 28, cy - ry - 8));
    const bScale = l.isMobile ? 0.66 : 1;
    this.winnerBannerText.scale.set(bScale);
    this.winnerSubText.scale.set(bScale);
    const bw = Math.min(l.width - 24, l.isMobile ? 330 : 460);
    const bh = l.isMobile ? 74 : 104;
    this.winnerBannerBg.clear();
    this.winnerBannerBg.roundRect(-bw / 2, -bh / 2, bw, bh, 16).fill({ color: 0x140d22, alpha: 0.92 });
    this.winnerBannerBg.roundRect(-bw / 2, -bh / 2, bw, bh, 16).stroke({ width: 3, color: PAL.gold });
    this.winnerBannerBg.roundRect(-bw / 2 + 5, -bh / 2 + 5, bw - 10, bh - 10, 13).stroke({ width: 1, color: 0xfff1b0, alpha: 0.5 });
    this.winnerBannerText.y = l.isMobile ? -10 : -14;
    this.winnerSubText.y = l.isMobile ? 16 : 22;

    this.drawBadges();
    this.positionDeck();
    if (this.state) this.refreshSeats();
  }

  // Rest the deck near the upper-right felt edge, clear of the pot, the
  // community row and the players' cards.
  private positionDeck(): void {
    const l = this.layout;
    const dx = l.centerX + l.tableRadiusX * 0.6;
    const dy = l.centerY - l.tableRadiusY * 0.52;
    this.deckPos = { x: dx, y: dy };
    this.deck.position.set(dx, dy);
    this.deck.scale.set(Math.min(l.cardScale, 1.1) * 0.6);
    this.deck.visible = !!this.state && this.state.stage !== 'idle';
  }

  private drawTable(cx: number, cy: number, rx: number, ry: number): void {
    const g = this.tableBase;
    const TAU = Math.PI * 2;
    const railW = this.layout.isMobile ? 22 : 32;
    const oRx = rx + railW, oRy = ry + railW;
    g.clear();

    // Soft layered drop shadow
    for (let i = 0; i < 4; i++) {
      g.ellipse(cx, cy + 16 + i * 3, oRx + 12 - i * 2, oRy + 12 - i * 2).fill({ color: 0x000000, alpha: 0.12 });
    }
    // Beveled rail: dark outer edge → body → top highlight → inner shadow
    g.ellipse(cx, cy, oRx, oRy).fill(0x0e0a16);
    g.ellipse(cx, cy, oRx - 2, oRy - 2).fill(0x2a1f3c);
    g.ellipse(cx, cy, oRx - 6, oRy - 6).fill(PAL.rail);
    g.ellipse(cx, cy, oRx - 9, oRy - 9).fill(PAL.railHi);
    g.ellipse(cx, cy, oRx - 13, oRy - 13).fill(PAL.rail);
    g.ellipse(cx, cy, rx + 7, ry + 7).fill(0x161024);
    // Neon rim glow
    for (let i = 0; i < 3; i++) {
      g.ellipse(cx, cy, rx + 5 + i * 3, ry + 5 + i * 3).stroke({ width: 3, color: PAL.rim, alpha: 0.18 - i * 0.05 });
    }
    // Felt with radial brightening toward the lit center
    g.ellipse(cx, cy, rx, ry).fill(PAL.feltDark);
    g.ellipse(cx, cy, rx * 0.84, ry * 0.84).fill({ color: PAL.feltLight, alpha: 0.42 });
    g.ellipse(cx, cy, rx * 0.58, ry * 0.58).fill({ color: PAL.feltLight, alpha: 0.5 });
    g.ellipse(cx, cy, rx * 0.32, ry * 0.32).fill({ color: 0x3da265, alpha: 0.5 });
    // Inner shadow ring where felt meets the rail
    g.ellipse(cx, cy, rx, ry).stroke({ width: 12, color: 0x06180e, alpha: 0.35, alignment: 0 });
    g.ellipse(cx, cy, rx, ry).stroke({ width: 2, color: 0x0c3a22 });

    // Felt noise overlay, clipped to the felt
    this.felt.x = cx - rx;
    this.felt.y = cy - ry;
    this.felt.width = rx * 2;
    this.felt.height = ry * 2;
    this.feltMask.clear();
    this.feltMask.ellipse(cx, cy, rx, ry).fill(0xffffff);

    // Betting line (dashed) + rim highlight
    const t = this.tableTop;
    t.clear();
    const bRx = rx * 0.66, bRy = ry * 0.66;
    const segs = 56;
    for (let s = 0; s < segs; s++) {
      if (s % 2 !== 0) continue;
      const a0 = (s / segs) * TAU;
      const a1 = ((s + 0.75) / segs) * TAU;
      t.moveTo(cx + Math.cos(a0) * bRx, cy + Math.sin(a0) * bRy);
      for (let k = 1; k <= 4; k++) {
        const a = a0 + (a1 - a0) * (k / 4);
        t.lineTo(cx + Math.cos(a) * bRx, cy + Math.sin(a) * bRy);
      }
    }
    t.stroke({ width: 2, color: PAL.gold, alpha: 0.22 });
    t.ellipse(cx, cy, rx, ry).stroke({ width: 2, color: PAL.rim, alpha: 0.28 });

    // Brass studs evenly spaced around the rail midline
    this.studsLayer.removeChildren();
    const sRx = rx + railW * 0.52, sRy = ry + railW * 0.52;
    const perim = Math.PI * (3 * (sRx + sRy) - Math.sqrt((3 * sRx + sRy) * (sRx + 3 * sRy)));
    const n = Math.max(18, Math.round(perim / (this.layout.isMobile ? 30 : 38)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const sp = new Sprite(this.assets.get('stud'));
      sp.anchor.set(0.5);
      sp.position.set(cx + Math.cos(a) * sRx, cy + Math.sin(a) * sRy);
      this.studsLayer.addChild(sp);
    }
  }

  private drawSlider(): void {
    const l = this.layout;
    const sliderW = this.sliderW;
    const sliderX = l.centerX - sliderW / 2;
    const y = l.buttonBarY - (l.isMobile ? 26 : 34);
    this.raiseSlider.clear();
    this.raiseSlider.roundRect(sliderX - 4, y - 4, sliderW + 8, 20, 8).fill({ color: 0x000000, alpha: 0.001 }); // hit area
    this.raiseSlider.roundRect(sliderX, y, sliderW, 12, 6).fill(0x14101e);
    this.raiseSlider.roundRect(sliderX, y, sliderW, 12, 6).stroke({ width: 2, color: PAL.railHi });
    this.raiseAmountText.x = l.centerX;
    this.raiseAmountText.y = y - 14;
    this.updateSliderFill();
  }

  // Framed badges behind the POT label and the stage label.
  private drawBadges(): void {
    const pw = Math.max(90, this.potLabel.width + 40);
    this.potPanel.clear();
    this.potPanel.roundRect(this.potLabel.x - pw / 2, this.potLabel.y - 17, pw, 34, 11).fill({ color: 0x140d22, alpha: 0.72 });
    this.potPanel.roundRect(this.potLabel.x - pw / 2, this.potLabel.y - 17, pw, 34, 11).stroke({ width: 2, color: PAL.goldDeep, alpha: 0.7 });

    const sw = Math.max(80, this.stageText.width + 30);
    this.stagePill.clear();
    this.stagePill.roundRect(this.stageText.x - sw / 2, this.stageText.y - 12, sw, 24, 12).fill({ color: 0x241a3a, alpha: 0.9 });
    this.stagePill.roundRect(this.stageText.x - sw / 2, this.stageText.y - 12, sw, 24, 12).stroke({ width: 1.5, color: PAL.rim, alpha: 0.55 });
  }

  private layoutCommunityCards(): void {
    const l = this.layout;
    // Clamp so the 5-card row always fits the felt (width + height) with margin.
    const fitW = (l.tableRadiusX * 1.55) / (5 * this.assets.cardWidth + 4 * 12);
    const fitH = (l.tableRadiusY * 0.6) / this.assets.cardHeight;
    const baseScale = Math.min(l.cardScale, fitW, fitH);
    const cardW = this.assets.cardWidth * baseScale;
    const gap = (l.isMobile ? 6 : 12) * baseScale;
    const totalW = cardW * 5 + gap * 4;
    const startX = l.centerX - totalW / 2 + cardW / 2;
    for (let i = 0; i < this.communityCards.length; i++) {
      const card = this.communityCards[i];
      card.x = startX + i * (cardW + gap);
      card.y = l.communityCardY;
      card.setBaseScale(baseScale);
    }
  }

  public setState(state: TableState): void {
    this.state = state;

    if (state.stage !== this.prevStage) {
      this.onStageChange(this.prevStage, state.stage);
      this.prevStage = state.stage;
    }

    this.refreshSeats();
    this.updateCommunityCards(state.communityCards);

    // Live pot = collected pots + current round bets still in front of players.
    const liveBets = state.players.reduce((s, p) => s + (p?.betThisRound ?? 0), 0);
    const totalPot = state.pots.reduce((sum, p) => sum + p.amount, 0) + state.currentPot + liveBets;
    this.potAmount = totalPot;
    this.potStack.setAmount(totalPot);
    this.potLabel.text = `POT $${totalPot}`;

    this.stageText.text = state.stage.toUpperCase();
    this.handNumText.text = this.layout?.isMobile
      ? `BLINDS $${state.smallBlind}/$${state.bigBlind}`
      : `HAND #${state.handNumber}  ·  BLINDS $${state.smallBlind}/$${state.bigBlind}`;
    this.messageText.text = state.message;
    this.drawBadges();

    // "Your hand" hint (post-flop, during play only).
    const inPlay = state.stage !== 'showdown' && state.stage !== 'handover' && state.stage !== 'idle';
    if (state.handHint && inPlay) {
      this.handHintText.text = `YOUR HAND · ${state.handHint.toUpperCase()}`;
      this.handHintText.visible = true;
    } else {
      this.handHintText.visible = false;
    }

    if (state.lastAction && state.lastAction.seatIndex !== this.prevActionSeat) {
      this.onPlayerAction(state.lastAction.seatIndex, state.lastAction.action, state.lastAction.amount);
      this.prevActionSeat = state.lastAction.seatIndex;
    }

    if (state.stage === 'showdown' || state.stage === 'handover') {
      this.highlightWinningCards(state);
      if (!this.winShown && state.winners.length > 0) {
        this.winShown = true;
        for (const w of state.winners) {
          const seat = this.seats[w];
          const player = state.players[w];
          if (seat && player) {
            if (player.handResult) seat.showHandResult(player.handResult.rank);
            this.particles.confetti(seat.x, seat.y - 20, 44);
            this.bounceSeat(seat);
            // Pot chips slide to the winner.
            const won = player.winAmount > 0 ? player.winAmount : 100;
            this.flyChips(this.potStack.x, this.potStack.y, seat.x, seat.y - 6, Math.ceil(won / 80));
            this.audio.win();
          }
        }
        if (state.gameOver) this.showGameOverBanner(state);
        else this.showWinnerBanner(state);
      }
    }

    this.updateActionButtons(state);
    // End-of-hand controls: rematch (game over) / rebuy (I busted) / next hand.
    const handover = state.stage === 'handover';
    const meBusted = this.mySeat >= 0 && !!state.players[this.mySeat] && (state.players[this.mySeat]?.chips ?? 0) <= 0;
    this.rematchBtn.visible = handover && !!state.gameOver;
    this.rebuyBtn.visible = handover && !state.gameOver && meBusted;
    this.nextHandBtn.visible = handover && !state.gameOver && !meBusted;
  }

  private refreshSeats(): void {
    const state = this.state;
    if (!state) return;
    const inHand = state.stage !== 'idle';
    for (let i = 0; i < 9; i++) {
      const player = state.players[i] || null;
      this.seats[i].setHuman(i === this.mySeat);
      this.seats[i].setCardScale(this.layout.cardScale);
      this.seats[i].updatePlayer(player, inHand);
      this.seats[i].setBlind(inHand && i === state.smallBlindIndex, inHand && i === state.bigBlindIndex);
      this.seats[i].setActive(i === state.currentIndex && inHand && state.stage !== 'handover' && state.stage !== 'showdown');
    }
    this.updateDealerPuck();
  }

  // Emote bar: a vertical column on the right edge for desktop; a compact
  // horizontal strip in the top-left corner for mobile (fewer buttons so it
  // never collides with the centred stage pill or the table).
  private layoutEmoteBar(l: Layout): void {
    const btns = this.emoteBar.children as Container[];
    if (l.isMobile) {
      const shown = 3, step = 27;
      for (let i = 0; i < btns.length; i++) {
        const on = i < shown;
        btns[i].visible = on;
        btns[i].scale.set(0.66);
        btns[i].x = i * step;
        btns[i].y = 0;
      }
      // Clear of the top-left options gear (DOM) and the centred stage pill.
      this.emoteBar.x = 46;
      this.emoteBar.y = 18;
    } else {
      for (let i = 0; i < btns.length; i++) {
        btns[i].visible = true;
        btns[i].scale.set(1);
        btns[i].x = 0;
        btns[i].y = i * 42;
      }
      this.emoteBar.x = l.width - 28;
      this.emoteBar.y = l.centerY - 108;
    }
  }

  // A single dealer button that slides across the table when the button moves.
  private updateDealerPuck(): void {
    const state = this.state;
    const di = state?.dealerIndex ?? -1;
    const inHand = !!state && state.stage !== 'idle';
    if (!state || di < 0 || di >= 9 || !inHand || !state.players[di]) {
      this.dealerPuck.visible = false;
      this.dealerPuckSeat = -1;
      return;
    }
    const seat = this.seats[di];
    const tx = seat.x + 46 * seat.scale.x;
    const ty = seat.y + 20 * seat.scale.y;
    this.dealerPuck.scale.set(seat.scale.x);
    if (!this.dealerPuck.visible || this.dealerPuckSeat < 0) {
      this.dealerPuck.visible = true;
      this.dealerPuck.position.set(tx, ty);
    } else if (this.dealerPuckSeat !== di) {
      this.anim.kill(this.dealerPuck);
      this.anim.tween(this.dealerPuck, { x: tx, y: ty }, 0.5, Easings.outCubic);
    } else {
      this.dealerPuck.position.set(tx, ty);
    }
    this.dealerPuckSeat = di;
  }

  // Highlight only the cards that actually DEFINE each winning hand — the pair
  // for One Pair, the four cards for Two Pair, etc. (not the kickers). Computed
  // per winner so split pots highlight each winner's own cards correctly.
  private highlightWinningCards(state: TableState): void {
    const communityKeys = new Set<string>();
    const seatKeys: Record<number, Set<string>> = {};
    for (const w of state.winners) {
      const hr = state.players[w]?.handResult;
      if (!hr || !hr.cards) continue;
      const keys = new Set(this.definingCards(hr).map((c) => `${c.rank}-${c.suit}`));
      seatKeys[w] = keys;
      for (const k of keys) communityKeys.add(k);
    }
    for (const card of this.communityCards) card.setHighlight(communityKeys.has(`${card.rank}-${card.suit}`));
    for (let i = 0; i < 9; i++) {
      this.seats[i].highlightWinningCards(seatKeys[i] ?? null);
    }
  }

  // The subset of a 5-card result that gives the hand its name. Straights,
  // flushes and full houses use all five; pairs/trips/quads use the matched
  // ranks; high card uses the single top card.
  private definingCards(hr: HandResult): CardData[] {
    const cards = hr.cards ?? [];
    if (cards.length === 0) return [];
    const useAll = ['Straight', 'Flush', 'Full House', 'Straight Flush', 'Royal Flush'];
    if (useAll.includes(hr.rank)) return cards;
    if (hr.rank === 'High Card') {
      return [cards.reduce((best, c) => (c.rank > best.rank ? c : best), cards[0])];
    }
    const counts = new Map<number, number>();
    for (const c of cards) counts.set(c.rank, (counts.get(c.rank) ?? 0) + 1);
    return cards.filter((c) => (counts.get(c.rank) ?? 0) >= 2);
  }

  // Fly a few chips from one point to another (bet → pot, pot → winner).
  private flyChips(fromX: number, fromY: number, toX: number, toY: number, count: number): void {
    if (!this.layout) return;
    const names = ['chipBlack', 'chipGreen', 'chipRed', 'chipGold', 'chipBlue'];
    const n = Math.max(1, Math.min(7, count));
    const cs = Math.min(this.layout.cardScale, 1.3) * 0.6;
    for (let i = 0; i < n; i++) {
      const chip = new Sprite(this.assets.get(names[i % names.length]));
      chip.anchor.set(0.5);
      chip.scale.set(cs);
      chip.x = fromX + (Math.random() - 0.5) * 18;
      chip.y = fromY + (Math.random() - 0.5) * 14;
      this.chipFlyLayer.addChild(chip);
      const tx = toX + (Math.random() - 0.5) * 22;
      const ty = toY + (Math.random() - 0.5) * 16;
      setTimeout(() => {
        if (this.destroyed || chip.destroyed) return;
        this.anim.tween(chip, { x: tx, y: ty }, 0.42, Easings.outCubic, () => {
          if (!chip.destroyed) { this.chipFlyLayer.removeChild(chip); chip.destroy(); }
        });
      }, i * 45);
    }
  }

  private bounceSeat(seat: PlayerSeat): void {
    const s = seat.scale.x;
    this.anim.tween(seat.scale, { x: s * 1.16, y: s * 1.16 }, 0.16, Easings.outCubic, () => {
      this.anim.tween(seat.scale, { x: s, y: s }, 0.4, Easings.outElastic);
    });
  }

  private showWinnerBanner(state: TableState): void {
    const winners = state.winners.map((w) => state.players[w]).filter(Boolean) as NonNullable<typeof state.players[number]>[];
    if (winners.length === 0) return;
    const names = winners.map((p) => p.name).join(' & ');
    const hand = winners[0].handResult?.rank;
    this.showBanner(
      winners.length > 1 ? 'SPLIT POT' : `${names.toUpperCase()} WINS`,
      hand ? `with ${hand}` : (state.message || ''),
    );
  }

  private showGameOverBanner(state: TableState): void {
    const champ = state.champion >= 0 ? state.players[state.champion]?.name : null;
    this.showBanner('GAME OVER', champ ? `${champ.toUpperCase()} WINS IT ALL` : (state.message || ''));
  }

  private showBanner(title: string, sub: string): void {
    this.winnerBannerText.text = title;
    this.winnerSubText.text = sub;
    this.addChild(this.winnerBanner); // bring above dynamically-added cards/chips
    this.winnerBanner.visible = true;
    this.winnerBanner.alpha = 0;
    this.winnerBanner.scale.set(0.6);
    this.anim.kill(this.winnerBanner);
    this.anim.kill(this.winnerBanner.scale);
    this.anim.tween(this.winnerBanner, { alpha: 1 }, 0.25, Easings.outCubic);
    this.anim.tween(this.winnerBanner.scale, { x: 1, y: 1 }, 0.45, Easings.outBack);
  }

  private hideWinnerBanner(): void {
    this.anim.kill(this.winnerBanner);
    this.anim.kill(this.winnerBanner.scale);
    this.winnerBanner.visible = false;
  }

  // Send the player's action and immediately lock the controls for snappy
  // feedback (the next server state/turn message will re-enable when appropriate).
  private commit(action: string, amount: number): void {
    this.onAction?.(action, amount);
    this.isMyTurn = false;
    this.timerActive = false;
    this.seats[this.mySeat]?.setTimer(-1, 0);
    if (this.state) this.updateActionButtons(this.state);
  }

  public setMyTurn(yourTurn: boolean, toCall: number, minRaise: number, maxBet: number): void {
    this.isMyTurn = yourTurn;
    this.toCall = toCall;
    this.minRaise = minRaise;
    this.maxBet = maxBet;
    this.timer = 30;
    this.timerActive = yourTurn;
    this.raiseAmount = Math.min(maxBet, Math.max(minRaise, toCall + minRaise));
    if (this.state) this.updateActionButtons(this.state);
  }

  private updateActionButtons(state: TableState | undefined): void {
    const myTurn = !!(this.isMyTurn && state && state.currentIndex === this.mySeat);
    const player = state?.players[this.mySeat];
    if (!player) return;

    const canCheck = this.toCall === 0;
    this.foldBtn.setEnabled(myTurn);
    this.checkBtn.setEnabled(myTurn && canCheck);
    this.callBtn.setEnabled(myTurn && !canCheck);
    this.callBtn.setText(this.toCall > 0 ? `CALL $${this.toCall}` : 'CALL');
    this.raiseBtn.setEnabled(myTurn && player.chips > this.toCall + this.minRaise);
    this.raiseBtn.setText(myTurn && this.raiseAmount > 0 ? `RAISE $${this.raiseAmount}` : 'RAISE');
    this.allinBtn.setEnabled(myTurn && player.chips > 0);

    this.checkBtn.visible = canCheck;
    this.callBtn.visible = !canCheck;

    const showRaiseUI = myTurn && this.maxBet > this.toCall + this.minRaise;
    this.raiseSlider.visible = showRaiseUI;
    this.raiseSliderFill.visible = showRaiseUI;
    this.raiseKnob.visible = showRaiseUI;
    this.raiseAmountText.visible = false;
    const showPresets = showRaiseUI && this.presetsAllowed;
    for (const p of this.presets) { p.visible = showPresets; if (showPresets) p.setEnabled(true); }

    this.updateSliderFill();
  }

  private updateSliderFill(): void {
    if (!this.layout) return;
    const l = this.layout;
    const sliderW = this.sliderW;
    const sliderX = l.centerX - sliderW / 2;
    const y = l.buttonBarY - (l.isMobile ? 26 : 34);
    const lo = this.toCall + this.minRaise;
    const range = this.maxBet - lo;
    const ratio = range > 0 ? Math.max(0, Math.min(1, (this.raiseAmount - lo) / range)) : 0;
    const fillW = ratio * sliderW;
    this.raiseSliderFill.clear();
    this.raiseSliderFill.roundRect(sliderX, y, fillW, 12, 6).fill(PAL.gold);
    this.raiseKnob.clear();
    this.raiseKnob.circle(sliderX + fillW, y + 6, 9).fill(PAL.gold);
    this.raiseKnob.circle(sliderX + fillW, y + 6, 9).stroke({ width: 2, color: 0x3a2a00 });
    this.raiseAmountText.text = `$${this.raiseAmount}`;
    this.raiseAmountText.x = sliderX + fillW;
  }

  private updateSliderFromPointer(globalX: number): void {
    if (!this.layout) return;
    const l = this.layout;
    const sliderW = l.isMobile ? 200 : 320;
    const sliderX = l.centerX - sliderW / 2;
    const ratio = Math.max(0, Math.min(1, (globalX - sliderX) / sliderW));
    const lo = this.toCall + this.minRaise;
    const range = this.maxBet - lo;
    this.raiseAmount = Math.round(lo + ratio * range);
    this.raiseBtn.setText(`RAISE $${this.raiseAmount}`);
    this.updateSliderFill();
  }

  private updateCommunityCards(cards: { rank: number; suit: number }[]): void {
    while (this.communityCards.length < cards.length) {
      const idx = this.communityCards.length;
      const cardData = cards[idx];
      const card = new Card(cardData.rank, cardData.suit, this.assets);
      card.showBack();
      const baseScale = this.layout.cardScale;
      card.setBaseScale(baseScale);
      card.x = this.deckPos.x;
      card.y = this.deckPos.y;
      this.addChild(card);
      this.communityCards.push(card);

      const targetY = this.layout.communityCardY;
      this.layoutCommunityCards();
      const targetX = card.x;
      card.x = this.deckPos.x;
      card.y = this.deckPos.y;
      this.anim.tween(card, { x: targetX, y: targetY }, 0.4, Easings.outCubic, () => {
        card.flipFaceUp(0.3);
        this.audio.cardFlip();
      });
      this.audio.cardDeal();
    }

    while (this.communityCards.length > cards.length) {
      const card = this.communityCards.pop()!;
      this.anim.kill(card);
      this.removeChild(card);
      card.destroy();
    }

    this.layoutCommunityCards();
  }

  private onStageChange(_from: string, to: string): void {
    if (to === 'preflop') {
      this.audio.shuffle();
      this.winShown = false;
      this.hideWinnerBanner();
      this.handHintText.visible = false;
      for (const c of this.communityCards) { this.anim.kill(c); this.removeChild(c); c.destroy(); }
      this.communityCards = [];
      for (let i = 0; i < 9; i++) { this.seats[i].highlightWinningCards(null); this.seats[i].setRevealDelay(0); }
      this.dealHoleCards();
    } else if (to === 'showdown') {
      // Stagger opponents' card reveals one seat at a time, starting left of us.
      const st = this.state;
      if (st) {
        let order = 0;
        for (let k = 1; k <= 9; k++) {
          const i = (this.mySeat + k) % 9;
          const p = st.players[i];
          if (i === this.mySeat || !p || p.status === 'folded') continue;
          this.seats[i].setRevealDelay(order * 0.22);
          order++;
        }
      }
    } else if (to === 'handover') {
      this.audio.potCollect();
    }
  }

  // Animate the hole cards flying out of the deck to each player, one at a time,
  // like a real deal. Hole cards stay hidden until their card "lands".
  private dealHoleCards(): void {
    const st = this.state;
    if (!st || !this.layout) return;
    this.clearFlyingCards();
    this.positionDeck();
    for (const s of this.seats) s.setCardsVisible(false);
    this.dealing = true;

    const order: number[] = [];
    for (let k = 1; k <= 9; k++) {
      const i = (st.dealerIndex + k) % 9;
      const p = st.players[i];
      if (p && p.status !== 'sittingout') order.push(i);
    }
    if (order.length === 0) { this.revealHoleCards(); return; }

    const myDeal = ++this.dealId;
    const base = this.layout.cardScale;
    let n = 0;
    for (let round = 0; round < 2; round++) {
      for (const i of order) {
        const seat = this.seats[i];
        const isHuman = i === this.mySeat;
        const cScale = (isHuman ? 0.74 : 0.52) * base;
        const cw = this.assets.cardWidth * cScale;
        const gap = isHuman ? 10 : 4;
        const dir = round === 0 ? -1 : 1;
        const ssc = seat.scale.y;
        const tx = seat.x + dir * (cw / 2 + gap / 2) * ssc;
        const ty = seat.y - 42 * ssc;
        const card = new Card(2, 0, this.assets);
        card.showBack();
        card.setBaseScale(cScale * ssc);
        card.position.set(this.deckPos.x, this.deckPos.y);
        card.rotation = dir * (isHuman ? 0.05 : 0.08);
        card.visible = false;
        this.addChild(card);
        this.flyingCards.push(card);
        const delay = n * 85;
        setTimeout(() => {
          if (this.destroyed || this.dealId !== myDeal || card.destroyed) return;
          card.visible = true;
          this.audio.cardDeal();
          this.anim.tween(card, { x: tx, y: ty }, 0.3, Easings.outCubic);
        }, delay);
        n++;
      }
    }
    setTimeout(() => { if (!this.destroyed && this.dealId === myDeal) this.revealHoleCards(); }, n * 85 + 360);
  }

  private revealHoleCards(): void {
    this.dealing = false;
    this.clearFlyingCards();
    for (const s of this.seats) s.setCardsVisible(true);
    this.audio.cardFlip();
  }

  private clearFlyingCards(): void {
    for (const c of this.flyingCards) { this.anim.kill(c); this.removeChild(c); c.destroy(); }
    this.flyingCards = [];
  }

  private onPlayerAction(seatIndex: number, action: string, amount: number): void {
    const seat = this.seats[seatIndex];
    if (!seat) return;
    const sx = seat.scale.x;
    this.anim.tween(seat.scale, { x: sx * 1.12, y: sx * 1.12 }, 0.1, Easings.outCubic, () => {
      this.anim.tween(seat.scale, { x: sx, y: sx }, 0.18, Easings.outBack);
    });
    switch (action) {
      case 'fold': this.audio.fold(); break;
      case 'check': this.audio.check(); break;
      case 'call': this.audio.chipBet(); break;
      case 'raise': case 'bet': this.audio.raise(); break;
      case 'allin': this.audio.raise(); this.shake(11); break;
    }
    // Chips slide from the player toward the pot.
    if (amount > 0) {
      this.flyChips(seat.x, seat.y - 6, this.potStack.x, this.potStack.y, Math.ceil(amount / 50));
    }
  }

  // Brief decaying screen shake (all-ins, big moments).
  private shake(mag: number): void {
    this.shakeMag = mag;
    this.shakeT = 0.4;
  }

  public update(dt: number): void {
    this.room.update(dt);
    this.particles.update(dt);
    for (const card of this.communityCards) card.update(dt);
    for (const seat of this.seats) seat.update(dt);

    // My own countdown clock — when it expires, auto-act (check if free, else fold).
    if (this.timerActive && this.isMyTurn) {
      const prev = this.timer;
      this.timer = Math.max(0, this.timer - dt);
      if (Math.floor(this.timer) !== Math.floor(prev) && this.timer < 10 && this.timer > 0) {
        this.audio.timerTick();
      }
      if (this.timer <= 0) {
        if (this.toCall === 0) { this.audio.check(); this.commit('check', 0); }
        else { this.audio.fold(); this.commit('fold', 0); }
      }
    }

    // Active-seat timer rings: a real countdown for me, a "thinking" spinner
    // for whichever bot is currently to act.
    const st = this.state;
    let activeIdx = -1;
    if (st && st.stage !== 'idle' && st.stage !== 'handover' && st.stage !== 'showdown') {
      activeIdx = st.currentIndex;
    }
    if (activeIdx !== this.activeSeat) { this.activeSeat = activeIdx; this.activeElapsed = 0; }
    if (activeIdx >= 0) this.activeElapsed += dt;
    for (let i = 0; i < this.seats.length; i++) {
      if (i === activeIdx) {
        if (i === this.mySeat && this.isMyTurn) {
          const ratio = Math.max(0, this.timer / 30);
          const col = ratio > 0.5 ? PAL.green : ratio > 0.25 ? PAL.gold : PAL.red;
          this.seats[i].setTimer(ratio, col);
        } else {
          this.seats[i].setThinking(this.activeElapsed);
        }
      } else {
        this.seats[i].setTimer(-1, 0);
      }
    }

    // Decaying screen shake.
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const m = this.shakeMag * Math.max(0, this.shakeT / 0.4);
      this.x = Math.sin(this.shakeT * 97) * m;
      this.y = Math.cos(this.shakeT * 113) * m;
      if (this.shakeT <= 0) { this.x = 0; this.y = 0; }
    }
  }

  public showEmote(seat: number, emoji: string): void {
    this.seats[seat]?.showEmote(emoji);
  }

  public setMySeat(seat: number): void {
    this.mySeat = seat;
    if (this.state) this.refreshSeats();
  }

  // Keyboard shortcuts: F fold, C/Space check-or-call, R raise, A all-in,
  // Enter next-hand. Each respects the same enabled/visible rules as the buttons.
  public keyAction(key: string): void {
    switch (key) {
      case 'f': if (this.foldBtn.enabled) this.foldBtn.onClick?.(); break;
      case 'c': case ' ':
        if (this.checkBtn.visible && this.checkBtn.enabled) this.checkBtn.onClick?.();
        else if (this.callBtn.visible && this.callBtn.enabled) this.callBtn.onClick?.();
        break;
      case 'r': if (this.raiseBtn.enabled) this.raiseBtn.onClick?.(); break;
      case 'a': if (this.allinBtn.enabled) this.allinBtn.onClick?.(); break;
      case 'enter': if (this.nextHandBtn.visible) this.nextHandBtn.onClick?.(); break;
    }
  }
}
