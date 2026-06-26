import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { AssetGenerator, PAL } from '../assets/AssetGenerator';
import { Card } from './Card';
import { ChipStack } from './ChipStack';
import { Player } from '../types';

// A player position: nameplate, avatar, stack, the two hole cards, a bet chip,
// the dealer button, an active-turn glow, and a countdown ring.
export class PlayerSeat extends Container {
  public seatIndex: number;
  private assets: AssetGenerator;
  private isHuman = false;

  private glow: Graphics;
  private panel: Graphics;
  private avatar: Sprite;
  private nameText: Text;
  private chipsText: Text;
  private actionBadge: Container;
  private actionBg: Graphics;
  private actionText: Text;
  private betChip: Sprite;
  private betText: Text;
  private stack: ChipStack;
  private dealerButton: Sprite;
  private blindBadge: Graphics;
  private blindLabel: Text;
  private emoteText: Text;
  private emoteLife = 0;
  private timerArc: Graphics;
  private cardsLayer: Container;
  private cards: Card[] = [];
  private cardSig = '';

  private player?: Player;
  private active = false;
  private pulseT = 0;
  private cardScale = 1;

  constructor(seatIndex: number, assets: AssetGenerator) {
    super();
    this.seatIndex = seatIndex;
    this.assets = assets;

    // Hole cards (above the plate, toward the table)
    this.cardsLayer = new Container();
    this.cardsLayer.y = -42;
    this.addChild(this.cardsLayer);

    // Active-turn glow
    this.glow = new Graphics();
    this.addChild(this.glow);

    // Timer ring (added on top later so it sits over the avatar)
    this.timerArc = new Graphics();

    // Nameplate
    this.panel = new Graphics();
    this.addChild(this.panel);
    this.drawPanel(false);

    // Avatar
    this.avatar = new Sprite(assets.get('avatar_0'));
    this.avatar.anchor.set(0.5);
    this.avatar.scale.set(0.62);
    this.avatar.x = -44;
    this.avatar.y = 4;
    this.addChild(this.avatar);

    this.nameText = new Text({
      text: '',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 12, fill: PAL.gold, fontWeight: 'bold' },
    });
    this.nameText.x = -24;
    this.nameText.y = -12;
    this.nameText.resolution = 2;
    this.addChild(this.nameText);

