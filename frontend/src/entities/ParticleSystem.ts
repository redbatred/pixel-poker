import { Container, Sprite, Texture, Ticker } from 'pixi.js';
import { AssetGenerator } from '../assets/AssetGenerator';

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rotation: number;
  rotSpeed: number;
  scale: number;
  gravity: number;
}

export class ParticleSystem extends Container {
  private particles: Particle[] = [];
  private sparkTextures: Texture[] = [];

  constructor(assets: AssetGenerator) {
    super();
    this.sparkTextures = [
      assets.get('spark_yellow'),
      assets.get('spark_red'),
      assets.get('spark_blue'),
      assets.get('spark_green'),
      assets.get('spark_white'),
    ];
  }

  public burst(x: number, y: number, count = 20, colors?: number[]): void {
    for (let i = 0; i < count; i++) {
      const tex = this.sparkTextures[Math.floor(Math.random() * this.sparkTextures.length)];
      const sprite = new Sprite(tex);
      sprite.anchor.set(0.5);
      sprite.x = x;
      sprite.y = y;
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 150;
      const life = 0.5 + Math.random() * 0.8;
      const scale = 1 + Math.random() * 2;
      sprite.scale.set(scale);
      this.addChild(sprite);
      this.particles.push({
        sprite,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        rotation: 0,
        rotSpeed: (Math.random() - 0.5) * 10,
        scale,
        gravity: 200,
      });
    }
  }

  public confetti(x: number, y: number, count = 40): void {
    for (let i = 0; i < count; i++) {
      const tex = this.sparkTextures[Math.floor(Math.random() * this.sparkTextures.length)];
      const sprite = new Sprite(tex);
      sprite.anchor.set(0.5);
      sprite.x = x + (Math.random() - 0.5) * 100;
      sprite.y = y;
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI;
      const speed = 100 + Math.random() * 200;
      const life = 1.0 + Math.random() * 1.5;
      const scale = 1.5 + Math.random() * 2;
      sprite.scale.set(scale);
      this.addChild(sprite);
      this.particles.push({
        sprite,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        rotation: 0,
        rotSpeed: (Math.random() - 0.5) * 15,
        scale,
        gravity: 150,
      });
    }
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.removeChild(p.sprite);
        p.sprite.destroy();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.rotation += p.rotSpeed * dt;
      p.sprite.rotation = p.rotation;
      p.sprite.alpha = p.life / p.maxLife;
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      this.removeChild(p.sprite);
      p.sprite.destroy();
    }
    this.particles = [];
  }
}