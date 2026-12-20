// Replay uses the bundled frames. Live mode loads the canvas model on request.
(function () {
  "use strict";
  const DATA = window.ANYTIME_DEMO, NS = "http://www.w3.org/2000/svg";
  const $ = (id) => document.getElementById(id);
  const el = (tag, a, p) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
  const INK = "#222222", HOLLOW = getComputedStyle(document.documentElement).getPropertyValue("--hollow").trim(), VERM = "#b8431a", PAPER = "#ffffff";
  const db = (x) => `${x.toFixed(1)} dB`;
  const sec = (ms) => (ms / 1000).toFixed(1);
  const signed = (x) => { const v = Math.round(x * 10) / 10; return v > 0 ? `+${v.toFixed(1)}` : v < 0 ? `\u2212${(-v).toFixed(1)}` : "0.0"; };
  const sci = (x) => { const e = Math.floor(Math.log10(x)), m = x / 10 ** e;          // 2.3 × 10⁻⁶
    const sup = String(e).replace("-", "\u207b").replace(/\d/g, (d) => "\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079"[d]);
    return `${m.toFixed(1)} \u00d7 10${sup}`; };


  // ---------------- language: ?lang=, then the saved choice, then the browser's languages
  const I18N = window.ANYTIME_I18N || { en: {} };
  const LANGS = [["en", "English"], ["zh-CN", "\u4e2d\u6587"], ["es", "Espa\u00f1ol"], ["ko", "\ud55c\uad6d\uc5b4"]];
  const norm = (x) => { x = String(x || "").toLowerCase();
    return x.startsWith("zh") ? "zh-CN" : x.startsWith("es") ? "es" : x.startsWith("ko") ? "ko" : x.startsWith("en") ? "en" : null; };
  const store = { get() { try { return localStorage.getItem("anytime-lang"); } catch (e) { return null; } },
                  set(v) { try { localStorage.setItem("anytime-lang", v); } catch (e) { /* private mode */ } } };
  let lang = norm(new URLSearchParams(location.search).get("lang")) || norm(store.get())
    || (navigator.languages || [navigator.language]).map(norm).find(Boolean) || "en";
  if (!I18N[lang]) lang = "en";
  const esc = (v) => String(v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  function t(key, vars, n) {                                             // n: a count; "key_1" holds the singular
    const tb = I18N[lang] || {}, en = I18N.en || {}, k1 = n === 1 && (key + "_1" in tb || key + "_1" in en) ? key + "_1" : key;
    const str = k1 in tb ? tb[k1] : k1 in en ? en[k1] : key;
    return vars ? str.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : str;
  }
  // Numbers that change while the session plays use equal-width digits. Each sentence is first laid out with every such number
  // at its widest value (GHOST, set per domain); the lines it breaks into are then kept for every value, so a shorter number only
  // shifts its own line a little and never rewraps the sentence. th() returns the HTML with that widest version attached as .g.
  const GHOST = {};
  const zeros = (v) => String(v).replace(/\d/g, "0");
  const th = (key, vars, n) => {
    const html = thWith(key, vars, n, false);
    if (!vars || !Object.keys(vars).some((k) => k in GHOST)) return html;
    const h = new String(html); h.g = thWith(key, vars, n, true); return h;
  };
  function thWith(key, vars, n, ghost) {                                 // as HTML: text escaped, the two packet marks inserted
    const v = {}; for (const k in vars || {}) v[k] = k === "dot" || k === "ring" ? vars[k]
      : k in GHOST ? `<span class="tnum">${esc(ghost ? GHOST[k] : vars[k])}</span>` : esc(vars[k]);
    return esc(t(key, null, n)).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m))
      .replace(/([^\s<>]*\s?)(<svg[\s\S]*?<\/svg>)([,.;:)\u3001\u3002\uff0c]?)/g, '<span class="nw">$1$2$3</span>');   // a mark stays with its word and stop (never reaching into a tag)
  }
  const textNodes = (el) => { const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), out = []; for (let x = w.nextNode(); x; x = w.nextNode()) out.push(x); return out; };
  const breakCache = new Map();
  function breaksOf(el) {                                                // [text node, offset] where each new line starts
    const out = [], rg = document.createRange(), lh = parseFloat(getComputedStyle(el).lineHeight) || 20; let top = null;
    textNodes(el).forEach((x, ni) => { const s = x.textContent;
      for (let i = 0; i < s.length; i++) { if (/\s/.test(s[i])) continue; rg.setStart(x, i); rg.setEnd(x, i + 1); const r = rg.getClientRects()[0];
        if (!r) continue; if (top !== null && r.top > top + lh / 2) out.push([ni, i]); top = r.top; } });
    return out;
  }
  function put(el, h) {                                                  // set a changing text with the line breaks of its widest version
    if (!h || !h.g) { el.innerHTML = String(h || ""); return; }
    const key = `${el.id}|${el.clientWidth}|${h.g}`;
    let br = breakCache.get(key);
    if (!br) { el.innerHTML = h.g; br = breaksOf(el); breakCache.set(key, br); }
    el.innerHTML = String(h);
    const nodes = textNodes(el);
    for (let j = br.length - 1; j >= 0; j--) { const [ni, i] = br[j], x = nodes[ni]; if (!x || i > x.textContent.length) continue;
      const tail = i > 0 ? x.splitText(i) : x; tail.parentNode.insertBefore(document.createElement("br"), tail); }
  }
  function fill(node, key, slots) {                                      // text with {slot}s that are elements
    node.textContent = "";
    t(key).split(/(\{\w+\})/).forEach((part) => {
      const m = /^\{(\w+)\}$/.exec(part), v = m && slots && slots[m[1]];
      if (v === undefined || v === null) { if (part) node.appendChild(document.createTextNode(part)); }
      else node.appendChild(typeof v === "function" ? v() : document.createTextNode(v));
    });
  }
  const link = (href, text) => () => { const a = document.createElement("a"); a.href = href; a.textContent = text; return a; };

  // ---------------- frames (grayscale sprites colored by an SVG filter)
  const sprites = {};
  const sprite = (src) => sprites[src] || (sprites[src] = Object.assign(new Image(), { src }));
  function draw(canvas, entry, k) {
    const im = sprite(entry.sprite), ctx = canvas.getContext("2d"), want = `${entry.sprite}#${k}`;
    canvas._want = want;
    const go = () => { if (canvas._want !== want) return; const z = entry.size, pad = entry.pad || 0, t = z + 2 * pad, r = Math.floor(k / entry.cols), c = k % entry.cols;
      ctx.imageSmoothingQuality = "high"; ctx.drawImage(im, c * t + pad, r * t + pad, z, z, 0, 0, canvas.width, canvas.height); };
    if (im.complete && im.naturalWidth) go(); else im.addEventListener("load", go, { once: true });
    if (!canvas._decoded?.has(entry.sprite) && im.decode) im.decode().then(() => { (canvas._decoded ||= new Set()).add(entry.sprite); go(); }, () => {});
  }
  function drawTruth(canvas) {                                         // the ground truth, scaled the same way as the frames
    const im = sprite(S.sample.gt), ctx = canvas.getContext("2d"), want = S.sample.gt; canvas._want = want;
    const go = () => { if (canvas._want !== want) return; ctx.imageSmoothingQuality = "high"; ctx.drawImage(im, 0, 0, canvas.width, canvas.height); };
    if (im.complete && im.naturalWidth) go(); else im.addEventListener("load", go, { once: true });
    if (im.decode) im.decode().then(go, () => {});                    // Safari can report a preloaded image complete before it can be drawn
    cm(canvas);
  }
  const cm = (node) => { node.classList.remove("cm-magma", "cm-viridis"); node.classList.add(`cm-${S.dom.colormap}`); return node; };

  // ---------------- state, mirrored in the URL
  const S = { dom: DATA.domains[0], sample: null, t: 4096, off: null, step: 2, playing: false };
  const samplesOf = (d) => d.samples;
  function readURL() {
    const q = new URLSearchParams(location.search);
    const d = DATA.domains.find((x) => x.domain === q.get("d")); if (d) S.dom = d;
    S.sample = S.dom.samples.find((x) => String(x.index) === q.get("s")) || S.dom.samples[0];
    if (q.has("t")) S.t = Math.max(0, Math.min(end(), +q.get("t") || 0));
    if (q.has("off")) S.off = q.get("off");
    if (q.has("step")) S.step = Math.max(0, Math.min(3, (+q.get("step") || 1) - 1));
    return q.has("t") || q.has("off") || q.has("step");
  }
  let urlTimer = null;
  function stateQuery() {                                               // the state on screen, now
    const q = new URLSearchParams(location.search);
    q.set("d", S.dom.domain); q.set("s", S.sample.index); q.set("t", Math.round(S.t));
    if (S.off) q.set("off", S.off); else q.delete("off");
    q.set("step", S.step + 1); if (lang !== "en" || q.has("lang")) q.set("lang", lang);
    return `${location.pathname}?${q}${location.hash}`;
  }
  function writeURL() {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => history.replaceState(null, "", stateQuery()), 250);
  }

  // ---------------- one figure: sensors around (or above) the image, eight packets per sensor
  const race = () => S.sample.race;
  const end = () => { const g = race().grid_ms; return g[g.length - 1]; };
  const kAt = (ms) => { const g = race().grid_ms; let k = 0; while (k + 1 < g.length && g[k + 1] <= ms) k++; return k; };
  // Sensor j sits where its packets put their weight: the footprint centroids of all six photoacoustic samples lie,
  // in order, clockwise around the image starting just past its left side (fitted: 187.5 deg + 22.5 deg per sensor).
  const ANGLE0 = 187.5;
  function geometry(dom) {
    if (dom.domain === "pat") {
      const C = 250, R = 177, half = (R - 4) / Math.SQRT2;
      return { W: 500, H: 500, img: [C - half, C - half, 2 * half], nodes: dom.nodes,
        node: (j) => { const a = (ANGLE0 + j * 360 / dom.nodes) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
          return { tick: [C + (R + 2) * c, C + (R + 2) * s, C + (R + 12) * c, C + (R + 12) * s],
                   dot: (q) => [C + (R + 19 + q * 7.2) * c, C + (R + 19 + q * 7.2) * s], dir: [c, s],
                   hit: `M ${C + (R - 2) * Math.cos(a - 0.17)} ${C + (R - 2) * Math.sin(a - 0.17)} L ${C + 250 * Math.cos(a - 0.17)} ${C + 250 * Math.sin(a - 0.17)} L ${C + 250 * Math.cos(a + 0.17)} ${C + 250 * Math.sin(a + 0.17)} L ${C + (R - 2) * Math.cos(a + 0.17)} ${C + (R - 2) * Math.sin(a + 0.17)} Z` }; },
        ring: { cx: C, cy: C, r: R } };
    }
    const x0 = 70, size = 360, top = 124, w = size / dom.nodes;      // seismic: receiver groups on a line above the section
    return { W: 500, H: 500, img: [x0, top, size], nodes: dom.nodes, line: [x0, 30, x0 + size, 30],
      node: (j) => { const x = x0 + (j + 0.5) * w;
        return { tick: [x, 22, x, 38], dot: (q) => [x, 52 + q * 8.5], dir: [0, -1], hit: `M ${x - w / 2 + 2} 10 H ${x + w / 2 - 2} V ${top - 6} H ${x - w / 2 + 2} Z` }; } };
  }
  function Figure(svg, box, layers) {
    const f = { svg, box, layers, dots: [], spokes: [] };
    f.build = (dom) => {
      const g = (f.g = geometry(dom)); svg.innerHTML = ""; svg.setAttribute("viewBox", `0 0 ${g.W} ${g.H}`);
      if (g.ring) el("circle", { cx: g.ring.cx, cy: g.ring.cy, r: g.ring.r, fill: "none", stroke: INK, "stroke-width": 1.2 }, svg);
      if (g.line) el("line", { x1: g.line[0], y1: g.line[1], x2: g.line[2], y2: g.line[3], stroke: INK, "stroke-width": 1.2 }, svg);
      el("rect", { x: g.img[0] - 0.6, y: g.img[1] - 0.6, width: g.img[2] + 1.2, height: g.img[2] + 1.2, fill: "none", stroke: INK, "stroke-width": 1.2 }, svg);
      f.dots = []; f.spokes = [];
      for (let j = 0; j < g.nodes; j++) {
        const n = g.node(j), sp = el("g", { class: "spoke", "data-j": j }, svg);
        if (svg.id === "ring") {
          sp.setAttribute("tabindex", "0");
          sp.setAttribute("role", "button");
        }
        el("path", { d: n.hit, fill: "transparent", class: "hit" }, sp);
        el("line", { x1: n.tick[0], y1: n.tick[1], x2: n.tick[2], y2: n.tick[3], stroke: INK, "stroke-width": 2.2, class: "tick" }, sp);
        const row = [];
        for (let q = 0; q < 8; q++) { const [x, y] = n.dot(q); row.push(el("circle", { cx: x, cy: y, r: 2.9 }, sp)); }
        f.dots.push(row); f.spokes.push(sp);
      }
      const [x, y, s] = g.img, pct = (v, of) => `${(100 * v / of).toFixed(3)}%`;
      layers.forEach((c) => { c.width = c.height = 512; Object.assign(c.style, { left: pct(x, g.W), top: pct(y, g.H), width: pct(s, g.W), height: pct(s, g.H) }); });
    };
    // state per packet: 0 not yet, 1 arrived, 2 wrong, 3 subtracted, 4 silent
    f.paint = (states) => states.forEach((row, j) => row.forEach((v, q) => {
      const d = f.dots[j][q], filled = v === 1 || v === 2;
      d.setAttribute("fill", v === 2 ? VERM : filled ? INK : "none");
      d.setAttribute("stroke", v === 3 ? VERM : v === 4 ? HOLLOW : filled ? "none" : HOLLOW);
      d.setAttribute("stroke-width", v === 3 ? 1.6 : 1.2);
      d.setAttribute("stroke-dasharray", v === 4 ? "1.5 1.5" : "");
      d.setAttribute("r", v === 2 || v === 3 ? 4.3 : filled ? 3.2 : 2.7);
    }));
    f.land = (j, q) => {                                               // a packet settling into its place, once
      const d = f.dots[j][q], [c, s] = f.g.node(j).dir;
      d.animate([{ transform: `translate(${c * 9}px, ${s * 9}px)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 380, easing: "ease-out" });
    };
    return f;
  }

  // ---------------- first screen
  const hero = Figure($("ring"), $("ring").parentNode, [$("img"), $("foot")]);
  let order = [];                                                      // per sensor: slots in order of arrival (inner dot first)
  const silOf = (off) => {
    if (!off) return null;
    if (S.dom.domain === "pat") { const [a, l] = off.split("-").map(Number); return { a, l, has: (j) => l > 0 && (j - a + 16) % 16 < l, k: a * 16 + l }; }
    const m = +off; return { mask: m, has: (j) => !((m >> j) & 1), k: m };
  };
  const silentSet = () => silOf(S.off);
  // ---------------- the words under the ring, as functions of the moment and the silenced sensors (also used to reserve their height)
  function abbrPSNR(h) {                                                // the first PSNR of the reading explains itself on hover
    const tag = (x) => String(x).replace("PSNR", `<abbr title="${esc(t("psnr.title")).replace(/"/g, "&quot;")}">PSNR</abbr>`);
    if (h && h.g) { const o = new String(tag(h)); o.g = tag(h.g); return o; }
    return tag(h);
  }
  function heroTexts(tm, sil) {
    const r = race(), total = S.dom.nodes * 8, kEnd = r.grid_ms.length - 1, full = r.models.canvas.psnr[kEnd], batchEnd = r.models.batch.psnr[kEnd];
    if (sil) {
      const quiet = r.times_ms.filter((row, j) => sil.has(j)).length, arrived = (S.dom.nodes - quiet) * 8;
      return { cap: abbrPSNR(th(`read.silent.${S.dom.domain}`, { q: quiet, a: arrived, n: total, dot: DOT, db: db(S.sample.free.psnr[sil.k]) }, quiet)),
               verdict: th(`verdict.silent.${S.dom.domain}`, { db: db(full), n: total }) };
    }
    const k = kAt(tm), score = r.models.canvas.psnr[k], arrived = r.times_ms.flat().filter((x) => x <= tm).length;
    const v = { s: sec(r.grid_ms[k]), a: arrived, n: total, dot: DOT, ring: RING, db: db(score) };
    return { cap: abbrPSNR(th(!arrived ? "read.none" : arrived < total ? "read.some" : "read.all", v)),
             verdict: arrived === total ? th("verdict.all", { db: db(batchEnd) })
               : th("verdict.wait", { s: sec(end() - tm), r: total - arrived, gain: signed(full - score), n: total }, total - arrived) };
  }
  function compareTexts(tm) {
    const r = race(), k = kAt(tm), arrived = r.times_ms.flat().filter((x) => x <= tm).length, total = S.dom.nodes * 8;
    const cap = (key, score, extra) => `<b>${esc(t(key))}</b>PSNR <span class="tnum">${db(score)}</span>` + (extra ? `<span class="note">${esc(extra)}</span>` : "");
    return { intro: th("cmp.intro", { a: arrived, n: total, s: sec(tm) }), k,
             canvas: cap("cmp.canvas", r.models.canvas.psnr[k]),
             batch: cap("cmp.batch", r.models.batch.psnr[k], t(arrived < total ? "cmp.batch.part" : "cmp.batch.all")),
             subset: cap("cmp.subset", r.models.subset.psnr[k]) };
  }
  function landsText(tm, sil) {
    const r = race(), g = r.grid_ms, k = kAt(tm);
    let arrived = 0, fresh = 0;
    r.times_ms.forEach((row, j) => row.forEach((tt) => { if (sil && sil.has(j)) return; if (tt <= tm) arrived++; if (tt <= g[k] && k > 0 && tt > g[k - 1]) fresh++; }));
    return sil ? th(`lands.silent.${S.dom.domain}`) : !arrived ? th("lands.none") : th("lands.read", { s: sec(g[k]), f: fresh, a: arrived }, fresh);
  }
  let prevArrived = null, hoverText = null;
  const units = () => (S.dom.domain === "pat" ? ["sensor", "sensors"] : ["receiver group", "receiver groups"]);
  const DOT = `<svg class="mark" viewBox="1.5 1.5 8 8" aria-hidden="true"><circle cx="5.5" cy="5.5" r="4" fill="${INK}"/></svg>`;
  const RING = `<svg class="mark" viewBox="1.25 1.25 8.5 8.5" aria-hidden="true"><circle cx="5.5" cy="5.5" r="3.6" fill="none" stroke="${HOLLOW}" stroke-width="1.3"/></svg>`;
  let verdictHTML = "";
  function fitEndLabel(axis) {
    const endLabel = axis.querySelector(".mk");
    if (!endLabel) return;
    const thumb = axis.querySelector(".now").getBoundingClientRect();
    const last = endLabel.getBoundingClientRect();
    const overlap = thumb.width && thumb.right > last.left - 6 && thumb.left < last.right + 6;
    endLabel.style.visibility = overlap ? "hidden" : "visible";
  }
  function fitEndLabels() { document.querySelectorAll(".axis").forEach(fitEndLabel); }
  const axisObserver = new ResizeObserver(fitEndLabels);
  document.querySelectorAll(".axis, .axis .now").forEach(el => axisObserver.observe(el));
  document.fonts.addEventListener("loadingdone", fitEndLabels);
  function paintHero(animate) {
    if (isLive()) { paintLive(); paintCompare(); paintLands(); return; }
    const sil = silentSet(); if (sil) S.t = end();                      // silenced sensors are shown at the end of the session
    const r = race(), tm = S.t, n = S.dom.nodes, total = n * 8;
    const states = r.times_ms.map((row, j) => order[j].map((s) => (sil && sil.has(j) ? 4 : row[s] <= tm ? 1 : 0)));
    hero.paint(states);
    hero.spokes.forEach((sp, j) => { const tk = sp.querySelector(".tick"), q = sil && sil.has(j);
      sp.setAttribute("aria-label", t(`hover.${q ? "silent." : ""}${S.dom.domain}`, { j: j + 1 }));
      tk.setAttribute("stroke", q ? HOLLOW : INK); tk.setAttribute("stroke-dasharray", q ? "2 2" : ""); });
    if (animate && prevArrived) states.forEach((row, j) => row.forEach((v, q) => { if (v === 1 && prevArrived[j][q] === 0) hero.land(j, q); }));
    prevArrived = states;
    const arrived = states.flat().filter((v) => v === 1).length, img = cm($("img"));
    const kEnd = r.grid_ms.length - 1, full = r.models.canvas.psnr[kEnd], batchEnd = r.models.batch.psnr[kEnd];
    if (sil) draw(img, S.sample.free, sil.k); else draw(img, r.models.canvas, kAt(tm));
    const words = heroTexts(tm, sil);
    put($("ring-cap"), words.cap); verdictHTML = words.verdict;
    if (!hoverText) put($("verdict"), verdictHTML);
    const tg = $("silence"); tg.setAttribute("aria-pressed", String(!!sil)); tg.textContent = t(`silence.${sil ? "off" : "on"}.${S.dom.domain}`);
    const f = 100 * tm / end();
    document.querySelectorAll(".axis").forEach((ax) => { ax.querySelector(".done").style.width = `${f}%`; const h = ax.querySelector(".handle");
      h.style.left = `${f}%`; h.setAttribute("aria-valuetext", t("a11y.seconds", { s: sec(tm) }));
      const nw = h.querySelector(".now"); nw.textContent = `${sil ? sec(end()) : sec(r.grid_ms[kAt(tm)])} s`;
      nw.style.transform = f < 6 ? "translateX(-13%)" : f > 94 ? "translateX(-87%)" : "translateX(-50%)";
      fitEndLabel(ax);
      h.setAttribute("aria-valuemax", end() / 1000); h.setAttribute("aria-valuenow", tm / 1000); });
    paintCompare(); paintLands();
    writeURL();
  }
  function paintCompare() {
    const r = race(), sil = silentSet(), tm = sil ? end() : S.t, k = kAt(tm), arrived = r.times_ms.flat().filter((x) => x <= tm).length, total = S.dom.nodes * 8;
    draw(cm($("cmp-canvas")), r.models.canvas, k); draw(cm($("cmp-batch")), r.models.batch, k); draw(cm($("cmp-subset")), r.models.subset, k);
    drawTruth($("cmp-truth"));
    const words = compareTexts(tm);
    put($("cmp-intro"), words.intro); $("cmp-canvas-cap").innerHTML = words.canvas;
    $("cmp-batch-cap").innerHTML = words.batch; $("cmp-subset-cap").innerHTML = words.subset;
  }
  function buildHero() {
    const r = race(), n = S.dom.nodes, total = n * 8;
    order = r.times_ms.map((row) => row.map((t, s) => [t, s]).sort((a, b) => a[0] - b[0]).map((x) => x[1]));
    hero.build(S.dom); prevArrived = null;
    drawTruth($("truth")); drawTruth($("truth-mini"));
    const first = sprite(r.models.canvas.sprite), rest = () => {        // the rest after the first frames, so they do not compete
      [r.models.batch, r.models.subset, S.sample.free].forEach((m) => sprite(m.sprite)); if (S.sample.wrong) sprite(S.sample.wrong.sprite); };
    if (first.complete) rest(); else first.addEventListener("load", rest, { once: true });
    spark();
    $("claim").textContent = t("claim");
    $("lede").textContent = t(`lede.${S.dom.domain}`);
    $("ring").setAttribute("aria-label", t(`a11y.ring.${S.dom.domain}`));
    const ax = $("axis"); ax.querySelectorAll(".mk").forEach((m) => m.remove());
    document.querySelectorAll(".axis").forEach((ax2) => { ax2.querySelectorAll(".mk").forEach((m) => m.remove());
      [[end(), t("axis.end", { s: sec(end()) })]].forEach(([tm, lab]) => {
        const m = document.createElement("div"); m.className = "mk"; m.style.left = `${100 * tm / end()}%`; m.textContent = lab;
        m.style.transform = tm === 0 ? "none" : "translateX(-100%)"; ax2.appendChild(m); }); });
    const J = $("jump"), A = $("acts"); A.innerHTML = "";                  // the links row lives inside the actions row
    const tg = document.createElement("button"); tg.id = "silence"; tg.className = "toggle"; A.appendChild(tg);
    tg.onclick = () => { stop(); hoverText = null;
      if (silentSet()) S.off = null; else S.off = S.dom.domain === "pat" ? "4-4" : String(0b11100);
      paintHero(false); };
    J.textContent = "";
    J.append(link("#why-h", t("why.jump"))(), link("#compare-h", t("jump.compare"))(), link("#revoke-h", t("jump.revoke"))()); J.lastChild.id = "to-revoke";
    A.appendChild(J);
    const J2 = $("jump2"); J2.textContent = "";                         // the same two ways down, in the left column on wide screens
    J2.append(link("#why-h", t("why.jump"))(), link("#compare-h", t("jump.compare"))(), link("#revoke-h", t("jump.revoke"))());
    J2.lastChild.onclick = (ev) => $("to-revoke").onclick(ev);
    const T = $("tools"); T.textContent = "";
    const py = document.createElement("button"); py.className = "linkish py"; py.id = "py-hero"; py.textContent = t("py.copy");
    py.title = t("py.title"); py.onclick = () => copyPy("time", py); T.appendChild(py);
    const cl = document.createElement("button"); cl.className = "linkish py"; cl.id = "copy-link"; cl.textContent = t("share.copy");
    cl.onclick = () => { const u = new URL(stateQuery(), location.href).href; history.replaceState(null, "", stateQuery()); copyText(u, cl, t("share.copied")); };
    T.appendChild(cl);
    $("to-revoke").onclick = (ev) => { ev.preventDefault(); S.step = 0; renderRevoke(); writeURL();
      $("revoke-h").scrollIntoView({ behavior: "smooth", block: "start" });
      $("revoke-h").classList.remove("flash"); void $("revoke-h").offsetWidth; $("revoke-h").classList.add("flash"); };
    paintHero(false);
  }
  async function copyText(text, btn, done) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    const old = btn.textContent; btn.textContent = done; setTimeout(() => { btn.textContent = old; }, 1600);
  }
  // PSNR of the canvas over the session, a thin line above the time axis; the decoder that waits has one point, at the end
  function spark() {
    const sv = $("spark"), r = race(), g = r.grid_ms, p = r.models.canvas.psnr, kEnd = g.length - 1, b = r.models.batch.psnr[kEnd];
    sv.setAttribute("viewBox", "0 0 1000 36"); sv.setAttribute("preserveAspectRatio", "none"); sv.innerHTML = "";
    const lo = Math.min(...p, b) - 1, hi = Math.max(...p, b) + 1, X = (ms) => 1000 * ms / end(), Y = (v) => 34 - 32 * (v - lo) / (hi - lo);
    const pts = []; g.forEach((ms, k) => { pts.push(`${X(ms).toFixed(1)},${Y(p[k]).toFixed(1)}`); pts.push(`${X(k + 1 < g.length ? g[k + 1] : end()).toFixed(1)},${Y(p[k]).toFixed(1)}`); });
    el("polygon", { points: `0,34 ${pts.join(" ")} 1000,34`, fill: "rgba(34, 34, 34,0.07)" }, sv);
    el("polyline", { points: pts.join(" "), fill: "none", stroke: INK, "stroke-width": 1.5, "vector-effect": "non-scaling-stroke" }, sv);
    $("spark-dot").style.top = `calc(var(--z) * ${(2 + Y(b)).toFixed(2)}px)`;
    $("spark-cap").textContent = t("spark.cap", { a: db(p[kEnd]), b: db(b) });
  }
  function status(txt) { hoverText = txt || null; put($("verdict"), hoverText || verdictHTML); }

  // ---------------- time: play, drag the handle, keys
  let raf = null, last = 0;
  const RATE = (t) => (t < 8192 ? 2 : 14);                             // channel seconds per second of playback
  const icons = (playing) => { document.querySelectorAll("#play-icon, .play-icon").forEach((p) => p.setAttribute("d", playing ? "M3 2h4v12H3zM9 2h4v12H9z" : "M4 2 14 8 4 14z"));
    document.querySelectorAll(".play").forEach((b) => b.setAttribute("aria-label", t(playing ? "a11y.pause" : "a11y.play"))); };
  function stop() { if (raf) cancelAnimationFrame(raf); raf = null; S.playing = false; icons(false); }
  let touched = false;
  function play(until, then) {
    if (raf) return stop();
    if (S.off) S.off = null;
    if (S.t >= end()) S.t = 0;
    S.playing = true; icons(true);
    last = performance.now();
    const goal = until || end();
    const step = (now) => { S.t = Math.min(goal, S.t + RATE(S.t) * Math.max(0, now - last)); last = now; paintHero(true);
      if (S.t >= goal) { stop(); if (then) then(); return; } raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
  }
  $("play-btn").onclick = () => { touched = true; play(); };
  $("play2").onclick = () => { touched = true; play(); };
  ["ring", "acts", "jump"].forEach((id) => $(id).addEventListener("pointerdown", () => { touched = true; }, true));
  document.querySelectorAll(".axis").forEach((axis) => {
    const tOf = (ev) => { const b = axis.getBoundingClientRect(); return end() * Math.max(0, Math.min(1, (ev.clientX - b.left) / b.width)); };
    axis.addEventListener("pointerdown", (ev) => { touched = true; stop(); status(S.off ? esc(t(`time.reset.${S.dom.domain}`)) : "");
      S.off = null; axis.setPointerCapture(ev.pointerId); axis._drag = true; S.t = tOf(ev); paintHero(false); setTimeout(() => status(""), 2500); });
    axis.addEventListener("pointermove", (ev) => { if (axis._drag) { S.t = tOf(ev); paintHero(false); } });
    axis.addEventListener("pointerup", () => { axis._drag = false; });
    axis.querySelector(".handle").addEventListener("keydown", (ev) => {
      const d = { ArrowRight: 1000, ArrowLeft: -1000, PageUp: 10000, PageDown: -10000 }[ev.key]; if (d === undefined) return;
      ev.preventDefault(); stop(); S.off = null; S.t = Math.max(0, Math.min(end(), S.t + d)); paintHero(false);
    });
  });

  // ---------------- where each packet lands: the weight collected so far, and the cells the newest packets went to
  const bytes = (f, key) => (f["_" + key] = f["_" + key] || Uint8Array.from(atob(f[key]), (c) => c.charCodeAt(0)));
  function outlineCells(ctx, values, grid) {
    const peak = Math.max(...values), z = ctx.canvas.width / grid;
    if (!peak) return;
    ctx.beginPath();
    values.forEach((v, i) => {
      if (v >= 0.5 * peak) ctx.rect((i % grid) * z + 4, Math.floor(i / grid) * z + 4, z - 8, z - 8);
    });
    // Keep the outlines visible over both bright and dark parts of the image.
    ctx.strokeStyle = INK; ctx.lineWidth = 7; ctx.stroke();
    ctx.strokeStyle = PAPER; ctx.lineWidth = 3; ctx.stroke();
  }
  function paintLands() {
    const r = race(), f = S.sample.foot, G = S.dom.grid, sil = silentSet(), tm = sil ? end() : S.t, k = kAt(tm), g = r.grid_ms;
    const lam = bytes(f, "lam"), fp = bytes(f, "fp"), P = Float32Array.from(f.p0), fresh = [];
    r.times_ms.forEach((row, j) => row.forEach((tt, s2) => {
      if (sil && sil.has(j)) return;
      if (tt <= tm) for (let i = 0; i < G * G; i++) P[i] += lam[(j * 8 + s2) * G * G + i] * f.lam_scale / 255;
      if (tt <= g[k] && k > 0 && tt > g[k - 1]) fresh.push([j, s2]);
    }));
    const lo = Math.min(...P), hi = Math.max(...P), ev = $("ev").getContext("2d"), W = 512, z = W / G;
    ev.fillStyle = PAPER; ev.fillRect(0, 0, W, W);
    for (let i = 0; i < G * G; i++) { ev.fillStyle = `rgba(34, 34, 34,${(0.9 * (P[i] - lo) / Math.max(hi - lo, 1e-9)).toFixed(3)})`; ev.fillRect((i % G) * z, Math.floor(i / G) * z, z, z); }
    ev.strokeStyle = "#dddddd"; ev.lineWidth = 1.5;
    for (let q = 1; q < G; q++) { ev.beginPath(); ev.moveTo(q * z, 0); ev.lineTo(q * z, W); ev.moveTo(0, q * z); ev.lineTo(W, q * z); ev.stroke(); }
    draw(cm($("ev-img")), sil ? S.sample.free : r.models.canvas, sil ? sil.k : k);
    const o = $("ev-out").getContext("2d"); o.clearRect(0, 0, W, W);
    const sum = new Float32Array(G * G);                                  // the newest packets together: where most of their weight went
    fresh.forEach(([j, s2]) => { const off = (j * 8 + s2) * G * G; for (let i = 0; i < G * G; i++) sum[i] += fp[off + i]; });
    outlineCells(o, sum, G);
    const o2 = $("ev-out2").getContext("2d"); o2.clearRect(0, 0, W, W); outlineCells(o2, sum, G);   // the same cells on the weight grid
    const arrived = r.times_ms.flat().filter((x) => x <= tm).length;
    put($("ev-read"), landsText(tm, sil));
  }

  // ---------------- sensors: hover shows where a sensor's packets land; click or drag silences
  function footprint(j) {
    const ctx = $("foot").getContext("2d"), W = 512; ctx.clearRect(0, 0, W, W);
    if (j === null) return;
    const f = S.sample.foot, G = S.dom.grid, fp = (f._fp = f._fp || Uint8Array.from(atob(f.fp), (c) => c.charCodeAt(0)));
    const sum = new Float32Array(G * G);
    for (let s = 0; s < 8; s++) for (let i = 0; i < G * G; i++) sum[i] += fp[(j * 8 + s) * G * G + i];
    outlineCells(ctx, sum, G);
  }
  const ring = $("ring"), spokeOf = (t) => (t && t.closest ? t.closest(".spoke") : null);
  let drag = null;
  ring.addEventListener("pointerover", (ev) => { const sp = spokeOf(ev.target); if (!sp || drag) return; const j = +sp.dataset.j; footprint(j);
    const silent = silentSet() && silentSet().has(j);
    status(esc(t(`hover.${silent ? "silent." : ""}${S.dom.domain}`, { j: j + 1 }))); });
  ring.addEventListener("pointerout", (ev) => { if (!spokeOf(ev.relatedTarget) && !drag) { footprint(null); if (hoverText) status(""); } });
  ring.addEventListener("pointerdown", (ev) => {
    const sp = spokeOf(ev.target); if (!sp) return; stop(); const j = +sp.dataset.j, sil = silentSet();
    if (isLive()) { openPop(j); return; }
    hoverText = null; footprint(null);
    if (sil && sil.has(j)) { S.off = null; paintHero(false); return; }
    if (S.dom.domain === "fwi") { const m = sil ? sil.mask : 31; const nm = m & ~(1 << j); S.off = nm === 0 ? String(m) : String(nm); paintHero(false); return; }
    drag = { a: j, l: 1 }; S.off = `${j}-1`; ring.setPointerCapture(ev.pointerId); paintHero(false);
  });
  ring.addEventListener("pointermove", (ev) => {
    if (!drag) return;
    const b = ring.getBoundingClientRect(), x = ev.clientX - b.left - b.width / 2, y = ev.clientY - b.top - b.height / 2;
    const j = Math.round(((Math.atan2(y, x) * 180 / Math.PI - ANGLE0 + 720) % 360) / 22.5) % 16;
    const l = Math.min(15, ((j - drag.a + 16) % 16) + 1);
    if (l !== drag.l) { drag.l = l; S.off = `${drag.a}-${l}`; paintHero(false); }
  });
  ring.addEventListener("pointerup", () => { drag = null; });
  ring.addEventListener("keydown", (ev) => { if (ev.key !== "Enter" && ev.key !== " ") return; const sp = spokeOf(ev.target); if (!sp) return; ev.preventDefault();
    touched = true; stop(); const j = +sp.dataset.j, sil = silentSet();
    if (isLive()) { openPop(j); $("pop").querySelector(".keys button").focus(); return; }
    if (sil && sil.has(j)) S.off = null;
    else { S.t = end(); S.off = S.dom.domain === "fwi" ? String((sil ? sil.mask : 31) & ~(1 << j) || (sil ? sil.mask : 31)) : `${j}-1`; }
    paintHero(false); });


  // ---------------- the canvas model in this browser (only where the site serves the optional model bundle)
  const L = { opts: null, session: null, ready: false, domain: null, loading: null, pk: null, step: 0, wrong: null, fast: false, open: null };
  const isLive = () => L.ready && L.domain === S.dom.domain;
  const MB = (b) => Math.round(b / 1048576);
  const epChoice = () => { const q = new URLSearchParams(location.search).get("ep"); return q === "wasm" || q === "webgpu" ? q : navigator.gpu ? "webgpu" : "wasm"; };
  const donorOf = () => { const w = S.sample.wrong; if (w) return w.donor_index; const l = S.dom.samples, i = l.indexOf(S.sample); return l[(i + 1) % l.length].index; };
  function liveBox() {
    const info = L.opts && L.opts.cfg.domains[S.dom.domain]; $("live").hidden = !info; if (!info) return;
    const b = $("live-load");
    if (isLive()) {
      b.textContent = t(`live.wrong${L.step}`); b.onclick = wrongStep;
      $("live-note").textContent = t("live.on"); $("live-back").hidden = false;
      return;
    }
    const gpu = epChoice() === "webgpu";
    b.textContent = t("live.load", { mb: MB(info.firstBytes + (gpu ? 28 : 14) * 1048576) }); b.onclick = startLive;
    $("live-note").textContent = t(gpu ? "live.gpu" : "live.cpu"); $("live-back").hidden = true;
  }
  function startLive() {
    const d = S.dom.domain, ep = epChoice(); stop(); L.loading = d; L.fast = ep === "webgpu";
    $("live-load").disabled = true; $("live-bar").hidden = false; $("live-cancel").hidden = false;
    L.session = window.AnytimeLive.openLive(L.opts, d, ep, (msg) => {
      if (msg.type === "progress") { $("live-bar").querySelector("i").style.width = `${100 * msg.loaded / Math.max(1, msg.total)}%`; return; }
      if (msg.type === "ready") {
        Object.assign(L, { ready: true, domain: d, loading: null, step: 0, pk: new Uint8Array(S.dom.nodes * 8) });
        const sil = silentSet(); for (let j = 0; j < S.dom.nodes; j++) if (!(sil && sil.has(j))) L.pk.fill(1, j * 8, j * 8 + 8);
        $("live-load").disabled = false; $("live-bar").hidden = true; $("live-cancel").hidden = true;
        document.body.classList.add("is-live"); liveBox(); paintLive(); send(); return;
      }
      if (msg.type === "frame") drawLive(msg);
    }, (why) => { stopLive(); $("live-note").textContent = t("live.fallback", { why }); });
    if (!L.session) stopLive();
  }
  function stopLive() {
    if (L.session) L.session.stop();
    Object.assign(L, { session: null, ready: false, domain: null, loading: null, pk: null, step: 0, open: null });
    $("live-load").disabled = false; $("live-bar").hidden = true; $("live-cancel").hidden = true; $("pop").hidden = true;
    document.body.classList.remove("is-live"); liveBox(); if (hero.g) paintHero(false);
  }
  $("live-cancel").onclick = stopLive;
  $("live-back").onclick = () => { stopLive(); markSensor(null); };
  function wrongStep() {
    const pk = L.pk;
    if (L.step === 0) { const w = S.sample.wrong;
      L.wrong = w ? w.packet[0] * 8 + w.packet[1] : [...pk.keys()].filter((i) => pk[i] === 1)[0]; if (L.wrong === undefined) return; pk[L.wrong] = 2; }
    else if (L.step === 1) pk[L.wrong] = 0; else pk[L.wrong] = 1;
    L.step = (L.step + 1) % 3; liveBox(); paintLive(); send();
  }
  function send() { try { L.session.send({ sampleId: S.sample.index, donorId: donorOf(), mask: L.pk.slice() }); $("img").dataset.pending = "1"; } catch (e) { /* still loading */ } }
  function drawLive(msg) {
    const cv = cm($("img")), ctx = cv.getContext("2d"), w = msg.width, h = msg.height, [lo, hi] = S.sample.stretch || [0, 1];
    const im = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = Math.round(255 * Math.min(1, Math.max(0, (msg.image[i] - lo) / Math.max(hi - lo, 1e-6))));
      im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = v; im.data[4 * i + 3] = 255; }
    const tmp = document.createElement("canvas"); tmp.width = w; tmp.height = h; tmp.getContext("2d").putImageData(im, 0, 0);
    ctx.imageSmoothingQuality = "high"; ctx.drawImage(tmp, 0, 0, cv.width, cv.height); cv.dataset.pending = "0";
  }
  function paintLive() {
    const n = S.dom.nodes, pk = L.pk, total = n * 8;
    hero.paint(Array.from({ length: n }, (_, j) => Array.from({ length: 8 }, (_, q) => { const v = pk[j * 8 + order[j][q]]; return v === 2 ? 2 : v ? 1 : 0; })));
    markSensor(L.open);
    hero.spokes.forEach((sp, j) => { const tk = sp.querySelector(".tick"); tk.setAttribute("stroke", INK); tk.setAttribute("stroke-dasharray", "");
      sp.setAttribute("aria-label", t(`live.pop.${S.dom.domain}`, { j: j + 1 })); });
    const got = [...pk].filter((v) => v).length;
    $("ring-cap").innerHTML = th("live.read", { a: got, n: total, o: total - got, dot: DOT, ring: RING });
    $("verdict").textContent = t(`live.hint.${S.dom.domain}`);
    if (L.open !== null) openPop(L.open);
  }
  function markSensor(j) {                                             // the sensor whose packets are being switched: bold tick and its number
    hero.spokes.forEach((sp, q) => sp.classList.toggle("focus", q === j));
    const old = $("ring").querySelector(".num"); if (old) old.remove();
    if (j === null || j === undefined) return;
    const n = hero.g.node(j), [x, y] = n.dot(7), [c, s2] = n.dir;
    const label = hero.g.line ? { x: n.tick[0], y: n.tick[1] - 8 } : { x: x + c * 16, y: y + s2 * 16 + 5 };
    const tx = el("text", { ...label, "text-anchor": "middle", class: "num" }, $("ring")); tx.textContent = j + 1;
  }
  function openPop(j) {
    L.open = j; const pop = $("pop"), pk = L.pk;
    pop.innerHTML = `<p></p><div class="keys"></div><div class="row"><button class="linkish" data-all="1"></button><button class="linkish" data-all="0"></button><button class="linkish" data-close></button></div>`;
    pop.querySelector("p").textContent = t(`live.pop.${S.dom.domain}`, { j: j + 1 });
    pop.querySelector('[data-all="1"]').textContent = t("live.allon"); pop.querySelector('[data-all="0"]').textContent = t("live.alloff");
    pop.querySelector("[data-close]").textContent = t("live.close");
    const keys = pop.querySelector(".keys");
    for (let s2 = 0; s2 < 8; s2++) { const b = document.createElement("button"), v = pk[j * 8 + s2]; b.textContent = s2 + 1; b.dataset.v = v;
      b.setAttribute("aria-pressed", String(!!v)); b.setAttribute("aria-label", t("live.packet", { k: s2 + 1 }));
      b.onclick = (ev) => {
        pk[j * 8 + s2] = pk[j * 8 + s2] ? 0 : 1; paintLive(); send();
        if (ev.detail === 0) pop.querySelectorAll(".keys button")[s2].focus();
      };
      b.onmouseenter = () => footprintOne(j, s2); b.onmouseleave = () => footprint(null);
      keys.appendChild(b); }
    pop.querySelectorAll("[data-all]").forEach((b) => (b.onclick = () => { L.pk.fill(+b.dataset.all, j * 8, j * 8 + 8); paintLive(); send(); }));
    pop.querySelector("[data-close]").onclick = () => { L.open = null; pop.hidden = true; markSensor(null); hero.spokes[j].focus({ preventScroll: true }); };
    markSensor(j);
    pop.hidden = false;
  }
  function footprintOne(j, s2) {                                       // one packet; a wrong packet carries the donor's payload
    const src = L.pk[j * 8 + s2] === 2 ? S.dom.samples.find((x) => x.index === donorOf()) || S.sample : S.sample;
    const f = src.foot, G = S.dom.grid, fp = bytes(f, "fp"), ctx = $("foot").getContext("2d"), off = (j * 8 + s2) * G * G;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    outlineCells(ctx, fp.subarray(off, off + G * G), G);
  }
  async function initLive() {
    if (location.protocol === "file:") return;
    try { const mod = await import("./live-client.mjs"); window.AnytimeLive = mod; L.opts = await mod.liveOptions("./live/v1.0/"); liveBox(); } catch (e) { /* replay only */ }
  }


  // ---------------- the scene on screen as a few lines of Python for the released weights and examples/
  function pyScene(kind) {
    const d = S.dom.domain, rows = S.dom.samples, n = S.dom.nodes, head = (row, idx) => [
      "import numpy as np, torch",
      "from anytime import load_model",
      "",
      `model = load_model("${d}", weights="anytime-canvas-${d}.pt")`,
      `z = torch.from_numpy(np.load("examples/${d}_latents.npy"))[[${row}]]   # test sample ${idx}`];
    if (kind === "revoke") {
      const s = S.sample.wrong ? S.sample : rows.find((x) => x.wrong), w = s.wrong, row = rows.indexOf(s), drow = rows.findIndex((x) => x.index === w.donor_index);
      const ev = {}; w.steps.forEach(([, , k], i) => { if (k) ev[k] = i; });
      const upto = [ev[1] + 1, ev[2], ev[2] + 1, ev[3] + 1][S.step], before = w.steps.slice(0, ev[1]).map(([j, sl]) => `(${j}, ${sl})`);
      const after = w.steps.slice(ev[1] + 1, Math.min(upto, ev[2])).map(([j, sl]) => `(${j}, ${sl})`), [pj, ps] = w.packet;
      const L = head(row, s.index).concat([
        `donor = torch.from_numpy(np.load("examples/${d}_latents.npy"))[[${drow}]]   # test sample ${w.donor_index}`,
        "piece = lambda x, node, slot: x[:, node, 64 * slot : 64 * (slot + 1)]",
        "",
        "stream = model.stream(batch_size=1)",
        `for node, slot in [${before.join(", ")}]:`,
        "    stream.absorb(node, slot, piece(z, node, slot))",
        `stream.absorb(${pj}, ${ps}, piece(donor, ${pj}, ${ps}))   # packet ${w.position}: the wrong payload`]);
      if (S.step >= 1 && after.length) L.push(`for node, slot in [${after.join(", ")}]:`, "    stream.absorb(node, slot, piece(z, node, slot))");
      if (S.step >= 2) L.push(`stream.revoke(${pj}, ${ps})                            # subtract its share`);
      if (S.step >= 3) L.push(`stream.absorb(${pj}, ${ps}, piece(z, ${pj}, ${ps}))      # the right packet, sent again`);
      L.push(`image = stream.render()   # ${db(w.psnr[upto])} against the ground truth`);
      return L.join("\n");
    }
    const row = rows.indexOf(S.sample), sil = silentSet(), r = race(), k = kAt(S.t), tm = r.grid_ms[k];
    const arr = r.times_ms.map((slots, j) => (sil ? (sil.has(j) ? [] : [0, 1, 2, 3, 4, 5, 6, 7]) : slots.map((x, sl) => [x, sl]).filter(([x]) => x <= tm).map(([, sl]) => sl).sort((a, b) => a - b)));
    const score = sil ? S.sample.free.psnr[sil.k] : r.models.canvas.psnr[k];
    const what = sil ? `every packet except from the ${d === "pat" ? "silent sensors" : "silent receiver groups"}` : `the slots received by ${sec(tm)} s`;
    return head(row, S.sample.index).concat([
      "",
      `arrivals = [${arr.map((a) => `[${a.join(", ")}]`).join(", ")}]   # per ${d === "pat" ? "sensor" : "receiver group"}: ${what}`,
      `image = model.decode(z, arrivals=arrivals)   # ${db(score)} against the ground truth`]).join("\n");
  }
  async function copyPy(kind, btn) {
    const text = pyScene(kind);
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); }
    const old = btn.textContent; btn.textContent = t("py.copied"); setTimeout(() => { btn.textContent = old; }, 1600);
  }

  // ---------------- taking a packet back
  const rv = Figure($("rv-ring"), $("rv-box"), [$("rv-after"), $("rv-before")]);
  let frac = 0.5;
  const withWrong = () => S.dom.samples.filter((x) => x.wrong);
  function renderRevoke() {
    const s = S.sample.wrong ? S.sample : withWrong()[0], w = s.wrong, n = S.dom.nodes;
    rv.build(S.dom);
    const ev = {}; w.steps.forEach(([, , kind], i) => { if (kind) ev[kind] = i; });          // index of the wrong, revoke and resend steps
    const frames = [ev[1] + 1, ev[2], ev[2] + 1, ev[3] + 1];                             // frame after each of the four moments
    const upto = frames[S.step];
    // per sensor, packets in the order they arrive in this session (inner dot first)
    const seen = Array.from({ length: n }, () => []), states = Array.from({ length: n }, () => Array(8).fill(0));
    w.steps.slice(0, upto).forEach(([j, sl, kind], i) => {
      let q = seen[j].indexOf(sl); if (q < 0) { seen[j].push(sl); q = seen[j].length - 1; }
      if (q > 7) return;
      states[j][q] = kind === 1 ? 2 : kind === 2 ? 3 : 1;
    });
    rv.paint(states);
    const [pj] = w.packet;
    const L = [
      [t("rv.s1", { p: w.position }), t(`rv.n1.${S.dom.domain}`, { j: pj + 1, d: w.donor_index, db: db(w.psnr[frames[0]]) })],
      [t("rv.s2"), t("rv.n2", { db: db(w.psnr[frames[1]]) })],
      [t("rv.s3"), t("rv.n3", { db0: db(w.psnr[frames[1]]), db1: db(w.psnr[frames[2]]), diff: sci(w.revoke_max_diff) })],
      [t("rv.s4"), t("rv.n4", { db: db(w.psnr[frames[3]]) })],
    ];
    const ol = $("steps"); ol.innerHTML = "";
    L.forEach(([label], i) => { const li = document.createElement("li"), b = document.createElement("button");
      b.innerHTML = `<b>${i + 1}</b><span>${esc(label)}</span>`; b.setAttribute("aria-pressed", String(i === S.step));
      b.onclick = () => { S.step = i; renderRevoke(); writeURL(); }; li.appendChild(b); ol.appendChild(li); });
    if (!$("py-rv")) { const py = document.createElement("button"); py.className = "linkish py"; py.id = "py-rv"; $("rv-note").after(py); }
    $("py-rv").textContent = t("py.copy"); $("py-rv").title = t("py.title"); $("py-rv").onclick = () => copyPy("revoke", $("py-rv"));
    const mark = t("rv.mark"); $("rv-note").innerHTML = esc(L[S.step][1]).replace(esc(mark), `<span class="w">${esc(mark)}</span>`);
    const after = cm($("rv-after")), before = cm($("rv-before"));
    draw(after, w, upto); const cur = $("curtain"), cmp = S.step === 2;
    before.style.display = cmp ? "block" : "none"; cur.style.display = cmp ? "block" : "none";
    if (cmp) { draw(before, w, frames[1]); clip(); } placeLabels(cmp);
    const list = withWrong(), i = list.indexOf(s);
    $("rv-sample").innerHTML = esc(t("sample", { i: s.index })) + (list.length > 1 ? ` · <button id="rv-next">${esc(t("another"))}</button>` : "");
    if ($("rv-next")) $("rv-next").onclick = () => { S.sample = list[(i + 1) % list.length]; S.step = 0; buildAll(); };
  }
  function placeLabels(show) {
    const a = $("rv-after"); ["cmp-l", "cmp-r"].forEach((id) => { const e = $(id); e.hidden = !show; e.style.top = a.style.top; });
    $("cmp-l").style.left = a.style.left; $("cmp-r").style.right = `calc(100% - ${a.style.left} - ${a.style.width})`;
  }
  function clip() {
    const [x, , size] = rv.g.img, b = $("rv-before");
    b.style.clipPath = `inset(0 ${(100 - frac * 100).toFixed(2)}% 0 0)`;
    $("curtain").style.left = `${(100 * (x + frac * size) / rv.g.W).toFixed(3)}%`;
    $("curtain").style.top = b.style.top; $("curtain").style.height = b.style.height; $("curtain").style.bottom = "auto";
  }
  const box = $("rv-box");
  box.addEventListener("pointerdown", (ev) => { if (S.step !== 2) return; const r = $("rv-after").getBoundingClientRect();
    if (ev.clientY < r.top || ev.clientY > r.bottom) return; box.setPointerCapture(ev.pointerId); box._drag = true; move(ev); });
  const move = (ev) => { const r = $("rv-after").getBoundingClientRect(); frac = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); clip(); };
  box.addEventListener("pointermove", (ev) => { if (box._drag) move(ev); });
  box.addEventListener("pointerup", () => { box._drag = false; });

  // ---------------- domain switch (one for the page), languages
  function domains() {
    const p = $("domains"); p.textContent = t("show") + " ";
    DATA.domains.forEach((d, i) => { if (i) p.appendChild(document.createTextNode(" / "));
      const b = document.createElement("button"); b.textContent = t(`domain.${d.domain}`);
      b.setAttribute("aria-pressed", String(d === S.dom)); b.onclick = () => { if (d === S.dom) return; stop(); S.dom = d; S.sample = d.samples[0]; S.off = null; S.t = Math.min(S.t, end()); buildAll(); writeURL(); };
      p.appendChild(b); });
    const list = S.dom.samples, i = list.indexOf(S.sample);
    p.appendChild(document.createElement("br"));
    p.appendChild(document.createTextNode(`${t("sample", { i: S.sample.index })} · `));
    const nx = document.createElement("button"); nx.textContent = t("another");
    nx.onclick = () => { stop(); S.sample = list[(i + 1) % list.length]; S.off = null; S.t = Math.min(S.t, end()); buildAll(); writeURL(); }; p.appendChild(nx);
    const note = document.createElement("span"); note.className = "sample-note"; note.textContent = t(`sample.note.${S.dom.domain}`); p.appendChild(note);
  }
  // the paper's arXiv address, once it is public; until then the first link goes to the citation below
  const ARXIV_URL = "";
  function paperLink() {
    const a = $("paper-link"); a.textContent = "";
    const lab = document.createElement("span"), arrow = document.createElement("span"); arrow.setAttribute("aria-hidden", "true");
    if (ARXIV_URL) { a.href = ARXIV_URL; lab.textContent = t("nav.paper"); arrow.textContent = "\u2197"; }
    else { a.href = "#citation"; lab.textContent = t("nav.cite"); arrow.textContent = "\u2193"; }
    a.append(lab, document.createTextNode(" "), arrow);
  }
  function staticText() {
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-i18n]").forEach((n) => fill(n, n.getAttribute("data-i18n")));
    paperLink();
    $("bib-copy").onclick = () => copyText($("bib").textContent, $("bib-copy"), t("cite.copied"));
    document.querySelectorAll("[data-i18n-alt]").forEach((n) => { n.alt = t(n.getAttribute("data-i18n-alt")); });
    document.querySelectorAll("[data-i18n-label]").forEach((n) => n.setAttribute("aria-label", t(n.getAttribute("data-i18n-label"))));
    const dataURL = location.protocol === "https:" ? "https://github.com/TheYuchen/anytime-canvas/tree/main/docs/data" : "data/";
    fill($("about1"), "about.p1", { data: link(dataURL, "data/") });
    fill($("about2"), "about.p2", { license: link("data/LICENSE", "data/LICENSE"), ofl: link("fonts/OFL.txt", t("about.ofl")) });
    const cjk = lang === "zh-CN" || lang === "ko"; $("about3").hidden = !cjk; $("about3").textContent = "";
    if (cjk) fill($("about3"), "about.cjk", { ofl: link("fonts/OFL-NotoSerifCJK.txt", t("about.ofl")) });
    const LG = $("langs"); LG.textContent = "";
    LANGS.forEach(([code, name]) => { const b = document.createElement("button"); b.textContent = name; b.lang = code;
      b.setAttribute("aria-pressed", String(code === lang));
      b.onclick = () => { if (code === lang) return; lang = code; store.set(code); relabel(); }; LG.appendChild(b); });
  }
  function relabel() { const q = S.t, was = S.playing; stop(); staticText(); buildAll(); if (typeof whyBuild === "function") whyBuild(); S.t = q; paintHero(false); if (was) play(); writeURL(); }
  staticText();

  // Every text that changes while the session plays gets the height of its longest version, so nothing below it moves.
  function lockHeight(el, htmls) {
    if (!el || !el.offsetParent) return;
    const keep = el.innerHTML; el.style.minHeight = "";
    let m = 0; for (const h of htmls) { put(el, h); m = Math.max(m, el.getBoundingClientRect().height); }
    el.innerHTML = keep; el.style.minHeight = `${Math.ceil(m)}px`;
  }
  function reserveHeights() {
    breakCache.clear();
    const g = race().grid_ms, moments = [0, ...g, end()];
    const sils = [silentSet(), silOf(S.dom.domain === "pat" ? "4-4" : String(0b11100)), silOf(S.dom.domain === "pat" ? "0-1" : String(0b11110))].filter(Boolean);
    const hero = moments.map((tm) => heroTexts(tm, null)).concat(sils.map((x) => heroTexts(end(), x)));
    const hover = [0, S.dom.nodes - 1].flatMap((j) => ["", "silent."].map((q) => esc(t(`hover.${q}${S.dom.domain}`, { j: j + 1 }))));
    const live = [th("live.read", { a: S.dom.nodes * 8, n: S.dom.nodes * 8, o: 0, dot: DOT, ring: RING }), th("live.read", { a: 8, n: S.dom.nodes * 8, o: S.dom.nodes * 8 - 8, dot: DOT, ring: RING })];
    lockHeight($("ring-cap"), hero.map((x) => x.cap).concat(live));
    lockHeight($("verdict"), hero.map((x) => x.verdict));                 // the tallest verdict of the replay and the silenced sensors:
    $("verdict")._playH = parseFloat($("verdict").style.minHeight) || 0;    // what the first screen must hold
    lockHeight($("verdict"), hero.map((x) => x.verdict).concat(hover, [esc(t(`live.hint.${S.dom.domain}`))]));
    const cmp = moments.map(compareTexts);
    ["intro", "canvas", "batch", "subset"].forEach((key) => lockHeight($(key === "intro" ? "cmp-intro" : `cmp-${key}-cap`), cmp.map((x) => x[key])));
    lockHeight($("ev-read"), moments.map((tm) => landsText(tm, null)).concat(sils.map((x) => landsText(end(), x))));
    const notes = [...$("steps").querySelectorAll("button")].map((b, i) => i);    // the four notes of taking a packet back
    if (notes.length) { const keep = S.step; const htmls = notes.map((i) => { S.step = i; renderRevoke(); return $("rv-note").innerHTML; }); S.step = keep; renderRevoke(); lockHeight($("rv-note"), htmls); }
    paintHero(false);                                                    // redraw the texts with line breaks taken in the final font
  }
  // ---------------- the first screen on a desktop: title column | ring with the time control under it | truth with the reading under it.
  // The whole page scales with --z so that this first screen fits the window the browser actually shows (its height and width).
  const DESK = matchMedia("(min-width: 1101px)");
  function placeTexts(mode) {                                            // desktop: the verdict sits under the truth, and the reading too when there is room
    const side = document.querySelector(".panels .side"), below = document.querySelector(".hero .below"), cap = $("ring-cap"), vd = $("verdict");
    if (mode === "side") side.append(cap, vd);
    else if (mode === "split") { below.prepend(cap); side.append(vd); }
    else below.prepend(cap, vd);
  }
  function layoutTruth() {                                               // the truth has the size of the reconstruction and lines up with it
    const side = document.querySelector(".panels .side"), truth = $("truth");
    if (!side || getComputedStyle(side).display === "none") return;
    const ib = $("img").getBoundingClientRect(), bb = document.querySelector(".hero .ringbox").getBoundingClientRect();
    const size = TRUTH_LEVEL ? ib.width : Math.min(ib.width, 0.8 * side.clientWidth);   // low windows: a little smaller than the reconstruction
    truth.style.width = `${size}px`; truth.style.height = `${size}px`;
    side.style.marginTop = TRUTH_LEVEL ? `${ib.top - bb.top}px` : "0px";     // level with the reconstruction, or (low windows) with the ring
  }
  let TRUTH_LEVEL = true;
  const setZ = (z) => document.documentElement.style.setProperty("--z", z.toFixed(3));
  function firstScreenBottom() {                                         // lowest point of what must be seen without scrolling
    const v = $("verdict"), vb = v.getBoundingClientRect().top + scrollY + (v._playH || v.getBoundingClientRect().height);
    return Math.max(vb, ...["#ring", "#acts", "#ring-cap"].map((q) => $(q.slice(1)).getBoundingClientRect().bottom + scrollY));
  }
  function settle() {                                                   // the largest z (0.8 to 1.8) at which the first screen fits the window
    const cap = Math.min(Math.max(1, innerWidth / 1440), 1.8);
    const fit = (z) => { setZ(z); layoutTruth(); reserveHeights(); layoutTruth(); return firstScreenBottom() + 18 * z; };
    let z = cap;
    for (let i = 0; i < 5; i++) {                                        // the layout is not exactly proportional to z: settle in a few steps
      const next = Math.max(0.8, Math.min(z * innerHeight / fit(z), cap));
      if (Math.abs(next - z) < 0.004) break;
      z = next;
    }
    let need = fit(z);
    while (z > 0.8 && need > innerHeight) { z = Math.max(0.8, z - 0.02); need = fit(z); }   // and never end just too tall
    return { z, ok: need <= innerHeight, cap };
  }
  function fitTitle() {                                                  // the longest word of the title stays on one line
    const h = document.querySelector(".hero h1"); h.style.fontSize = "";
    if (!DESK.matches) return;
    let f = parseFloat(getComputedStyle(h).fontSize);
    while (h.scrollWidth > h.clientWidth + 0.5 && f > 20) { f -= 1; h.style.fontSize = `${f}px`; }
  }
  function relayout() {
    if (!DESK.matches) { TRUTH_LEVEL = true; placeTexts(null); setZ(1); layoutTruth(); reserveHeights(); return; }
    // in order of preference: everything under the truth; the reading back under the ring; the truth raised to the top of the ring
    const ways = [["side", true], ["split", true], ["side", false]], tried = [];
    for (const [mode, level] of ways) {
      TRUTH_LEVEL = level; placeTexts(mode); const r = settle(); tried.push([mode, level, r]);
      if (r.ok && r.z >= r.cap - 0.004) return;
    }
    let best = tried[0];
    for (const x of tried.slice(1)) if ((x[2].ok && !best[2].ok) || (x[2].ok === best[2].ok && x[2].z > best[2].z + 0.01)) best = x;
    TRUTH_LEVEL = best[1]; placeTexts(best[0]); settle();
  }
  const relayoutAll = () => { relayout(); fitTitle(); };
  let relayoutTimer = null;
  window.addEventListener("resize", () => { clearTimeout(relayoutTimer); relayoutTimer = setTimeout(relayoutAll, 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(relayoutAll);
  function setGhosts() {
    const r = race(), total = S.dom.nodes * 8, p = r.models.canvas.psnr, full = p[p.length - 1];
    const widest = (xs) => xs.map(zeros).reduce((m, x) => (x.length > m.length ? x : m), "");
    for (const k of ["a", "r", "q", "f", "o"]) GHOST[k] = zeros(total);           // n, the total, never changes
    GHOST.s = widest([sec(end()), ...r.grid_ms.map((g) => sec(end() - g))]);
    GHOST.db = widest([...p, ...r.models.batch.psnr, ...r.models.subset.psnr, ...S.sample.free.psnr].map(db));
    GHOST.gain = widest(p.map((x) => signed(full - x)));
  }
  function buildAll() { setGhosts(); if (L.domain && L.domain !== S.dom.domain) stopLive(); domains(); buildHero(); renderRevoke(); status(""); footprint(null); liveBox(); if (isLive()) { paintLive(); send(); } relayoutAll(); }
  const restored = readURL();
  buildAll();
  if (!restored) {                                                    // once: packets fall in, a pause at 4.1 s, then the rest
    S.t = 0; paintHero(false);                                         // start once the first frames and the truth are decoded
    const dec = (src) => { const im = sprite(src); return im.decode ? im.decode().catch(() => null) : Promise.resolve(); };
    Promise.all([dec(race().models.canvas.sprite), dec(S.sample.gt)])
      .then(() => setTimeout(() => { if (!touched) play(4096, () => setTimeout(() => { if (!touched) play(); }, 1800)); }, 250));
  }
  // ---------------- "Why a sum?": two small sketches drawn from toy.js (no model, no data files)
  const T = window.AnytimeToy, REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fmtN = (n) => n.toLocaleString("en-US");
  const W = { n: 16, anim: null, seen: false, toy: null, busy: false, note: null };
  // The slowest link. Sensors keep their place as the array grows: sensor j sits at the bit-reversed fraction of the turn.
  const vdc = (j) => { let x = 0, f = 0.5; while (j) { if (j & 1) x += f; j >>= 1; f /= 2; } return x; };
  const LINK = { c: 200, r0: 44, r1: 178, tMax: 110000 };
  const rOf = (ms) => LINK.r0 + (LINK.r1 - LINK.r0) * Math.min(ms, LINK.tMax) / LINK.tMax;
  function linkText(n) {
    const ch = T.channel(n);
    return String(th("why.link.read", { n: fmtN(n), t8: sec(ch.eighthMs), tlast: sec(ch.fullMs), med: sec(T.medians[n].fullMs) })).replace(/(\d) s\b/g, "$1\u00a0s");   // a time keeps its unit
  }
  function linkDraw(n, tm) {                                             // the session up to time tm (ms); Infinity = all of it
    const svg = $("link-svg"), ch = T.channel(n), { c } = LINK; svg.textContent = "";
    [30000, 60000, 90000].forEach((ms) => {                              // faint rings every 30 s, labelled at the top
      el("circle", { cx: c, cy: c, r: rOf(ms), fill: "none", stroke: "#eeeeee", "stroke-width": 1 }, svg);
    });
    el("circle", { cx: c, cy: c, r: LINK.r0, fill: "none", stroke: "#dddddd", "stroke-width": 1 }, svg);
    const dotR = n <= 16 ? 2.3 : n <= 64 ? 1.4 : 0, sw = n >= 1024 ? 0.5 : n >= 256 ? 0.8 : n >= 64 ? 1 : 1.2;
    const g = el("g", { "stroke-linecap": "round" }, svg);
    for (let j = 0; j < n; j++) {                                        // each sensor: a spoke out to its last packet so far, a dot per packet
      const a = 2 * Math.PI * vdc(j) - Math.PI / 2, x = Math.cos(a), y = Math.sin(a), done = tm >= ch.last[j], e = rOf(Math.min(tm, ch.last[j]));
      el("line", { x1: c + LINK.r0 * x, y1: c + LINK.r0 * y, x2: c + e * x, y2: c + e * y, stroke: done ? INK : HOLLOW, "stroke-width": sw }, g);
      if (dotR) for (let s2 = 0; s2 < 8; s2++) { const ms = ch.times[8 * j + s2]; if (ms > tm) break;
        el("circle", { cx: c + rOf(ms) * x, cy: c + rOf(ms) * y, r: dotR, fill: INK }, g); }
    }
    [30000, 60000, 90000].forEach((ms) => { const q = rOf(ms) * Math.SQRT1_2;    // ring labels, above the spokes, on the upper right
      const lab = el("text", { x: c + q + 3, y: c - q - 3, class: "link-tick" }, svg); lab.textContent = `${ms / 1000} s`; });
    if (tm >= ch.eighthMs) el("circle", { cx: c, cy: c, r: rOf(ch.eighthMs), fill: "none", stroke: INK, "stroke-width": 1, "stroke-dasharray": "3 3" }, svg);
    if (tm >= ch.fullMs) el("circle", { cx: c, cy: c, r: rOf(ch.fullMs), fill: "none", stroke: INK, "stroke-width": 1.2 }, svg);
    else if (Number.isFinite(tm)) el("circle", { cx: c, cy: c, r: rOf(tm), fill: "none", stroke: HOLLOW, "stroke-width": 1 }, svg);
    const mid = el("text", { x: c, y: c + 7, "text-anchor": "middle", class: "link-n" }, svg); mid.textContent = fmtN(n);
    // legend under the ring: the two moments that matter
    const ly = 2 * c - 4, item = (x, dash, key, ms, on) => {
      el("line", { x1: x, y1: ly - 5, x2: x + 22, y2: ly - 5, stroke: on ? INK : "#dddddd", "stroke-width": 1.2, "stroke-dasharray": dash }, svg);
      const tx = el("text", { x: x + 28, y: ly, class: "link-lab" }, svg); tx.textContent = `${t(key)} ${on ? sec(ms) : "–"} s`; };
    item(c - 168, "3 3", "why.link.l8", ch.eighthMs, tm >= ch.eighthMs);
    item(c + 14, "", "why.link.last", ch.fullMs, tm >= ch.fullMs);
  }
  function linkPlay(n) {
    W.n = n; cancelAnimationFrame(W.anim);
    linkSizes();
    const ch = T.channel(n), dur = 2400, t0 = performance.now();
    $("link-read").innerHTML = String(linkText(n));
    if (REDUCED) { linkDraw(n, Infinity); return; }
    const step = (now) => { const f = Math.min(1, (now - t0) / dur), tm = ch.fullMs * (1 - Math.pow(1 - f, 2));
      linkDraw(n, f >= 1 ? Infinity : tm); if (f < 1) W.anim = requestAnimationFrame(step); };
    W.anim = requestAnimationFrame(step);
  }
  function linkSizes() {
    const p = $("link-sizes"); p.textContent = "";
    const lab = document.createElement("span"); lab.textContent = `${t("why.link.size")} `; p.appendChild(lab);
    [16, 64, 256, 1024].forEach((n, i) => {
      if (i) p.appendChild(document.createTextNode(" \u00b7 "));
      const b = document.createElement("button"); b.textContent = fmtN(n); b.setAttribute("aria-pressed", String(n === W.n));
      b.onclick = () => linkPlay(n); p.appendChild(b);
    });
  }
  // One reading at a time: sensors on a ring around a toy grid; each packet adds arcs through three point sources.
  const TOY = { c: 200, rd: 150 };                                     // disk radius in viewBox units (the canvas is inscribed in it)
  const toyXY = (j, extra) => { const [x, y] = T.sensors[j]; const r = TOY.rd + extra; return [TOY.c + r * x, TOY.c + r * y]; };
  function toyPaint(canvas, state, alpha) {
    const ctx = canvas.getContext("2d"), px = T.pixels(state), img = ctx.createImageData(T.size, T.size);
    for (let i = 0; i < px.length; i++) { const v = px[i]; img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = v; img.data[4 * i + 3] = alpha == null ? 255 : (255 - v) * alpha; }
    ctx.putImageData(img, 0, 0);
  }
  const orderText = (order) => order.map((j) => (j === T.wrong ? t("why.toy.wrong") : String(j + 1))).join(", ");
  function toyRead(state, note) {
    if (note) return note;
    const k = state.order.length;
    return k === 0 ? esc(t("why.toy.r0")) : k === 1 ? esc(t("why.toy.r1")) : esc(t("why.toy.r2", { k, order: orderText(state.order) }));
  }
  function toyTint(canvas, state) {                                     // the wrong packet's own arcs, in light vermilion over the sum
    const ctx = canvas.getContext("2d"); ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!state.order.includes(T.wrong)) return;
    const px = T.pixels(T.add(T.empty(), T.wrong)), img = ctx.createImageData(T.size, T.size);
    for (let i = 0; i < px.length; i++) { img.data[4 * i] = 0xb8; img.data[4 * i + 1] = 0x43; img.data[4 * i + 2] = 0x1a; img.data[4 * i + 3] = Math.round(0.8 * (255 - px[i])); }
    ctx.putImageData(img, 0, 0);
  }
  function toyDraw() {
    const st = W.toy, svg = $("toy-svg"); svg.textContent = "";
    toyPaint($("toy-canvas"), st); toyTint($("toy-wrongarcs"), st);
    el("circle", { cx: TOY.c, cy: TOY.c, r: TOY.rd, fill: "none", stroke: INK, "stroke-width": 1 }, svg);
    T.sensors.forEach((_, j) => {
      const on = st.order.includes(j), [x, y] = toyXY(j, 16), g = el("g", { class: `toy-s${on ? " on" : ""}`, role: "button", tabindex: 0, "aria-pressed": String(on), "aria-label": t("why.toy.a11y", { j: j + 1 }) }, svg);
      el("circle", { cx: x, cy: y, r: 22, fill: "transparent", stroke: "none" }, g);                 // the finger-sized target
      el("circle", { cx: x, cy: y, r: 7, class: "dot", fill: on ? INK : PAPER, stroke: INK, "stroke-width": 1.4 }, g);
      const go = () => { if (W.busy) return; document.getElementById("demo-toy").classList.add("touched"); W.toy = T.toggle(W.toy, j); W.note = null; ghost(null); toyDraw(); };
      g.addEventListener("click", go); g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      g.addEventListener("pointerenter", () => { if (!W.busy && !W.toy.order.includes(j)) ghost(j); }); g.addEventListener("pointerleave", () => ghost(null));
    });
    if (st.order.includes(T.wrong)) { const [x, y] = toyXY(0, 40); el("circle", { cx: x, cy: y, r: 7, fill: "none", stroke: VERM, "stroke-width": 1.6, "stroke-dasharray": "3 2" }, svg); }
    put($("toy-read"), toyRead(st, W.note));
    toyActs();
  }
  function ghost(j) {                                                    // hovering a silent sensor previews its arcs
    const cv = $("toy-ghost"); const ctx = cv.getContext("2d"); ctx.clearRect(0, 0, cv.width, cv.height);
    if (j == null) return; toyPaint(cv, T.add(T.empty(), j), 0.28);
  }
  function toyActs() {
    const p = $("toy-acts"), st = W.toy, hasWrong = st.order.includes(T.wrong); p.textContent = "";
    const btn = (key, fn, off) => { const b = document.createElement("button"); b.className = "toggle"; b.textContent = t(key); b.disabled = !!off || W.busy; b.onclick = fn; p.appendChild(b); return b; };
    btn("why.toy.shuf.btn", toyShuffle, st.order.length < 2);
    btn(hasWrong ? "why.toy.bad.rm" : "why.toy.bad.add", () => {
      if (hasWrong) { W.toy = T.remove(W.toy, T.wrong); const ref = T.build(W.toy.order); W.note = esc(t("why.toy.bad.off", { d: T.difference(W.toy, ref) })); }
      else { W.toy = T.add(W.toy, T.wrong); W.note = esc(t("why.toy.bad.on")); }
      toyDraw();
    });
    const r = document.createElement("button"); r.className = "linkish"; r.textContent = t("why.toy.reset"); r.disabled = W.busy;
    r.onclick = () => { W.toy = T.empty(); W.note = null; toyDraw(); }; p.appendChild(r);
  }
  function toyShuffle() {                                                // the same packets again, one by one in another order
    const target = W.toy, order = T.shuffled(target.order, (Date.now() & 0xffff) | 1);
    W.busy = true; W.toy = T.empty(); W.note = null; let i = 0;
    const next = () => {
      if (i < order.length) { W.toy = T.add(W.toy, order[i++]); toyDraw(); setTimeout(next, REDUCED ? 0 : 110); return; }
      W.busy = false; W.note = esc(t("why.toy.shuf", { k: order.length, d: T.difference(target, W.toy) })); toyDraw();
    };
    next();
  }
  function whyReserve() {                                                // the texts of both sketches keep the height of their longest version
    lockHeight($("link-read"), [16, 64, 256, 1024].map(linkText));
    const all = T.build([...Array(16).keys(), T.wrong]), notes = [toyRead(T.empty()), toyRead(T.add(T.empty(), 0)), toyRead(all),
      esc(t("why.toy.shuf", { k: 17, d: 0 })), esc(t("why.toy.bad.on")), esc(t("why.toy.bad.off", { d: 0 }))];
    lockHeight($("toy-read"), notes);
  }
  function whyBuild() {
    if (!T) return;
    if (!W.toy) W.toy = T.build(T.example.slice(0, 2));                // two readings: the crossings are still ambiguous
    linkSizes(); linkDraw(W.n, Infinity); $("link-read").innerHTML = String(linkText(W.n));
    toyDraw(); whyReserve();
  }
  whyBuild();
  if ("IntersectionObserver" in window) {                               // the first sketch plays once when it comes into view
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && !W.seen) { W.seen = true; linkPlay(W.n); io.disconnect(); } }, { threshold: 0.5 });
    io.observe($("link-svg"));
  }
  window.addEventListener("resize", () => setTimeout(whyReserve, 150));
  initLive();
  document.body.dataset.ready = "1";
})();
