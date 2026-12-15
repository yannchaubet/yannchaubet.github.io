// ultra_mandelbrot : application (état, interface, souris/clavier, boucle de rendu)
(() => {
'use strict';
const $ = (s) => document.querySelector(s);
const canvas = $('#gl');

function fatal(msg) {
  const el = $('#error');
  el.hidden = false;
  el.innerHTML = '<b>Impossible de démarrer</b><br>' + msg +
    '<br><br>Essaie un navigateur récent (Chrome, Firefox, Edge, Safari 15+) avec l\'accélération matérielle activée.';
}

let E;
try { E = new UM.Engine(canvas); } catch (err) { fatal(err.message); console.error(err); return; }
const gl = E.gl;

// ======================================================================================
// ÉTAT
// ======================================================================================
const FORMULAS = ['z² + c', 'z³ + c', 'z⁴ + c', 'z·sin z + c', 'z·cos z + c'];
const DEF_MANDEL = [[-0.6, 0, 2.6], [0, 0, 3.0], [-0.15, 0, 3.0], [0, 0, 9], [0, 0, 9]];
const DEF_JULIA = [[0, 0, 3.2], [0, 0, 3.0], [0, 0, 3.0], [0, 0, 9], [0, 0, 9]];
const PAL_NAMES = Object.keys(UM.PALETTES);
const clone = (o) => JSON.parse(JSON.stringify(o));

const defaultView = (fractal, formula) => {
  const d = (fractal === 'julia' ? DEF_JULIA : DEF_MANDEL)[formula];
  return { cx: d[0], cy: d[1], scale: d[2] };
};

const DEFAULT_STATE = {
  view: '2d',                 // '2d' | 'relief' | 'bulb'
  fractal: 'mandelbrot',      // 'mandelbrot' | 'julia'
  formula: 0,
  pos: { mandelbrot: defaultView('mandelbrot', 0), julia: defaultView('julia', 0) },
  c: { x: 0.35540320398848696, y: 0.33790485452996416 },   // le c de ton config.json
  deltaC: 0.01,
  iter: { auto: true, mul: 1, manual: 500 },
  col: {
    palette: PAL_NAMES[0], stops: clone(UM.PALETTES[PAL_NAMES[0]]),
    density: 1, shift: 0, anim: 0, mapping: 1, bright: 0, contrast: 1, sat: 1, gamma: 1,
    interior: '#000000', interiorMode: 0, light2d: 0.35, lightAngle: 45, edge: 0,
  },
  relief: { res: 1024, height: 0.3, mode: 1, interiorH: 1, expo: 1.2, smooth: 1 },
  bulb: { power: 8, iter: 10, julia: false, jx: 0.3, jy: -0.4, jz: 0.2 },
  light: { az: 40, el: 35, shadow: 10, ao: 1, spec: 0.5, fog: 0.25, quality: 1 },
  cam: {
    relief: { yaw: 0.3, pitch: 0.72, dist: 2.0, tx: 0, tz: 0.08 },
    bulb: { yaw: 0.8, pitch: 0.3, dist: 3.1, tx: 0, ty: 0, tz: 0 },
  },
  ui: { inset: true, hover: false, info: true, panel: true, res: 1, v: 2 },
};

// Réglages de base (export du 15/12/2026), appliqués à l'ouverture de la page
const BASE_SETTINGS = {"view": "relief", "fractal": "julia", "formula": 0, "pos": {"mandelbrot": {"cx": -0.07108866686504026, "cy": 0.6451480708754955, "scale": 0.03201164814842002}, "julia": {"cx": 0.4324427302506889, "cy": 0.10275686182044952, "scale": 6.866474558411377}}, "c": {"x": -0.07300305026232555, "y": 0.6528845481098856}, "deltaC": 0.002625211797064671, "iter": {"auto": true, "mul": 1.7900501418559445, "manual": 1593}, "col": {"palette": "Perso 6 · Couchant doux", "stops": [[0, "#000000"], [0.0909, "#543d81"], [0.1818, "#84234d"], [0.2727, "#bc6540"], [0.3636, "#f2af92"], [0.4545, "#ffffff"], [0.5455, "#ffffff"], [0.6364, "#f2af92"], [0.7273, "#bc6540"], [0.8182, "#84234d"], [0.9091, "#543d81"], [1, "#000200"]], "density": 0.1064771932845014, "shift": 0.614, "anim": 0, "mapping": 0, "bright": -0.01200000000000001, "contrast": 1, "sat": 1, "gamma": 1, "interior": "#000000", "interiorMode": 0, "light2d": 0.357, "lightAngle": 0, "edge": 0}, "relief": {"res": 4096, "height": 0.60904, "mode": 1, "interiorH": 1, "expo": 0.2, "smooth": 4}, "bulb": {"power": 6.522, "iter": 13, "julia": false, "jx": 0.3, "jy": -0.4, "jz": 0.2}, "light": {"az": 132, "el": 27, "shadow": 64, "ao": 3, "spec": 0, "fog": 0, "quality": 2}, "cam": {"relief": {"yaw": -4.074, "pitch": 0.865, "dist": 1.4112016022907292, "tx": -0.5593261359141765, "tz": 0.41998307504600846, "ty": -0.23917369231675567}, "bulb": {"yaw": -1.767999999999999, "pitch": 0.6950000000000004, "dist": 2.6142705049437205, "tx": -0.27433887260727996, "ty": 0.14057310533017836, "tz": -0.07042324387541721}}, "ui": {"inset": true, "hover": true, "info": false, "res": 2}};
merge(DEFAULT_STATE, BASE_SETTINGS);

let S = clone(DEFAULT_STATE);

function merge(dst, src) {
  for (const k in src) {
    if (!(k in dst)) continue;
    if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && dst[k] && typeof dst[k] === 'object') merge(dst[k], src[k]);
    else dst[k] = src[k];
  }
  return dst;
}

const pos = () => S.pos[S.fractal];

function maxIter(scale = pos().scale) {
  if (!S.iter.auto) return Math.round(S.iter.manual);
  const depth = Math.max(0, Math.log10(3 / scale));
  return Math.max(30, Math.min(100000, Math.round((160 + 90 * Math.pow(depth, 1.6)) * S.iter.mul)));
}
const minScale = () => (S.formula <= 2 ? 2e-13 : 2e-5);

// Historique (← / →), séparé pour Mandelbrot et Julia
const hist = { mandelbrot: { list: [], i: -1 }, julia: { list: [], i: -1 } };
function pushHistory() {
  const h = hist[S.fractal];
  const p = clone(pos());
  const cur = h.list[h.i];
  if (cur && cur.cx === p.cx && cur.cy === p.cy && cur.scale === p.scale) return;
  h.list = h.list.slice(0, h.i + 1);
  h.list.push(p);
  if (h.list.length > 200) h.list.shift();
  h.i = h.list.length - 1;
  saveSoon();
}
let histTimer = 0;
const pushHistorySoon = () => { clearTimeout(histTimer); histTimer = setTimeout(pushHistory, 450); };
function goHistory(d) {
  const h = hist[S.fractal];
  const j = h.i + d;
  if (j < 0 || j >= h.list.length) { toast(d < 0 ? 'Début de l\'historique' : 'Fin de l\'historique'); return; }
  h.i = j;
  S.pos[S.fractal] = clone(h.list[j]);
  dirty.frac = true;
}

// ======================================================================================
// RENDU
// ======================================================================================
const dirty = { frac: true, color: true, inset: true, scene: true };
let W = 0, H = 0, dpr = 1;
let lastInteract = 0;
const now = () => performance.now();
const interacting = () => now() - lastInteract < 140;

const main = { ref: new UM.RefOrbit(E), fullRef: new UM.RefOrbit(E), off: null, full: null, low: null, done: 0, t0: 0, ms: 0, iter: 0 };
const inset = { ref: new UM.RefOrbit(E), t: null, size: 0, hoverC: null };
const relief = { ref: new UM.RefOrbit(E), probe: null, off: null, t: null, key: '', done: 0, rows: 0, N: 0, Ny: 0, iter: 0 };
const view3d = { t: null, w: 0, h: 0, lowQ: false, pendingHQ: false };
let budget = 3e7;
// Contre-pression : on n'envoie pas de nouveau travail tant que la carte graphique n'a pas fini
// le précédent (sinon les calculs s'empilent et la souris devient lente).
let fence = null, fenceT = 0;
function gpuBusy() {
  if (!fence) return false;
  if (gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
  const lat = now() - fenceT;
  gl.deleteSync(fence); fence = null;
  if (lat > 40) budget *= 0.7; else if (lat < 22) budget *= 1.2;
  budget = Math.min(2e9, Math.max(1e6, budget));
  return false;
}
function markWork() {
  if (fence) return;
  fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); fenceT = now(); gl.flush();
}          // nombre d'itérations-pixels par image (s'adapte à la vitesse du GPU)

function resize() {
  dpr = S.ui.res === 2 ? Math.min(window.devicePixelRatio || 1, 2) : S.ui.res;
  const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (w === W && h === H) return;
  W = w; H = h;
  canvas.width = W; canvas.height = H;
  E.freeTarget(main.full); E.freeTarget(main.low);
  main.full = E.target(W, H);
  main.low = E.target(Math.ceil(W / 4), Math.ceil(H / 4));
  const isz = Math.round(240 * dpr);
  if (isz !== inset.size) { E.freeTarget(inset.t); inset.t = E.target(isz, isz); inset.size = isz; }
  dirty.frac = dirty.inset = dirty.scene = true;
  relief.key = '';
}

function fractalUniforms(mode, cx, cy, scale, targetH, maxIt) {
  return {
    uMode: mode, uFormula: S.formula, uMaxIter: maxIt,
    uPixel: scale / targetH, uCenter: [cx, cy], uC: [S.c.x, S.c.y],
    uBailout2: S.formula <= 2 ? 1e8 : 2500, uRef: 0,
    uDirect: (S.formula > 2 || scale / targetH > 2e-6) ? 1 : 0,
  };
}

// Calcule les lignes [y0, y1) d'une cible ; ox, oy = décalage (export par tuiles)
function renderFractal(T, ref, U, y0, y1, ox = 0, oy = 0, fullW = T.w, fullH = T.h) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
  gl.viewport(0, 0, T.w, T.h);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, y0, T.w, y1 - y0);
  E.bindTex(0, ref.tex);
  const rp = U._rp || [0, 0];
  E.use(E.progs.fractal, Object.assign({}, U, { uOrigin: [ox - fullW / 2 - rp[0], oy - fullH / 2 - rp[1]], uRefLen: ref.len }));
  E.draw();
  gl.disable(gl.SCISSOR_TEST);
}

