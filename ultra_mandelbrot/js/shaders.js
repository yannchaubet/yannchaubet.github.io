// Tous les shaders GLSL (WebGL2).
// Passe 1 : FRAG_FRACTAL calcule, pour chaque pixel, l'itération lissée, la distance au bord
//           et un "piège d'orbite" dans une texture flottante.
// Passe 2 : FRAG_COLOR transforme ces valeurs en couleurs (palette + curseurs) : changer une
//           couleur ne relance donc jamais le calcul de la fractale.
// FRAG_TERRAIN : relief 3D par lancer de rayons sur la carte de hauteur.
// FRAG_BULB    : Mandelbulb (Mandelbrot 3D) par sphere tracing.
window.UM = window.UM || {};

UM.VERT = `#version 300 es
void main() {
  // un seul triangle qui couvre tout l'écran
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

UM.FRAG_FRACTAL = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform vec2  uOrigin;     // décalage (en pixels) du pixel (0,0) de la cible par rapport au centre de l'image
uniform float uPixel;      // taille d'un pixel dans le plan complexe
uniform int   uMode;       // 0 = Mandelbrot, 1 = Julia
uniform int   uFormula;    // 0 z², 1 z³, 2 z⁴, 3 z·sin z, 4 z·cos z
uniform int   uMaxIter;
uniform vec2  uCenter;     // centre en simple précision (formules 3 et 4 seulement)
uniform vec2  uC;          // c du Julia
uniform sampler2D uRef;    // orbite de référence calculée en double précision côté JS
uniform int   uRefLen;
uniform float uBailout2;
uniform int   uDirect;     // 1 = calcul direct en float (zoom peu profond : bien plus rapide)

out vec4 outData;

vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 csin(vec2 z) { return vec2(sin(z.x) * cosh(z.y), cos(z.x) * sinh(z.y)); }
vec2 ccos(vec2 z) { return vec2(cos(z.x) * cosh(z.y), -sin(z.x) * sinh(z.y)); }
// orbite de référence stockée en deux floats (hi + lo) pour garder la précision du double
vec4 refAt(int m) { return texelFetch(uRef, ivec2(m & 1023, m >> 10), 0); }

const int LOOP = 200000;

void main() {
  vec2 dc = (gl_FragCoord.xy + uOrigin) * uPixel;
  bool mandel = (uMode == 0);
  float trap = 1e20;
  int i = 0;
  vec2 z = vec2(0.0);
  vec2 dz = mandel ? vec2(0.0) : vec2(1.0, 0.0);
  float r2 = 0.0;
  float p = 2.0;

  if (uFormula <= 2 && uDirect == 0) {
    // --- Perturbation : z = Z (référence, précise) + d (petit écart, en float) ---
    // C'est ce qui permet de zoomer jusqu'à ~1e-13 alors qu'un float s'arrête vers 1e-6.
    p = float(uFormula + 2);
    vec2 d = mandel ? vec2(0.0) : dc;
    vec2 dcc = mandel ? dc : vec2(0.0);
    vec4 R0 = refAt(0);
    int m = 0;
    for (i = 0; i < LOOP; i++) {
      if (i >= uMaxIter) break;
      vec4 R = refAt(m);
      vec2 Z = R.xy, Zl = R.zw;
      z = (Z + d) + Zl;
      r2 = dot(z, z);
      if (r2 > uBailout2) break;
      trap = min(trap, r2);
      if (r2 < dot(d, d) || m >= uRefLen - 1) {   // "rebasing" : on repart du début de la référence
        d = ((Z - R0.xy) + d) + (Zl - R0.zw);
        m = 0; Z = R0.xy; Zl = R0.zw;
      }
      vec2 zp = z;                                   // z^(p-1) pour la dérivée
      if (uFormula >= 1) zp = cmul(zp, z);
      if (uFormula >= 2) zp = cmul(zp, z);
      if (uFormula == 0) zp = z;
      dz = p * cmul(zp, dz);
      if (mandel) dz.x += 1.0;
      if (uFormula == 0) {
        d = (cmul(2.0 * Z + d, d) + 2.0 * cmul(Zl, d)) + dcc;
      } else if (uFormula == 1) {
        vec2 Z2 = cmul(Z, Z);
        d = cmul(d, 3.0 * Z2 + cmul(3.0 * Z + d, d)) + dcc;
      } else {
        vec2 Z2 = cmul(Z, Z);
        vec2 Z3 = cmul(Z2, Z);
        vec2 dd = cmul(d, d);
        d = cmul(d, 4.0 * Z3 + 6.0 * cmul(Z2, d) + 4.0 * cmul(Z, dd) + cmul(dd, d)) + dcc;
      }
      m++;
    }
  } else {
    // --- Itération directe en simple précision (zoom peu profond, ou formules transcendantes) ---
    if (uFormula <= 2) p = float(uFormula + 2);
    vec2 pt = uCenter + dc;
    vec2 c = mandel ? pt : uC;
    z = mandel ? vec2(0.0) : pt;
    for (i = 0; i < LOOP; i++) {
      if (i >= uMaxIter) break;
      r2 = dot(z, z);
      if (r2 > uBailout2 || abs(z.y) > 60.0) break;
      trap = min(trap, r2);
      vec2 fz, dfz;
      if (uFormula == 0) { fz = cmul(z, z); dfz = 2.0 * z; }
      else if (uFormula == 1) { vec2 z2 = cmul(z, z); fz = cmul(z2, z); dfz = 3.0 * z2; }
      else if (uFormula == 2) { vec2 z2 = cmul(z, z); vec2 z3 = cmul(z2, z); fz = cmul(z3, z); dfz = 4.0 * z3; }
      else {
        vec2 s = (uFormula == 3) ? csin(z) : ccos(z);
        vec2 ds = (uFormula == 3) ? ccos(z) : -csin(z);
        fz = cmul(z, s); dfz = s + cmul(z, ds);
      }
      dz = cmul(dfz, dz);
      if (mandel) dz.x += 1.0;
      z = fz + c;
    }
    r2 = max(r2, 4.0001);
  }

  if (i >= uMaxIter) {
    outData = vec4(-1.0, 0.0, sqrt(trap), 1.0);       // intérieur de l'ensemble
    return;
  }
  float r = sqrt(r2);
  float mu = float(i) + 1.0 - log(log(r)) / log(p);   // itération lissée (plus de bandes)
  float de = 0.5 * r * log(r) / max(length(dz), 1e-30); // estimation de distance au bord
  outData = vec4(max(mu, 0.0), de / uPixel, sqrt(trap), 1.0);
}`;

