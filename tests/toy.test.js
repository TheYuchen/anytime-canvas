// Run with node --test tests/toy.test.js
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const T = require("../docs/toy.js");
const sizes = [16, 64, 256, 1024];
const all = T.sensors.map((_, id) => id);

function median(values) {
  values.sort((a, b) => a - b);
  const m = values.length / 2;
  return (values[m - 1] + values[m]) / 2;
}

test("Table 12, independent simulation of 5,000 sessions per size", () => {
  const full = [66384, 86384, 96384, 106384];
  for (const [i, n] of sizes.entries()) {
    const firstTimes = [], lastTimes = [];
    for (let seed = 0; seed < 5000; seed++) {
      const { eighthMs, fullMs } = T.channel(n, seed);
      firstTimes.push(eighthMs);
      lastTimes.push(fullMs);
    }
    const measured = { eighthMs: median(firstTimes), fullMs: median(lastTimes) };
    assert.deepEqual(measured, { eighthMs: 4096, fullMs: full[i] });
    assert.deepEqual(measured, T.medians[n]);
  }
});

test("each larger draw keeps the earlier sensors and their serial transmissions", () => {
  for (const seed of [0, 5, 9, 17, 12345]) {
    let prefix = new Uint32Array();
    for (const n of sizes) {
      const draw = T.channel(n, seed);
      assert.deepEqual(draw, T.channel(n, seed));
      const { times, last, eighthMs, fullMs } = draw;
      assert.equal(times.length, n * 8);
      assert.equal(last.length, n);
      assert.deepEqual(times.subarray(0, prefix.length), prefix);
      for (let j = 0; j < n; j++) {
        let previous = 0;
        for (const ms of times.subarray(j * 8, j * 8 + 8)) {
          const extra = ms - previous - 2048;
          assert.ok(extra >= 0 && extra % 10000 === 0);
          previous = ms;
        }
        assert.equal(last[j], previous);
      }
      assert.equal(fullMs, Math.max(...last));
      assert.ok(times.filter(t => t < eighthMs).length < n);
      assert.ok(times.filter(t => t <= eighthMs).length >= n);
      prefix = times;
    }
  }
  assert.deepEqual(sizes.map(n => T.channel(n).fullMs), [66384, 76384, 86384, 106384]);
  assert.equal(T.channel(16, 5).eighthMs, 2048);
  assert.throws(() => T.channel(0), RangeError);
});

function sameGrid(a, b) {
  assert.deepEqual(a.H, b.H);
  assert.deepEqual(a.P, b.P);
  assert.equal(T.difference(a, b), 0);
  assert.equal(T.checksum(a), T.checksum(b));
  assert.deepEqual(T.pixels(a), T.pixels(b));
}

test("empty state, duplicate messages, repeated taps and independent snapshots", () => {
  const start = T.empty();
  assert.equal(start.H.length, T.size ** 2);
  assert.ok(start.H.every(h => h === 0));
  assert.ok(start.P.every(p => p === 16));
  assert.ok(T.pixels(start).every(g => g === 255));
  assert.deepEqual(T.shuffled([]), []);
  assert.deepEqual(T.shuffled([2]), [2]);
  for (const id of [...all, T.wrong]) {
    const once = T.toggle(start, id);
    assert.deepEqual(once.order, [id]);
    assert.deepEqual(T.add(once, id), once);
    assert.deepEqual(T.remove(start, id), start);
    assert.deepEqual(T.toggle(once, id), start);
    assert.deepEqual(start, T.empty());
  }
  assert.deepEqual(T.build([0, 4, 0]), T.build([0, 4]));
  for (const bad of [-1, 17, 0.5, null, "3"]) assert.throws(() => T.add(start, bad), RangeError);
});

test("shuffled replays agree in both integer grids for the same addresses", () => {
  for (const ids of [T.example.slice(0, 2), T.example, all, [...all, T.wrong]]) {
    const expected = T.build(ids);
    for (let seed = 0; seed < 12; seed++) {
      const order = T.shuffled(ids, seed);
      assert.notDeepEqual(order, ids);
      assert.deepEqual(order, T.shuffled(ids, seed));
      assert.deepEqual(order.slice().sort(), ids.slice().sort());
      sameGrid(T.build(order), expected);
    }
    assert.deepEqual(expected.order, ids);
  }
});

test("revoke an early packet after later arrivals, including a second slot at sensor zero", () => {
  const ids = [T.wrong, ...all];
  const mixed = T.build(ids);
  for (const id of ids) {
    const without = T.remove(mixed, id);
    assert.ok(T.difference(mixed, without) > 0);
    assert.notDeepEqual(T.pixels(mixed), T.pixels(without));
    sameGrid(without, T.build(ids.filter(k => k !== id)));
    sameGrid(T.add(without, id), mixed);
  }
  assert.notDeepEqual(T.pixels(T.add(T.empty(), T.wrong)), T.pixels(T.add(T.empty(), 0)));
  sameGrid(ids.reduce(T.remove, mixed), T.empty());
});

test("the comparison counts changed cells even when the gray levels agree", () => {
  const a = T.empty(), b = T.empty();
  b.P[1]++;
  b.P[2]++;
  b.H[2]++;
  assert.deepEqual(T.pixels(a), T.pixels(b));
  assert.equal(T.difference(a, b), 2);
  assert.notEqual(T.checksum(a), T.checksum(b));
});

test("two readings leave extra intersections, six resolve the three sources", () => {
  const peaks = n => {
    const gray = T.pixels(T.build(T.example.slice(0, n)));
    const low = Math.min(...gray);
    return gray.reduce((ids, g, i) => {
      if (g === low) ids.push(i);
      return ids;
    }, []);
  };
  const r = (T.size - 1) / 2;
  const truth = [[32, -34], [-37, -23], [13, 35]].map(([x, y]) => (y + r) * T.size + x + r);
  assert.ok(peaks(2).length > truth.length);
  for (const n of [6, 8]) assert.deepEqual(peaks(n), truth);
  const state = T.build(all);
  for (const i of truth) {
    assert.equal(state.H[i], 16 * 32 * 16);
    assert.equal(state.P[i], 16 + 16 * 32);
  }
});
