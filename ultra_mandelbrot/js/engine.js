// Moteur WebGL2 : programmes, textures, cibles de rendu, orbite de référence.
window.UM = window.UM || {};

UM.Engine = class Engine {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error("WebGL2 n'est pas disponible dans ce navigateur.");
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error("Extension EXT_color_buffer_float absente : impossible de calculer en flottant.");
    this.gl = gl;
    this.vao = gl.createVertexArray();
    this.progs = {
      fractal: this.program(UM.FRAG_FRACTAL),
      color: this.program(UM.FRAG_COLOR),
      terrain: this.program(UM.FRAG_TERRAIN),
      bulb: this.program(UM.FRAG_BULB),
      blit: this.program(UM.FRAG_BLIT),
      down: this.program(UM.FRAG_DOWN),
    };
    this.palTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  }

  program(fragSrc) {
    const gl = this.gl;
    const mk = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        console.error(src.split('\n').map((l, i) => (i + 1) + ': ' + l).join('\n'));
        throw new Error('Erreur de shader : ' + log);
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, UM.VERT));
    gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Erreur de liaison : ' + gl.getProgramInfoLog(p));
    // repère tous les uniforms pour pouvoir les fixer par leur nom
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name] = { loc: gl.getUniformLocation(p, info.name), type: info.type };
    }
    return { p, u };
  }

  use(prog, uniforms) {
    const gl = this.gl;
    gl.useProgram(prog.p);
    for (const k in uniforms) {
      const e = prog.u[k];
      if (!e) continue;
      const v = uniforms[k];
      switch (e.type) {
        case gl.FLOAT: gl.uniform1f(e.loc, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(e.loc, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(e.loc, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(e.loc, v); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(e.loc, v); break;
        case gl.SAMPLER_2D: gl.uniform1i(e.loc, v); break;
      }
    }
  }

  bindTex(unit, tex) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }

  draw() {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Cible de rendu : float32 (données de fractale) ou rgba8 (images)
  target(w, h, float = true) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const f = float ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { w, h, tex, fbo };
  }

  freeTarget(t) {
    if (!t) return;
    this.gl.deleteTexture(t.tex);
    this.gl.deleteFramebuffer(t.fbo);
  }

  setPalette(rgba /* Uint8Array 4*N */) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, rgba.length / 4, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
  }
};

// ---------------------------------------------------------------------------------------
// Orbite de référence en double précision (JS) pour la perturbation.
UM.RefOrbit = class RefOrbit {
  constructor(engine) {
    this.e = engine;
    const gl = engine.gl;
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.len = 1;
    this.key = '';
  }

  // mode 0 : Mandelbrot (Z0 = 0, c = centre) ; mode 1 : Julia (Z0 = centre, c = c)
  compute(mode, formula, cx, cy, jcx, jcy, maxIter) {
    const key = [mode, formula, cx, cy, jcx, jcy, maxIter].join('|');
    if (key === this.key) return;
    this.key = key;
    const W = 1024;
    const rows = Math.ceil((maxIter + 2) / W);
    const buf = new Float32Array(W * rows * 4);
    const put = (k, x, y) => {     // hi = arrondi float32, lo = reste (double - hi)
      const hx = Math.fround(x), hy = Math.fround(y);
      buf[4 * k] = hx; buf[4 * k + 1] = hy; buf[4 * k + 2] = x - hx; buf[4 * k + 3] = y - hy;
    };
    let zx = mode ? cx : 0, zy = mode ? cy : 0;
    const ax = mode ? jcx : cx, ay = mode ? jcy : cy;
    let n = 0;
    put(0, zx, zy); n = 1;
    if (formula <= 2) {
      for (let i = 0; i < maxIter; i++) {
        let nx, ny;
        if (formula === 0) { nx = zx * zx - zy * zy; ny = 2 * zx * zy; }
        else if (formula === 1) { const x2 = zx * zx, y2 = zy * zy; nx = zx * (x2 - 3 * y2); ny = zy * (3 * x2 - y2); }
        else { const x2 = zx * zx - zy * zy, y2 = 2 * zx * zy; nx = x2 * x2 - y2 * y2; ny = 2 * x2 * y2; }
        zx = nx + ax; zy = ny + ay;
        put(n, zx, zy); n++;
        if (zx * zx + zy * zy > 16) break;
      }
    }
    this.len = n;
    const gl = this.e.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, W, rows, 0, gl.RGBA, gl.FLOAT, buf);
  }
};

// Construit la texture de palette (1024 couleurs) à partir des arrêts [pos, '#rrggbb']
UM.buildPalette = function (stops, n = 1024) {
  const s = stops.map(([p, c]) => [p, parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)])
    .sort((a, b) => a[0] - b[0]);
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    let k = 0;
    while (k < s.length - 2 && t > s[k + 1][0]) k++;
    const a = s[k], b = s[Math.min(k + 1, s.length - 1)];
    const f = b[0] > a[0] ? Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))) : 0;
    const tt = t <= s[0][0] ? 0 : (t >= s[s.length - 1][0] ? 1 : f);
    const A = t <= s[0][0] ? s[0] : a, B = t >= s[s.length - 1][0] ? s[s.length - 1] : b;
    for (let j = 0; j < 3; j++) out[4 * i + j] = Math.round(A[j + 1] + (B[j + 1] - A[j + 1]) * tt);
    out[4 * i + 3] = 255;
  }
  return out;
};
