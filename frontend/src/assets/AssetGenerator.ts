import { Application, Container, Graphics, RenderTexture, Text, Texture } from 'pixi.js';

// Runtime texture generator. Everything the game draws — cards, chips, the felt,
// avatars, particles — is baked here into GPU textures at boot, so the game ships
// with zero external image assets. The look is a clean, chunky, "roguelike casino"
// aesthetic inspired by Balatro: cream cards with bold pips, an ornate red card
// back, neon-edged chips, and a worn green felt.

// ---- Palette ------------------------------------------------------------
export const PAL = {
  bg: 0x0e0a18,
  feltLight: 0x2f7d52,
  feltDark: 0x14492f,
  rail: 0x231a33,
  railHi: 0x3b2c54,
  rim: 0x8a5cff,
  gold: 0xffcf4d,
  goldDeep: 0xb98417,
  red: 0xe5404e,
  redDeep: 0x9e1f2c,
  blue: 0x4ea8de,
  green: 0x49d17a,
  cream: 0xf7f0dd,
  ink: 0x20202e,
  shadow: 0x000000,
};

const SUIT_GLYPHS = ['♠', '♥', '♦', '♣']; // ♠ ♥ ♦ ♣
const SUIT_COLOR = [PAL.ink, PAL.red, PAL.red, PAL.ink];
const RANK_LABELS: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
  11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

// Classic pip layouts, expressed as normalized [x, y] inside the card's central
// region. Drawn for ranks 2–10; face cards & aces get bespoke centers.
const PIP_LAYOUT: Record<number, [number, number][]> = {
  2: [[0.5, 0.18], [0.5, 0.82]],
  3: [[0.5, 0.18], [0.5, 0.5], [0.5, 0.82]],
  4: [[0.32, 0.2], [0.68, 0.2], [0.32, 0.8], [0.68, 0.8]],
  5: [[0.32, 0.2], [0.68, 0.2], [0.5, 0.5], [0.32, 0.8], [0.68, 0.8]],
  6: [[0.32, 0.2], [0.68, 0.2], [0.32, 0.5], [0.68, 0.5], [0.32, 0.8], [0.68, 0.8]],
  7: [[0.32, 0.2], [0.68, 0.2], [0.5, 0.35], [0.32, 0.5], [0.68, 0.5], [0.32, 0.8], [0.68, 0.8]],
  8: [[0.32, 0.2], [0.68, 0.2], [0.5, 0.35], [0.32, 0.5], [0.68, 0.5], [0.5, 0.65], [0.32, 0.8], [0.68, 0.8]],
  9: [[0.32, 0.18], [0.68, 0.18], [0.32, 0.4], [0.68, 0.4], [0.5, 0.5], [0.32, 0.6], [0.68, 0.6], [0.32, 0.82], [0.68, 0.82]],
  10: [[0.32, 0.16], [0.68, 0.16], [0.5, 0.28], [0.32, 0.4], [0.68, 0.4], [0.32, 0.6], [0.68, 0.6], [0.5, 0.72], [0.32, 0.84], [0.68, 0.84]],
};

const CARD_W = 70;
const CARD_H = 98;
const CARD_R = 9;

export class AssetGenerator {
  private app: Application;
  private textures: Map<string, Texture> = new Map();

  constructor(app: Application) {
    this.app = app;
  }

  public async generate(): Promise<void> {
    this.generateCardBack();
    this.generateCardFaces();
    this.generateChips();
    this.generateAvatars();
    this.generateFelt();
    this.generateStud();
    this.generateDealerButton();
    this.generateParticles();
    this.generateScanline();
    this.generateGlow();
  }

  public get(name: string): Texture {
    const t = this.textures.get(name);
    if (!t) throw new Error(`Texture not found: ${name}`);
    return t;
  }

  public has(name: string): boolean {
    return this.textures.has(name);
  }

  public get cardWidth(): number { return CARD_W; }
  public get cardHeight(): number { return CARD_H; }

  // Bake a display container into a texture at high resolution for crisp text.
  private bake(name: string, container: Container, w: number, h: number, res = 2): void {
    const tex = RenderTexture.create({ width: w, height: h, resolution: res, antialias: true });
    this.app.renderer.render({ container, target: tex });
    this.textures.set(name, tex);
    container.destroy({ children: true });
  }