// ---------------------------------------------------------------------------------------
// Bloc commun de coloration (2D, relief, Mandelbulb)
UM.COLOR_COMMON = `
uniform sampler2D uPal;
uniform float uDensity, uShift, uBright, uContrast, uSat, uGamma;
uniform int   uMapping;     // 0 linéaire, 1 log, 2 racine
uniform vec3  uInterior;
uniform int   uInteriorMode; // 0 couleur unie, 1 colorée par l'orbite

vec3 palette(float t) { return texture(uPal, vec2(fract(t), 0.5)).rgb; }

float mapMu(float mu) {
  if (uMapping == 0) return mu / 64.0;
  if (uMapping == 1) return log2(1.0 + mu) / 2.0;
  return sqrt(mu) / 4.0;
}

vec3 baseColor(float mu, float trap) {
  if (mu < 0.0) {
    if (uInteriorMode == 1) return palette(trap * uDensity * 0.8 + uShift);
    return uInterior;
  }
  return palette(mapMu(mu) * uDensity + uShift);
}

vec3 postProcess(vec3 c) {
  c = pow(max(c, 0.0), vec3(1.0 / uGamma));
  c = (c - 0.5) * uContrast + 0.5 + uBright;
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uSat);
  return clamp(c, 0.0, 1.0);
}
`;

UM.FRAG_COLOR = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uData;       // résultat pleine résolution (en cours de calcul)
uniform sampler2D uLow;        // résultat basse résolution (aperçu rapide)
uniform vec4  uVp;             // viewport (x, y, w, h) en pixels écran
uniform vec2  uDataSize;
uniform vec2  uLowSize;
uniform float uMargin;         // marge (export par tuiles)
uniform float uFullFrom;       // les lignes y >= uFullFrom sont déjà calculées en pleine résolution
uniform float uLight2D, uLightAngle, uEdge;
` + UM.COLOR_COMMON + `
out vec4 outColor;

vec4 fetchFull(vec2 p) { return texelFetch(uData, ivec2(clamp(p, vec2(0.0), uDataSize - 1.0)), 0); }

