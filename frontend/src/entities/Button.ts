import { Container, Graphics, Text } from 'pixi.js';
import { AssetGenerator, PAL } from '../assets/AssetGenerator';

type Variant = 'primary' | 'danger' | 'neutral' | 'gold';

// A chunky roguelike-casino button drawn entirely with Graphics so it stays
// crisp at any width. The label is rendered "etched" (a dark engraved groove
// plus a light bottom sheen) and auto-scales to always fit inside the button.
export class PixiButton extends Container {
  public bg: Graphics; // back-compat: callers set bg.width to resize
  private face: Graphics;
  private labelLo: Text;   // bottom sheen (light, offset down)
  private labelText: Text; // engraved face
  private w: number;
  private h: number;
  private variant: Variant;
  public enabled = true;
  private hovered = false;
  private pressed = false;
  public onClick?: () => void;

  constructor(_assets: AssetGenerator, text: string, width = 120, height = 40, variant: Variant = 'primary') {
    super();
    this.w = width;
    this.h = height;
    this.variant = variant;

    this.face = new Graphics();
    this.addChild(this.face);
    this.bg = new Graphics();
    Object.defineProperty(this.bg, 'width', {
      configurable: true,
      get: () => this.w,
      set: (v: number) => { this.w = v; this.redraw(); this.layoutLabel(); },
    });

    const style = {
      fontFamily: '"Pixelify Sans", "Courier New", monospace',
      fontSize: 15,
      align: 'center' as const,
      fontWeight: 'bold' as const,
      letterSpacing: 1,
    };
    this.labelLo = new Text({ text, style: { ...style, fill: 0xffffff } });
    this.labelLo.anchor.set(0.5);
    this.labelLo.alpha = 0.22;
    this.labelLo.resolution = 2;
    this.labelText = new Text({ text, style: { ...style, fill: 0x1a1222 } });
    this.labelText.anchor.set(0.5);
    this.labelText.resolution = 2;
    this.addChild(this.labelLo, this.labelText);

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointerover', () => { this.hovered = true; this.redraw(); });
    this.on('pointerout', () => { this.hovered = false; this.pressed = false; this.redraw(); });
    this.on('pointerdown', () => { if (this.enabled) { this.pressed = true; this.redraw(); this.layoutLabel(); } });
    this.on('pointerup', () => {
      if (this.enabled && this.pressed) { this.pressed = false; this.redraw(); this.layoutLabel(); this.onClick?.(); }
    });
    this.on('pointerupoutside', () => { this.pressed = false; this.redraw(); this.layoutLabel(); });

    this.redraw();
    this.layoutLabel();
  }

  private palette(): { top: number; bottom: number; edge: number; engrave: number } {
    if (!this.enabled) return { top: 0x39394a, bottom: 0x26262f, edge: 0x4a4a5e, engrave: 0x202028 };
    switch (this.variant) {
      case 'danger': return { top: 0xe5505e, bottom: 0x8f1d2a, edge: 0xff97a0, engrave: 0x5a1018 };
      case 'gold': return { top: 0xffd95e, bottom: 0xbe8214, edge: 0xfff0b8, engrave: 0x6e4708 };
      case 'neutral': return { top: 0x4a3a66, bottom: 0x281b3c, edge: 0x6a4a9e, engrave: 0x140d22 };
      default: return { top: 0x6a3ad0, bottom: 0x381c7a, edge: 0x9b6cff, engrave: 0x1f1145 };
    }
  }

  private redraw(): void {
    const { top, bottom, edge } = this.palette();
    const r = 9;
    const w = this.w, h = this.h;
    const drop = this.pressed ? 0 : 4;
    const g = this.face;
    g.clear();
    // 3D base / shadow
    g.roundRect(0, 5, w, h, r).fill({ color: 0x000000, alpha: 0.5 });
    g.roundRect(0, drop, w, h, r).fill(bottom);
    // Face
    g.roundRect(0, drop, w, h - 3, r).fill(top);
    // Top sheen
    g.roundRect(3, drop + 3, w - 6, (h - 3) * 0.42, r - 3).fill({ color: 0xffffff, alpha: this.hovered ? 0.3 : 0.18 });
    // Inner bevel + edge
    g.roundRect(2, drop + 2, w - 4, h - 6, r - 2).stroke({ width: 1, color: 0xffffff, alpha: 0.12 });
    g.roundRect(0, drop, w, h, r).stroke({ width: 2, color: edge, alpha: this.enabled ? 0.95 : 0.5 });
  }

  // Scale the label to always fit inside, then position both engrave layers.
  private layoutLabel(): void {
    const { engrave } = this.palette();
    this.labelText.style.fill = this.enabled ? engrave : 0x53536a;
    this.labelText.scale.set(1);
    this.labelLo.scale.set(1);
    const maxW = this.w - 18;
    const natural = this.labelText.width;
    const s = natural > maxW ? maxW / natural : 1;
    this.labelText.scale.set(s);
    this.labelLo.scale.set(s);
    const cx = this.w / 2;
    const cy = (this.pressed ? 4 : 0) + this.h / 2;
    this.labelText.position.set(cx, cy);
    this.labelLo.position.set(cx, cy + 1.5);
    this.labelLo.alpha = this.enabled ? 0.22 : 0.1;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.cursor = enabled ? 'pointer' : 'default';
    this.redraw();
    this.layoutLabel();
  }

  public setText(text: string): void {
    if (this.labelText.text === text) return;
    this.labelText.text = text;
    this.labelLo.text = text;
    this.layoutLabel();
  }

  public setVariant(v: Variant): void {
    this.variant = v;
    this.redraw();
    this.layoutLabel();
  }
}

void PAL;