    this.chipsText = new Text({
      text: '',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 14, fill: 0xffffff, fontWeight: 'bold' },
    });
    this.chipsText.x = -24;
    this.chipsText.y = 6;
    this.chipsText.resolution = 2;
    this.addChild(this.chipsText);

    // Action badge (FOLD / CALL / RAISE …)
    this.actionBadge = new Container();
    this.actionBadge.y = -34;
    this.actionBg = new Graphics();
    this.actionText = new Text({
      text: '',
      style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 11, fill: 0xffffff, fontWeight: 'bold' },
    });
    this.actionText.anchor.set(0.5);
    this.actionText.resolution = 2;
    this.actionBadge.addChild(this.actionBg, this.actionText);
    this.actionBadge.visible = false;
    this.addChild(this.actionBadge);

    // Bet chip + amount (toward the pot)
    this.betChip = new Sprite(assets.get('chipGold'));
    this.betChip.anchor.set(0.5);
    this.betChip.scale.set(0.7);
    this.betChip.y = 40;
    this.betChip.x = -14;
    this.betChip.visible = false;
    this.addChild(this.betChip);

    this.betText = new Text({
      text: '',
      style: {
        fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 12, fill: PAL.gold, fontWeight: 'bold',
        stroke: { color: 0x000000, width: 3 },
      },
    });
    this.betText.anchor.set(0, 0.5);
    this.betText.x = -2;
    this.betText.y = 40;
    this.betText.resolution = 2;
    this.betText.visible = false;
    this.addChild(this.betText);

    // Player's own chip stack (their real amount), resting beside the plate.
    this.stack = new ChipStack(assets, 0.5);
    this.stack.setLabelVisible(false);
    this.stack.position.set(62, 16);
    this.addChild(this.stack);

    // Dealer button
    this.dealerButton = new Sprite(assets.get('dealer'));
    this.dealerButton.anchor.set(0.5);
    this.dealerButton.position.set(48, 22);
    this.dealerButton.visible = false;
    this.addChild(this.dealerButton);

    // Small/big-blind badge
    this.blindBadge = new Graphics();
    this.blindLabel = new Text({
      text: '', style: { fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 10, fontWeight: 'bold', fill: 0x101018 },
    });
    this.blindLabel.anchor.set(0.5);
    this.blindLabel.resolution = 2;
    this.blindBadge.position.set(48, 40);
    this.blindLabel.position.set(48, 40);
    this.blindBadge.visible = false;
    this.blindLabel.visible = false;
    this.addChild(this.blindBadge, this.blindLabel);

    // Timer ring on top of the avatar
    this.addChild(this.timerArc);

    // Emote bubble (above the seat)
    this.emoteText = new Text({
      text: '', style: { fontFamily: 'Georgia, serif', fontSize: 30 },
    });
    this.emoteText.anchor.set(0.5);
    this.emoteText.resolution = 2;
    this.emoteText.visible = false;
    this.emoteText.position.set(40, -52);
    this.addChild(this.emoteText);
  }

  public setHuman(isHuman: boolean): void {
    this.isHuman = isHuman;
  }

  public setCardScale(s: number): void {
    if (s === this.cardScale) return;
    this.cardScale = s;
    this.cardSig = ''; // force rebuild at the new size
  }

  public setCardsVisible(v: boolean): void {
    this.cardsLayer.visible = v;
  }

  // Highlight only the hole cards that belong to the winning hand (keys is a set
  // of "rank-suit"; pass null to clear all highlights).
  public highlightWinningCards(keys: Set<string> | null): void {
    for (const c of this.cards) {
      c.setHighlight(!!keys && keys.has(`${c.rank}-${c.suit}`));
    }
  }

  private drawPanel(active: boolean): void {
    const g = this.panel;
    g.clear();
    g.roundRect(-62, -20, 124, 48, 10).fill({ color: 0x000000, alpha: 0.4 });
    g.roundRect(-62, -22, 124, 48, 10).fill({ color: 0x191226, alpha: 0.95 });
    g.roundRect(-62, -22, 124, 16, 10).fill({ color: 0xffffff, alpha: 0.04 });
    g.roundRect(-62, -22, 124, 48, 10).stroke({ width: 2, color: active ? PAL.gold : PAL.railHi });
  }

  public updatePlayer(player: Player | null, isDealer: boolean, inHand: boolean): void {
    if (!player) {
      this.visible = false;
      return;
    }
    this.visible = true;
    this.player = player;
    this.avatar.texture = this.assets.get(`avatar_${player.avatar % 8}`);
    this.nameText.text = player.name.length > 8 ? player.name.slice(0, 8) : player.name;
    this.chipsText.text = `$${player.chips}`;

    const folded = player.status === 'folded';
    this.alpha = folded ? 0.5 : 1;

    // Action badge
    const act = player.action;
    if (folded) {
      this.showBadge('FOLD', 0x6a6a78);
    } else if (player.winAmount > 0) {
      this.showBadge(`WIN +$${player.winAmount}`, PAL.gold, 0x3a2a00);
    } else if (act && act !== 'none' && act !== 'blind') {
      const color = act === 'fold' ? PAL.red : act === 'check' ? PAL.blue : PAL.green;
      this.showBadge(act.toUpperCase(), color, 0x101018);
    } else {
      this.actionBadge.visible = false;
    }

    // Bet chip
    if (player.betThisRound > 0 && !folded) {
      this.betText.text = `$${player.betThisRound}`;
      this.betText.visible = true;
      this.betChip.visible = true;
    } else {
      this.betText.visible = false;
      this.betChip.visible = false;
    }

    this.dealerButton.visible = isDealer;

    // Player's chip pile reflects their current stack
    this.stack.setAmount(folded ? 0 : player.chips);

    // Hole cards
    this.updateCards(player, folded, inHand);
  }

  private updateCards(player: Player, folded: boolean, inHand: boolean): void {
    const has = player.holeCards && player.holeCards.length === 2;
    let sig = 'none';
    let mode: 'face' | 'back' | 'none' = 'none';
    if (folded) {
      mode = 'none';
    } else if (has) {
      mode = 'face';
      sig = `face:${player.holeCards[0].rank}-${player.holeCards[0].suit}:${player.holeCards[1].rank}-${player.holeCards[1].suit}`;
    } else if (inHand && (player.status === 'active' || player.status === 'allin' || player.status === 'waiting')) {
      mode = 'back';
      sig = 'back';
    }

    const prevSig = this.cardSig;
    if (sig === prevSig) return;
    this.cardSig = sig;
    // Reveal flip when an opponent's face-down cards turn face-up at showdown.
    const reveal = mode === 'face' && prevSig === 'back';

    // Rebuild
    for (const c of this.cards) { this.cardsLayer.removeChild(c); c.destroy(); }
    this.cards = [];
    if (mode === 'none') return;

    const scale = (this.isHuman ? 0.74 : 0.52) * this.cardScale;
    const cw = this.assets.cardWidth * scale;
    const gap = this.isHuman ? 10 : 4;
    const angle = this.isHuman ? 0.05 : 0.08;
    for (let i = 0; i < 2; i++) {
      const data = mode === 'face' ? player.holeCards[i] : { rank: 2, suit: 0 };
      const card = new Card(data.rank, data.suit, this.assets);
      card.setBaseScale(scale);
      if (mode === 'face') {
        if (reveal) { card.showBack(); card.flipFaceUp(0.45); }
        else card.showFace();
      } else {
        card.showBack();
      }
      const dir = i === 0 ? -1 : 1;
      card.x = dir * (cw / 2 + gap / 2);
      card.rotation = dir * angle;
      card.y = Math.abs(dir) * 2;
      this.cardsLayer.addChild(card);
      this.cards.push(card);
    }
  }

  private showBadge(text: string, bg: number, fg = 0xffffff): void {
    this.actionText.text = text;
    this.actionText.style.fill = fg;
    const w = this.actionText.width + 16;
    this.actionBg.clear();
    this.actionBg.roundRect(-w / 2, -10, w, 20, 6).fill(bg);
    this.actionBg.roundRect(-w / 2, -10, w, 20, 6).stroke({ width: 1.5, color: 0x000000, alpha: 0.3 });
    this.actionBadge.visible = true;
  }

  public setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    this.drawPanel(active);
    if (!active) {
      this.glow.clear();
      this.timerArc.clear();
    }
  }

  // Position of the countdown ring (centered on the avatar).
  private static readonly RING_X = -44;
  private static readonly RING_Y = 4;
  private static readonly RING_R = 18;

  // Draw a clean arc. A moveTo to the arc's start point is REQUIRED before
  // arc() — without it Pixi draws a spoke from the path's current point.
  private drawArc(from: number, to: number, width: number, color: number, alpha = 1): void {
    const g = this.timerArc;
    const { RING_X: x, RING_Y: y, RING_R: r } = PlayerSeat;
    g.moveTo(x + Math.cos(from) * r, y + Math.sin(from) * r);
    g.arc(x, y, r, from, to);
    g.stroke({ width, color, alpha, cap: 'round' });
  }

  // Countdown ring around the avatar. ratio < 0 clears it.
  public setTimer(ratio: number, color: number): void {
    const g = this.timerArc;
    g.clear();
    if (ratio < 0) return;
    const { RING_X: x, RING_Y: y, RING_R: r } = PlayerSeat;
    g.circle(x, y, r + 1).fill({ color: 0x0a0612, alpha: 0.55 });
    this.drawArc(0, Math.PI * 2, 4, 0x000000, 0.45); // full track
    if (ratio > 0) {
      const start = -Math.PI / 2;
      this.drawArc(start, start + ratio * Math.PI * 2, 4, color);
    }
  }

  // Smooth rotating "thinking" spinner for bots (unknown remaining time).
  public setThinking(elapsed: number): void {
    this.timerArc.clear();
    this.drawArc(0, Math.PI * 2, 4, 0x000000, 0.45); // full track
    const a0 = (elapsed * 4.2) % (Math.PI * 2);
    this.drawArc(a0, a0 + 1.8, 4, PAL.blue);
  }

  // Small/Big-blind marker beside the seat.
  public setBlind(isSB: boolean, isBB: boolean): void {
    const show = isSB || isBB;
    this.blindBadge.visible = show;
    this.blindLabel.visible = show;
    if (!show) return;
    this.blindLabel.text = isBB ? 'BB' : 'SB';
    const col = isBB ? PAL.gold : 0xbfe0ff;
    this.blindBadge.clear();
    this.blindBadge.circle(48, 40, 9).fill(col);
    this.blindBadge.circle(48, 40, 9).stroke({ width: 1.5, color: 0x101018, alpha: 0.5 });
  }

  // Float an emoji above the seat for a couple of seconds.
  public showEmote(emoji: string): void {
    this.emoteText.text = emoji;
    this.emoteText.visible = true;
    this.emoteText.alpha = 1;
    this.emoteText.scale.set(0.4);
    this.emoteLife = 2.2;
  }

  public update(dt: number): void {
    for (const c of this.cards) c.update(dt);
    if (this.active) {
      this.pulseT += dt;
      const a = 0.45 + Math.sin(this.pulseT * 4) * 0.25;
      this.glow.clear();
      this.glow.roundRect(-66, -26, 132, 56, 12).stroke({ width: 3, color: PAL.gold, alpha: a });
      this.glow.roundRect(-70, -30, 140, 64, 14).stroke({ width: 2, color: PAL.gold, alpha: a * 0.4 });
    }
    if (this.emoteLife > 0) {
      this.emoteLife -= dt;
      // pop in, then drift up and fade out
      const s = Math.min(1, (2.2 - this.emoteLife) * 6);
      this.emoteText.scale.set(0.4 + s * 0.7);
      this.emoteText.y = -52 - (2.2 - this.emoteLife) * 14;
      this.emoteText.alpha = this.emoteLife < 0.6 ? this.emoteLife / 0.6 : 1;
      if (this.emoteLife <= 0) this.emoteText.visible = false;
    }
  }

  public showWin(amount: number): void {
    this.showBadge(`WIN +$${amount}`, PAL.gold, 0x3a2a00);
    this.alpha = 1;
  }

  public showHandResult(name: string): void {
    this.showBadge(name, PAL.blue, 0xffffff);
  }
}