vec4 fetchLow(vec2 q) {         // bilinéaire manuel (les textures float32 ne sont pas filtrables partout)
  q = q - 0.5;
  vec2 f = fract(q);
  ivec2 b = ivec2(floor(q));
  ivec2 mx = ivec2(uLowSize) - 1;
  vec4 a = texelFetch(uLow, clamp(b, ivec2(0), mx), 0);
  vec4 bb = texelFetch(uLow, clamp(b + ivec2(1, 0), ivec2(0), mx), 0);
  vec4 c = texelFetch(uLow, clamp(b + ivec2(0, 1), ivec2(0), mx), 0);
  vec4 d = texelFetch(uLow, clamp(b + ivec2(1, 1), ivec2(0), mx), 0);
  if (a.x < 0.0 || bb.x < 0.0 || c.x < 0.0 || d.x < 0.0) {   // pas d'interpolation à travers le bord de l'ensemble
    return texelFetch(uLow, clamp(ivec2(floor(q + 0.5)), ivec2(0), mx), 0);
  }
  return mix(mix(a, bb, f.x), mix(c, d, f.x), f.y);
}

vec4 sampleAt(vec2 p, bool full) {
  if (full) return fetchFull(p);
  return fetchLow(p * uLowSize / uDataSize);
}

float hgt(vec4 v) { return v.x < 0.0 ? 12.0 : log(1.0 + v.x); }

void main() {
  vec2 p = floor(gl_FragCoord.xy - uVp.xy) * (uDataSize - 2.0 * uMargin) / uVp.zw + uMargin + 0.5;
  bool full = p.y >= uFullFrom;
  vec4 v = sampleAt(p, full);
  vec3 col = baseColor(v.x, v.z);
  if (v.x >= 0.0) {
    if (uLight2D > 0.0) {      // éclairage "en relief" à partir du gradient des itérations
      float s = full ? 1.0 : uDataSize.x / uLowSize.x;
      float hx = hgt(sampleAt(p + vec2(s, 0.0), full)) - hgt(sampleAt(p - vec2(s, 0.0), full));
      float hy = hgt(sampleAt(p + vec2(0.0, s), full)) - hgt(sampleAt(p - vec2(0.0, s), full));
      vec3 n = normalize(vec3(-hx * 6.0, -hy * 6.0, 1.0));
      float a = radians(uLightAngle);
      vec3 L = normalize(vec3(cos(a), sin(a), 0.9));
      float dif = max(dot(n, L), 0.0);
      float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 24.0);
      col = mix(col, col * (0.35 + 0.85 * dif) + 0.35 * spec, uLight2D);
    }
    if (uEdge > 0.0) col *= mix(1.0, clamp(pow(v.y * 0.5, 0.45), 0.0, 1.0), uEdge);
  }
  outColor = vec4(postProcess(col), 1.0);
}`;

// ---------------------------------------------------------------------------------------
// Fonctions d'éclairage partagées par les deux vues 3D
UM.LIGHT_COMMON = `
uniform vec3  uSun;
uniform float uShadowK, uAO, uSpec, uFog;
uniform vec3  uCamPos, uCamFwd, uCamRight, uCamUp;
uniform float uFov, uOffX;
uniform vec2  uRes;

vec3 skyColor(vec3 rd) {
  float h = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 sky = mix(vec3(0.05, 0.055, 0.07), vec3(0.32, 0.4, 0.52), pow(h, 1.3));
  float s = max(dot(rd, uSun), 0.0);
  sky += vec3(1.0, 0.85, 0.6) * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.12);
  return sky;
}

vec3 shade(vec3 alb, vec3 n, vec3 rd, float sh, float ao, float dist) {
  vec3 L = uSun;
  float dif = max(dot(n, L), 0.0) * sh;
  float amb = (0.5 + 0.5 * n.y) * ao;
  float bounce = clamp(0.5 - 0.5 * n.y, 0.0, 1.0) * ao;
  vec3 hlf = normalize(L - rd);
  float spe = pow(max(dot(n, hlf), 0.0), 48.0) * dif * uSpec * 2.0;
  alb = 0.06 + 0.94 * alb;
  vec3 c = alb * (vec3(1.0, 0.93, 0.82) * dif * 1.4 + vec3(0.4, 0.48, 0.62) * amb * 0.8 + vec3(0.15, 0.12, 0.1) * bounce)
         + vec3(1.0, 0.95, 0.85) * spe;
  vec3 fogc = skyColor(rd) * 0.6 + vec3(0.02);
  return mix(c, fogc, 1.0 - exp(-uFog * uFog * dist * dist * 0.08));
}

