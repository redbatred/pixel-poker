export type EaseFn = (t: number) => number;

export const Easings = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t: number) => {
    const c4 = (2 * Math.PI) / 3;
    return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
};

interface Tween {
  target: any;
  from: Record<string, number>;
  to: Record<string, number>;
  duration: number;
  elapsed: number;
  ease: EaseFn;
  onComplete?: () => void;
}

export class AnimationManager {
  private tweens: Tween[] = [];

  public tween(
    target: any,
    to: Record<string, number>,
    duration: number,
    ease: EaseFn = Easings.outCubic,
    onComplete?: () => void,
  ): void {
    const from: Record<string, number> = {};
    for (const key of Object.keys(to)) {
      from[key] = Number(target[key] ?? 0);
    }
    this.tweens.push({ target, from, to, duration, elapsed: 0, ease, onComplete });
  }

  public update(dt: number): void {
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      // Drop tweens whose target was destroyed mid-flight — mutating a destroyed
      // PixiJS object throws, which would otherwise break every other tween.
      if (tw.target == null || tw.target.destroyed) {
        this.tweens.splice(i, 1);
        continue;
      }
      tw.elapsed += dt;
      const t = Math.min(1, tw.elapsed / tw.duration);
      const e = tw.ease(t);
      try {
        for (const key of Object.keys(tw.to)) {
          tw.target[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * e;
        }
      } catch {
        // Target became invalid; discard this tween and keep the rest running.
        this.tweens.splice(i, 1);
        continue;
      }
      if (t >= 1) {
        this.tweens.splice(i, 1);
        try { tw.onComplete?.(); } catch (err) { console.warn('tween onComplete failed', err); }
      }
    }
  }

  public kill(target: any): void {
    this.tweens = this.tweens.filter((t) => t.target !== target);
  }

  public clear(): void {
    this.tweens = [];
  }
}