// WebAudio sound effects, all synthesized — no audio files. The context
// is created lazily on the first user gesture; every call is guarded so
// headless or muted environments simply stay silent.

export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    }
    try {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      ctx = new AudioCtor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
      return ctx;
    } catch {
      return null;
    }
  }

  function tone(freqStart, freqEnd, seconds, type, gainPeak) {
    const audio = ensureContext();
    if (!audio) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const t = audio.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + seconds);
    gain.gain.setValueAtTime(gainPeak, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  function noiseBurst(seconds, filterFreq, gainPeak) {
    const audio = ensureContext();
    if (!audio) return;
    const length = Math.floor(audio.sampleRate * seconds);
    const buffer = audio.createBuffer(1, length, audio.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = audio.createGain();
    const t = audio.currentTime;
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t + seconds * 0.25);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    source.connect(filter).connect(gain).connect(master);
    source.start(t);
  }

  function whistle(count) {
    for (let i = 0; i < count; i += 1) {
      setTimeout(() => tone(2350, 2150, 0.16, 'square', 0.045), i * 210);
    }
  }

  function playEvent(event) {
    switch (event.type) {
      case 'kick':
        tone(160, 60, 0.12, 'sine', 0.22);
        noiseBurst(0.06, 900, 0.08);
        break;
      case 'pass':
        tone(220, 110, 0.08, 'sine', 0.12);
        break;
      case 'touch':
        tone(300, 200, 0.04, 'sine', 0.04);
        break;
      case 'tackle':
        noiseBurst(0.1, 500, 0.12);
        break;
      case 'save':
        tone(420, 240, 0.14, 'triangle', 0.14);
        noiseBurst(0.12, 700, 0.1);
        break;
      case 'post':
        tone(880, 860, 0.3, 'triangle', 0.12);
        break;
      case 'goal':
        noiseBurst(1.6, 1400, 0.2);
        tone(523, 784, 0.35, 'triangle', 0.1);
        break;
      case 'whistle':
        whistle(event.count || 1);
        break;
      default:
        break;
    }
  }

  return {
    playEvents(events) {
      for (const event of events) playEvent(event);
    },
    unlock() {
      ensureContext();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 1;
      return muted;
    },
  };
}