vec3 camRay() {
  vec2 q = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  q.x += uOffX;   // recentre l'objet dans la partie visible (à gauche du panneau)
  return normalize(uCamFwd + uFov * (q.x * uCamRight + q.y * uCamUp));
}
`;

UM.FRAG_TERRAIN = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uData;     // carte calculée par FRAG_FRACTAL
uniform vec2  uN;            // taille de la carte
uniform vec2  uHalf;         // demi-taille du terrain (x, z)
uniform float uHeight, uInteriorH, uMaxIterF, uExpo;
uniform int   uHeightMode;   // 0 itérations, 1 distance
uniform int   uSmoothCol;    // 1 = couleurs interpolées entre cases (lissage actif)
` + UM.COLOR_COMMON + UM.LIGHT_COMMON + `
out vec4 outColor;

float texH(ivec2 ij) {
  vec4 v = texelFetch(uData, clamp(ij, ivec2(0), ivec2(uN) - 1), 0);
  float h;
  if (v.x < 0.0) h = uInteriorH;
  else {
    if (uHeightMode == 0) h = log(1.0 + v.x) / log(1.0 + uMaxIterF);
    else h = 1.0 - clamp(log2(1.0 + v.y) / 9.0, 0.0, 1.0);
    h = mix(uInteriorH, h, v.w);     // v.w = part de la case hors de l'ensemble (lissage)
  }
  return pow(clamp(h, 0.0, 1.0), uExpo) * uHeight;
}

vec3 albedoAt(ivec2 ij) {
  vec4 v = texelFetch(uData, clamp(ij, ivec2(0), ivec2(uN) - 1), 0);
  vec3 ic = uInteriorMode == 1 || dot(uInterior, vec3(1.0)) < 0.15 ? palette(v.z * uDensity * 0.8 + 0.35 + uShift) : uInterior;
  return v.x < 0.0 ? ic : mix(ic, baseColor(v.x, v.z), v.w);
}

vec2 toTex(vec2 xz) { return vec2((xz.x / uHalf.x + 1.0) * 0.5, (-xz.y / uHalf.y + 1.0) * 0.5) * uN; }

float H(vec2 xz) {
  vec2 q = toTex(xz) - 0.5;
  ivec2 b = ivec2(floor(q));
  vec2 f = fract(q);
  return mix(mix(texH(b), texH(b + ivec2(1, 0)), f.x), mix(texH(b + ivec2(0, 1)), texH(b + ivec2(1, 1)), f.x), f.y);
}

bool inside(vec2 xz) { return abs(xz.x) <= uHalf.x && abs(xz.y) <= uHalf.y; }

vec2 boxHit(vec3 ro, vec3 rd, vec3 bmin, vec3 bmax) {
  vec3 inv = 1.0 / rd;
  vec3 t0 = (bmin - ro) * inv, t1 = (bmax - ro) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  return vec2(max(max(tmin.x, tmin.y), tmin.z), min(min(tmax.x, tmax.y), tmax.z));
}

float softShadow(vec3 p) {
  float res = 1.0, t = 0.004;
  for (int i = 0; i < 80; i++) {
    vec3 q = p + uSun * t;
    if (!inside(q.xz) || q.y > uHeight + 0.01) break;
    float h = q.y - H(q.xz);
    res = min(res, uShadowK * h / t);
    if (res < 0.001) return 0.0;
    t += clamp(h * 0.6, 0.002, 0.06);
  }
  return clamp(res, 0.0, 1.0);
}

void main() {
  vec3 ro = uCamPos, rd = camRay();
  float tex = 2.0 * uHalf.x / uN.x;
  vec2 bh = boxHit(ro, rd, vec3(-uHalf.x, -0.001, -uHalf.y), vec3(uHalf.x, uHeight + 0.001, uHalf.y));
  vec3 col = skyColor(rd);
  // sol sombre autour du terrain
  if (rd.y < 0.0) {
    float tg = -ro.y / rd.y;
    vec3 g = ro + rd * tg;
    float grid = 0.0;
    col = shade(vec3(0.05, 0.055, 0.06), vec3(0, 1, 0), rd, 1.0, 0.8, tg);
  }
  if (bh.x < bh.y && bh.y > 0.0) {
    float t = max(bh.x, 0.0) + 1e-4, tPrev = t;
    bool hit = false;
    for (int i = 0; i < 600; i++) {
      vec3 p = ro + rd * t;
      float d = p.y - H(p.xz);
      if (d < 0.0) { hit = true; break; }
      tPrev = t;
      t += max(d * 0.45, tex * 0.35 + t * 0.0005);
      if (t > bh.y) break;
    }
    if (hit) {
      for (int k = 0; k < 10; k++) {            // affinage par dichotomie
        float tm = 0.5 * (t + tPrev);
        vec3 p = ro + rd * tm;
        if (p.y - H(p.xz) < 0.0) t = tm; else tPrev = tm;
      }
      vec3 p = ro + rd * t;
      float e = tex;
      vec3 n = normalize(vec3(H(p.xz - vec2(e, 0)) - H(p.xz + vec2(e, 0)), 2.0 * e,
                              H(p.xz - vec2(0, e)) - H(p.xz + vec2(0, e))));
      vec3 alb;
      if (uSmoothCol == 1) {                     // couleurs interpolées (lissage)
        vec2 q = toTex(p.xz) - 0.5;
        ivec2 b = ivec2(floor(q));
        vec2 f = fract(q);
        alb = mix(mix(albedoAt(b), albedoAt(b + ivec2(1, 0)), f.x), mix(albedoAt(b + ivec2(0, 1)), albedoAt(b + ivec2(1, 1)), f.x), f.y);
      } else alb = albedoAt(ivec2(toTex(p.xz)));
      // occlusion ambiante : comparaison avec la hauteur moyenne autour du point
      float occ = 0.0;
      for (int k = 1; k <= 6; k++) {
        float r = tex * 1.5 * float(k * k);
        float a = float(k) * 2.4;
        vec2 o = vec2(cos(a), sin(a)) * r;
        occ += max(0.0, H(p.xz + o) - p.y) / (r + 0.02);
        occ += max(0.0, H(p.xz - o) - p.y) / (r + 0.02);
      }
      float ao = clamp(1.0 - uAO * occ * 0.06, 0.0, 1.0);
      float sh = dot(n, uSun) > 0.0 ? softShadow(p + n * 0.002) : 0.0;
      col = shade(alb, n, rd, sh, ao, t);
    } else if (rd.y < 0.0) {
      vec3 g = ro + rd * (-ro.y / rd.y);
      float sh = softShadow(g + vec3(0, 0.001, 0));
      col = shade(vec3(0.05, 0.055, 0.06), vec3(0, 1, 0), rd, sh, 0.8, -ro.y / rd.y);
    }
  } else if (rd.y < 0.0) {
    vec3 g = ro + rd * (-ro.y / rd.y);
    if (abs(g.x) < uHalf.x + 1.5 && abs(g.z) < uHalf.y + 1.5) {
      float sh = softShadow(g + vec3(0, 0.001, 0));
      col = shade(vec3(0.05, 0.055, 0.06), vec3(0, 1, 0), rd, sh, 0.8, -ro.y / rd.y);
    }
  }
  col = col / (1.0 + col * 0.15);
  outColor = vec4(postProcess(col), 1.0);
}`;

