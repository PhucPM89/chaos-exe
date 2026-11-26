class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, duration = 0.08, type = 'sine', gainVal = 0.08, slideTo = null) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  shoot() {
    this.tone(420, 0.07, 'square', 0.04, 170);
  }

  hit() {
    this.tone(180, 0.09, 'sawtooth', 0.07, 80);
  }

  hitmarker() {
    this.tone(1100, 0.045, 'triangle', 0.06, 750);
  }

  jump() {
    this.tone(260, 0.1, 'triangle', 0.06, 520);
  }

  goal() {
    this.tone(523, 0.09, 'triangle', 0.09, 659);
    setTimeout(() => this.tone(784, 0.16, 'triangle', 0.09), 70);
  }

  explosion() {
    this.tone(140, 0.28, 'sawtooth', 0.12, 42);
  }

  alarm() {
    this.tone(680, 0.14, 'square', 0.08, 420);
    setTimeout(() => this.tone(680, 0.14, 'square', 0.08, 420), 150);
  }

  cardPick() {
    this.tone(587, 0.08, 'triangle', 0.08, 880);
  }

  tick() {
    this.tone(880, 0.05, 'sine', 0.05);
  }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, idx) => {
      setTimeout(() => this.tone(f, 0.22, 'triangle', 0.08), idx * 95);
    });
  }

  emote(pitch = 440) {
    this.tone(pitch, 0.12, 'triangle', 0.07, pitch * 1.25);
  }
}

export const sfx = new SoundFX();
