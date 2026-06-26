import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { AssetGenerator, PAL } from '../assets/AssetGenerator';
import { PixiButton } from '../entities/Button';
import { AudioSystem } from '../systems/AudioSystem';
import { Layout, LayoutManager } from '../systems/LayoutManager';
import { TableState } from '../types';

// Pre-game seat selection. Shows the table with nine clickable seats; the player
// claims one (authoritatively confirmed by the backend) before the hand begins.
export class LobbyScene extends Container {
  public onTakeSeat?: (seat: number) => void;
  public onStart?: () => void;
  public onBack?: () => void;

  private assets: AssetGenerator;
  private audio: AudioSystem;
  private layoutMgr: LayoutManager;
  private layout!: Layout;

  private tableG: Graphics;
  private studs: Container;
  private title: Text;
  private modeText: Text;
  private infoText: Text;
  private startBtn: PixiButton;
  private backBtn: PixiButton;

  private seatNodes: { node: Container; plate: Graphics; label: Text; sub: Text; seat: number }[] = [];
  private state?: TableState;
  private mySeat = -1;
  private mode = 'local';
  private numBots = 4;
  private t = 0;

  constructor(assets: AssetGenerator, audio: AudioSystem, layoutMgr: LayoutManager) {
    super();
    this.assets = assets;
    this.audio = audio;
    this.layoutMgr = layoutMgr;

    this.tableG = new Graphics();
    this.addChild(this.tableG);
    this.studs = new Container();
    this.addChild(this.studs);

    this.title = new Text({ text: 'CHOOSE YOUR SEAT', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 28, fontWeight: 'bold', fill: PAL.gold, letterSpacing: 3, stroke: { color: 0x2a1300, width: 5 } } });
    this.title.anchor.set(0.5); this.title.resolution = 2;
    this.addChild(this.title);