UM.FRAG_BULB = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform float uPower;
uniform int   uIter;
uniform float uPixAngle;
uniform int   uJulia;
uniform vec3  uJ;
uniform float uScale;   // échelle locale (distance caméra → cible) : ombres, occlusion et brouillard la suivent
uniform float uBound;   // rayon de la sphère englobante
` + UM.COLOR_COMMON + UM.LIGHT_COMMON + `
out vec4 outColor;

// Estimation de distance du Mandelbulb (formule de White & Nylander)
float DE(vec3 pos, out float trap) {
  vec3 p = pos.xzy;               // l'axe z de la fractale devient la verticale
  vec3 z = p;
  float dr = 1.0, r = length(z);
  trap = 1e9;
  for (int i = 0; i < 80; i++) {
    if (i >= uIter) break;
    r = length(z);
    if (r > 2.0) break;
    float theta = acos(clamp(z.z / max(r, 1e-20), -1.0, 1.0)) * uPower;
    float phi = atan(z.y, z.x) * uPower;
    dr = pow(r, uPower - 1.0) * uPower * dr + 1.0;
    float zr = pow(r, uPower);
    z = zr * vec3(sin(theta) * cos(phi), sin(phi) * sin(theta), cos(theta));
    z += (uJulia == 1) ? uJ : p;
    trap = min(trap, length(z));
  }
  r = length(z);
  return 0.5 * log(max(r, 1e-6)) * r / dr;
}
float DE(vec3 p) { float t; return DE(p, t); }