// Choix du point de référence : l'orbite de référence doit vivre le plus longtemps possible,
// sinon la perturbation perd en précision. On cherche dans un aperçu basse résolution
// (déjà calculé) un point de l'intérieur, à défaut le point qui a le plus d'itérations.
function chooseRef(T, scale) {
  const buf = new Float32Array(T.w * T.h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
  gl.readPixels(0, 0, T.w, T.h, gl.RGBA, gl.FLOAT, buf);
  let best = -1, bestMu = -1, bestD = Infinity;
  for (let i = 0; i < T.w * T.h; i++) {
    const mu = buf[4 * i];
    const x = i % T.w - T.w / 2, y = Math.floor(i / T.w) - T.h / 2;
    if (mu < 0) { const d = x * x + y * y; if (bestMu !== Infinity || d < bestD) { bestMu = Infinity; bestD = d; best = i; } }
    else if (mu > bestMu) { bestMu = mu; best = i; }
  }
  if (best < 0) return [0, 0];
  const px = scale / T.h;
  return [(best % T.w + 0.5 - T.w / 2) * px, (Math.floor(best / T.w) + 0.5 - T.h / 2) * px];
}

function hexToRgb(h) { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); }

function colorUniforms() {
  const c = S.col;
  return {
    uPal: 3, uDensity: c.density, uShift: c.shift, uMapping: c.mapping, uBright: c.bright, uContrast: c.contrast,
    uSat: c.sat, uGamma: c.gamma, uInterior: hexToRgb(c.interior), uInteriorMode: c.interiorMode,
    uLight2D: c.light2d, uLightAngle: c.lightAngle, uEdge: c.edge,
  };
}

function drawColor(full, low, vp, fullFrom, margin = 0, dst = null) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, dst);
  gl.viewport(vp[0], vp[1], vp[2], vp[3]);
  E.bindTex(1, full.tex); E.bindTex(2, low.tex); E.bindTex(3, E.palTex);
  E.use(E.progs.color, Object.assign(colorUniforms(), {
    uData: 1, uLow: 2, uVp: vp, uDataSize: [full.w, full.h], uLowSize: [low.w, low.h], uMargin: margin, uFullFrom: fullFrom,
  }));
  E.draw();
}

function rowsFor(w, it) { return Math.max(1, Math.floor(budget / (w * (it * 0.45 + 20)))); }

// ---------- vue 2D ----------
function frame2D() {
  let shown = false;
  const p = pos();
  const mode = S.fractal === 'julia' ? 1 : 0;
  const busy = gpuBusy();
  if (dirty.frac && !busy) {
    dirty.frac = false;
    main.iter = maxIter();
    main.ref.compute(mode, S.formula, p.cx, p.cy, S.c.x, S.c.y, main.iter);
    const U = fractalUniforms(mode, p.cx, p.cy, p.scale, main.low.h, main.iter);
    renderFractal(main.low, main.ref, U, 0, main.low.h);
    main.done = 0; main.t0 = now(); main.ms = 0;
    shown = true;
    updateInfo(); updateMarks(); saveSoon();
    if (S.fractal === 'julia') dirty.inset = true;
  }
  let work = false;
  if (main.done < H && !interacting() && !busy && !dirty.frac) {
    if (main.done === 0) {
      main.off = S.formula <= 2 && p.scale / H <= 2e-6 ? chooseRef(main.low, p.scale) : [0, 0];
      main.fullRef.compute(mode, S.formula, p.cx + main.off[0], p.cy + main.off[1], S.c.x, S.c.y, main.iter);
      if (main.fullRef.len < main.ref.len) {      // le centre vivait plus longtemps : on le garde
        main.off = [0, 0];
        main.fullRef.compute(mode, S.formula, p.cx, p.cy, S.c.x, S.c.y, main.iter);
      }
    }
    const n = Math.min(H - main.done, rowsFor(W, main.iter));
    const U = mainFullUniforms(H);
    renderFractal(main.full, main.fullRef, U, H - main.done - n, H - main.done);
    main.done += n;
    shown = work = true;
    if (main.done >= H) { main.ms = now() - main.t0; updateInfo(); }
  }
  if (shown) markWork();
  setProgress(main.done < H && !interacting() ? main.done / H : 1);
  if (dirty.inset && S.ui.inset) { renderInset(); shown = true; }
  if (shown || dirty.color) {
    dirty.color = false;
    drawColor(main.full, main.low, [0, 0, W, H], H - main.done);
    if (S.ui.inset) drawInsetColor();
  }
  return work;
}

function mainFullUniforms(targetH) {
  const p = pos(), mode = S.fractal === 'julia' ? 1 : 0;
  const U = fractalUniforms(mode, p.cx + main.off[0], p.cy + main.off[1], p.scale, targetH, main.iter);
  U._rp = [main.off[0] / U.uPixel, main.off[1] / U.uPixel];
  return U;
}

// ---------- aperçu (Julia associé, ou Mandelbrot pour choisir c) ----------
function insetSpec() {
  if (S.fractal === 'mandelbrot') {
    const d = defaultView('julia', S.formula);
    const c = inset.hoverC || S.c;
    return { mode: 1, cx: d.cx, cy: d.cy, scale: d.scale, c };
  }
  const d = defaultView('mandelbrot', S.formula);
  return { mode: 0, cx: d.cx, cy: d.cy, scale: d.scale * 1.05, c: S.c };
}
function renderInset() {
  dirty.inset = false;
  const sp = insetSpec();
  const it = 300;
  inset.ref.compute(sp.mode, S.formula, sp.cx, sp.cy, sp.c.x, sp.c.y, it);
  const U = fractalUniforms(sp.mode, sp.cx, sp.cy, sp.scale, inset.t.h, it);
  U.uC = [sp.c.x, sp.c.y];
  renderFractal(inset.t, inset.ref, U, 0, inset.t.h);
  updateMarks();
}
function insetRect() {
  const r = $('#inset').getBoundingClientRect();
  return [Math.round(r.left * dpr), Math.round(H - r.bottom * dpr), inset.size, inset.size];
}
function drawInsetColor() { drawColor(inset.t, inset.t, insetRect(), 0); }

// ---------- Mandelbulb : itérations, sphère englobante, visée à la souris ----------
// Plus on s'approche, plus il faut d'itérations pour voir les détails.
const bulbIter = () => Math.min(80, S.bulb.iter + Math.max(0, Math.round(1.5 * Math.log2(3.1 / S.cam.bulb.dist))));
const bulbBound = () => (S.bulb.power >= 5 ? 1.3 : S.bulb.power >= 3 ? 1.6 : 2.2);
const BULB_MIN_DIST = 2e-5;     // limite de précision des flottants 32 bits de la carte graphique

function bulbDE(x, y, z) {         // même formule que le shader (axes : p.xzy)
  const px = x, py = z, pz = y;
  let zx = px, zy = py, zz = pz, dr = 1, r = 0;
  const P = S.bulb.power, it = bulbIter();
  const ax = S.bulb.julia ? S.bulb.jx : px, ay = S.bulb.julia ? S.bulb.jy : py, az = S.bulb.julia ? S.bulb.jz : pz;
  for (let i = 0; i < it; i++) {
    r = Math.hypot(zx, zy, zz);
    if (r > 2) break;
    const th = Math.acos(Math.max(-1, Math.min(1, zz / Math.max(r, 1e-300)))) * P, ph = Math.atan2(zy, zx) * P;
    dr = Math.pow(r, P - 1) * P * dr + 1;
    const zr = Math.pow(r, P);
    zx = zr * Math.sin(th) * Math.cos(ph) + ax; zy = zr * Math.sin(ph) * Math.sin(th) + ay; zz = zr * Math.cos(th) + az;
  }
  r = Math.hypot(zx, zy, zz);
  return 0.5 * Math.log(Math.max(r, 1e-6)) * r / dr;
}

// Point de la surface sous le curseur (ou null)
function bulbPick(sx, sy) {
  const cam = camera(S.cam.bulb, 0);
  const ch = canvas.clientHeight, cw = canvas.clientWidth;
  const offX = S.ui.panel && cw > 700 ? 170 / ch : 0;
  const qx = (sx - cw / 2) / ch + offX, qy = -(sy - ch / 2) / ch;
  const d = norm([0, 1, 2].map((k) => cam.uCamFwd[k] + qx * cam.uCamRight[k] + qy * cam.uCamUp[k]));
  const o = cam.uCamPos, R = bulbBound();
  const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2], c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - R * R;
  const disc = b * b - c;
  if (disc <= 0) return null;
  let t = Math.max(-b - Math.sqrt(disc), 0);
  const tEnd = -b + Math.sqrt(disc);
  const pix = 1 / (ch * Math.min(dpr, 1));
  for (let i = 0; i < 1500 && t < tEnd; i++) {
    const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    const de = bulbDE(p[0], p[1], p[2]);
    if (de < pix * t * 0.5 + 1e-9) return { p, t };
    t += de * 0.75;
  }
  return null;
}

function bulbTarget(c) { return [c.tx || 0, c.ty || 0, c.tz || 0]; }

// ---------- relief : point du terrain sous la souris ----------
const RELIEF_TY = 0.12;
// Lissage : la bande est calculée k fois plus fine dans une cible temporaire, puis moyennée
function reliefSmoothBand(U, n, k) {
  const W2 = relief.N * k, H2 = n * k;
  if (!relief.hi || relief.hi.w !== W2 || relief.hi.h < H2) {
    E.freeTarget(relief.hi);
    relief.hi = E.target(W2, Math.max(H2, Math.min(E.maxTex, 64 * k)));
  }
  renderFractal(relief.hi, relief.ref, U, 0, H2, 0, relief.done * k, W2, relief.Ny * k);
  gl.bindFramebuffer(gl.FRAMEBUFFER, relief.t.fbo);
  gl.viewport(0, 0, relief.t.w, relief.t.h);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, relief.done, relief.t.w, n);
  E.bindTex(0, relief.hi.tex);
  E.use(E.progs.down, { uHi: 0, uK: k, uY0: relief.done });
  E.draw();
  gl.disable(gl.SCISSOR_TEST);
}

