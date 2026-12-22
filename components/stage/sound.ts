import { drive } from "./drive-store";
import type { Noise } from "./sim/sim.ts";

/** A few synthesised noises for the simulator; nothing is loaded and nothing plays before it starts. */
class Sound {
  private ctx?: AudioContext;
  private noise?: AudioBuffer;

  wake() {
    this.ctx ??= new AudioContext();
    void this.ctx.resume();
    if (!this.noise) {
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.4, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
  }

  private hiss(freq: number, q: number, level: number, length: number) {
    const c = this.ctx;
    if (!c || !this.noise || !drive.get().sound) return;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(level, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + length);
    s.connect(f).connect(g).connect(c.destination);
    s.start();
    s.stop(c.currentTime + length);
  }

  private tone(from: number, to: number, level: number, length: number, type: OscillatorType = "sine", after = 0) {
    const c = this.ctx;
    if (!c || !drive.get().sound) return;
    const t = c.currentTime + after;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + length);
  }

  private last = 0;
  private hum?: { tone: OscillatorNode; level: GainNode };

  /** the drive motors: higher and louder with speed */
  motor(speed: number) {
    const c = this.ctx;
    if (!c) return;
    if (!this.hum) {
      const tone = c.createOscillator();
      tone.type = "sawtooth";
      const soft = c.createBiquadFilter();
      soft.type = "lowpass";
      soft.frequency.value = 420;
      const level = c.createGain();
      level.gain.value = 0;
      tone.connect(soft).connect(level).connect(c.destination);
      tone.start();
      this.hum = { tone, level };
    }
    const on = drive.get().sound && drive.get().mode === "drive";
    this.hum.tone.frequency.setTargetAtTime(55 + speed * 95, c.currentTime, 0.05);
    this.hum.level.gain.setTargetAtTime(on ? Math.min(0.035, speed * 0.028) : 0, c.currentTime, 0.06);
  }

  play(n: Noise) {
    const c = this.ctx;
    switch (n.kind) {
      case "shot":
        this.hiss(900, 0.8, 0.35, 0.09);
        this.tone(220, 70, 0.3, 0.12);
        break;
      case "intake":
        this.tone(320, 520, 0.12, 0.08, "triangle");
        break;
      case "land":
        this.hiss(1800, 2, 0.22, 0.07);
        this.tone(660, 640, 0.08, 0.1, "triangle");
        break;
      case "rim":
      case "bump": {
        // not more often than the ear can tell apart
        if (!c || c.currentTime - this.last < 0.09) break;
        this.last = c.currentTime;
        const k = n.kind === "rim" ? 0.5 : Math.min(1, n.speed! / 1.4);
        this.hiss(n.kind === "rim" ? 1100 : 260, 1.4, 0.42 * k, 0.1);
        if (n.kind === "bump") this.tone(120, 55, 0.4 * k, 0.14);
        break;
      }
      case "ramp":
        this.tone(170, 260, 0.05, 0.38, "sawtooth");
        break;
      case "jam":
        this.tone(140, 120, 0.1, 0.12, "square");
        break;
      case "tip":
        this.tone(90, 45, 0.5, 0.45);
        this.hiss(300, 0.6, 0.4, 0.35);
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.12, 0.22, "square", 0.18 + i * 0.08));
    }
  }
  end() {
    [784, 523, 392].forEach((f, i) => this.tone(f, f, 0.14, 0.3, "square", i * 0.16));
  }
}
export const sound = new Sound();
