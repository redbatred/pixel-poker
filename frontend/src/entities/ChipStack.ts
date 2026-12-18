import { Container, Sprite, Text } from 'pixi.js';
import { AssetGenerator } from '../assets/AssetGenerator';

// Standard chip denominations (white $1, red $5, green $25, black $100) so the visible
// stack size scales naturally with the amount.
const CHIP_NAMES = ['chipWhite', 'chipRed', 'chipGreen', 'chipBlack'];
const CHIP_VALUES = [1, 5, 25, 100];

export class ChipStack extends Container {
  private assets: AssetGenerator;
  private stack: Container;
  private labelText: Text;
  private amount = 0;
  private chipScale: number;

  constructor(assets: AssetGenerator, chipScale = 0.85) {
    super();
    this.assets = assets;
    this.chipScale = chipScale;
    this.stack = new Container();
    this.addChild(this.stack);

    this.labelText = new Text({
      text: '',
      style: {
        fontFamily: '"Pixelify Sans", "Courier New", monospace', fontSize: 12, fill: 0xffffff,
        align: 'center', fontWeight: 'bold', stroke: { color: 0x000000, width: 3 },
      },
    });
    this.labelText.anchor.set(0.5);
    this.labelText.resolution = 2;
    this.labelText.y = -32;
    this.addChild(this.labelText);
  }

  public setLabelVisible(visible: boolean): void {
    this.labelText.visible = visible;
  }

  public setAmount(amount: number): void {
    this.amount = amount;
    this.stack.removeChildren();
    this.labelText.text = amount > 0 ? `$${amount}` : '';
    if (amount <= 0) return;

    // Break the amount into denomination columns (each column capped short so a
    // big stack reads as a few side-by-side columns, like a real chip tray).
    let remaining = amount;
    const cols: { name: string; count: number }[] = [];
    for (let i = CHIP_VALUES.length - 1; i >= 0; i--) {
      let c = Math.floor(remaining / CHIP_VALUES[i]);
      remaining -= c * CHIP_VALUES[i];
      while (c > 0) {
        const take = Math.min(6, c);
        cols.push({ name: CHIP_NAMES[i], count: take });
        c -= take;
      }
    }
    const shown = cols.slice(0, 5);
    const colW = 30 * this.chipScale * 0.78;
    const startX = -((shown.length - 1) * colW) / 2;
    const dy = 4.2 * this.chipScale;
    for (let ci = 0; ci < shown.length; ci++) {
      const col = shown[ci];
      for (let j = 0; j < col.count; j++) {
        const chip = new Sprite(this.assets.get(col.name));
        chip.anchor.set(0.5);
        chip.scale.set(this.chipScale);
        chip.x = startX + ci * colW + (Math.random() - 0.5) * 1.5;
        chip.y = -j * dy;
        this.stack.addChild(chip);
      }
    }
  }

  public getAmount(): number {
    return this.amount;
  }
}
