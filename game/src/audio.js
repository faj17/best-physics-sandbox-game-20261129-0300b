// TUMBLEFORGE — synthesized sound effects (WebAudio, no audio files).
// One clear job: thuds, booms, clicks and a win jingle, all generated.

export function makeAudio() {
  let ctx = null;
  let muted = false;
  function ac() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function noiseBuffer(c, seconds) {
    const buf = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }
  return {
    unlock() { ac(); },
    setMuted(v) { muted = v; },
    isMuted() { return muted; },
    thud(strength) {
      if (muted) return;
      const c = ac(); if (!c) return;
      const t = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140 + strength * 60, t);
      osc.frequency.exponentialRampToValueAtTime(55, t + 0.12);
      gain.gain.setValueAtTime(Math.min(0.5, 0.08 + strength * 0.4), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain).connect(c.destination);
      osc.start(t); osc.stop(t + 0.16);
    },
    boom() {
      if (muted) return;
      const c = ac(); if (!c) return;
      const t = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c, 0.7);
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, t);
      filter.frequency.exponentialRampToValueAtTime(80, t + 0.6);
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.9, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      src.connect(filter).connect(gain).connect(c.destination);
      src.start(t); src.stop(t + 0.7);
    },
    click() {
      if (muted) return;
      const c = ac(); if (!c) return;
      const t = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(880, t);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(gain).connect(c.destination);
      osc.start(t); osc.stop(t + 0.07);
    },
    win() {
      if (muted) return;
      const c = ac(); if (!c) return;
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => {
        const t = c.currentTime + i * 0.13;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        osc.connect(gain).connect(c.destination);
        osc.start(t); osc.stop(t + 0.36);
      });
    },
  };
}