vec3 normalAt(vec3 p, float e) {
  vec2 k = vec2(1, -1);
  return normalize(k.xyy * DE(p + k.xyy * e) + k.yyx * DE(p + k.yyx * e) +
                   k.yxy * DE(p + k.yxy * e) + k.xxx * DE(p + k.xxx * e));
}

float softShadow(vec3 p, float eps) {
  float res = 1.0, t = eps * 4.0;
  for (int i = 0; i < 80; i++) {
    float h = DE(p + uSun * t);
    res = min(res, uShadowK * h / t);
    t += clamp(h * 0.8, eps, 0.25);
    if (res < 0.002 || t > 4.0) break;
  }
  return clamp(res, 0.0, 1.0);
}

float ambientOcc(vec3 p, vec3 n) {
  float occ = 0.0, w = 1.0, s = uScale * 0.33;
  for (int i = 1; i <= 5; i++) {
    float h = s * (0.015 + 0.04 * float(i));
    occ += (h - DE(p + n * h)) / s * w;
    w *= 0.75;
  }
  return clamp(1.0 - uAO * 5.0 * occ, 0.0, 1.0);
}

void main() {
  vec3 ro = uCamPos, rd = camRay();
  vec3 col = skyColor(rd);
  float b = dot(ro, rd), c = dot(ro, ro) - uBound * uBound;
  float disc = b * b - c;
  float tGround = rd.y < 0.0 ? (-uBound - ro.y) / rd.y : 1e9;
  bool hit = false;
  float t = 0.0, trap = 0.0, d = 1.0, eps = 0.0;
  if (disc > 0.0) {
    t = max(-b - sqrt(disc), 0.0);
    float tEnd = -b + sqrt(disc);
    for (int i = 0; i < 500; i++) {
      vec3 p = ro + rd * t;
      d = DE(p, trap);
      eps = uPixAngle * t * 0.5 + 1e-7;
      if (d < eps) { hit = true; break; }
      t += d * 0.75;                 // pas un peu prudent : moins de trous
      if (t > tEnd) break;
    }
    if (!hit && d < eps * 8.0 && t < tEnd) hit = true;
  }
  float fogD = 3.1 / uScale;
  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = normalAt(p, max(eps * 0.5, 1e-7));
    vec3 alb = palette(trap * uDensity * 0.7 + 0.25 + uShift);
    vec3 q = p + n * eps * 2.0;
    float sh = dot(n, uSun) > 0.0 ? softShadow(q, eps) : 0.0;
    col = shade(alb, n, rd, sh, ambientOcc(p, n), t * fogD);
  } else if (tGround < 1e8) {
    vec3 g = ro + rd * tGround;
    float sh = softShadow(g + vec3(0, 0.002, 0), 0.002);
    float ao = clamp(0.4 + 0.6 * length(g.xz) / (uBound * 1.1), 0.0, 1.0);
    col = shade(vec3(0.06, 0.065, 0.07), vec3(0, 1, 0), rd, sh, ao, tGround);
  }
  col = col / (1.0 + col * 0.15);
  outColor = vec4(postProcess(col), 1.0);
}`;

// Lissage du relief : moyenne de k×k échantillons calculés à résolution k fois plus fine.
// x, y = itération et distance moyennes (hors ensemble), w = part de la case hors de l'ensemble.
UM.FRAG_DOWN = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uHi;
uniform int uK;
uniform float uY0;           // première ligne de la bande dans la cible finale
out vec4 outData;
void main() {
  ivec2 o = ivec2(int(gl_FragCoord.x), int(gl_FragCoord.y - uY0)) * uK;
  float n = 0.0, lm = 0.0, ld = 0.0, tr = 0.0;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    if (i >= uK || j >= uK) continue;
    vec4 v = texelFetch(uHi, o + ivec2(i, j), 0);
    tr += v.z;
    if (v.x >= 0.0) { n += 1.0; lm += log(1.0 + v.x); ld += log2(1.0 + v.y / float(uK)); }   // distance en pixels de la carte finale
  }
  float kk = float(uK * uK);
  if (n == 0.0) { outData = vec4(-1.0, 0.0, tr / kk, 1.0); return; }
  outData = vec4(exp(lm / n) - 1.0, exp2(ld / n) - 1.0, tr / kk, n / kk);
}`;

UM.FRAG_BLIT = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uRes;
out vec4 outColor;
void main() { outColor = texture(uTex, gl_FragCoord.xy / uRes); }`;
