// Two illustrations for the project page. Load as a classic script or require from Node.
(function () {
  "use strict";

  // Each call starts its own random stream. The sensor count never enters the seed.
  function randomStream(seed) {
    if (!Number.isInteger(seed)) throw new TypeError("Expected an integer seed");
    let x = seed >>> 0;
    return function () {
      x = (x + 0x9e3779b9) >>> 0;
      let z = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
      z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
      return ((z ^ (z >>> 15)) >>> 0) / 4294967296;
    };
  }

  // Table 12 medians in milliseconds, before rounding to tenths of a second.
  const medians = Object.freeze({
    16: Object.freeze({ eighthMs: 4096, fullMs: 66384 }),
    64: Object.freeze({ eighthMs: 4096, fullMs: 86384 }),
    256: Object.freeze({ eighthMs: 4096, fullMs: 96384 }),
    1024: Object.freeze({ eighthMs: 4096, fullMs: 106384 }),
  });

  // Seed 9 illustrates four distinct completion times. Individual draws can tie.
  function channel(n, seed = 9) {
    if (!Number.isInteger(n) || !(n in medians)) throw new RangeError("Unsupported array size");
    const random = randomStream(seed);
    const times = new Uint32Array(n * 8), last = new Uint32Array(n);
    let fullMs = 0;
    // Independent parallel links, eight serial packets per link. Each loss adds
    // one 10 s timeout. A successful 128-byte packet takes 2048 ms at 500 bit/s.
    for (let j = 0; j < n; j++) {
      let ms = 0;
      for (let s = 0; s < 8; s++) {
        while (random() < 0.2) ms += 10000;
        ms += 2048;
        times[8 * j + s] = ms;
      }
      last[j] = ms;
      fullMs = Math.max(fullMs, ms);
    }
    // The nth arrival across all links may include several packets from one sensor.
    return { times, last, eighthMs: times.slice().sort()[n - 1], fullMs };
  }

  // A point emits a pulse. Its range from a sensor defines an arc in the disk.
  // Sensor 0 is at the top, then clockwise. Address 16 is a second slot at
  // sensor 0 with ranges from a different scene. It can be revoked independently.
  const radius = 96, size = 2 * radius + 1, cells = size * size;
  const sensors = Object.freeze(Array.from({ length: 16 }, (_, j) => {
    const angle = j * Math.PI / 8;
    return Object.freeze([Math.sin(angle), -Math.cos(angle)]);
  }));
  const wrong = sensors.length;
  const example = Object.freeze([0, 4, 10, 6, 14, 2, 8, 12]);
  const sources = [[-37, -23], [32, -34], [13, 35]];
  const other = [[-51, -10], [9, -55], [32, 55]];

  // Quantize distances once to quarter-cell units. Subsequent lookups, accumulation
  // and reversal use integers. The source coordinates are used only to make packets.
  const ranges = new Uint16Array((2 * radius + 1) ** 2 + 1);
  for (let q = 0; q < ranges.length; q++) ranges[q] = Math.round(4 * Math.sqrt(q));
  function distance(x, y) { return ranges[x * x + y * y]; }
  const packets = Array.from({ length: wrong + 1 }, (_, id) => {
    const [sx, sy] = sensors[id === wrong ? 0 : id];
    const cx = Math.round(radius * sx), cy = Math.round(radius * sy);
    const scene = id === wrong ? other : sources;
    const readings = scene.map(([x, y]) => distance(x - cx, y - cy));
    return { cx, cy, readings };
  });

  function empty() {
    return { H: new Uint16Array(cells), P: new Uint16Array(cells).fill(16), order: [] };
  }

  function update(state, id, sign) {
    if (!Number.isInteger(id) || id < 0 || id > wrong) throw new RangeError("Unknown packet");
    const active = state.order.includes(id);
    if (active === (sign > 0)) return state;
    const order = active ? state.order.filter(j => j !== id) : state.order.concat(id);
    const H = state.H.slice(), P = state.P.slice();
    const { cx, cy, readings: [a, b, c] } = packets[id];
    for (let y = -radius, i = 0; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++, i++) {
        if (x * x + y * y > radius * radius) continue;
        const r = distance(x - cx, y - cy);
        const error = Math.min(Math.abs(r - a), Math.abs(r - b), Math.abs(r - c));
        // A parabolic cross section gives the arcs a finite width. Overlapping
        // arcs from the same packet count once, at the strongest response.
        const mu = Math.max(0, 16 - Math.ceil(error * error / 16));
        const weight = 16 + mu;
        H[i] += sign * weight * mu;
        P[i] += sign * weight;
      }
    }
    return { H, P, order };
  }

  const add = (state, id) => update(state, id, 1);
  const remove = (state, id) => update(state, id, -1);
  const toggle = (state, id) => state.order.includes(id) ? remove(state, id) : add(state, id);
  const build = ids => ids.reduce(add, empty());

  function shuffled(ids, seed = 0) {
    const random = randomStream(seed);
    const out = Array.from(ids);
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    if (out.length > 1 && out.every((id, i) => id === ids[i])) out.push(out.shift());
    return out;
  }

  // Compare both sums before display quantization. The checksum is a short label.
  function difference(a, b) {
    let count = 0;
    for (let i = 0; i < cells; i++) {
      if (a.H[i] !== b.H[i] || a.P[i] !== b.P[i]) count++;
    }
    return count;
  }

  function checksum({ H, P }) {
    let h = 2166136261;
    for (let i = 0; i < cells; i++) {
      h = Math.imul(h ^ H[i], 16777619);
      h = Math.imul(h ^ P[i], 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  // Fixed gray scale, row-major, white outside the disk and before any arrivals.
  function pixels({ H, P }) {
    const gray = new Uint8ClampedArray(cells);
    for (let i = 0; i < cells; i++) {
      const value = H[i] / (16 * P[i]);
      gray[i] = 255 - Math.round(252 * value * value);
    }
    return gray;
  }

  const api = Object.freeze({
    channel, medians, sensors, wrong, size, example, empty, add, remove, toggle,
    build, shuffled, difference, checksum, pixels,
  });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.AnytimeToy = api;
})();