function readReliefCPU() {          // copie de la carte de hauteur côté JS
  const T = relief.t;
  const buf = new Float32Array(T.w * T.h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
  gl.readPixels(0, 0, T.w, T.h, gl.RGBA, gl.FLOAT, buf);
  relief.cpu = { w: T.w, h: T.h, buf };
}
function reliefTexH(i, j) {         // même formule que texH() dans le shader
  const C = relief.cpu;
  i = Math.max(0, Math.min(C.w - 1, i)); j = Math.max(0, Math.min(C.h - 1, j));
  const mu = C.buf[4 * (j * C.w + i)], de = C.buf[4 * (j * C.w + i) + 1];
  let v;
  if (mu < 0) v = S.relief.interiorH;
  else {
    if (S.relief.mode === 0) v = Math.log(1 + mu) / Math.log(1 + relief.iter);
    else v = 1 - Math.min(1, Math.max(0, Math.log2(1 + de) / 9));
    const w = C.buf[4 * (j * C.w + i) + 3];
    v = S.relief.interiorH + (v - S.relief.interiorH) * w;
  }
  return Math.pow(Math.min(1, Math.max(0, v)), S.relief.expo) * S.relief.height;
}
function reliefH(x, z) {
  const C = relief.cpu, halfZ = relief.Ny / relief.N;
  const u = (x + 1) / 2 * C.w - 0.5, v = (-z / halfZ + 1) / 2 * C.h - 0.5;
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  return (reliefTexH(i, j) * (1 - fu) + reliefTexH(i + 1, j) * fu) * (1 - fv) + (reliefTexH(i, j + 1) * (1 - fu) + reliefTexH(i + 1, j + 1) * fu) * fv;
}
// planeY : si donné, on vise un plan horizontal à cette hauteur (utilisé pour glisser le plateau)
function reliefPick(sx, sy, camState = S.cam.relief, planeY) {
  const cam = camera(camState, RELIEF_TY);
  const ch = canvas.clientHeight, cw = canvas.clientWidth;
  const offX = S.ui.panel && cw > 700 ? 170 / ch : 0;
  const qx = (sx - cw / 2) / ch + offX, qy = -(sy - ch / 2) / ch;
  const d = norm([0, 1, 2].map((k) => cam.uCamFwd[k] + qx * cam.uCamRight[k] + qy * cam.uCamUp[k]));
  const o = cam.uCamPos;
  if (planeY === undefined && relief.cpu && relief.N) {
    const hz = relief.Ny / relief.N, Hm = S.relief.height + 0.001;
    let t0 = 0, t1 = 1e9;
    const lo = [-1, -0.001, -hz], hi = [1, Hm, hz];
    for (let k = 0; k < 3; k++) {
      if (Math.abs(d[k]) < 1e-12) { if (o[k] < lo[k] || o[k] > hi[k]) { t1 = -1; break; } continue; }
      let a = (lo[k] - o[k]) / d[k], b = (hi[k] - o[k]) / d[k];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    }
    if (t1 > t0) {
      let tp = t0;
      for (let t = t0, n = 0; t <= t1 && n < 6000; t += Math.max(1e-5, t * 0.002), n++) {
        if (o[1] + d[1] * t <= reliefH(o[0] + d[0] * t, o[2] + d[2] * t)) {
          for (let k = 0; k < 20; k++) {
            const tm = (t + tp) / 2;
            if (o[1] + d[1] * tm <= reliefH(o[0] + d[0] * tm, o[2] + d[2] * tm)) t = tm; else tp = tm;
          }
          return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
        }
        tp = t;
      }
    }
  }
  const py = planeY === undefined ? RELIEF_TY : planeY;
  if (Math.abs(d[1]) < 1e-6) return null;
  const t = (py - o[1]) / d[1];
  if (t <= 0) return null;
  return [o[0] + d[0] * t, py, o[2] + d[2] * t];
}

// ---------- caméras 3D ----------
function camera(c, targetY) {
  const tx = c.tx || 0, tz = c.tz || 0;
  if (c.ty !== undefined) targetY = c.ty;
  const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
  const P = [tx + c.dist * cp * Math.sin(c.yaw), targetY + c.dist * sp, tz + c.dist * cp * Math.cos(c.yaw)];
  const f = norm([tx - P[0], targetY - P[1], tz - P[2]]);
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  return { uCamPos: P, uCamFwd: f, uCamRight: r, uCamUp: u, uFov: 1.0 };
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

function lightUniforms() {
  const L = S.light, az = L.az * Math.PI / 180, el = L.el * Math.PI / 180;
  return { uSun: [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)], uShadowK: L.shadow, uAO: L.ao, uSpec: L.spec, uFog: L.fog };
}

function ensure3DTarget(w, h) {
  if (view3d.t && view3d.t.w === w && view3d.t.h === h) return view3d.t;
  E.freeTarget(view3d.t);
  view3d.t = E.target(w, h, false);
  return view3d.t;
}

function draw3D(q, dst = null, outW = W, outH = H) {
  const w = Math.max(1, Math.round(outW * q)), h = Math.max(1, Math.round(outH * q));
  const T = dst || ensure3DTarget(w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
  gl.viewport(0, 0, T.w, T.h);
  E.bindTex(3, E.palTex);
  const offX = S.ui.panel && canvas.clientWidth > 700 ? 170 / canvas.clientHeight : 0;
  const U = Object.assign(colorUniforms(), lightUniforms(), { uRes: [T.w, T.h], uOffX: offX });
  if (S.view === 'relief') {
    E.bindTex(1, relief.t.tex);
    Object.assign(U, camera(S.cam.relief, RELIEF_TY), {
      uData: 1, uN: [relief.N, relief.Ny], uHalf: [1, relief.Ny / relief.N], uHeight: S.relief.height,
      uInteriorH: S.relief.interiorH, uMaxIterF: relief.iter, uExpo: S.relief.expo, uHeightMode: S.relief.mode, uSmoothCol: relief.k > 1 ? 1 : 0,
    });
    E.use(E.progs.terrain, U);
  } else {
    const b = S.bulb;
    Object.assign(U, camera(S.cam.bulb, 0), {
      uPower: b.power, uIter: bulbIter(), uPixAngle: 1.0 / T.h, uJulia: b.julia ? 1 : 0, uJ: [b.jx, b.jy, b.jz],
      uScale: Math.min(S.cam.bulb.dist, 3.1), uBound: bulbBound(),
    });
    E.use(E.progs.bulb, U);
  }
  E.draw();
  if (!dst) blit(T);
}

function blit(T) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, W, H);
  E.bindTex(0, T.tex);
  E.use(E.progs.blit, { uTex: 0, uRes: [W, H] });
  E.draw();
}

function reliefKey() {
  const p = pos();
  return [S.fractal, S.formula, p.cx, p.cy, p.scale, S.c.x, S.c.y, maxIter(), S.relief.res, S.relief.smooth, W / H].join('|');
}

function frame3D() {
  let work = false;
  if (gpuBusy()) return false;
  if (S.view === 'relief') {
    const key = reliefKey();
    if (key !== relief.key) {
      relief.key = key;
      const N = Math.min(S.relief.res, E.maxTex);
      const Ny = Math.max(16, Math.round(N * H / W));
      if (!relief.t || relief.t.w !== N || relief.t.h !== Ny) { E.freeTarget(relief.t); relief.t = E.target(N, Ny); }
      relief.N = N; relief.Ny = Ny; relief.done = 0; relief.iter = maxIter();
      relief.k = Math.max(1, Math.min(S.relief.smooth || 1, 4, Math.floor(E.maxTex / N)));
      const p = pos(), mode = S.fractal === 'julia' ? 1 : 0;
      relief.off = [0, 0];
      if (S.formula <= 2 && p.scale / Ny <= 2e-6) {      // petit aperçu pour choisir un bon point de référence
        const pw = 256, ph = Math.max(8, Math.round(256 * Ny / N));
        if (!relief.probe || relief.probe.w !== pw || relief.probe.h !== ph) { E.freeTarget(relief.probe); relief.probe = E.target(pw, ph); }
        relief.ref.compute(mode, S.formula, p.cx, p.cy, S.c.x, S.c.y, relief.iter);
        renderFractal(relief.probe, relief.ref, fractalUniforms(mode, p.cx, p.cy, p.scale, ph, relief.iter), 0, ph);
        const len0 = relief.ref.len;
        relief.off = chooseRef(relief.probe, p.scale);
        relief.ref.compute(mode, S.formula, p.cx + relief.off[0], p.cy + relief.off[1], S.c.x, S.c.y, relief.iter);
        if (relief.ref.len < len0) relief.off = [0, 0];
      }
      relief.ref.compute(mode, S.formula, p.cx + relief.off[0], p.cy + relief.off[1], S.c.x, S.c.y, relief.iter);
      relief.t0 = now();
    }
    if (relief.done < relief.Ny) {
      const p = pos();
      const k = relief.k;
      const n = Math.min(relief.Ny - relief.done, rowsFor(relief.N * k * k, relief.iter));
      const U = fractalUniforms(S.fractal === 'julia' ? 1 : 0, p.cx + relief.off[0], p.cy + relief.off[1], p.scale, relief.Ny * k, relief.iter);
      U._rp = [relief.off[0] / U.uPixel, relief.off[1] / U.uPixel];
      if (k === 1) renderFractal(relief.t, relief.ref, U, relief.done, relief.done + n);
      else reliefSmoothBand(U, n, k);
      relief.done += n;
      markWork();
      setProgress(relief.done / relief.Ny);
      work = true;
      if (relief.done >= relief.Ny) { readReliefCPU(); dirty.scene = true; relief.ms = now() - relief.t0; updateInfo(); }
      else return work;
    }
  }
  const inter = interacting();
  if (dirty.scene || dirty.color || (view3d.lowQ && !inter)) {
    dirty.scene = dirty.color = false;
    view3d.lowQ = inter;
    const q = S.light.quality * (inter && S.view === 'relief' ? 0.4 : 1);
    draw3D(q);
    markWork();
    setProgress(1);
    work = true;
  }
  return work;
}

