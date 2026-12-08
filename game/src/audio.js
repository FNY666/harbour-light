// The sound of the ground: the crowd, the whistle, the boot on the ball and the roar of a goal.
// Every sound is made from scratch with the Web Audio API: no files, nothing loaded.

const NOISE_SECONDS = 2;

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let crowdSource = null;
  let enabled = true;
  let noiseBuffer = null;

  /** The audio context is made when the first sound is asked for: browsers want a gesture. */
  function ensure() {
    if (ctx) return ctx;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) {
      enabled = false;
      return null;
    }
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    return ctx;
  }

  /** A second of noise, made once and reused: the raw material for the crowd and the thuds. */
  function noise() {
    if (noiseBuffer) return noiseBuffer;
    const c = ensure();
    if (!c) return null;
    const length = c.sampleRate * NOISE_SECONDS;
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    noiseBuffer = buffer;
    return buffer;
  }

  return {
    get enabled() {
      return enabled;
    },
    /** Start the murmur of the crowd. */
    startCrowd() {
      const c = ensure();
      if (!c || crowdSource) return;
      const buffer = noise();
      if (!buffer) return;
      crowdSource = c.createBufferSource();
      crowdSource.buffer = buffer;
      crowdSource.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 480;
      filter.Q.value = 0.7;
      crowdGain = c.createGain();
      crowdGain.gain.value = 0.0;
      crowdSource.connect(filter);
      filter.connect(crowdGain);
      crowdGain.connect(master);
      crowdSource.start();
      // The crowd fades up over a couple of seconds.
      crowdGain.gain.setTargetAtTime(0.09, c.currentTime, 1.2);
    },
    /** The crowd gets louder: a goal, a near miss. */
    cheer(amount = 1) {
      const c = ensure();
      if (!c || !crowdGain) return;
      const now = c.currentTime;
      crowdGain.gain.cancelScheduledValues(now);
      crowdGain.gain.setValueAtTime(crowdGain.gain.value, now);
      crowdGain.gain.linearRampToValueAtTime(0.09 + 0.26 * amount, now + 0.25);
      crowdGain.gain.setTargetAtTime(0.09, now + 0.6, 1.4);
    },
    /**
     * The murmur of a crowd that is getting nervous: the level the crowd holds between the
     * bursts, raised as the ball comes near a goal and lowered again when it goes away.
     */
    setCrowd(level) {
      const c = ensure();
      if (!c || !crowdGain) return;
      const target = 0.06 + 0.13 * Math.max(0, Math.min(1, level));
      crowdGain.gain.setTargetAtTime(target, c.currentTime, 0.7);
    },
    /** The referee's whistle: two warbling tones. */
    whistle() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2050, now);
      osc.frequency.linearRampToValueAtTime(2650, now + 0.16);
      osc.frequency.linearRampToValueAtTime(2250, now + 0.34);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.16, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.45);
    },
    /** A boot on the ball: a short filtered thump whose pitch rises with the pace. */
  kick(power = 0.5) {
      const c = ensure();
      if (!c) return;
      const buffer = noise();
      if (!buffer) return;
      const now = c.currentTime;
      const src = c.createBufferSource();
      src.buffer = buffer;
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900 + 1500 * power, now);
      filter.frequency.exponentialRampToValueAtTime(180, now + 0.12);
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.10 + 0.16 * power, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(now);
      src.stop(now + 0.2);
    },
    /** The frame of the goal: a bright ringing tone. */
    post() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 1180;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.14, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.6);
    },
    /** A save: a soft thump with a little noise. */
    save() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(120, now + 0.14);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.12, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.25);
    },
    /** A short tune for the final whistle. */
    fanfare() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const start = now + i * 0.16;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.11, start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.5);
        osc.connect(gain);
        gain.connect(master);
        osc.start(start);
        osc.stop(start + 0.55);
      });
    },
    /** The bell that starts the match. */
    bell() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      [880, 1320, 1760].forEach((freq) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
        osc.connect(gain);
        gain.connect(master);
        osc.start(now);
        osc.stop(now + 1.0);
      });
    },
    toggle() {
      enabled = !enabled;
      if (master) master.gain.value = enabled ? 0.55 : 0;
      return enabled;
    },
  };
}
