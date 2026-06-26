import { Container, Graphics, Sprite } from 'pixi.js';
import { AssetGenerator, PAL } from '../assets/AssetGenerator';

export type CardState = 'hidden' | 'faceup' | 'flipping' | 'flying';

// A single playing card. Sprites are center-anchored so the card can be placed
// by its center, scaled, and flipped (3D-style via X-scale) about its middle.
export class Card extends Container {
  public rank: number;
  public suit: number;
  private faceSprite: Sprite;
  private backSprite: Sprite;
  private shadow: Sprite;
  private glow: Graphics;
  private highlighted = false;
  private glowT = 0;
  private state: CardState = 'hidden';
  private flipProgress = 0;
  private onUpdate?: (dt: number) => void;
  // Idle/hover "juice"
  private swayPhase: number;
  private swayT = 0;
  private hoverEnabled = false;
  private hovered = false;
  private scaleMul = 1;
  private baseRotation = 0;

  constructor(rank: number, suit: number, assets: AssetGenerator) {
    super();
    this.rank = rank;
    this.suit = suit;
    // Per-card phase so cards don't sway in unison.
    this.swayPhase = ((rank * 7 + suit * 29) % 100) / 100 * Math.PI * 2;
    const faceTex = assets.get(`card_${rank}_${suit}`);
    const backTex = assets.get('cardBack');
    const hw = assets.cardWidth / 2, hh = assets.cardHeight / 2;

    // Winning-card glow (behind everything; hidden by default)
    this.glow = new Graphics();
    this.glow.roundRect(-hw - 7, -hh - 7, hw * 2 + 14, hh * 2 + 14, 12).fill({ color: PAL.gold, alpha: 0.22 });
    this.glow.roundRect(-hw - 4, -hh - 4, hw * 2 + 8, hh * 2 + 8, 11).stroke({ width: 4, color: PAL.gold });
    this.glow.roundRect(-hw - 8, -hh - 8, hw * 2 + 16, hh * 2 + 16, 13).stroke({ width: 2, color: 0xfff1b0, alpha: 0.7 });
    this.glow.visible = false;
    this.addChild(this.glow);

    this.shadow = new Sprite(backTex);
    this.shadow.anchor.set(0.5);
    this.shadow.tint = 0x000000;
    this.shadow.alpha = 0.35;
    this.shadow.y = 4;
    this.shadow.x = 2;
    this.addChild(this.shadow);

    this.backSprite = new Sprite(backTex);
    this.faceSprite = new Sprite(faceTex);
    this.backSprite.anchor.set(0.5);
    this.faceSprite.anchor.set(0.5);
    this.backSprite.visible = true;
    this.faceSprite.visible = false;
    this.addChild(this.backSprite);
    this.addChild(this.faceSprite);
    this.scale.set(1);
  }

  public showFace(): void {
    this.state = 'faceup';
    this.backSprite.visible = false;
    this.faceSprite.visible = true;
    this.flipProgress = 1;
  }

  public showBack(): void {
    this.state = 'hidden';
    this.backSprite.visible = true;
    this.faceSprite.visible = false;
    this.flipProgress = 0;
  }

  public get isFaceUp(): boolean {
    return this.faceSprite.visible;
  }

  public flipFaceUp(duration = 0.4, delay = 0): void {
    if (this.state === 'faceup') return;
    this.state = 'flipping';
    let wait = delay;
    this.onUpdate = (dt) => {
      if (wait > 0) { wait -= dt; return; }
      this.flipProgress = Math.min(1, this.flipProgress + dt / duration);
      this.applyFlip();
      if (this.flipProgress >= 1) {
        this.state = 'faceup';
        this.onUpdate = undefined;
      }
    };
  }

  public flipFaceDown(duration = 0.4): void {
    if (this.state === 'hidden') return;
    this.state = 'flipping';
    this.onUpdate = (dt) => {
      this.flipProgress = Math.max(0, this.flipProgress - dt / duration);
      this.applyFlip();
      if (this.flipProgress <= 0) {
        this.state = 'hidden';
        this.onUpdate = undefined;
      }
    };
  }

  private baseScale = 1;
  public setBaseScale(s: number): void {
    this.baseScale = s;
    this.scale.set(s * this.scaleMul);
  }

  // Resting rotation that idle sway oscillates around (e.g. a hole-card fan).
  public setBaseRotation(r: number): void {
    this.baseRotation = r;
    this.rotation = r;
  }

  private applyFlip(): void {
    const p = this.flipProgress;
    const scaleX = Math.abs(Math.cos(p * Math.PI));
    this.scale.x = Math.max(0.02, scaleX) * this.baseScale;
    if (p > 0.5) {
      this.backSprite.visible = false;
      this.faceSprite.visible = true;
    } else {
      this.backSprite.visible = true;
      this.faceSprite.visible = false;
    }
  }

  public flyTo(targetX: number, targetY: number, duration = 0.5, onComplete?: () => void): void {
    const startX = this.x;
    const startY = this.y;
    let elapsed = 0;
    this.state = 'flying';
    this.onUpdate = (dt) => {
      elapsed += dt;
      const t = Math.min(1, elapsed / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.x = startX + (targetX - startX) * ease;
      this.y = startY + (targetY - startY) * ease - Math.sin(t * Math.PI) * 30;
      if (t >= 1) {
        this.state = this.faceSprite.visible ? 'faceup' : 'hidden';
        this.onUpdate = undefined;
        onComplete?.();
      }
    };
  }

  public setHighlight(on: boolean): void {
    this.highlighted = on;
    this.glow.visible = on;
    if (!on) this.glow.alpha = 1;
  }

  // Let the player hover this card to lift/inspect it (used for own hole cards).
  public enableHover(): void {
    if (this.hoverEnabled) return;
    this.hoverEnabled = true;
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointerover', () => {
      this.hovered = true;
      const p = this.parent;
      if (p) p.setChildIndex(this, p.children.length - 1);
    });
    this.on('pointerout', () => { this.hovered = false; });
  }

  public update(dt: number): void {
    this.onUpdate?.(dt);
    if (this.highlighted) {
      this.glowT += dt;
      this.glow.alpha = 0.6 + Math.abs(Math.sin(this.glowT * 3.2)) * 0.4;
    }
    // Idle sway + hover lift, only while the card is at rest face-up.
    if (this.state === 'faceup') {
      const targetMul = this.hovered ? 1.16 : 1;
      this.scaleMul += (targetMul - this.scaleMul) * Math.min(1, dt * 14);
      this.scale.set(this.baseScale * this.scaleMul);
      let targetRot: number;
      if (this.hovered) targetRot = 0;
      else if (this.highlighted) targetRot = this.baseRotation;
      else targetRot = this.baseRotation + Math.sin((this.swayT += dt) * 1.2 + this.swayPhase) * 0.022;
      this.rotation += (targetRot - this.rotation) * Math.min(1, dt * 10);
    }
  }
}