// ---------- boucle ----------
let prevT = 0, lastWork = false;
function loop(t) {
  requestAnimationFrame(loop);
  const dt = t - prevT; prevT = t;
  if (S.col.anim) {
    S.col.shift = ((S.col.shift + S.col.anim * Math.min(dt, 100) / 1000 * 0.25) % 1 + 1) % 1;
    dirty.color = true;
    refreshSoon();
  }
  resize();
  lastWork = S.view === '2d' ? frame2D() : frame3D();
}

// ======================================================================================
// HUD, MARQUEURS, NOTIFICATIONS
// ======================================================================================
function setProgress(f) {
  const el = $('#progress > div');
  el.style.width = (f * 100).toFixed(1) + '%';
  el.style.opacity = f >= 1 ? 0 : 1;
}
let toastT = 0;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800);
}
const fmtC = (x, y) => `${x.toPrecision(10)} ${y < 0 ? '−' : '+'} ${Math.abs(y).toPrecision(10)} i`;

function updateInfo() {
  const el = $('#info');
  el.classList.toggle('off', !S.ui.info);
  if (!S.ui.info) return;
  const p = pos();
  const lines = [];
  const name = S.fractal === 'julia' ? 'Julia' : 'Mandelbrot';
  if (S.view === 'bulb') {
    lines.push(`<b>Mandelbulb</b>  puissance ${S.bulb.power.toFixed(2)}  itérations ${bulbIter()}`);
    lines.push(`zoom    ×${(3.1 / S.cam.bulb.dist).toExponential(2)}`);
    if (S.cam.bulb.dist <= BULB_MIN_DIST * 1.01) lines.push('⚠ limite de précision atteinte');
  } else {
    lines.push(`<b>${name}</b>  ${FORMULAS[S.formula]}${S.view === 'relief' ? '  · relief 3D' : ''}`);
    lines.push(`centre  ${p.cx.toPrecision(16)}`);
    lines.push(`        ${p.cy >= 0 ? ' ' : ''}${p.cy.toPrecision(16)} i`);
    lines.push(`zoom    ×${(DEF_MANDEL[S.formula][2] / p.scale).toExponential(2)}   (largeur ${(p.scale * W / H).toExponential(3)})`);
    lines.push(`itér.   ${S.view === 'relief' ? relief.iter : main.iter}${S.iter.auto ? ' (auto)' : ''}`);
    if (S.fractal === 'julia' || S.view === '2d') lines.push(`c       ${fmtC(S.c.x, S.c.y)}`);
    const ms = S.view === 'relief' ? relief.ms : main.ms;
    if (ms) lines.push(`calcul  ${(ms / 1000).toFixed(2)} s`);
    if (p.scale <= minScale() * 1.01) lines.push(`⚠ limite de précision atteinte`);
  }
  el.innerHTML = lines.join('\n');
}

function toScreen(x, y) {
  const p = pos();
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  return [(x - p.cx) / p.scale * ch + cw / 2, -(y - p.cy) / p.scale * ch + ch / 2];
}
function toComplex(sx, sy) {
  const p = pos();
  const cw = canvas.clientWidth, ch = canvas.clientHeight;
  return { x: p.cx + (sx - cw / 2) * p.scale / ch, y: p.cy - (sy - ch / 2) * p.scale / ch };
}

function updateMarks() {
  const cm = $('#cmark'), im = $('#insetMark'), box = $('#inset');
  const show2d = S.view === '2d';
  box.classList.toggle('off', !(show2d && S.ui.inset));
  box.querySelector('.label').textContent = S.fractal === 'mandelbrot'
    ? 'Julia associé · clic pour l\'ouvrir' : 'Mandelbrot · clique ou glisse pour choisir c';
  if (show2d && S.fractal === 'mandelbrot') {
    const [x, y] = toScreen(S.c.x, S.c.y);
    cm.style.display = 'block'; cm.style.left = x + 'px'; cm.style.top = y + 'px';
  } else cm.style.display = 'none';
  if (show2d && S.fractal === 'julia' && S.ui.inset) {
    const sp = insetSpec();
    const sz = 240;
    im.style.display = 'block';
    im.style.left = ((S.c.x - sp.cx) / sp.scale * sz + sz / 2) + 'px';
    im.style.top = (-(S.c.y - sp.cy) / sp.scale * sz + sz / 2) + 'px';
  } else im.style.display = 'none';
}

// ======================================================================================
// ACTIONS
// ======================================================================================
function setFractal(f) {
  if (S.fractal === f) return;
  S.fractal = f;
  if (hist[f].i < 0) pushHistory();
  dirty.frac = dirty.inset = dirty.scene = true;
  refreshUI();
}
function setFormula(i) {
  S.formula = ((i % FORMULAS.length) + FORMULAS.length) % FORMULAS.length;
  S.pos.mandelbrot = visibleDefault('mandelbrot');
  S.pos.julia = visibleDefault('julia');
  hist.mandelbrot = { list: [], i: -1 }; hist.julia = { list: [], i: -1 };
  pushHistory();
  dirty.frac = dirty.inset = true;
  toast('Formule : ' + FORMULAS[S.formula]);
  refreshUI();
}
function setView(v) {
  S.view = v;
  dirty.frac = dirty.scene = dirty.inset = true;
  canvas.style.cursor = v === '2d' ? 'crosshair' : 'grab';
  refreshUI(); updateMarks(); updateInfo();
}
function setC(x, y, fromInset = false) {
  S.c.x = x; S.c.y = y;
  if (S.fractal === 'julia') dirty.frac = true;
  dirty.inset = true; dirty.scene = true;
  if (S.view === 'bulb') dirty.scene = true;
  refreshSoon(); updateMarks(); updateInfo(); saveSoon();
}
// vue par défaut, décalée pour que la fractale soit centrée dans la partie visible (à gauche du panneau)
function visibleDefault(f) {
  const v = defaultView(f, S.formula);
  if (S.ui.panel && canvas.clientWidth > 700) v.cx += 170 * v.scale / canvas.clientHeight;
  return v;
}
function resetView() {
  S.pos[S.fractal] = visibleDefault(S.fractal);
  pushHistory();
  if (S.view === 'relief') S.cam.relief = clone(DEFAULT_STATE.cam.relief);
  if (S.view === 'bulb') S.cam.bulb = clone(DEFAULT_STATE.cam.bulb);
  dirty.frac = dirty.scene = true;
}
function zoomAt(sx, sy, f) {
  const p = pos();
  const ns = Math.min(60, Math.max(minScale(), p.scale * f));
  if (ns === p.scale) { if (f < 1) toast('Limite de précision atteinte'); return; }
  const z = toComplex(sx, sy);
  const ch = canvas.clientHeight, cw = canvas.clientWidth;
  p.scale = ns;
  p.cx = z.x - (sx - cw / 2) * ns / ch;
  p.cy = z.y + (sy - ch / 2) * ns / ch;
  dirty.frac = true;
}
function setPalette(name) {
  if (!UM.PALETTES[name]) return;
  S.col.palette = name;
  S.col.stops = clone(UM.PALETTES[name]);
  paletteChanged();
}
function paletteChanged() {
  E.setPalette(UM.buildPalette(S.col.stops));
  dirty.color = true;
  if (gradEditor) gradEditor.draw();
  refreshSoon(); saveSoon();
}
function stepPalette(d) {
  const i = PAL_NAMES.indexOf(S.col.palette);
  setPalette(PAL_NAMES[((i + d) % PAL_NAMES.length + PAL_NAMES.length) % PAL_NAMES.length]);
  toast('Palette : ' + S.col.palette);
}
function scaleIter(f) {
  if (S.iter.auto) S.iter.mul = Math.min(64, Math.max(1 / 16, S.iter.mul * f));
  else S.iter.manual = Math.min(100000, Math.max(20, Math.round(S.iter.manual * f)));
  dirty.frac = dirty.inset = true;
  toast('Itérations : ' + maxIter());
  refreshSoon();
}
const colorChanged = () => { dirty.color = true; saveSoon(); };
const sceneChanged = () => { dirty.scene = true; saveSoon(); };

// ======================================================================================
// SOURIS / TACTILE
// ======================================================================================
const pointers = new Map();
let drag = null;

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) { drag = { type: 'pinch', d0: pinchDist(), p: clone(pos()), cam: clone(S.cam) }; return; }
  const base = { sx: e.clientX, sy: e.clientY, moved: false };
  if (S.view === '2d') {
    if (e.shiftKey && e.button === 0) drag = Object.assign(base, { type: 'rect' });
    else drag = Object.assign(base, { type: 'pan', p: clone(pos()) });
  } else {
    // relief : glisser = déplacer le plateau, Maj ou clic droit = tourner ; Mandelbulb : l'inverse
    // relief : glisser = déplacer le plateau, Maj ou clic droit = tourner ; Mandelbulb : l'inverse
    const mod = e.button === 2 || e.shiftKey;
    const pan = S.view === 'relief' ? !mod : mod;
    drag = Object.assign(base, { type: pan ? 'pan3d' : 'orbit', cam: clone(S.cam[S.view]) });
    canvas.style.cursor = 'grabbing';
  }
});

function pinchDist() {
  const a = [...pointers.values()];
  return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
}

