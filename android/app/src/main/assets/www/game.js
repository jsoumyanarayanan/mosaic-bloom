'use strict';
(() => {
  const N = 8;
  const STORE_URL = 'https://play.google.com/store/apps/details?id=com.mosaicbloom.game';
  const $ = s => document.querySelector(s);
  const ARTS = window.ARTS;
  const bridge = window.AndroidBridge || null;

  // ---------- persistence ----------
  const SAVE_KEY = 'mb_save_v1';
  const defaults = {
    level: 1, stars: {}, unlocked: [], bestEndless: 0,
    daily: { day: -1, pieces: 0, combo: 0 }, streak: 0, lastDailyDay: -1,
    settings: { sound: true, haptics: true }, power: { undo: 2, rot: 3, bomb: 1 },
    tutorial: true, game: null
  };
  let save;
  try { save = Object.assign({}, defaults, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); }
  catch (e) { save = Object.assign({}, defaults); }
  save.settings = Object.assign({}, defaults.settings, save.settings);
  save.power = Object.assign({}, defaults.power, save.power);
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };

  // ---------- rng ----------
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  let rnd = Math.random;
  const dayIndex = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5); };
  const DAY0 = Math.floor(Date.UTC(2026, 0, 1) / 864e5);

  // ---------- audio ----------
  let AC = null;
  function ac() {
    if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function note(f, d = .15, type = 'sine', v = .12, delay = 0) {
    if (!save.settings.sound) return; const a = ac(); if (!a) return;
    const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + d + .03);
  }
  function noise(d = .3, v = .25) {
    if (!save.settings.sound) return; const a = ac(); if (!a) return;
    const buf = a.createBuffer(1, a.sampleRate * d, a.sampleRate), ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ch.length, 2);
    const s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 900; s.buffer = buf; g.gain.value = v;
    s.connect(f).connect(g).connect(a.destination); s.start();
  }
  const PENTA = [0, 2, 4, 7, 9];
  const sn = i => 261.63 * Math.pow(2, (PENTA[i % 5] + 12 * Math.floor(i / 5)) / 12);
  const sfx = {
    pick() { note(660, .05, 'triangle', .05); },
    place() { note(170 + Math.random() * 20, .1, 'triangle', .2); note(340, .06, 'sine', .05); },
    bad() { note(140, .12, 'sawtooth', .04); },
    clear(lines, combo) { const base = Math.min(combo, 8) * 2; for (let i = 0; i < lines + 2; i++) { note(sn(base + i * 2), .35, 'sine', .11, i * .055); note(sn(base + i * 2) * 2, .2, 'triangle', .03, i * .055); } },
    win() { [0, 2, 4, 5, 7, 9, 10].forEach((k, i) => note(sn(5 + k), .6, 'sine', .1, i * .09)); },
    fail() { [7, 5, 3, 0].forEach((k, i) => note(sn(k), .3, 'triangle', .1, i * .12)); },
    bomb() { noise(.45, .35); note(80, .3, 'sine', .25); },
    tap() { note(880, .03, 'sine', .04); }
  };
  function buzz(ms) {
    if (!save.settings.haptics) return;
    if (bridge && bridge.vibrate) { if (Array.isArray(ms)) bridge.vibratePattern(ms.join(',')); else bridge.vibrate(ms); }
    else if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(ms);
  }

  // ---------- shapes ----------
  const S = str => { const out = []; str.split('/').forEach((row, r) => [...row].forEach((ch, c) => { if (ch === 'x') out.push([r, c]); })); return out; };
  const DEFS = [
    ['x', 3], ['xx', 5], ['x/x', 5], ['xxx', 6], ['x/x/x', 6], ['xxxx', 4], ['x/x/x/x', 4], ['xxxxx', 2], ['x/x/x/x/x', 2],
    ['xx/xx', 6], ['xxx/xxx/xxx', 1.4], ['xx/x.', 3], ['xx/.x', 3], ['x./xx', 3], ['.x/xx', 3],
    ['xxx/x../x..', 1.1], ['xxx/..x/..x', 1.1], ['x../x../xxx', 1.1], ['..x/..x/xxx', 1.1],
    ['xxx/.x.', 2], ['.x./xxx', 2], ['x./xx/x.', 2], ['.x/xx/.x', 2],
    ['xx./.xx', 1.4], ['.xx/xx.', 1.4], ['x./xx/.x', 1.4], ['.x/xx/x.', 1.4],
    ['xxx/xxx', 2], ['xx/xx/xx', 2],
    ['xxx/x..', 1.8], ['xxx/..x', 1.8], ['x../xxx', 1.8], ['..x/xxx', 1.8], ['xx/x./x.', 1.8], ['xx/.x/.x', 1.8], ['x./x./xx', 1.8], ['.x/.x/xx', 1.8]
  ].map(([s, w]) => ({ cells: S(s), w }));
  const COLORS = ['#ff5d73', '#ffb03a', '#ffe14d', '#4cd97b', '#38c6f4', '#6b7bff', '#c46bff', '#ff7bd1'];
  const STONE = '#5d6290';

  function mkPiece(cells) {
    const h = Math.max(...cells.map(c => c[0])) + 1, w = Math.max(...cells.map(c => c[1])) + 1;
    return { cells: cells.map(c => [c[0], c[1]]), w, h, color: COLORS[Math.floor(rnd() * COLORS.length)] };
  }
  function rotated(p) {
    const cells = p.cells.map(([r, c]) => [c, p.h - 1 - r]);
    return { cells, w: p.h, h: p.w, color: p.color };
  }

  // ---------- game state ----------
  let G = null; // current game
  function emptyGrid(v) { return Array.from({ length: N }, () => Array(N).fill(v)); }

  function canPlace(grid, p, r0, c0) {
    for (const [r, c] of p.cells) {
      const rr = r0 + r, cc = c0 + c;
      if (rr < 0 || cc < 0 || rr >= N || cc >= N || grid[rr][cc]) return false;
    }
    return true;
  }
  function anyFit(grid, p) {
    for (let r = 0; r <= N - p.h; r++) for (let c = 0; c <= N - p.w; c++) if (canPlace(grid, p, r, c)) return true;
    return false;
  }
  function linesIf(grid, p, r0, c0) {
    const g = grid.map(row => row.slice());
    for (const [r, c] of p.cells) g[r0 + r][c0 + c] = 1;
    const rows = [], cols = [];
    for (let i = 0; i < N; i++) {
      if (g[i].every(v => v)) rows.push(i);
      let full = true; for (let j = 0; j < N; j++) if (!g[j][i]) { full = false; break; }
      if (full) cols.push(i);
    }
    return { rows, cols };
  }
  const filled = grid => grid.reduce((s, row) => s + row.filter(Boolean).length, 0);

  function randomPiece(fill) {
    let tot = 0;
    const ws = DEFS.map(d => {
      let w = d.w, n = d.cells.length;
      if (fill > .5) { if (n <= 3) w *= 2.4; if (n >= 6) w *= .35; }
      else if (fill < .2) { if (n <= 2) w *= .5; }
      tot += w; return w;
    });
    let x = rnd() * tot;
    for (let i = 0; i < DEFS.length; i++) { x -= ws[i]; if (x <= 0) return mkPiece(DEFS[i].cells); }
    return mkPiece(DEFS[0].cells);
  }
  // A piece that would complete at least one line somewhere (the "smart dealer").
  // Prefers pieces whose clear would paint unrevealed cells.
  function helpfulPiece(grid) {
    const order = DEFS.map((d, i) => i).sort(() => rnd() - .5);
    let fallback = null;
    for (const i of order) {
      const p = mkPiece(DEFS[i].cells);
      for (let r = 0; r <= N - p.h; r++) for (let c = 0; c <= N - p.w; c++) {
        if (!canPlace(grid, p, r, c)) continue;
        const l = linesIf(grid, p, r, c); if (!(l.rows.length + l.cols.length)) continue;
        const paints = l.rows.some(rr => G.revealed[rr].some(v => !v)) || l.cols.some(cc => G.revealed.some(row => !row[cc]));
        if (paints) return p; if (!fallback) fallback = p;
      }
    }
    return fallback;
  }
  function dealTray() {
    const fill = filled(G.grid) / (N * N);
    for (let attempt = 0; attempt < 40; attempt++) {
      const t = [0, 1, 2].map(() => randomPiece(fill));
      const kind = G.mode === 'level' && G.level <= 3; // onboarding levels: always deal a line-maker
      if ((kind && fill > .1) || (fill > .25 && rnd() < .65)) { const h = helpfulPiece(G.grid); if (h) t[Math.floor(rnd() * 3)] = h; }
      if (t.some(p => anyFit(G.grid, p))) { G.tray = t; return; }
    }
    G.tray = [mkPiece(S('x')), mkPiece(S('xx')), mkPiece(S('x'))];
  }

  function newGame(mode, level) {
    let seed = (Math.random() * 1e9) | 0, artIdx, title;
    if (mode === 'daily') { seed = dayIndex() * 7919; artIdx = dayIndex() % ARTS.length; title = `Daily Art #${dayIndex() - DAY0 + 1}`; }
    else if (mode === 'endless') { artIdx = Math.floor(Math.random() * ARTS.length); title = 'Endless'; }
    else { artIdx = (level - 1) % ARTS.length; const lap = Math.floor((level - 1) / ARTS.length); title = `Level ${level}`; if (lap) title += ' ' + '★'.repeat(Math.min(lap, 3)); }
    rnd = mulberry32(seed);
    G = {
      mode, level: level || 0, seed, artIdx, title, grid: emptyGrid(0), revealed: emptyGrid(false),
      tray: [], score: 0, combo: 0, gap: 0, pieces: 0, bestCombo: 0, revives: 0, arts: 0, over: false, won: false
    };
    // Gentle onboarding: early levels start partly painted.
    if (mode === 'level') {
      const pre = level === 1 ? [0, 1, 2, 3, 4, 5] : level === 2 ? [0, 1, 2, 5, 6, 7] : level === 3 ? [0, 1, 6, 7] : level === 4 ? [0, 7] : [];
      pre.forEach(r => { for (let c = 0; c < N; c++) G.revealed[r][c] = true; });
      const stones = level <= 4 ? 0 : Math.min(2 + (level - 5), 14);
      placeStones(stones);
    }
    if (mode === 'daily') placeStones(6);
    G.startHidden = 64 - revealedCount();
    dealTray();
    G.rng = null;
    startPlay();
  }
  function placeStones(n) {
    let guard = 0;
    while (n > 0 && guard++ < 500) {
      const r = Math.floor(rnd() * N), c = Math.floor(rnd() * N);
      if (G.grid[r][c]) continue;
      const rowCount = G.grid[r].filter(Boolean).length, colCount = G.grid.filter(row => row[c]).length;
      if (rowCount >= 5 || colCount >= 5) continue;
      G.grid[r][c] = STONE; n--;
    }
  }
  const revealedCount = () => G.revealed.reduce((s, row) => s + row.filter(Boolean).length, 0);

  function snapshot() { return JSON.stringify({ grid: G.grid, revealed: G.revealed, tray: G.tray, score: G.score, combo: G.combo, gap: G.gap, pieces: G.pieces }); }
  function saveGame() { if (!G || G.won || G.over) { save.game = null; } else { const s = Object.assign({}, G); delete s.undo; save.game = s; } persist(); }

  // ---------- canvas & layout ----------
  const cv = $('#cv'), ctx = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1, cell = 40, bs = 320, bx = 0, by = 0, trayY = 0, trayH = 0, ts = .55;
  const tileCache = new Map();
  function resize() {
    const r = cv.getBoundingClientRect(); if (!r.width) return;
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    W = r.width; H = r.height; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cell = Math.floor(Math.min((W - 28) / N, (H - 16) / (N + 3.4)));
    bs = cell * N; bx = Math.round((W - bs) / 2);
    const total = bs + cell * .5 + cell * 2.9;
    by = Math.round(Math.max(10, (H - total) * .35));
    trayY = by + bs + cell * .5; trayH = H - trayY;
    ts = Math.min(.62, (W / 3 - 14) / (5 * cell));
    tileCache.clear();
  }
  window.addEventListener('resize', resize);

  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function shade(h, k) { const [r, g, b] = hexRgb(h); const f = v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k); return `rgb(${f(r)},${f(g)},${f(b)})`; }
  function rrect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function tileImg(color, s) {
    const key = color + '|' + s; let t = tileCache.get(key); if (t) return t;
    const px = Math.ceil(s * dpr); t = document.createElement('canvas'); t.width = t.height = px;
    const c = t.getContext('2d'); c.scale(dpr, dpr);
    const r = s * .2, i = Math.max(1, s * .04);
    c.fillStyle = shade(color, -.32); rrect(c, i, i, s - 2 * i, s - 2 * i, r); c.fill();
    const g = c.createLinearGradient(0, 0, 0, s); g.addColorStop(0, shade(color, .18)); g.addColorStop(1, color);
    c.fillStyle = g; rrect(c, i, i, s - 2 * i, s - 2 * i - s * .1, r); c.fill();
    c.fillStyle = 'rgba(255,255,255,.35)'; rrect(c, s * .18, s * .13, s * .64, s * .13, s * .065); c.fill();
    tileCache.set(key, t); return t;
  }
  function drawTile(x, y, s, color, alpha = 1) { if (s < 1.5 || alpha <= 0) return; ctx.globalAlpha = alpha; ctx.drawImage(tileImg(color, Math.round(s)), x, y, s, s); ctx.globalAlpha = 1; }

  // ---------- fx ----------
  let particles = [], floaters = [], clearing = [], shake = 0, showcase = 0;
  const placedAt = {}; const revealAt = {};
  const now = () => performance.now();
  function burst(x, y, color, n = 8, sp = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (1.5 + Math.random() * 4) * sp;
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: 1, color, s: 3 + Math.random() * 5, rot: Math.random() * 6 });
    }
  }
  function floatText(text, x, y, color = '#fff', size = 26) { floaters.push({ text, x, y, color, size, t0: now() }); }
  function confetti() { for (let i = 0; i < 140; i++) particles.push({ x: Math.random() * W, y: -20 - Math.random() * H * .5, vx: (Math.random() - .5) * 2, vy: 2 + Math.random() * 3, life: 2.2, color: COLORS[i % COLORS.length], s: 5 + Math.random() * 5, rot: Math.random() * 6, conf: true }); }

  // ---------- input ----------
  let drag = null, tool = null; // tool: 'rot' | 'bomb'
  function slotCenter(i) { return [W * (2 * i + 1) / 6, trayY + Math.min(trayH, cell * 2.9) / 2]; }
  function pointer(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  cv.addEventListener('pointerdown', e => {
    if (!G || G.won || G.over) return; ac();
    const [x, y] = pointer(e);
    if (tool === 'bomb') {
      const c = Math.floor((x - bx) / cell), r = Math.floor((y - by) / cell);
      if (r >= 0 && c >= 0 && r < N && c < N) useBomb(r, c);
      return;
    }
    if (y < trayY - 10) return;
    const i = Math.min(2, Math.max(0, Math.floor(x / (W / 3))));
    const p = G.tray[i]; if (!p) return;
    if (tool === 'rot') { G.tray[i] = rotated(p); save.power.rot--; tool = null; sfx.tap(); buzz(10); updateHud(); checkStuck(); saveGame(); return; }
    const lift = e.pointerType === 'mouse' ? p.h * cell / 2 : p.h * cell + cell * .9;
    const [sx, sy] = slotCenter(i);
    drag = { i, p, fx: x, fy: y, lift, dx: sx - p.w * cell * ts / 2, dy: sy - p.h * cell * ts / 2, sc: ts, ghost: null, id: e.pointerId };
    cv.setPointerCapture(e.pointerId); sfx.pick(); buzz(6);
  });
  cv.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; [drag.fx, drag.fy] = pointer(e); });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (d.ghost) place(d.i, d.ghost[0], d.ghost[1]); else if (d.fy < trayY - cell) { sfx.bad(); buzz(20); }
  };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) drag = null; });

  function updateDrag() {
    if (!drag) return;
    const p = drag.p;
    const tx = drag.fx - p.w * cell / 2, ty = drag.fy - drag.lift;
    drag.dx += (tx - drag.dx) * .45; drag.dy += (ty - drag.dy) * .45; drag.sc += (1 - drag.sc) * .35;
    const c0 = Math.round((tx - bx) / cell), r0 = Math.round((ty - by) / cell);
    drag.ghost = canPlace(G.grid, p, r0, c0) ? [r0, c0] : null;
  }

  // ---------- core moves ----------
  function place(i, r0, c0) {
    const p = G.tray[i];
    G.undo = snapshot();
    const t = now();
    for (const [r, c] of p.cells) { G.grid[r0 + r][c0 + c] = p.color; placedAt[(r0 + r) * N + c0 + c] = t; }
    G.tray[i] = null; G.pieces++; G.score += p.cells.length;
    sfx.place(); buzz(12);
    const { rows, cols } = linesIf(G.grid, { cells: [], w: 0, h: 0 }, 0, 0);
    const lines = rows.length + cols.length;
    if (lines) {
      G.combo++; G.gap = 0; G.bestCombo = Math.max(G.bestCombo, G.combo);
      const set = new Set();
      rows.forEach(r => { for (let c = 0; c < N; c++) set.add(r * N + c); });
      cols.forEach(c => { for (let r = 0; r < N; r++) set.add(r * N + c); });
      let k = 0, newly = 0;
      // order the wipe outward from the piece so the reveal "flows"
      const cr = r0 + p.h / 2, cc = c0 + p.w / 2;
      [...set].sort((a, b) => Math.hypot((a / N | 0) - cr, a % N - cc) - Math.hypot((b / N | 0) - cr, b % N - cc)).forEach(idx => {
        const r = idx / N | 0, c = idx % N, color = G.grid[r][c];
        clearing.push({ r, c, color, t0: t + k * 18 });
        G.grid[r][c] = 0;
        if (!G.revealed[r][c]) { G.revealed[r][c] = true; revealAt[idx] = t + k * 18 + 120; newly++; }
        k++;
      });
      // Bloom splash: multi-line clears and x3+ combos also paint the neighbouring lines.
      if (lines >= 2 || G.combo >= 3) {
        const splash = [];
        rows.forEach(r => [r - 1, r + 1].forEach(rr => { if (rr >= 0 && rr < N) for (let c = 0; c < N; c++) splash.push([rr, c]); }));
        cols.forEach(c => [c - 1, c + 1].forEach(cc => { if (cc >= 0 && cc < N) for (let r = 0; r < N; r++) splash.push([r, cc]); }));
        splash.forEach(([r, c]) => { if (!G.revealed[r][c]) { G.revealed[r][c] = true; revealAt[r * N + c] = t + 260 + k++ * 14; newly++; } });
        if (splash.length) floatText('Bloom splash!', W / 2, by + bs * .3, '#ff9bd2', 24);
      }
      const gain = Math.round(10 * set.size * lines * (1 + .5 * (G.combo - 1)));
      G.score += gain;
      const praise = ['', 'Nice!', 'Great!', 'Amazing!', 'Spectacular!', 'Legendary!'][Math.min(lines, 5)];
      const fx = bx + (c0 + p.w / 2) * cell, fy = by + (r0 + p.h / 2) * cell;
      floatText('+' + gain, fx, fy, '#fff', 28);
      if (lines >= 2 || G.combo >= 2) floatText(G.combo >= 2 ? `${praise} Combo x${G.combo}` : praise, W / 2, by + bs * .42, '#ffe14d', 30);
      if (newly) floatText(`+${newly} painted`, W / 2, by + bs * .58, '#7ef0c3', 20);
      shake = Math.min(14, 4 + lines * 3);
      sfx.clear(lines, G.combo); buzz(lines > 1 ? [20, 30, 40] : 30);
      if (G.combo > 0 && G.combo % 3 === 0) { save.power.rot++; toast('Combo reward: +1 Rotate'); }
      if (lines >= 3) { save.power.undo++; toast('Triple clear: +1 Undo'); }
    } else {
      G.gap++; if (G.gap >= 3) G.combo = 0;
    }
    if (revealedCount() === N * N) {
      if (G.mode === 'endless') {
        G.arts++; G.score += 500; floatText('Masterpiece! +500', W / 2, by + bs / 2, '#ffe14d', 32); sfx.win(); confetti();
        unlock(G.artIdx); save.power.bomb++;
        setTimeout(() => { if (!G || G.mode !== 'endless') return; G.artIdx = (G.artIdx + 1 + Math.floor(Math.random() * (ARTS.length - 1))) % ARTS.length; G.revealed = emptyGrid(false); updateHud(); }, 1400);
      } else { return win(); }
    }
    if (G.tray.every(x => !x)) dealTray();
    updateHud(); checkStuck(); saveGame();
  }

  function checkStuck() {
    if (!G || G.won || G.over) return;
    const live = G.tray.filter(Boolean);
    if (live.some(p => anyFit(G.grid, p))) return;
    if (save.power.rot > 0 && live.some(p => { let q = p; for (let k = 0; k < 3; k++) { q = rotated(q); if (anyFit(G.grid, q)) return true; } return false; })) { toast('Stuck? A rotated piece would fit — tap Rotate'); return; }
    G.over = true; setTimeout(gameOver, 600);
  }

  function useBomb(r, c) {
    tool = null; save.power.bomb--; G.undo = null;
    const t = now();
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= N || cc >= N || !G.grid[rr][cc]) continue;
      clearing.push({ r: rr, c: cc, color: G.grid[rr][cc], t0: t + (Math.abs(dr) + Math.abs(dc)) * 40 }); G.grid[rr][cc] = 0;
    }
    shake = 16; sfx.bomb(); buzz([40, 30, 60]);
    burst(bx + (c + .5) * cell, by + (r + .5) * cell, '#ffb03a', 30, 1.6);
    updateHud(); checkStuck(); saveGame();
  }

  function doUndo() {
    if (!G || !G.undo || save.power.undo <= 0 || G.won) { sfx.bad(); toast(G && !G.undo ? 'Nothing to undo' : 'No undos left'); return; }
    const s = JSON.parse(G.undo); Object.assign(G, s); G.undo = null; G.over = false; save.power.undo--;
    sfx.tap(); buzz(10); updateHud(); saveGame();
  }

  // ---------- rendering ----------
  const artCanvases = ARTS.map(a => { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d'); a.px.forEach((row, y) => row.forEach((col, i) => { x.fillStyle = col; x.fillRect(i, y, 1, 1); })); return c; });
  const ease = t => 1 - Math.pow(1 - t, 3);
  const back = t => { const s = 1.70158; t -= 1; return t * t * ((s + 1) * t + s) + 1; };

  function render() {
    requestAnimationFrame(render);
    if (!G || document.hidden || $('#play').classList.contains('hidden')) return;
    try { frame(); } catch (e) { console.error(e); ctx.restore(); ctx.globalAlpha = 1; }
  }
  function frame() {
    updateDrag();
    const t = now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shake > .3) { ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake); shake *= .86; }
    // board panel
    ctx.fillStyle = '#1b1e3d'; rrect(ctx, bx - 8, by - 8, bs + 16, bs + 16, 18); ctx.fill();
    ctx.imageSmoothingEnabled = false;
    const art = artCanvases[G.artIdx];
    const sc = showcase ? Math.min(1, (t - showcase) / 700) : 0;
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const x = bx + c * cell, y = by + r * cell, idx = r * N + c;
      if (G.revealed[r][c] || sc) {
        const ra = revealAt[idx]; let k = ra ? Math.min(1, Math.max(0, (t - ra) / 380)) : 1;
        if (k <= 0) { ctx.fillStyle = '#262a52'; rrect(ctx, x + 2, y + 2, cell - 4, cell - 4, cell * .16); ctx.fill(); continue; }
        const e = back(k), s = cell * (.4 + .6 * e) + 0.6, o = (cell - s) / 2;
        ctx.drawImage(art, c * 2, r * 2, 2, 2, x + o, y + o, s, s);
        if (k < 1) { ctx.fillStyle = `rgba(255,255,255,${.7 * (1 - k)})`; ctx.fillRect(x + o, y + o, s, s); }
      } else {
        ctx.fillStyle = '#262a52'; rrect(ctx, x + 2, y + 2, cell - 4, cell - 4, cell * .16); ctx.fill();
      }
    }
    ctx.imageSmoothingEnabled = true;
    // preview of lines about to clear
    let hl = null;
    if (drag && drag.ghost) hl = linesIf(G.grid, drag.p, drag.ghost[0], drag.ghost[1]);
    const inHl = (r, c) => hl && (hl.rows.includes(r) || hl.cols.includes(c));
    // blocks
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const col = G.grid[r][c]; if (!col || sc) continue;
      const pa = placedAt[r * N + c]; let s = cell, o = 0;
      if (pa && t - pa < 260) { const k = (t - pa) / 260; s = cell * (1 + .14 * Math.sin(k * Math.PI)); o = (cell - s) / 2; }
      drawTile(bx + c * cell + o, by + r * cell + o, s, inHl(r, c) ? drag.p.color : col);
    }
    // ghost
    if (drag && drag.ghost) {
      for (const [r, c] of drag.p.cells) drawTile(bx + (drag.ghost[1] + c) * cell, by + (drag.ghost[0] + r) * cell, cell, drag.p.color, .45);
      if (hl.rows.length + hl.cols.length) {
        const pulse = .25 + .2 * Math.sin(t / 90);
        ctx.fillStyle = `rgba(255,255,255,${pulse})`;
        hl.rows.forEach(r => { rrect(ctx, bx, by + r * cell, bs, cell, cell * .2); ctx.fill(); });
        hl.cols.forEach(c => { rrect(ctx, bx + c * cell, by, cell, bs, cell * .2); ctx.fill(); });
      }
    }
    // clearing tiles
    clearing = clearing.filter(cl => {
      const k = (t - cl.t0) / 320; if (k < 0) { drawTile(bx + cl.c * cell, by + cl.r * cell, cell, cl.color); return true; }
      if (k >= 1) return false;
      if (!cl.burst) { cl.burst = true; burst(bx + (cl.c + .5) * cell, by + (cl.r + .5) * cell, cl.color, 6); }
      const s = cell * (1 - ease(k)); drawTile(bx + cl.c * cell + (cell - s) / 2, by + cl.r * cell + (cell - s) / 2, s, cl.color, 1 - k);
      return true;
    });
    // showcase glow
    if (sc) { ctx.strokeStyle = `rgba(255,225,77,${.8 * sc})`; ctx.lineWidth = 4; rrect(ctx, bx - 6, by - 6, bs + 12, bs + 12, 16); ctx.stroke(); }
    // tray
    for (let i = 0; i < 3; i++) {
      const p = G.tray[i]; if (!p || (drag && drag.i === i)) continue;
      const [sx, sy] = slotCenter(i), s = cell * ts, fits = anyFit(G.grid, p);
      const ox = sx - p.w * s / 2, oy = sy - p.h * s / 2;
      if (tool === 'rot') { ctx.strokeStyle = 'rgba(255,225,77,.8)'; ctx.lineWidth = 2; ctx.setLineDash([6, 5]); rrect(ctx, sx - W / 6 + 8, trayY + 2, W / 3 - 16, Math.min(trayH, cell * 2.9) - 4, 14); ctx.stroke(); ctx.setLineDash([]); }
      for (const [r, c] of p.cells) drawTile(ox + c * s, oy + r * s, s, fits ? p.color : '#4a4e78', fits ? 1 : .7);
    }
    // tutorial hand
    if (save.tutorial && G.pieces === 0 && !drag && G.mode === 'level') {
      const k = (t % 1800) / 1800, [sx, sy] = slotCenter(1), ex = bx + bs / 2, ey = by + bs * .72;
      const e = ease(Math.min(1, k * 1.4)); const hx = sx + (ex - sx) * e, hy = sy + (ey - sy) * e;
      ctx.globalAlpha = k > .85 ? (1 - k) / .15 : 1; ctx.font = `${cell}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('👆', hx, hy + cell * .6); ctx.globalAlpha = 1;
    }
    ctx.restore();
    // dragged piece
    if (drag) { const s = cell * drag.sc; ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 10; for (const [r, c] of drag.p.cells) drawTile(drag.dx + c * s, drag.dy + r * s, s, drag.p.color); ctx.shadowColor = 'transparent'; }
    // particles
    particles = particles.filter(p => {
      p.x += p.vx; p.y += p.vy; p.vy += p.conf ? .04 : .25; p.life -= p.conf ? .008 : .028; p.rot += .15;
      if (p.life <= 0 || p.y > H + 30) return false;
      ctx.globalAlpha = Math.min(1, p.life); ctx.fillStyle = p.color;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.conf ? p.s * .5 : p.s); ctx.restore();
      return true;
    });
    ctx.globalAlpha = 1;
    // floating text
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    floaters = floaters.filter(f => {
      const k = (t - f.t0) / 1100; if (k >= 1) return false;
      const sz = f.size * (k < .15 ? back(k / .15) : 1);
      ctx.globalAlpha = k > .7 ? (1 - k) / .3 : 1;
      ctx.font = `900 ${sz}px Nunito, "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(20,16,50,.85)'; ctx.strokeText(f.text, f.x, f.y - k * 50);
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - k * 50);
      return true;
    });
    ctx.globalAlpha = 1;
  }

  // ---------- HUD ----------
  const mini = $('#mini').getContext('2d');
  function drawArtTo(ctx2, idx, revealed) {
    const a = ARTS[idx];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      ctx2.fillStyle = !revealed || revealed[y >> 1][x >> 1] ? a.px[y][x] : '#0c0e22';
      ctx2.fillRect(x, y, 1, 1);
    }
  }
  function updateHud() {
    if (!G) return;
    const rc = revealedCount();
    $('#hudTitle').textContent = `${G.title} · ${ARTS[G.artIdx].name}`;
    $('#progFill').style.width = (rc / 64 * 100) + '%';
    $('#hudSub').textContent = G.mode === 'endless' ? `${Math.round(rc / 64 * 100)}% painted · ${G.arts} masterpieces` : `${Math.round(rc / 64 * 100)}% painted`;
    $('#score').textContent = G.score.toLocaleString();
    if (G.mode === 'endless') { $('#rightLbl').textContent = 'Best'; $('#rightVal').textContent = Math.max(save.bestEndless, G.score).toLocaleString(); }
    else { $('#rightLbl').textContent = 'Pieces'; $('#rightVal').textContent = G.pieces; }
    const ct = $('#comboTag'); ct.textContent = `🔥 Combo x${G.combo}`; ct.classList.toggle('on', G.combo >= 2);
    $('#cUndo').textContent = save.power.undo; $('#cRot').textContent = save.power.rot; $('#cBomb').textContent = save.power.bomb;
    $('#pUndo').classList.toggle('empty', save.power.undo <= 0);
    $('#pRot').classList.toggle('empty', save.power.rot <= 0);
    $('#pBomb').classList.toggle('empty', save.power.bomb <= 0);
    $('#pRot').classList.toggle('active', tool === 'rot');
    $('#pBomb').classList.toggle('active', tool === 'bomb');
    drawArtTo(mini, G.artIdx, G.revealed);
  }

  $('#pUndo').onclick = doUndo;
  $('#pRot').onclick = () => { if (save.power.rot <= 0) { sfx.bad(); toast('Earn Rotates with x3 combos'); return; } tool = tool === 'rot' ? null : 'rot'; if (tool) toast('Tap a piece to rotate it'); sfx.tap(); updateHud(); };
  $('#pBomb').onclick = () => { if (save.power.bomb <= 0) { sfx.bad(); toast('Finish a painting to earn a Bomb'); return; } tool = tool === 'bomb' ? null : 'bomb'; if (tool) toast('Tap the board to blast a 3×3 area'); sfx.tap(); updateHud(); };

  // ---------- flow: win / lose ----------
  function unlock(idx) { if (!save.unlocked.includes(idx)) save.unlocked.push(idx); }
  function starsFor() {
    const par = Math.round(20 + (G.startHidden || 64) * .2); // 23 pieces for level 1, 33 for a blank board
    return G.pieces <= par ? 3 : G.pieces <= par * 1.35 ? 2 : 1;
  }
  function win() {
    G.won = true; tool = null; drag = null; showcase = now();
    unlock(G.artIdx); save.tutorial = false; save.power.bomb++;
    sfx.win(); buzz([30, 40, 30, 40, 80]); confetti(); updateHud();
    const stars = starsFor();
    if (G.mode === 'level') { save.stars[G.level] = Math.max(save.stars[G.level] || 0, stars); save.level = Math.max(save.level, G.level + 1); }
    if (G.mode === 'daily') {
      const d = dayIndex();
      save.streak = save.lastDailyDay === d - 1 ? save.streak + 1 : (save.lastDailyDay === d ? save.streak : 1);
      save.lastDailyDay = d; save.daily = { day: d, pieces: G.pieces, combo: G.bestCombo, artIdx: G.artIdx };
    }
    const g = G; save.game = null; persist();
    setTimeout(() => {
      const btns = [];
      if (g.mode === 'level') btns.push(['Next level', 'primary', () => { closeModal(); newGame('level', g.level + 1); }]);
      btns.push(['Share my art', 'daily', () => shareResult(g)]);
      btns.push(['Menu', 'ghost', () => { closeModal(); goHome(); }]);
      const text = g.mode === 'daily'
        ? `Painted in ${g.pieces} pieces · best combo x${g.bestCombo}\n🔥 ${save.streak}-day streak`
        : `Painted in ${g.pieces} pieces · ${g.score.toLocaleString()} pts\nAdded to your gallery. +1 Bomb`;
      openModal(`“${ARTS[g.artIdx].name}”`, g.artIdx, text, btns, g.mode === 'level' ? stars : 0);
    }, 1500);
  }
  function gameOver() {
    if (!G || !G.over || G.won) return;
    sfx.fail(); buzz([60, 40, 60]);
    if (G.mode === 'endless' && G.score > save.bestEndless) { save.bestEndless = G.score; }
    persist();
    const btns = [];
    if (save.power.bomb > 0) btns.push(['Use a Bomb', 'daily', () => { closeModal(); G.over = false; tool = 'bomb'; updateHud(); toast('Tap the board to blast a 3×3 area'); }]);
    const used = G.revives || 0;
    if (used < MAX_REVIVES) btns.push([bridge && bridge.showRewarded ? '▶ Watch ad to revive' : 'Revive', 'primary', () => { closeModal(); reviveWithAd(); }]);
    btns.push(['Try again', '', () => { closeModal(); const m = G.mode, l = G.level; newGame(m, l); }]);
    btns.push(['Menu', 'ghost', () => { closeModal(); G = null; save.game = null; persist(); goHome(); }]);
    const pct = Math.round(revealedCount() / 64 * 100);
    openModal('Out of space!', G.artIdx, G.mode === 'endless' ? `Score ${G.score.toLocaleString()} · Best ${save.bestEndless.toLocaleString()}` : `You painted ${pct}% of the picture.\nSo close — keep going?`, btns, 0, G.revealed);
  }
  // ---------- rewarded-ad revive ----------
  // On Android the revive costs one rewarded ad (AdMob). If no ad can be shown
  // (offline, no fill, no consent) the player still gets the revive: never punish
  // them for an ad that isn't there. In a plain browser there are no ads at all.
  const MAX_REVIVES = 2;
  let adPending = false;
  function reviveWithAd() {
    if (!G || G.won) return;
    if (!bridge || !bridge.showRewarded) { revive(); return; }
    if (adPending) return;
    adPending = true;
    if (AC && AC.state === 'running') AC.suspend();
    bridge.showRewarded();
  }
  window.onRewardedResult = result => {
    if (!adPending) return;
    adPending = false;
    if (AC && AC.state === 'suspended') AC.resume();
    if (!G || G.won) return;
    if (result === 'earned') { revive(); toast('Revived! Keep painting'); }
    else if (result === 'unavailable') { revive(); toast('No ad available right now — this revive is on us'); }
    else { toast('Watch the whole ad to revive'); gameOver(); }
  };

  // Revive: clears the four middle rows (no paint).
  function revive() {
    G.revives = (G.revives || 0) + 1; G.over = false; const t = now();
    for (let r = 2; r < 6; r++) for (let c = 0; c < N; c++) if (G.grid[r][c]) { clearing.push({ r, c, color: G.grid[r][c], t0: t + c * 25 }); G.grid[r][c] = 0; }
    shake = 10; sfx.bomb(); dealTray(); updateHud(); saveGame();
  }

  // ---------- modal ----------
  const modal = $('#modal'), mArt = $('#mArt').getContext('2d');
  function openModal(title, artIdx, text, btns, stars = 0, revealed = null) {
    $('#mTitle').textContent = title; $('#mText').textContent = text;
    $('#mArt').style.display = artIdx == null ? 'none' : '';
    if (artIdx != null) drawArtTo(mArt, artIdx, revealed);
    $('#mStars').innerHTML = stars ? [1, 2, 3].map(i => `<span class="s ${i <= stars ? 'on' : ''}" style="animation-delay:${i * .15}s">★</span>`).join('') : '';
    const box = $('#mBtns'); box.innerHTML = '';
    btns.forEach(([label, cls, fn]) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = label; b.onclick = () => { sfx.tap(); fn(); }; box.appendChild(b); });
    $('#toast').classList.remove('on');
    modal.classList.remove('hidden');
  }
  function closeModal() { modal.classList.add('hidden'); }

  // ---------- sharing (the viral loop) ----------
  const EMOJI = [['🟥', 220, 50, 60], ['🟧', 245, 145, 40], ['🟨', 250, 215, 60], ['🟩', 80, 180, 90], ['🟦', 60, 130, 230], ['🟪', 150, 80, 200], ['🟫', 140, 90, 55], ['⬛', 30, 30, 45], ['⬜', 240, 240, 245]];
  function emojiMosaic(idx) {
    const a = ARTS[idx]; let out = '';
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cnt = {};
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const h = a.px[r * 2 + dy][c * 2 + dx]; cnt[h] = (cnt[h] || 0) + 1; }
        const dom = Object.keys(cnt).sort((p, q) => cnt[q] - cnt[p])[0];
        const [R, Gc, B] = hexRgb(dom);
        let best = EMOJI[0], bd = 1e9;
        EMOJI.forEach(e => { const d = (e[1] - R) ** 2 * .3 + (e[2] - Gc) ** 2 * .59 + (e[3] - B) ** 2 * .11; if (d < bd) { bd = d; best = e; } });
        out += best[0];
      }
      out += '\n';
    }
    return out;
  }
  function shareCard(g) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const x = c.getContext('2d');
    const grd = x.createLinearGradient(0, 0, 0, 1350); grd.addColorStop(0, '#2a2463'); grd.addColorStop(1, '#12142b');
    x.fillStyle = grd; x.fillRect(0, 0, 1080, 1350);
    x.imageSmoothingEnabled = false;
    x.save(); x.shadowColor = 'rgba(255,93,143,.5)'; x.shadowBlur = 80; rrect(x, 140, 200, 800, 800, 60); x.clip();
    x.drawImage(artCanvases[g.artIdx], 140, 200, 800, 800); x.restore();
    x.textAlign = 'center'; x.fillStyle = '#fff';
    x.font = '900 72px Nunito, "Segoe UI", system-ui, sans-serif'; x.fillText(`“${ARTS[g.artIdx].name}”`, 540, 140);
    x.font = '800 46px Nunito, "Segoe UI", system-ui, sans-serif'; x.fillStyle = '#ffd23f';
    x.fillText(g.mode === 'daily' ? `${g.title} · ${g.pieces} pieces` : `Painted in ${g.pieces} pieces`, 540, 1100);
    x.fillStyle = '#9aa0d0'; x.font = '700 40px Nunito, "Segoe UI", system-ui, sans-serif';
    x.fillText('Can you paint it in fewer? · Mosaic Bloom', 540, 1180);
    return c.toDataURL('image/png');
  }
  async function shareResult(g) {
    const head = g.mode === 'daily' ? `🎨 Mosaic Bloom ${g.title}\nPainted in ${g.pieces} pieces · 🔥${save.streak} streak` : `🎨 I painted “${ARTS[g.artIdx].name}” in ${g.pieces} pieces on Mosaic Bloom!`;
    const text = `${head}\n${emojiMosaic(g.artIdx)}Can you beat me? ${STORE_URL}`;
    const png = shareCard(g);
    if (bridge && bridge.share) { bridge.share(text, png.split(',')[1]); return; }
    try {
      if (navigator.canShare) {
        const blob = await (await fetch(png)).blob(); const f = new File([blob], 'mosaic-bloom.png', { type: 'image/png' });
        if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], text }); return; }
      }
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Result copied — paste it anywhere!'); } catch (e) { toast('Sharing is not available here'); }
  }

  // ---------- toast ----------
  let toastT = 0;
  function toast(msg) { if (!modal.classList.contains('hidden')) return; const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2000); }

  // ---------- screens ----------
  function startPlay() {
    $('#home').classList.add('hidden'); $('#play').classList.remove('hidden');
    particles = []; floaters = []; clearing = []; showcase = 0; tool = null; drag = null;
    for (const k in revealAt) delete revealAt[k];
    requestAnimationFrame(() => { resize(); updateHud(); });
    if (G.mode === 'level' && G.level === 1 && save.tutorial) toast('Drag blocks onto the board — full lines paint the picture!');
    saveGame();
  }
  function goHome() {
    if (G && G.mode === 'endless' && G.score > save.bestEndless) save.bestEndless = G.score;
    saveGame();
    $('#play').classList.add('hidden'); $('#home').classList.remove('hidden');
    refreshHome();
  }
  function refreshHome() {
    const lg = save.game;
    $('#playSub').textContent = lg && lg.mode === 'level' ? `Continue level ${lg.level}` : `Level ${save.level}`;
    const d = dayIndex();
    $('#dailySub').textContent = save.daily.day === d ? `Done ✓ · 🔥 ${save.streak}-day streak` : (save.lastDailyDay === d - 1 ? `Keep your 🔥 ${save.streak}-day streak!` : `#${d - DAY0 + 1} · new picture today`);
    $('#endSub').textContent = lg && lg.mode === 'endless' ? 'Continue' : (save.bestEndless ? `Best ${save.bestEndless.toLocaleString()}` : 'Relax mode');
    $('#galSub').textContent = `${save.unlocked.length}/${ARTS.length}`;
    $('#btnSound').textContent = save.settings.sound ? 'Sound on' : 'Sound off';
    $('#btnSound').classList.toggle('off', !save.settings.sound);
    $('#btnHaptic').textContent = save.settings.haptics ? 'Haptics on' : 'Haptics off';
    $('#btnHaptic').classList.toggle('off', !save.settings.haptics);
    const privacy = !!(bridge && bridge.isPrivacyOptionsRequired && bridge.isPrivacyOptionsRequired());
    $('#btnPrivacy').classList.toggle('hidden', !privacy);
  }
  $('#btnPrivacy').onclick = () => { sfx.tap(); if (bridge && bridge.showPrivacyOptions) bridge.showPrivacyOptions(); };
  // Consent status arrives a moment after launch; re-check the privacy button then.
  setTimeout(() => { if (!$('#home').classList.contains('hidden')) refreshHome(); }, 3000);
  function resume(mode) {
    const g = save.game;
    if (g && g.mode === mode && (mode !== 'daily' || g.seed === dayIndex() * 7919)) { G = g; G.undo = null; rnd = mulberry32((Math.random() * 1e9) | 0); startPlay(); return true; }
    return false;
  }
  $('#btnPlay').onclick = () => { sfx.tap(); if (!resume('level')) newGame('level', save.level); };
  $('#btnEndless').onclick = () => { sfx.tap(); if (!resume('endless')) newGame('endless'); };
  $('#btnDaily').onclick = () => {
    sfx.tap(); const d = dayIndex();
    if (save.daily.day === d) {
      const g = { mode: 'daily', title: `Daily Art #${d - DAY0 + 1}`, pieces: save.daily.pieces, artIdx: save.daily.artIdx ?? d % ARTS.length, bestCombo: save.daily.combo };
      openModal('Today’s art is done', g.artIdx, `Painted in ${g.pieces} pieces\n🔥 ${save.streak}-day streak · new picture tomorrow`, [['Share result', 'daily', () => shareResult(g)], ['Close', 'ghost', closeModal]]);
      return;
    }
    if (!resume('daily')) newGame('daily');
  };
  $('#btnBack').onclick = () => { sfx.tap(); goHome(); };
  $('#btnSound').onclick = () => { save.settings.sound = !save.settings.sound; persist(); refreshHome(); sfx.tap(); };
  $('#btnHaptic').onclick = () => { save.settings.haptics = !save.settings.haptics; persist(); refreshHome(); buzz(20); };

  // gallery
  $('#btnGallery').onclick = () => {
    sfx.tap(); const grid = $('#galGrid'); grid.innerHTML = '';
    $('#galText').textContent = `${save.unlocked.length} of ${ARTS.length} paintings collected`;
    ARTS.forEach((a, i) => {
      const fig = document.createElement('figure'); const open = save.unlocked.includes(i);
      if (!open) fig.className = 'locked';
      const c = document.createElement('canvas'); c.width = c.height = 16; drawArtTo(c.getContext('2d'), i, null);
      const cap = document.createElement('figcaption'); cap.textContent = open ? a.name : '???';
      fig.append(c, cap);
      fig.onclick = () => { if (!open) { toast('Paint it in a level to unlock'); return; } $('#gallery').classList.add('hidden'); openModal(`“${a.name}”`, i, 'From your collection', [['Share', 'daily', () => shareResult({ mode: 'gallery', artIdx: i, pieces: '—' })], ['Close', 'ghost', closeModal]]); };
      grid.appendChild(fig);
    });
    $('#gallery').classList.remove('hidden');
  };
  $('#galClose').onclick = () => $('#gallery').classList.add('hidden');

  // Android back button: return true if handled.
  window.onAndroidBack = () => {
    if (!$('#gallery').classList.contains('hidden')) { $('#gallery').classList.add('hidden'); return true; }
    if (!modal.classList.contains('hidden')) { if (!G || G.won || G.over) { closeModal(); goHome(); } else closeModal(); return true; }
    if (tool) { tool = null; updateHud(); return true; }
    if (!$('#play').classList.contains('hidden')) { goHome(); return true; }
    return false;
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });

  // logo: cycle through unlocked art
  const logo = $('#logoArt').getContext('2d'); let li = 0;
  function cycleLogo() { const pool = save.unlocked.length ? save.unlocked : [0, 1, 3, 4]; drawArtTo(logo, pool[li++ % pool.length], null); }
  cycleLogo(); setInterval(cycleLogo, 2600);

  refreshHome(); resize(); requestAnimationFrame(render);
  window.__mb = { get G() { return G; }, save, ARTS, place: (i, r, c) => place(i, r, c), rotate: i => { G.tray[i] = rotated(G.tray[i]); }, revive: () => revive(), win: () => win() }; // debug hook
})();
