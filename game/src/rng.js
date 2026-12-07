// Seeded random number generation (mulberry32). The whole simulation draws
// from one of these so a seed plus an input sequence always replays the
// same match.

export function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + this.next() * (max - min);
    },
    chance(probability) {
      return this.next() < probability;
    },
    pick(items) {
      return items[Math.floor(this.next() * items.length)];
    },
    // True with the given per-second rate over a timestep of dt seconds.
    perSecond(rate, dt) {
      return this.next() < 1 - Math.exp(-rate * dt);
    },
  };
}

export function parseSeedFromUrl(search) {
  const params = new URLSearchParams(search || '');
  const raw = Number(params.get('seed'));
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 7;
}