canvas.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!drag) {
    if (S.view === '2d' && S.fractal === 'mandelbrot' && S.ui.hover && S.ui.inset) {
      inset.hoverC = toComplex(e.clientX, e.clientY);
      dirty.inset = true;
    }
    return;
  }
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
  if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
  lastInteract = now();
  if (drag.type === 'pinch') {
    if (pointers.size < 2) return;
    const f = drag.d0 / pinchDist();
    if (S.view === '2d') {
      const p = pos();
      p.scale = Math.min(60, Math.max(minScale(), drag.p.scale * f));
      dirty.frac = true;
    } else {
      S.cam[S.view].dist = clampDist(drag.cam[S.view].dist * f);
      dirty.scene = true;
    }
    return;
  }
  if (drag.type === 'pan') {
    const p = pos(), k = p.scale / canvas.clientHeight;
    p.cx = drag.p.cx - dx * k; p.cy = drag.p.cy + dy * k;
    dirty.frac = true;
  } else if (drag.type === 'rect') {
    const r = $('#rect');
    r.style.display = 'block';
    r.style.left = Math.min(drag.sx, e.clientX) + 'px'; r.style.top = Math.min(drag.sy, e.clientY) + 'px';
    r.style.width = Math.abs(dx) + 'px'; r.style.height = Math.abs(dy) + 'px';
  } else if (drag.type === 'orbit') {
    const c = S.cam[S.view];
    c.yaw = drag.cam.yaw - dx * 0.006;
    const lo = S.view === 'relief' ? 0.08 : -1.5;
    c.pitch = Math.min(1.5, Math.max(lo, drag.cam.pitch + dy * 0.005));
    dirty.scene = true;
  } else if (drag.type === 'pan3d' && S.view === 'bulb') {
    const c = S.cam.bulb, cam = camera(drag.cam, 0), k = c.dist / canvas.clientHeight;
    const T = bulbTarget(drag.cam);
    c.tx = T[0] - (cam.uCamRight[0] * dx - cam.uCamUp[0] * dy) * k;
    c.ty = T[1] - (cam.uCamRight[1] * dx - cam.uCamUp[1] * dy) * k;
    c.tz = T[2] - (cam.uCamRight[2] * dx - cam.uCamUp[2] * dy) * k;
    dirty.scene = true;
  } else if (drag.type === 'pan3d') {
    // la main « attrape » le plateau : le point saisi reste sous le curseur (quel que soit le zoom)
    const c = S.cam.relief;
    const g0 = reliefPick(drag.sx, drag.sy, drag.cam), g = reliefPick(e.clientX, e.clientY, drag.cam, g0 ? g0[1] : undefined);
    if (g0 && g) {
      c.tx = Math.max(-1.5, Math.min(1.5, (drag.cam.tx || 0) + g0[0] - g[0]));
      c.tz = Math.max(-1.5, Math.min(1.5, (drag.cam.tz || 0) + g0[2] - g[2]));
    }
    dirty.scene = true;
  }
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (!drag) return;
  const d = drag;
  if (d.type === 'pinch') { if (pointers.size === 0) { drag = null; if (S.view === '2d') pushHistory(); } return; }
  drag = null;
  if (S.view !== '2d') { canvas.style.cursor = 'grab'; lastInteract = 0; saveSoon(); return; }
  if (d.type === 'rect') {
    $('#rect').style.display = 'none';
    const w = Math.abs(e.clientX - d.sx), h = Math.abs(e.clientY - d.sy);
    if (w > 6 && h > 6) {
      const a = toComplex(Math.min(d.sx, e.clientX), Math.min(d.sy, e.clientY));
      const b = toComplex(Math.max(d.sx, e.clientX), Math.max(d.sy, e.clientY));
      const p = pos();
      const aspect = canvas.clientWidth / canvas.clientHeight;
      p.cx = (a.x + b.x) / 2; p.cy = (a.y + b.y) / 2;
      p.scale = Math.max(minScale(), Math.max(a.y - b.y, (b.x - a.x) / aspect));
      dirty.frac = true;
      pushHistory();
    }
  } else if (d.type === 'pan') {
    if (d.moved) pushHistory();
    else if (S.fractal === 'mandelbrot' && e.button === 0) {          // clic : Julia associé
      const z = toComplex(e.clientX, e.clientY);
      inset.hoverC = null;
      setC(z.x, z.y);
      if (!S.ui.inset) { S.ui.inset = true; refreshUI(); }
      toast('c = ' + fmtC(z.x, z.y));
    }
  }
  lastInteract = 0;
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
  if (inset.hoverC) { inset.hoverC = null; dirty.inset = true; }
});

canvas.addEventListener('dblclick', (e) => {
  if (S.view === 'bulb') {          // double-clic : tourner autour de ce point de la surface
    const hit = bulbPick(e.clientX, e.clientY);
    if (!hit) return;
    const c = S.cam.bulb, P = camera(c, 0).uCamPos;
    const v = [P[0] - hit.p[0], P[1] - hit.p[1], P[2] - hit.p[2]];
    const dd = Math.hypot(v[0], v[1], v[2]);
    c.tx = hit.p[0]; c.ty = hit.p[1]; c.tz = hit.p[2];
    c.dist = Math.max(BULB_MIN_DIST, dd);
    c.pitch = Math.asin(v[1] / dd); c.yaw = Math.atan2(v[0], v[2]);
    dirty.scene = true; saveSoon();
    return;
  }
  if (S.view !== '2d') return;
  zoomAt(e.clientX, e.clientY, 0.25);
  pushHistory();
});

const clampDist = (d) => S.view === 'relief' ? Math.min(8, Math.max(0.01, d)) : Math.min(10, Math.max(BULB_MIN_DIST, d));
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  let dy = e.deltaY || (e.shiftKey ? e.deltaX : 0);     // sur Mac, Maj + molette devient un défilement horizontal
  if (e.deltaMode === 1) dy *= 30;
  lastInteract = now();
  if (S.view === '2d') {
    zoomAt(e.clientX, e.clientY, Math.exp(dy * 0.0015));
    pushHistorySoon();
  } else if (S.view === 'bulb') {
    // zoom vers le point de la surface sous la souris : on peut plonger dans les détails
    const c = S.cam.bulb;
    let f = Math.exp(dy * 0.0012);
    const nd = clampDist(c.dist * f);
    f = nd / c.dist;
    if (f < 1 && nd <= BULB_MIN_DIST * 1.01 && c.dist <= BULB_MIN_DIST * 1.01) toast('Limite de précision atteinte');
    const hit = f < 1 ? bulbPick(e.clientX, e.clientY) : null;
    const T = bulbTarget(c);
    if (hit) { c.tx = hit.p[0] + (T[0] - hit.p[0]) * f; c.ty = hit.p[1] + (T[1] - hit.p[1]) * f; c.tz = hit.p[2] + (T[2] - hit.p[2]) * f; }
    else if (f > 1 && nd > 1.5) { const k = Math.min(1, (nd - 1.5) / 2); c.tx *= 1 - k * 0.3; c.ty *= 1 - k * 0.3; c.tz *= 1 - k * 0.3; }
    c.dist = nd;
    dirty.scene = true;
    updateInfo(); saveSoon();
  } else {
    // relief : la caméra avance vers le point du terrain sous la souris
    const c = S.cam.relief;
    const nd = clampDist(c.dist * Math.exp(dy * 0.001));
    const f = nd / c.dist;
    const hit = reliefPick(e.clientX, e.clientY);
    if (hit) {
      const ty = c.ty === undefined ? RELIEF_TY : c.ty;
      c.tx = Math.max(-1.5, Math.min(1.5, hit[0] + ((c.tx || 0) - hit[0]) * f));
      c.tz = Math.max(-1.5, Math.min(1.5, hit[2] + ((c.tz || 0) - hit[2]) * f));
      c.ty = Math.max(-0.5, Math.min(2, hit[1] + (ty - hit[1]) * f));
    }
    c.dist = nd;
    dirty.scene = true;
    saveSoon();
  }
}, { passive: false });



// Aperçu : clic = ouvrir le Julia (depuis Mandelbrot) ou choisir c (depuis Julia)
(() => {
  const box = $('#inset');
  let picking = false;
  const pick = (e) => {
    const r = box.getBoundingClientRect();
    const sp = insetSpec();
    const x = sp.cx + ((e.clientX - r.left) / r.width - 0.5) * sp.scale;
    const y = sp.cy - ((e.clientY - r.top) / r.height - 0.5) * sp.scale;
    setC(x, y, true);
  };
  box.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (S.fractal === 'mandelbrot') {
      if (inset.hoverC) { setC(inset.hoverC.x, inset.hoverC.y); inset.hoverC = null; }
      setFractal('julia');
      toast('Julia de c = ' + fmtC(S.c.x, S.c.y));
      return;
    }
    picking = true; box.setPointerCapture(e.pointerId); pick(e);
    lastInteract = now();
  });
  box.addEventListener('pointermove', (e) => { if (picking) { pick(e); lastInteract = now(); } });
  box.addEventListener('pointerup', () => { picking = false; lastInteract = 0; });
  box.addEventListener('wheel', (e) => e.stopPropagation());
})();

// ======================================================================================
// CLAVIER (proche de ton help.json)
// ======================================================================================
window.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if ((tag === 'input' && e.target.type !== 'range' && e.target.type !== 'checkbox') || tag === 'select' || tag === 'textarea') return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  const help = $('#help');
  let handled = true;
  switch (k) {
    case 'h': case 'H': help.hidden = !help.hidden; break;
    case 'i': S.ui.info = !S.ui.info; updateInfo(); break;
    case 'Tab': S.ui.panel = !S.ui.panel; dirty.scene = true; refreshUI(); break;
    case '1': setView('2d'); break;
    case '2': setView('relief'); break;
    case '3': setView('bulb'); break;
    case 'j': setFractal(S.fractal === 'julia' ? 'mandelbrot' : 'julia'); break;
    case 'x': setFormula(S.formula + 1); break;
    case 'w': setFormula(S.formula - 1); break;
    case 'c': stepPalette(1); break;
    case 'v': stepPalette(-1); break;
    case 'a': S.col.density *= 1.1; colorChanged(); refreshSoon(); break;
    case 'z': S.col.density /= 1.1; colorChanged(); refreshSoon(); break;
    case 'e': S.col.shift = (S.col.shift + 0.01) % 1; colorChanged(); refreshSoon(); break;
    case 't': S.col.shift = (S.col.shift + 0.99) % 1; colorChanged(); refreshSoon(); break;
    case 'p': S.col.anim = S.col.anim ? 0 : 0.5; refreshSoon(); toast(S.col.anim ? 'Animation des couleurs' : 'Animation arrêtée'); break;
    case ' ':
      scaleIter(2);
      break;
    case 'b': scaleIter(0.5); break;
    case 'ArrowLeft': goHistory(-1); break;
    case 'ArrowRight': goHistory(1); break;
    case 's': exportPNG(1); break;
    case 'q': exportPNG(Number(exportScale) || 2); break;
    case 'Backspace': resetView(); break;
    case 'u': setC(S.c.x, S.c.y + S.deltaC); break;
    case 'd': setC(S.c.x, S.c.y - S.deltaC); break;
    case 'r': setC(S.c.x + S.deltaC, S.c.y); break;
    case 'l': setC(S.c.x - S.deltaC, S.c.y); break;
    case 'n': S.deltaC *= 1.1; toast('pas de c : ' + S.deltaC.toPrecision(3)); refreshSoon(); break;
    case 'k': S.deltaC /= 1.1; toast('pas de c : ' + S.deltaC.toPrecision(3)); refreshSoon(); break;
    case 'Escape': help.hidden = true; break;
    default: handled = false;
  }
  if (handled) { e.preventDefault(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }
});
$('#help').addEventListener('click', () => { $('#help').hidden = true; });