    this.modeText = new Text({ text: '', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 14, fontWeight: 'bold', fill: 0xc9aaff, letterSpacing: 2 } });
    this.modeText.anchor.set(0.5); this.modeText.resolution = 2;
    this.addChild(this.modeText);

    this.infoText = new Text({ text: '', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 13, fill: 0x9b7ed0 } });
    this.infoText.anchor.set(0.5); this.infoText.resolution = 2;
    this.addChild(this.infoText);

    // nine seat nodes
    for (let i = 0; i < 9; i++) {
      const node = new Container();
      node.eventMode = 'static';
      node.cursor = 'pointer';
      const plate = new Graphics();
      const label = new Text({ text: '', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 13, fontWeight: 'bold', fill: 0xffffff } });
      label.anchor.set(0.5); label.resolution = 2; label.y = -6;
      const sub = new Text({ text: '', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 10, fill: 0x9b7ed0 } });
      sub.anchor.set(0.5); sub.resolution = 2; sub.y = 9;
      node.addChild(plate, label, sub);
      node.on('pointertap', () => this.onSeatTap(i));
      this.addChild(node);
      this.seatNodes.push({ node, plate, label, sub, seat: i });
    }

    this.startBtn = new PixiButton(assets, 'START', 200, 52, 'gold');
    this.startBtn.onClick = () => { this.audio.buttonClick(); this.onStart?.(); };
    this.addChild(this.startBtn);

    this.backBtn = new PixiButton(assets, 'BACK', 100, 40, 'neutral');
    this.backBtn.onClick = () => { this.audio.buttonClick(); this.onBack?.(); };
    this.addChild(this.backBtn);
  }

  public setMode(mode: string, numBots: number): void {
    this.mode = mode;
    this.numBots = numBots;
    this.modeText.text = mode === 'online' ? 'ONLINE  ·  REAL PLAYERS' : `LOCAL  ·  VS ${numBots} BOTS`;
    this.refresh();
  }

  public setMySeat(seat: number): void {
    this.mySeat = seat;
    this.refresh();
  }

  // Transient message from the backend (e.g. "need 2 players").
  public showMessage(text: string): void {
    this.infoText.text = text;
    this.infoText.style.fill = PAL.red;
    this.audio.fold();
  }

  public setState(state: TableState): void {
    this.state = state;
    this.refresh();
  }

  private onSeatTap(seat: number): void {
    const occupied = this.state?.players[seat];
    if (occupied && seat !== this.mySeat) return; // taken by someone else
    if (seat === this.mySeat) return; // already here
    this.audio.buttonClick();
    this.onTakeSeat?.(seat);
  }

  public layout_(): void {
    this.layout = this.layoutMgr.compute();
    const l = this.layout;
    const cx = l.centerX, cy = l.centerY, rx = l.tableRadiusX, ry = l.tableRadiusY;

    // table
    const g = this.tableG;
    g.clear();
    g.ellipse(cx, cy + 12, rx + 30, ry + 30).fill({ color: 0x000000, alpha: 0.4 });
    g.ellipse(cx, cy, rx + 26, ry + 26).fill(PAL.rail);
    g.ellipse(cx, cy, rx + 12, ry + 12).fill(PAL.railHi);
    g.ellipse(cx, cy, rx, ry).fill(PAL.feltDark);
    g.ellipse(cx, cy, rx * 0.7, ry * 0.7).fill({ color: PAL.feltLight, alpha: 0.5 });
    g.ellipse(cx, cy, rx, ry).stroke({ width: 2, color: 0x0c3a22 });

    this.studs.removeChildren();
    const TAU = Math.PI * 2;
    const sRx = rx + 18, sRy = ry + 18;
    const n = Math.max(18, Math.round((rx + ry) / (l.isMobile ? 16 : 20)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      const sp = new Sprite(this.assets.get('stud'));
      sp.anchor.set(0.5);
      sp.position.set(cx + Math.cos(a) * sRx, cy + Math.sin(a) * sRy);
      this.studs.addChild(sp);
    }

    // On mobile the top corners hold the options gear (left) and BACK (right),
    // so the title drops below them and shrinks to fit a narrow screen.
    this.title.scale.set(l.isMobile ? 0.62 : 1);
    this.modeText.scale.set(l.isMobile ? 0.85 : 1);
    this.title.position.set(cx, l.isMobile ? 72 : 40);
    this.modeText.position.set(cx, l.isMobile ? 92 : 70);
    this.infoText.position.set(cx, cy);

    for (let i = 0; i < this.seatNodes.length; i++) {
      const sn = this.seatNodes[i];
      const sl = l.seats[i];
      sn.node.position.set(sl.x, sl.y);
      sn.node.scale.set(l.isMobile ? 0.85 : 1);
    }

    this.startBtn.position.set(cx - 100, l.height - (l.isMobile ? 60 : 72));
    // BACK sits top-right on mobile (the options gear occupies the top-left).
    if (l.isMobile) { this.backBtn.bg.width = 78; this.backBtn.position.set(l.width - 88, 10); }
    else { this.backBtn.bg.width = 100; this.backBtn.position.set(24, 18); }

    this.refresh();
  }

  private refresh(): void {
    if (!this.layout) return;
    let seatedHumans = 0;
    for (let i = 0; i < this.seatNodes.length; i++) {
      const sn = this.seatNodes[i];
      const p = this.state?.players[i] || null;
      const mine = i === this.mySeat;
      const g = sn.plate;
      g.clear();
      if (mine) {
        g.roundRect(-54, -22, 108, 44, 10).fill({ color: 0x2a1d0a, alpha: 0.96 });
        g.roundRect(-54, -22, 108, 44, 10).stroke({ width: 3, color: PAL.gold });
        sn.label.text = 'YOU'; sn.label.style.fill = PAL.gold;
        sn.sub.text = 'tap a seat to move';
        sn.node.cursor = 'default';
        seatedHumans++;
      } else if (p) {
        g.roundRect(-54, -22, 108, 44, 10).fill({ color: 0x191226, alpha: 0.95 });
        g.roundRect(-54, -22, 108, 44, 10).stroke({ width: 2, color: PAL.railHi });
        sn.label.text = p.name.length > 9 ? p.name.slice(0, 9) : p.name;
        sn.label.style.fill = p.isBot ? 0x9b7ed0 : 0x6fe0a0;
        sn.sub.text = p.isBot ? 'BOT' : 'PLAYER';
        sn.node.cursor = 'default';
        if (!p.isBot) seatedHumans++;
      } else {
        // empty — invite to sit
        g.roundRect(-50, -20, 100, 40, 10).fill({ color: 0x14101e, alpha: 0.6 });
        g.roundRect(-50, -20, 100, 40, 10).stroke({ width: 2, color: PAL.rim, alpha: 0.7 });
        sn.label.text = 'SIT'; sn.label.style.fill = 0xc9aaff;
        sn.sub.text = `seat ${i + 1}`;
        sn.node.cursor = 'pointer';
      }
    }

    const seated = this.mySeat >= 0;
    this.startBtn.setEnabled(seated);
    if (this.mode === 'online') {
      this.infoText.text = seatedHumans >= 2 ? '' : 'Waiting for another player to join…';
    } else {
      this.infoText.text = '';
    }
  }

  public update(dt: number): void {
    this.t += dt;
    // gently pulse empty seats to invite clicking
    const pulse = 0.6 + Math.sin(this.t * 3) * 0.3;
    for (let i = 0; i < this.seatNodes.length; i++) {
      const occupied = i === this.mySeat || this.state?.players[i];
      this.seatNodes[i].plate.alpha = occupied ? 1 : pulse;
    }
  }
}