  private text(value: string, size: number, color: number, weight: 'bold' | 'bolder' = 'bold'): Text {
    const t = new Text({
      text: value,
      style: {
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: size,
        fill: color,
        fontWeight: weight as any,
        align: 'center',
      },
    });
    t.anchor.set(0.5);
    t.resolution = 2;
    return t;
  }

  // ---- Card Back ----------------------------------------------------------
  private generateCardBack(): void {
    const w = CARD_W, h = CARD_H, r = CARD_R;
    const cx = w / 2, cy = h / 2;
    const c = new Container();
    const g = new Graphics();
    // Frame
    g.roundRect(0, 0, w, h, r).fill(PAL.cream);
    g.roundRect(2, 2, w - 4, h - 4, r - 1).fill(0x121018);
    g.roundRect(4, 4, w - 8, h - 8, r - 2).fill(PAL.redDeep);
    g.roundRect(6, 6, w - 12, h - 12, r - 3).fill(0xbf3947);

    // Fine cross-hatch diamond lattice
    g.beginPath();
    for (let i = -h; i < w; i += 6) g.moveTo(i, 0).lineTo(i + h, h);
    g.stroke({ width: 1, color: 0xa12433, alpha: 0.85 });
    g.beginPath();
    for (let i = -h; i < w; i += 6) g.moveTo(i + h, 0).lineTo(i, h);
    g.stroke({ width: 1, color: 0xe2697a, alpha: 0.4 });

    // Gold inner border + corner flourishes
    g.roundRect(7, 7, w - 14, h - 14, r - 3).stroke({ width: 1.5, color: PAL.gold, alpha: 0.95 });
    const corners: [number, number, number, number][] = [
      [9, 9, 1, 1], [w - 9, 9, -1, 1], [9, h - 9, 1, -1], [w - 9, h - 9, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      g.moveTo(x, y + 9 * sy).lineTo(x, y).lineTo(x + 9 * sx, y).stroke({ width: 2, color: PAL.gold, alpha: 0.9 });
      g.circle(x + 4 * sx, y + 4 * sy, 1.4).fill(PAL.gold);
    }
    c.addChild(g);

    // Center medallion: gold diamond ring with a suit
    const em = new Graphics();
    em.poly([cx, cy - 20, cx + 15, cy, cx, cy + 20, cx - 15, cy]).fill(PAL.redDeep);
    em.poly([cx, cy - 20, cx + 15, cy, cx, cy + 20, cx - 15, cy]).stroke({ width: 2, color: PAL.gold });
    em.poly([cx, cy - 13, cx + 9, cy, cx, cy + 13, cx - 9, cy]).stroke({ width: 1, color: PAL.gold, alpha: 0.6 });
    c.addChild(em);
    const pip = this.text(SUIT_GLYPHS[0], 17, PAL.gold);
    pip.x = cx; pip.y = cy;
    c.addChild(pip);
    this.bake('cardBack', c, w, h);
  }

  // ---- Card Faces ---------------------------------------------------------
  private generateCardFaces(): void {
    const w = CARD_W, h = CARD_H, r = CARD_R;
    for (let suit = 0; suit < 4; suit++) {
      for (let rank = 2; rank <= 14; rank++) {
        const c = new Container();
        const color = SUIT_COLOR[suit];
        const label = RANK_LABELS[rank];
        const glyph = SUIT_GLYPHS[suit];

        // Base card with soft border
        const g = new Graphics();
        g.roundRect(0, 0, w, h, r).fill(0x000000);
        g.roundRect(0, 0, w, h, r).fill(PAL.cream);
        g.roundRect(2.5, 2.5, w - 5, h - 5, r - 1).stroke({ width: 1, color: 0xd9cfae });
        c.addChild(g);

        // Corner indices (top-left + bottom-right)
        const idxSize = label.length > 1 ? 15 : 18;
        const tlRank = this.text(label, idxSize, color);
        tlRank.x = 11; tlRank.y = 13;
        const tlPip = this.text(glyph, 12, color);
        tlPip.x = 11; tlPip.y = 28;
        c.addChild(tlRank, tlPip);

        const brRank = this.text(label, idxSize, color);
        brRank.x = w - 11; brRank.y = h - 13; brRank.rotation = Math.PI;
        const brPip = this.text(glyph, 12, color);
        brPip.x = w - 11; brPip.y = h - 28; brPip.rotation = Math.PI;
        c.addChild(brRank, brPip);

        // Center
        if (rank <= 10) {
          for (const [nx, ny] of PIP_LAYOUT[rank]) {
            const p = this.text(glyph, rank >= 7 ? 14 : 16, color);
            p.x = nx * w;
            p.y = 14 + ny * (h - 28);
            c.addChild(p);
          }
        } else {
          // Face card / Ace: tinted court panel + big mark
          const tint = suit === 1 || suit === 2 ? 0xf6dde0 : 0xe7e3f0;
          const panel = new Graphics();
          panel.roundRect(16, 26, w - 32, h - 52, 6).fill(tint);
          panel.roundRect(16, 26, w - 32, h - 52, 6).stroke({ width: 1.5, color, alpha: 0.55 });
          c.addChild(panel);
          if (rank === 14) {
            const big = this.text(glyph, 34, color);
            big.x = w / 2; big.y = h / 2;
            c.addChild(big);
          } else {
            const letter = this.text(label, 30, color);
            letter.x = w / 2; letter.y = h / 2 - 4;
            const small = this.text(glyph, 14, color);
            small.x = w / 2; small.y = h / 2 + 20;
            c.addChild(letter, small);
          }
        }

        this.bake(`card_${rank}_${suit}`, c, w, h);
      }
    }
  }

  // ---- Chips --------------------------------------------------------------
  private generateChips(): void {
    const chips = [
      { name: 'chipWhite', base: 0xf2f2f2, edge: 0xb9b9c4, spot: 0xd23b4a, core: 0xffffff },
      { name: 'chipRed', base: 0xe5404e, edge: 0x8a1f2a, spot: 0xfff0f0, core: 0xc7303d },
      { name: 'chipBlue', base: 0x3a7bd5, edge: 0x1d3f7a, spot: 0xeaf2ff, core: 0x2f66b8 },
      { name: 'chipGreen', base: 0x2ecc71, edge: 0x176c39, spot: 0xeafff1, core: 0x25ad5f },
      { name: 'chipBlack', base: 0x2a2a38, edge: 0x000000, spot: 0xffcf4d, core: 0x1d1d28 },
      { name: 'chipGold', base: 0xffcf4d, edge: 0xa8780f, spot: 0x3a2a00, core: 0xf5bd2e },
    ];
    const size = 30, r = size / 2;
    for (const ch of chips) {
      const c = new Container();
      const g = new Graphics();
      // Body
      g.circle(r, r, r).fill(ch.edge);
      g.circle(r, r, r - 1.5).fill(ch.base);
      // Edge spots (classic casino chip pattern)
      const spots = 8;
      for (let a = 0; a < spots; a++) {
        const ang = (a / spots) * Math.PI * 2 + 0.2;
        const x = r + Math.cos(ang) * (r - 3.2);
        const y = r + Math.sin(ang) * (r - 3.2);
        g.roundRect(x - 2.6, y - 1.6, 5.2, 3.2, 1.4).fill({ color: ch.spot, alpha: 0.95 });
      }
      // Inner ring + core disc
      g.circle(r, r, r - 6.5).fill(ch.core);
      g.circle(r, r, r - 6.5).stroke({ width: 1.2, color: ch.edge, alpha: 0.5 });
      g.circle(r, r, r - 9).stroke({ width: 1, color: ch.spot, alpha: 0.5 });
      // Top sheen
      g.ellipse(r, r - 5, r - 9, r - 12).fill({ color: 0xffffff, alpha: 0.16 });
      c.addChild(g);
      this.bake(ch.name, c, size, size);
    }
  }

  // ---- Avatars (characterful pixel portraits with varied headwear) --------
  private generateAvatars(): void {
    const size = 48;
    const A = [
      { skin: 0xf0c090, shirt: 0xe5404e, hair: 0x5a3210, hat: 'hair' },
      { skin: 0xd0a070, shirt: 0x4ea8de, hair: 0x101015, hat: 'visor', c1: 0x2ecc71 },
      { skin: 0xe0b080, shirt: 0x49d17a, hair: 0x3a2a10, hat: 'cowboy', c1: 0x7a4a1e },
      { skin: 0xc09060, shirt: 0xffcf4d, hair: 0x2a2a2a, hat: 'crown', c1: 0xffd24d },
      { skin: 0xf0d0a0, shirt: 0xff8a3d, hair: 0x6a3a00, hat: 'cap', c1: 0xe5404e },
      { skin: 0xb08050, shirt: 0x00cccc, hair: 0x101015, hat: 'shades', c1: 0x101015 },
      { skin: 0xe0c090, shirt: 0x9b6cff, hair: 0x2a2a2a, hat: 'tophat', c1: 0x1a1422 },
      { skin: 0xd0a080, shirt: 0xff5e9c, hair: 0x4a4a4a, hat: 'beanie', c1: 0x3a7bd5 },
    ];
    for (let i = 0; i < A.length; i++) {
      const a = A[i];
      const g = new Graphics();
      const px = (x: number, y: number, w: number, h: number, col: number, alpha = 1) =>
        g.rect(x, y, w, h).fill({ color: col, alpha });
      // Background
      g.roundRect(0, 0, size, size, 9).fill(0x191226);
      g.roundRect(2, 2, size - 4, size - 4, 7).fill({ color: 0x241a38, alpha: 0.6 });
      // Shoulders / collar
      px(6, 35, 36, 15, a.shirt);
      px(6, 35, 36, 3, 0xffffff, 0.25);
      px(20, 35, 8, 6, 0x000000, 0.18);
      // Neck + head
      px(19, 30, 10, 6, a.skin);
      g.roundRect(13, 10, 22, 21, 6).fill(a.skin);
      px(11, 19, 3, 5, a.skin); // ears
      px(34, 19, 3, 5, a.skin);
      // Hair (side tufts when a hat covers the crown)
      const covers = a.hat === 'cowboy' || a.hat === 'tophat' || a.hat === 'beanie' || a.hat === 'cap' || a.hat === 'crown';
      if (!covers) {
        px(12, 7, 24, 7, a.hair); px(12, 10, 4, 9, a.hair); px(32, 10, 4, 9, a.hair);
      } else {
        px(12, 14, 4, 7, a.hair); px(32, 14, 4, 7, a.hair);
      }
      // Eyes + mouth
      if (a.hat !== 'shades') {
        px(18, 19, 4, 4, 0x16161e); px(26, 19, 4, 4, 0x16161e);
        px(19, 20, 1, 1, 0xffffff); px(27, 20, 1, 1, 0xffffff);
      }
      px(20, 27, 8, 2, 0x9a3a3a);
      // Headwear
      const c1 = a.c1 ?? a.hair;
      switch (a.hat) {
        case 'visor':
          px(10, 16, 28, 4, c1); px(8, 19, 32, 2, 0x000000); // band + brim shadow
          g.roundRect(8, 19, 32, 4, 2).fill({ color: c1, alpha: 0.5 });
          break;
        case 'cowboy':
          g.roundRect(6, 13, 36, 4, 2).fill(c1); // wide brim
          px(15, 5, 18, 9, c1); px(15, 11, 18, 2, 0x4a2a10); // crown + band
          break;
        case 'crown':
          px(14, 7, 20, 4, c1); // base band
          px(14, 2, 4, 6, c1); px(22, 1, 4, 7, c1); px(30, 2, 4, 6, c1); // points
          px(15, 0, 2, 2, 0xff5e9c); px(23, -1, 2, 2, 0x4ea8de); px(31, 0, 2, 2, 0x49d17a); // gems
          break;
        case 'cap':
          g.roundRect(13, 6, 22, 9, 4).fill(c1); // dome
          px(7, 13, 12, 3, c1); // forward brim
          px(23, 6, 2, 9, 0xffffff, 0.2);
          break;
        case 'shades':
          px(15, 18, 7, 5, c1); px(26, 18, 7, 5, c1); px(22, 19, 4, 2, c1); // lenses + bridge
          px(16, 19, 2, 2, 0x4ea8de, 0.7); px(27, 19, 2, 2, 0x4ea8de, 0.7);
          break;
        case 'tophat':
          g.roundRect(7, 11, 34, 4, 2).fill(c1); // brim
          px(13, -1, 22, 13, c1); px(13, 8, 22, 3, 0xe5404e); // crown + band
          break;
        case 'beanie':
          g.roundRect(11, 4, 26, 11, 6).fill(c1); // dome
          px(11, 12, 26, 3, 0xffffff, 0.18); // fold
          g.circle(24, 3, 3).fill(0xffffff); // pom
          break;
      }
      g.roundRect(0, 0, size, size, 9).stroke({ width: 2, color: 0x3b2c54 });
      const c = new Container();
      c.addChild(g);
      this.bake(`avatar_${i}`, c, size, size);
    }
  }

  // ---- Felt texture (tiled noise, masked to the table in-scene) -----------
  private generateFelt(): void {
    const w = 200, h = 200;
    const g = new Graphics();
    g.rect(0, 0, w, h).fill(PAL.feltLight);
    for (let i = 0; i < 1400; i++) {
      const x = (i * 73) % w;
      const y = (i * 149) % h;
      const n = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const shade = n > 0 ? 0x2a734b : 0x357f57;
      g.rect(x, y, 2, 2).fill({ color: shade, alpha: 0.5 });
    }
    const c = new Container();
    c.addChild(g);
    this.bake('felt', c, w, h, 1);
  }

  // ---- Faded casino emblem printed in the felt (drawn in white, tinted/faded
  //      when placed) -------------------------------------------------------
  private generateTableEmblem(): void {
    const size = 240, r = size / 2;
    const c = new Container();
    const g = new Graphics();
    // Double ring
    g.circle(r, r, r - 6).stroke({ width: 4, color: 0xffffff });
    g.circle(r, r, r - 20).stroke({ width: 2, color: 0xffffff });
    // Compass suit pips
    const pipPos: [number, number, string][] = [
      [r, 26, SUIT_GLYPHS[0]], [size - 30, r, SUIT_GLYPHS[1]],
      [r, size - 26, SUIT_GLYPHS[2]], [30, r, SUIT_GLYPHS[3]],
    ];
    for (const [x, y, gl] of pipPos) {
      const t = this.text(gl, 26, 0xffffff);
      t.x = x; t.y = y; c.addChild(t);
    }
    c.addChild(g);
    // Center large spade
    const center = this.text(SUIT_GLYPHS[0], 80, 0xffffff);
    center.x = r; center.y = r;
    c.addChild(center);
    this.bake('tableEmblem', c, size, size);
  }

  // ---- Brass rail stud ----------------------------------------------------
  private generateStud(): void {
    const size = 12, r = size / 2;
    const c = new Container();
    const g = new Graphics();
    g.circle(r, r, r).fill(0x1a1208);
    g.circle(r, r, r - 1).fill(PAL.goldDeep);
    g.circle(r, r, r - 2.5).fill(PAL.gold);
    g.circle(r - 1, r - 1, 1.4).fill({ color: 0xffffff, alpha: 0.8 });
    c.addChild(g);
    this.bake('stud', c, size, size);
  }

  // ---- Dealer button ------------------------------------------------------
  private generateDealerButton(): void {
    const size = 26, r = size / 2;
    const c = new Container();
    const g = new Graphics();
    g.circle(r, r, r).fill(PAL.goldDeep);
    g.circle(r, r, r - 2).fill(PAL.gold);
    g.circle(r, r, r - 5).stroke({ width: 1.5, color: PAL.goldDeep, alpha: 0.7 });
    c.addChild(g);
    const t = this.text('D', 15, 0x3a2a00);
    t.x = r; t.y = r;
    c.addChild(t);
    this.bake('dealer', c, size, size);
  }

  // ---- CRT scanline tile (1 dark row every 3px) ---------------------------
  private generateScanline(): void {
    const c = new Container();
    const g = new Graphics();
    g.rect(0, 0, 2, 1).fill({ color: 0x000000, alpha: 0.28 });
    g.rect(0, 1, 2, 2).fill({ color: 0x000000, alpha: 0 });
    c.addChild(g);
    this.bake('scanline', c, 2, 3, 1);
  }

  // ---- Soft radial glow (used for highlights / table light) ---------------
  private generateGlow(): void {
    const size = 128, r = size / 2;
    const c = new Container();
    const g = new Graphics();
    for (let i = 12; i >= 0; i--) {
      const t = i / 12;
      g.circle(r, r, r * t).fill({ color: 0xffffff, alpha: 0.06 * (1 - t) + 0.02 });
    }
    c.addChild(g);
    this.bake('glow', c, size, size);
  }

  // ---- Particles ----------------------------------------------------------
  private generateParticles(): void {
    const items: [string, number][] = [
      ['spark_yellow', PAL.gold],
      ['spark_red', PAL.red],
      ['spark_blue', PAL.blue],
      ['spark_green', PAL.green],
      ['spark_white', 0xffffff],
      ['spark_purple', 0x9b6cff],
    ];
    for (const [name, color] of items) {
      const c = new Container();
      const g = new Graphics();
      g.roundRect(0, 0, 6, 6, 1.5).fill(color);
      c.addChild(g);
      this.bake(name, c, 6, 6);
    }
  }
}