// ======================================================================================
// PANNEAU
// ======================================================================================
const panel = $('#panel');
const controls = [];
let gradEditor = null;
let exportScale = '2';

function el(tag, attrs = {}, parent) {
  const n = document.createElement(tag);
  for (const k in attrs) {
    if (k === 'text') n.textContent = attrs[k];
    else if (k === 'html') n.innerHTML = attrs[k];
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
    else n.setAttribute(k, attrs[k]);
  }
  if (parent) parent.appendChild(n);
  return n;
}

function section(title, views, closed = false) {
  const s = el('div', { class: 'sec' + (closed ? ' closed' : '') }, panel);
  s.dataset.views = views || '';
  el('h2', { text: title, onclick: () => s.classList.toggle('closed') }, s);
  return el('div', { class: 'body' }, s);
}

function slider(parent, o) {
  const row = el('div', { class: 'row' }, parent);
  el('label', { text: o.label }, row);
  const val = el('input', { class: 'val', type: 'text', spellcheck: 'false' }, row);
  const rng = el('input', { type: 'range', min: 0, max: 1000, step: 1 }, row);
  const toR = (v) => o.log ? Math.log(v / o.min) / Math.log(o.max / o.min) * 1000 : (v - o.min) / (o.max - o.min) * 1000;
  const fromR = (r) => {
    let v = o.log ? o.min * Math.pow(o.max / o.min, r / 1000) : o.min + (o.max - o.min) * r / 1000;
    if (o.step) v = Math.round(v / o.step) * o.step;
    return v;
  };
  const fmt = o.fmt || ((v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Number(v.toPrecision(4)).toString()));
  const refresh = () => {
    const v = o.get();
    if (document.activeElement !== val) val.value = fmt(v);
    if (document.activeElement !== rng) rng.value = toR(v);
  };
  rng.addEventListener('input', () => { o.set(fromR(Number(rng.value))); val.value = fmt(o.get()); });
  rng.addEventListener('change', () => o.end && o.end());
  val.addEventListener('change', () => {
    const v = parseFloat(val.value.replace(',', '.').replace('−', '-'));
    if (!isNaN(v)) { o.set(o.free ? v : Math.min(o.max, Math.max(o.min, v))); if (o.end) o.end(); }
    refresh(); val.blur();
  });
  val.addEventListener('keydown', (e) => { if (e.key === 'Enter') val.dispatchEvent(new Event('change')); e.stopPropagation(); });
  const c = { refresh, row };
  controls.push(c);
  return c;
}

function select(parent, o) {
  const row = el('div', { class: 'row' }, parent);
  el('label', { text: o.label }, row);
  const s = el('select', {}, row);
  for (const [v, l] of o.options) el('option', { value: v, text: l }, s);
  s.addEventListener('change', () => { o.set(s.value); s.blur(); });
  const c = { refresh: () => { s.value = String(o.get()); }, row, s };
  controls.push(c);
  return c;
}

function checkbox(parent, o) {
  const row = el('div', { class: 'row' }, parent);
  const l = el('label', { text: o.label }, row);
  const cb = el('input', { type: 'checkbox' }, row);
  cb.addEventListener('change', () => o.set(cb.checked));
  l.addEventListener('click', () => { cb.checked = !cb.checked; o.set(cb.checked); });
  const c = { refresh: () => { cb.checked = !!o.get(); }, row };
  controls.push(c);
  return c;
}

function colorInput(parent, o) {
  const row = el('div', { class: 'row' }, parent);
  el('label', { text: o.label }, row);
  const ci = el('input', { type: 'color' }, row);
  ci.addEventListener('input', () => o.set(ci.value));
  const c = { refresh: () => { ci.value = o.get(); }, row };
  controls.push(c);
  return c;
}

function buttons(parent, list) {
  const b = el('div', { class: 'btns' }, parent);
  for (const [label, fn, cls] of list) el('button', { text: label, onclick: (e) => { fn(e); e.target.blur(); }, class: cls || '' }, b);
  return b;
}

function segmented(parent, o) {
  const b = el('div', { class: 'seg' }, parent);
  const btns = o.options.map(([v, l]) => el('button', { text: l, onclick: (e) => { o.set(v); e.target.blur(); } }, b));
  const c = { refresh: () => o.options.forEach(([v], i) => btns[i].classList.toggle('on', o.get() === v)) };
  controls.push(c);
  return c;
}

function refreshUI() {
  controls.forEach((c) => c.refresh());
  panel.classList.toggle('hidden', !S.ui.panel);
  panel.querySelectorAll('.sec').forEach((s) => {
    const v = s.dataset.views;
    s.style.display = !v || v.split(' ').includes(S.view) ? '' : 'none';
  });
  updateMarks(); updateInfo();
}
let refreshPending = false;
function refreshSoon() {
  if (refreshPending) return;
  refreshPending = true;
  requestAnimationFrame(() => { refreshPending = false; controls.forEach((c) => c.refresh()); });
}

// ----- éditeur de dégradé -----
function makeGradEditor(parent) {
  const box = el('div', { class: 'grad' }, parent);
  const cv = el('canvas', { width: 300, height: 24, title: 'Double-clic : ajouter une couleur' }, box);
  const stopsEl = el('div', { class: 'stops' }, box);
  const row = el('div', { class: 'row' }, box);
  el('label', { text: 'Couleur de l\'arrêt sélectionné' }, row);
  const ci = el('input', { type: 'color' }, row);
  let sel = 0;
  const ed = {};
  ed.draw = () => {
    const ctx = cv.getContext('2d');
    const data = UM.buildPalette(S.col.stops, 300);
    const img = ctx.createImageData(300, 24);
    for (let x = 0; x < 300; x++) for (let y = 0; y < 24; y++) img.data.set(data.subarray(4 * x, 4 * x + 4), 4 * (y * 300 + x));
    ctx.putImageData(img, 0, 0);
    stopsEl.innerHTML = '';
    sel = Math.min(sel, S.col.stops.length - 1);
    S.col.stops.forEach(([p, c], i) => {
      const h = el('div', { class: 'stop' + (i === sel ? ' sel' : ''), title: 'Glisser pour déplacer · clic droit : supprimer' }, stopsEl);
      h.style.left = (p * 100) + '%'; h.style.background = c;
      h.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (e.button === 2) { removeStop(i); return; }
        sel = i; ci.value = c;
        h.setPointerCapture(e.pointerId);
        const r = stopsEl.getBoundingClientRect();
        const move = (ev) => {
          S.col.stops[i][0] = Math.round(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * 1000) / 1000;
          h.style.left = (S.col.stops[i][0] * 100) + '%';
          E.setPalette(UM.buildPalette(S.col.stops)); dirty.color = true;
        };
        const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); paletteChanged(); };
        h.addEventListener('pointermove', move); h.addEventListener('pointerup', up);
        ed.drawSel();
      });
      h.addEventListener('contextmenu', (e) => e.preventDefault());
    });
    ci.value = S.col.stops[sel][1];
  };
  ed.drawSel = () => stopsEl.querySelectorAll('.stop').forEach((s, i) => s.classList.toggle('sel', i === sel));
  const removeStop = (i) => {
    if (S.col.stops.length <= 2) { toast('Il faut au moins 2 couleurs'); return; }
    S.col.stops.splice(i, 1); sel = 0; paletteChanged();
  };
  ci.addEventListener('input', () => {
    S.col.stops[sel][1] = ci.value;
    E.setPalette(UM.buildPalette(S.col.stops)); dirty.color = true;
    const h = stopsEl.children[sel]; if (h) h.style.background = ci.value;
    clearTimeout(ed.t); ed.t = setTimeout(ed.draw, 60); saveSoon();
  });
  cv.addEventListener('dblclick', (e) => {
    const r = cv.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const d = UM.buildPalette(S.col.stops, 1001);
    const k = Math.round(p * 1000) * 4;
    const hex = '#' + [d[k], d[k + 1], d[k + 2]].map((v) => v.toString(16).padStart(2, '0')).join('');
    S.col.stops.push([Math.round(p * 1000) / 1000, hex]);
    S.col.stops.sort((a, b) => a[0] - b[0]);
    sel = S.col.stops.findIndex((s) => s[0] === Math.round(p * 1000) / 1000);
    paletteChanged();
  });
  buttons(box, [
    ['Inverser', () => { S.col.stops = S.col.stops.map(([p, c]) => [Math.round((1 - p) * 1000) / 1000, c]).reverse(); paletteChanged(); }],
    ['Miroir', () => {   // ton periodize_cm : la palette puis son reflet
      const a = S.col.stops.map(([p, c]) => [p / 2, c]);
      const b = S.col.stops.slice().reverse().map(([p, c]) => [1 - p / 2, c]);
      S.col.stops = a.concat(b.slice(1)); paletteChanged();
    }],
    ['Aléatoire', () => {
      const n = 4 + Math.floor(Math.random() * 4);
      const h0 = Math.random() * 360;
      const st = [[0, '#000000']];
      for (let i = 1; i < n; i++) st.push([i / n, hsl(h0 + i * (40 + Math.random() * 70), 0.55 + Math.random() * 0.4, 0.15 + Math.random() * 0.75)]);
      st.push([1, '#000000']);
      S.col.stops = st; paletteChanged();
    }],
    ['Supprimer', () => removeStop(sel)],
  ]);
  el('div', { class: 'note', text: 'Double-clic sur le dégradé : ajouter une couleur · glisser un point : le déplacer · clic droit : le supprimer.' }, box);
  return ed;
}
function hsl(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return '#' + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
}

// ----- construction du panneau -----
el('h1', { html: 'ultra<span>_</span>mandelbrot' }, panel);

let sec = section('Vue');
segmented(sec, { options: [['2d', '2D'], ['relief', 'Relief 3D'], ['bulb', 'Mandelbulb']], get: () => S.view, set: setView });
segmented(sec, { options: [['mandelbrot', 'Mandelbrot'], ['julia', 'Julia']], get: () => S.fractal, set: setFractal });
select(sec, { label: 'Formule', options: FORMULAS.map((f, i) => [i, f]), get: () => S.formula, set: (v) => setFormula(Number(v)) });
select(sec, { label: 'Résolution', options: [[0.5, 'Rapide (½)'], [1, 'Standard'], [2, 'Retina (net, 4× plus lent)']],
  get: () => S.ui.res, set: (v) => { S.ui.res = Number(v); W = H = 0; saveSoon(); } });
buttons(sec, [['◀ Précédente', () => goHistory(-1)], ['Suivante ▶', () => goHistory(1)], ['Réinitialiser', resetView]]);
buttons(sec, [['Copier le lien de cette vue', () => { saveNow(); navigator.clipboard && navigator.clipboard.writeText(location.href).then(() => toast('Lien copié'), () => toast('Copie impossible')); }],
              ['Aide (h)', () => { $('#help').hidden = false; }]]);

sec = section('Julia : valeur de c', '2d relief');
slider(sec, { label: 'c · partie réelle', min: -2, max: 2, free: true, get: () => S.c.x, set: (v) => setC(v, S.c.y), fmt: (v) => v.toPrecision(8) });
slider(sec, { label: 'c · partie imaginaire', min: -2, max: 2, free: true, get: () => S.c.y, set: (v) => setC(S.c.x, v), fmt: (v) => v.toPrecision(8) });
slider(sec, { label: 'Réglage fin de c (pas u/d/r/l)', min: 1e-6, max: 0.2, log: true, get: () => S.deltaC, set: (v) => { S.deltaC = v; } });
buttons(sec, [['▲', () => setC(S.c.x, S.c.y + S.deltaC)], ['▼', () => setC(S.c.x, S.c.y - S.deltaC)],
              ['◀', () => setC(S.c.x - S.deltaC, S.c.y)], ['▶', () => setC(S.c.x + S.deltaC, S.c.y)]]);
checkbox(sec, { label: 'Afficher l\'aperçu (en bas à gauche)', get: () => S.ui.inset, set: (v) => { S.ui.inset = v; dirty.inset = dirty.color = true; updateMarks(); } });
checkbox(sec, { label: 'L\'aperçu Julia suit la souris', get: () => S.ui.hover, set: (v) => { S.ui.hover = v; if (!v) { inset.hoverC = null; dirty.inset = true; } } });
el('div', { class: 'note', text: 'En Mandelbrot : clique un point pour voir son Julia dans l\'aperçu, clique l\'aperçu pour l\'ouvrir. En Julia : clique ou glisse dans l\'aperçu pour changer c.' }, sec);

sec = section('Itérations', '2d relief');
checkbox(sec, { label: 'Automatiques (selon le zoom)', get: () => S.iter.auto, set: (v) => { S.iter.auto = v; dirty.frac = true; refreshSoon(); } });
slider(sec, { label: 'Multiplicateur (auto)', min: 1 / 16, max: 64, log: true, get: () => S.iter.mul, set: (v) => { S.iter.mul = v; dirty.frac = true; } });
slider(sec, { label: 'Nombre fixe (manuel)', min: 20, max: 100000, log: true, step: 1, get: () => S.iter.manual, set: (v) => { S.iter.manual = v; dirty.frac = true; } });

sec = section('Couleurs');
const palSel = select(sec, { label: 'Palette', options: PAL_NAMES.map((n) => [n, n]), get: () => S.col.palette, set: setPalette });
gradEditor = makeGradEditor(sec);
slider(sec, { label: 'Oscillations (densité)', min: 0.02, max: 40, log: true, get: () => S.col.density, set: (v) => { S.col.density = v; colorChanged(); } });
slider(sec, { label: 'Décalage', min: 0, max: 1, get: () => S.col.shift, set: (v) => { S.col.shift = v; colorChanged(); } });
slider(sec, { label: 'Animation du décalage', min: -2, max: 2, get: () => S.col.anim, set: (v) => { S.col.anim = Math.abs(v) < 0.02 ? 0 : v; } });
select(sec, { label: 'Échelle', options: [[0, 'Linéaire'], [1, 'Logarithmique'], [2, 'Racine']], get: () => S.col.mapping, set: (v) => { S.col.mapping = Number(v); colorChanged(); } });
slider(sec, { label: 'Luminosité', min: -0.5, max: 0.5, get: () => S.col.bright, set: (v) => { S.col.bright = v; colorChanged(); } });
slider(sec, { label: 'Contraste', min: 0.3, max: 2.5, get: () => S.col.contrast, set: (v) => { S.col.contrast = v; colorChanged(); } });
slider(sec, { label: 'Saturation', min: 0, max: 2.5, get: () => S.col.sat, set: (v) => { S.col.sat = v; colorChanged(); } });
slider(sec, { label: 'Gamma', min: 0.3, max: 3, log: true, get: () => S.col.gamma, set: (v) => { S.col.gamma = v; colorChanged(); } });
colorInput(sec, { label: 'Couleur de l\'intérieur', get: () => S.col.interior, set: (v) => { S.col.interior = v; colorChanged(); } });
checkbox(sec, { label: 'Intérieur coloré (orbites)', get: () => S.col.interiorMode === 1, set: (v) => { S.col.interiorMode = v ? 1 : 0; colorChanged(); } });
const c2d = [
  slider(sec, { label: 'Relief 2D (ombrage)', min: 0, max: 1, get: () => S.col.light2d, set: (v) => { S.col.light2d = v; colorChanged(); } }),
  slider(sec, { label: 'Direction de la lumière 2D', min: 0, max: 360, step: 1, get: () => S.col.lightAngle, set: (v) => { S.col.lightAngle = v; colorChanged(); } }),
  slider(sec, { label: 'Contours (distance au bord)', min: 0, max: 1, get: () => S.col.edge, set: (v) => { S.col.edge = v; colorChanged(); } }),
];
// préréglages
const presetRow = el('div', { class: 'row' }, sec);
el('label', { text: 'Mes préréglages' }, presetRow);
const presetSel = el('select', {}, presetRow);
const loadPresets = () => { try { return JSON.parse(localStorage.getItem('um_presets') || '{}'); } catch (e) { return {}; } };
function fillPresets() {
  const p = loadPresets();
  presetSel.innerHTML = '';
  el('option', { value: '', text: Object.keys(p).length ? '— choisir —' : '(aucun)' }, presetSel);
  for (const k in p) el('option', { value: k, text: k }, presetSel);
}
presetSel.addEventListener('change', () => {
  const p = loadPresets()[presetSel.value];
  if (p) { S.col = merge(clone(DEFAULT_STATE.col), p); paletteChanged(); refreshUI(); toast('Préréglage « ' + presetSel.value + ' »'); }
  presetSel.blur();
});
buttons(sec, [
  ['Enregistrer ces couleurs', () => {
    const name = prompt('Nom du préréglage :', S.col.palette.replace(/^Perso \d · /, '') + ' perso');
    if (!name) return;
    const p = loadPresets(); p[name] = clone(S.col); localStorage.setItem('um_presets', JSON.stringify(p)); fillPresets(); presetSel.value = name;
  }],
  ['Supprimer', () => {
    const p = loadPresets(); if (!presetSel.value) return;
    delete p[presetSel.value]; localStorage.setItem('um_presets', JSON.stringify(p)); fillPresets();
  }],
]);
fillPresets();

sec = section('Relief 3D', 'relief');
select(sec, { label: 'Résolution du relief', options: [[512, '512'], [1024, '1024'], [2048, '2048'], [4096, '4096']], get: () => S.relief.res, set: (v) => { S.relief.res = Number(v); saveSoon(); } });
select(sec, { label: 'Lissage', options: [[1, 'Aucun'], [2, '2×2 (4 points par case)'], [3, '3×3 (9 points)'], [4, '4×4 (16 points)']], get: () => S.relief.smooth, set: (v) => { S.relief.smooth = Number(v); saveSoon(); } });
select(sec, { label: 'Hauteur selon', options: [[0, 'Itérations'], [1, 'Distance au bord']], get: () => S.relief.mode, set: (v) => { S.relief.mode = Number(v); sceneChanged(); } });
slider(sec, { label: 'Hauteur', min: 0.02, max: 1.5, get: () => S.relief.height, set: (v) => { S.relief.height = v; sceneChanged(); } });
slider(sec, { label: 'Exagération', min: 0.2, max: 6, log: true, get: () => S.relief.expo, set: (v) => { S.relief.expo = v; sceneChanged(); } });
slider(sec, { label: 'Hauteur de l\'intérieur', min: 0, max: 1, get: () => S.relief.interiorH, set: (v) => { S.relief.interiorH = v; sceneChanged(); } });
el('div', { class: 'note', text: 'Le relief reprend la zone affichée en 2D : zoome en 2D, puis passe en relief. Glisser = déplacer le plateau, Maj + glisser (ou clic droit) = tourner, molette = zoom vers la souris.' }, sec);

sec = section('Mandelbulb', 'bulb');
slider(sec, { label: 'Puissance', min: 2, max: 16, get: () => S.bulb.power, set: (v) => { S.bulb.power = v; sceneChanged(); updateInfo(); } });
slider(sec, { label: 'Itérations', min: 2, max: 30, step: 1, get: () => S.bulb.iter, set: (v) => { S.bulb.iter = v; sceneChanged(); updateInfo(); } });
checkbox(sec, { label: 'Mode Julia 3D', get: () => S.bulb.julia, set: (v) => { S.bulb.julia = v; sceneChanged(); } });
slider(sec, { label: 'c₃ · x', min: -1.5, max: 1.5, get: () => S.bulb.jx, set: (v) => { S.bulb.jx = v; sceneChanged(); } });
slider(sec, { label: 'c₃ · y', min: -1.5, max: 1.5, get: () => S.bulb.jy, set: (v) => { S.bulb.jy = v; sceneChanged(); } });
slider(sec, { label: 'c₃ · z', min: -1.5, max: 1.5, get: () => S.bulb.jz, set: (v) => { S.bulb.jz = v; sceneChanged(); } });

sec = section('Lumière et ombres', 'relief bulb');
slider(sec, { label: 'Soleil · direction', min: 0, max: 360, step: 1, get: () => S.light.az, set: (v) => { S.light.az = v; sceneChanged(); } });
slider(sec, { label: 'Soleil · hauteur', min: 2, max: 89, step: 1, get: () => S.light.el, set: (v) => { S.light.el = v; sceneChanged(); } });
slider(sec, { label: 'Netteté des ombres', min: 1, max: 64, log: true, get: () => S.light.shadow, set: (v) => { S.light.shadow = v; sceneChanged(); } });
slider(sec, { label: 'Occlusion ambiante', min: 0, max: 3, get: () => S.light.ao, set: (v) => { S.light.ao = v; sceneChanged(); } });
slider(sec, { label: 'Brillance', min: 0, max: 2, get: () => S.light.spec, set: (v) => { S.light.spec = v; sceneChanged(); } });
slider(sec, { label: 'Brouillard', min: 0, max: 1.5, get: () => S.light.fog, set: (v) => { S.light.fog = v; sceneChanged(); } });
slider(sec, { label: 'Qualité d\'affichage', min: 0.25, max: 2, get: () => S.light.quality, set: (v) => { S.light.quality = v; sceneChanged(); } });

sec = section('Exporter');
select(sec, { label: 'Taille de l\'image', options: [['1', 'Écran ×1'], ['2', '×2'], ['3', '×3'], ['4', '×4']], get: () => exportScale, set: (v) => { exportScale = v; } });
buttons(sec, [['Enregistrer en PNG', () => exportPNG(Number(exportScale)), 'primary']]);
buttons(sec, [['Sauver les réglages (.json)', saveSettingsFile], ['Charger des réglages', () => fileInput.click()]]);
const fileInput = el('input', { type: 'file', accept: '.json,application/json', style: 'display:none' }, sec);
fileInput.addEventListener('change', async () => {
  const f = fileInput.files[0]; if (!f) return;
  try { applyState(JSON.parse(await f.text())); toast('Réglages chargés'); } catch (e) { toast('Fichier illisible'); }
  fileInput.value = '';
});
el('div', { class: 'note', text: 'Le PNG est accompagné d\'un .json avec tous les réglages (position, palette, c…), comme ton picture.txt.' }, sec);

$('#panelToggle').addEventListener('click', () => { S.ui.panel = !S.ui.panel; dirty.scene = true; refreshUI(); });

// ======================================================================================
// EXPORT
// ======================================================================================
let exporting = false;
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));
const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function settingsBlob(extra) {
  const o = Object.assign({ app: 'ultra_mandelbrot', version: 1, saved: new Date().toISOString() }, extra || {}, { state: snapshot() });
  return new Blob([JSON.stringify(o, null, 2)], { type: 'application/json' });
}
function saveSettingsFile() { download(settingsBlob(), 'ultra_mandelbrot_' + stamp() + '.json'); }

async function exportPNG(k) {
  if (exporting) return;
  exporting = true;
  const t0 = now();
  try {
    let Wk = W * k, Hk = H * k;
    const lim = Math.min(16384, E.maxTex * 4);
    if (Math.max(Wk, Hk) > lim || Wk * Hk > 2.5e8) { const f = Math.min(lim / Math.max(Wk, Hk), Math.sqrt(2.5e8 / (Wk * Hk))); Wk = Math.floor(Wk * f); Hk = Math.floor(Hk * f); }
    const out = document.createElement('canvas');
    out.width = Wk; out.height = Hk;
    const ctx = out.getContext('2d');
    if (S.view === '2d') {
      const TS = 512, M = 1;
      const dataT = E.target(TS + 2 * M, TS + 2 * M), colT = E.target(TS, TS, false);
      const it = main.iter;
      while (main.done < H) await nextFrame();     // attend la fin du calcul à l'écran (référence choisie)
      const U = mainFullUniforms(Hk);
      const buf = new Uint8Array(TS * TS * 4);
      const nx = Math.ceil(Wk / TS), ny = Math.ceil(Hk / TS);
      let n = 0;
      for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
        const ox = tx * TS - M, oy = ty * TS - M;
        let r0 = 0;
        while (r0 < dataT.h) {               // par bandes, pour ne pas bloquer le GPU
          const rows = Math.min(dataT.h - r0, rowsFor(dataT.w, it));
          renderFractal(dataT, main.fullRef, U, r0, r0 + rows, ox, oy, Wk, Hk);
          r0 += rows;
          if (r0 < dataT.h) await nextFrame();
        }
        drawColor(dataT, dataT, [0, 0, TS, TS], 0, M, colT.fbo);
        const w = Math.min(TS, Wk - tx * TS), h = Math.min(TS, Hk - ty * TS);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        const img = ctx.createImageData(w, h);
        for (let y = 0; y < h; y++) img.data.set(buf.subarray(y * w * 4, (y + 1) * w * 4), (h - 1 - y) * w * 4);
        ctx.putImageData(img, tx * TS, Hk - ty * TS - h);
        n++;
        setProgress(n / (nx * ny));
        toastSticky(`Export ${Wk}×${Hk} : ${Math.round(100 * n / (nx * ny))} %`);
        await nextFrame();
      }
      E.freeTarget(dataT); E.freeTarget(colT);
      dirty.color = true;
    } else {
      while (S.view === 'relief' && relief.done < relief.Ny) await nextFrame();
      const kk = Math.min(k, 2);
      Wk = W * kk; Hk = H * kk; out.width = Wk; out.height = Hk;
      toastSticky('Export 3D…'); await nextFrame();
      const T = E.target(Wk, Hk, false);
      draw3D(1, T, Wk, Hk);
      const buf = new Uint8Array(Wk * Hk * 4);
      gl.readPixels(0, 0, Wk, Hk, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const img = ctx.createImageData(Wk, Hk);
      for (let y = 0; y < Hk; y++) img.data.set(buf.subarray(y * Wk * 4, (y + 1) * Wk * 4), (Hk - 1 - y) * Wk * 4);
      ctx.putImageData(img, 0, 0);
      E.freeTarget(T);
      dirty.scene = true;
    }
    const name = 'ultra_mandelbrot_' + stamp();
    const blob = await new Promise((r) => out.toBlob(r, 'image/png'));
    download(blob, name + '.png');
    download(settingsBlob({ image: name + '.png', width: Wk, height: Hk, seconds: +((now() - t0) / 1000).toFixed(2) }), name + '.json');
    toast(`Image enregistrée (${Wk}×${Hk}, ${((now() - t0) / 1000).toFixed(1)} s)`);
  } catch (err) {
    console.error(err); toast('Export impossible : ' + err.message);
  } finally {
    exporting = false; setProgress(1);
  }
}
function toastSticky(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastT); }

// ======================================================================================
// SAUVEGARDE DE L'ÉTAT (URL + navigateur)
// ======================================================================================
function snapshot() { const s = clone(S); delete s.ui.panel; return s; }
function saveNow() {
  try {
    const json = JSON.stringify(snapshot());
    localStorage.setItem('um_last', json);
    const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    history.replaceState(null, '', '#' + b64);
  } catch (e) { /* stockage indisponible (file://) : pas grave */ }
}
let saveT = 0;
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(saveNow, 600); }
function applyState(o) {
  if (o && o.state) o = o.state;
  const fresh = clone(DEFAULT_STATE);
  S = merge(fresh, o || {});
  if (!o || !o.ui || o.ui.v !== 2) {   // relief 3D remis à sa version initiale
    S.relief = clone(DEFAULT_STATE.relief); S.cam.relief = clone(DEFAULT_STATE.cam.relief);
  }
  S.ui.v = 2;
  if (!Array.isArray(S.col.stops) || S.col.stops.length < 2) S.col.stops = clone(UM.PALETTES[S.col.palette] || UM.PALETTES[PAL_NAMES[0]]);
  hist.mandelbrot = { list: [], i: -1 }; hist.julia = { list: [], i: -1 };
  pushHistory();
  E.setPalette(UM.buildPalette(S.col.stops));
  dirty.frac = dirty.color = dirty.inset = dirty.scene = true;
  relief.key = '';
  canvas.style.cursor = S.view === '2d' ? 'crosshair' : 'grab';
  if (gradEditor) gradEditor.draw();
  refreshUI();
}
function loadInitial() {
  let o = null;
  try {
    if (location.hash.length > 2) {
      const b64 = location.hash.slice(1).replace(/-/g, '+').replace(/_/g, '/');
      o = JSON.parse(decodeURIComponent(escape(atob(b64))));
    } else {
      const j = localStorage.getItem('um_last');
      if (j) o = JSON.parse(j);
    }
  } catch (e) { o = null; }
  applyState(o);
  S.ui.panel = window.innerWidth > 700;
  if (!o) { hist.mandelbrot = { list: [], i: -1 }; pushHistory(); }
  refreshUI();
}

window.addEventListener('resize', () => { updateMarks(); });
loadInitial();
requestAnimationFrame(loop);
try { if (!localStorage.getItem('um_seen')) { localStorage.setItem('um_seen', '1'); toast('Appuie sur h pour voir toutes les commandes'); } } catch (e) { /* stockage indisponible */ }

// accès depuis la console du navigateur
window.ultra = { get state() { return S; }, applyState, exportPNG, setView, setFractal, setC, _dbg: { main, relief, gl, E, pos: () => pos(), size: () => [W, H] } };
})();
