'use strict';
// 所有 GLSL。约定：低分辨率 G-buffer = 颜色(RGBA8) + 视空间法线&类别(RGBA8) + 深度(24bit)
P3.SH = (() => {
  const S = {};
  S.defines = () => {
    const d = {};
    for (const [k, v] of Object.entries(P3.MAT)) d['M_' + k] = v;
    return d;
  };

  S.common = /* glsl */`
uniform sampler2D uRamp;
uniform sampler2DShadow uShadow;
uniform mat4 uSunVP;
uniform vec3 uL;
uniform vec3 uSunTint, uShadowTint, uEmis;
uniform float uCloudAmt, uTime, uQuant, uShadowOn, uCloudOn;
uniform vec2 uWind;
uniform vec4 uLP[8];
uniform vec4 uLC[8];
uniform int uNL;
uniform vec3 uCamR, uCamU, uCamF;

float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  float a = h12(i), b = h12(i + vec2(1, 0)), c = h12(i + vec2(0, 1)), d = h12(i + vec2(1, 1));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.1, -9.3); a *= .5; } return s / .9375; }

// 云影：沿太阳方向的真实投影和“世界是平的”假设各取一半（t3ssel8r 的折中），硬边
float cloudField(vec2 q) {
  vec2 p = q * .045 + uWind * uTime;
  return fbm(p + vec2(fbm(p * .6 - uTime * .004), fbm(p * .6 + 3.1)) * .5);
}
float cloudAt(vec3 P) {
  if (uCloudOn < .5) return 1.;
  vec2 q = P.xz - uL.xz / max(uL.y, .25) * P.y * .5;
  return cloudField(q) > .57 ? 1. - uCloudAmt * .62 : 1.;
}
float shadowAt(vec3 P, vec3 N) {
  if (uShadowOn < .5) return 1.;
  vec4 s = uSunVP * vec4(P + N * .05, 1.);
  vec3 c = s.xyz * .5 + .5;
  if (c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1.) return 1.;
  return texture(uShadow, vec3(c.xy, c.z - .0006));
}
vec3 rampC(int m, float idx) {
  idx = clamp(idx, 0., 4.);
  float i0 = floor(idx);
  vec3 a = texelFetch(uRamp, ivec2(int(i0), m), 0).rgb;
  vec3 b = texelFetch(uRamp, ivec2(min(int(i0) + 1, 4), m), 0).rgb;
  return mix(a, b, idx - i0);
}
// 色阶光照：太阳项（N·L × 阴影 × 云）量化成 3 档 → 取材质色阶；阴影里的竖直面再降一级
vec3 shade(int m, vec3 P, vec3 N, float off, out float band) {
  float t = max(dot(N, uL), 0.) * shadowAt(P, N) * cloudAt(P);
  float idx;
  if (uQuant > .5) {
    band = t > .5 ? 3. : t > .16 ? 2. : 1.;
    idx = band;
    if (band < 1.5 && N.y < .4) idx = 0.;
    idx = floor(clamp(idx + off, 0., 4.) + .5);
  } else {
    band = 1. + clamp(t / .6, 0., 1.) * 2.;
    idx = band - (band < 1.5 && N.y < .4 ? (1. - N.y) * (1.5 - band) * 2. : 0.) + off;
  }
  vec3 tint = mix(uShadowTint, uSunTint, clamp((band - 1.) * .5, 0., 1.));
  vec3 col = rampC(m, idx) * tint;
  vec3 base = rampC(m, 3.);
  for (int i = 0; i < 8; i++) {
    if (i >= uNL) break;
    vec3 d = uLP[i].xyz - P;
    float dist = length(d);
    float a = clamp(1. - dist / uLP[i].w, 0., 1.);
    a *= a;
    a *= .4 + .6 * max(dot(N, d / max(dist, 1e-3)), 0.);
    if (uQuant > .5) a = floor(a * 4. + .3) / 4.;
    col += base * uLC[i].rgb * a;
  }
  return col;
}
vec4 packN(vec3 N, float cls, float band) {
  vec3 v = vec3(dot(N, uCamR), dot(N, uCamU), dot(N, uCamF));
  return vec4(v * .5 + .5, (cls + 8. * band) / 255.);
}
`;

  // ---------- 普通网格 ----------
  S.meshVS = /* glsl */`
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec3 aMat;
uniform mat4 uVP, uModel;
uniform float uWaterY, uZBias;
out vec3 vP; out vec3 vN; flat out vec3 vMat;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.);
  vP = wp.xyz; vN = normalize(mat3(uModel) * aNrm); vMat = aMat;
#ifdef REFLECT
  wp.y = 2. * uWaterY - wp.y;
#endif
  gl_Position = uVP * wp;
  gl_Position.z += uZBias;
}`;
  S.meshFS = /* glsl */`
in vec3 vP; in vec3 vN; flat in vec3 vMat;
uniform float uClass, uWaterY;
uniform sampler2D uMask;
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oNrm;
${S.common}
void main() {
#ifdef SHADOW
  oCol = vec4(0); oNrm = vec4(0); return;
#else
#ifdef REFLECT
  if (vP.y < uWaterY - .02) discard;
#endif
#ifdef XRAY
  ivec2 fp = ivec2(gl_FragCoord.xy);
  if (((fp.x + fp.y) & 1) == 0) discard;
  oCol = vec4(vec3(.16, .15, .26) + uShadowTint * .12, 1.);
  oNrm = vec4(.5, .5, 0., 6. / 255.);
  return;
#endif
  int m = int(vMat.x + .5);
  vec3 N = normalize(vN);
  vec3 P = vP;
  float off = 0.;
  float cls = uClass;
  vec2 g = floor(P.xz * 8.) / 8.;
  // 自然地表：按材质遮罩逐纹素决定 草 / 沙 / 土路
  if ((m == M_GRASS || m == M_SAND || m == M_DIRT) && N.y > .5) {
    int code = int(texelFetch(uMask, ivec2(clamp(floor(P.xz * 8.), vec2(0.), vec2(511.))), 0).r * 255. + .5);
    float lev = floor(P.y + .5);
    if (lev < -.5) m = M_SAND;
    else if (lev < .5) m = (code & 1) == 1 ? M_SAND : M_GRASS;
    else m = (code & 2) == 2 ? M_DIRT : M_GRASS;
  }
  if (m == M_GRASS) {
    cls = 0.;
    if (vn(g * .8 + 3.7) < .27) off = -1.;
    if (h12(g * 7.3) > .972) off = 1.;
  } else if (m == M_DIRT) {
    cls = 0.;
    float h = h12(g * 5.1);
    if (h > .93) off = 1.; else if (h < .05) off = -1.;
  } else if (m == M_SAND) {
    cls = 0.;
    if (h12(g * 3.3) > .955) off = 1.;
    if (h12(g * 4.7) < .025) off = -1.;
  } else if (m == M_SEABED) {
    cls = 0.;
    if (vn(P.xz * .7) > .62) off = 1.;
  } else if (m == M_PAVING) {
    cls = 0.;
    vec2 f = fract(P.xz + .5);
    vec2 id = floor(P.xz + .5);
    float h = h12(id * 1.7);
    if (h > .7) off = -1.;
    if (f.x < .0625 || f.y < .0625) off = -1.;
    else if ((f.x > .9375 || f.y > .9375) && h < .5) off = 1.;
    if (vn(g * .8 + 2.) + vn(g * 2.3) * .35 > 1.02) { m = M_MOSS; off = h12(g * 3.) > .8 ? 1. : 0.; }
  } else if (m == M_CLIFF) {
    cls = 0.;
    float along = dot(P.xz, vec2(-N.z, N.x));
    float yy = P.y * 8. + vn(vec2(along * 2.1, 0.)) * 1.6;
    float b = floor(yy);
    if (mod(b, 3.) < .5) off = -1.;
    if (h12(floor(vec2(along * 8., P.y * 8.))) > .95) off = 1.;
    int topM = int(vMat.y + .5);
    if (topM == M_GRASS && vMat.z > -.5) {
      float lip = .125 + floor(vn(vec2(along * 3.3, 1.)) * 3.) * .0625;
      if (vMat.z - P.y < lip) { m = M_GRASS; off = 0.; }
    }
  } else if (m == M_RUIN || m == M_LANTERN) {
    vec2 uv = abs(N.y) > .5 ? P.xz : (abs(N.x) > abs(N.z) ? vec2(P.z, P.y) : vec2(P.x, P.y));
    if (m == M_RUIN) {
      float row = floor(uv.y / .25 + .001);
      float bx = uv.x / .5 + row * .5;
      if (abs(N.y) < .5 && (fract(bx) < .125 || fract(uv.y / .25) < .25)) off = -1.;
      if (abs(N.y) > .5 && (fract(uv.x / .5) < .125 || fract(uv.y / .5) < .125)) off = -1.;
    }
    if (h12(floor(uv * 8.) + 1.3) > .95) off = 1.;
    if (N.y > .5 && vn(P.xz * 1.7) > .6) m = M_MOSS;
  } else if (m == M_BARK) {
    if (vn(vec2(atan(N.z, N.x) * 2.5, P.y * 2.6)) < .36) off = -1.;
  } else if (m == M_ROCK) {
    if (h12(floor(P.xz * 8.) + floor(P.y * 8.) * 3.1) > .9) off = 1.;
  } else if (m == M_LEAF || m == M_LEAF2) {
    off = vMat.y; cls = 2.;
  } else if (m == M_MOSS) {
    if (h12(g * 2.1) > .9) off = 1.;
  }
  if (m == M_EMISSIVE) {
    oCol = vec4(uEmis, 1.);
    oNrm = packN(N, 5., 3.);
    return;
  }
  if (m == M_SLASH) {  // 剑光：亮白偏青，按类别 5 不参与描边
    oCol = vec4(.93, 1., 1., 1.);
    oNrm = packN(N, 5., 3.);
    return;
  }
  float band;
  vec3 col = shade(m, P, N, off, band);
  oCol = vec4(col, 1.);
  oNrm = packN(N, cls, band);
#endif
}`;

  // ---------- 实例化精灵（草/花/叶） ----------
  S.spriteVS = /* glsl */`
layout(location = 0) in vec2 aC;
layout(location = 1) in vec3 iP;
layout(location = 2) in vec3 iN;
layout(location = 3) in vec4 i0;
layout(location = 4) in vec4 i1;
uniform mat4 uVP;
uniform vec2 uVPpx;
uniform float uS, uNear, uFar, uTime, uWaterY;
uniform vec3 uPlayer, uCamR;
uniform vec2 uWindDir;
uniform float uRain;
out vec2 vL;
float hv(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
flat out vec3 vP; flat out vec3 vN; flat out int vCell; flat out vec2 vMK;
void main() {
  vec3 P = iP;
  float kind = i0.w;
  vec3 Pw = P;
#ifdef REFLECT
  Pw.y = 2. * uWaterY - P.y;
#endif
  vec4 c = uVP * vec4(Pw, 1.);
  vec2 px = floor((c.xy * .5 + .5) * uVPpx + .5);
  vec2 anchor = kind < 1.5 ? vec2(4., 1.) : vec2(4., 4.);
  vec2 off = aC * 8. - anchor;
  float rows = max(off.y, 0.);
#ifdef REFLECT
  off.y = -off.y;
  float zs = 1.;
#else
  float zs = -1.;
#endif
  vec2 cp = px + off;
  float z = c.z;
  if (kind < 1.5) z += zs * rows * uS * .577 * 2. / (uFar - uNear);
  else z -= .3 * 2. / (uFar - uNear);
  gl_Position = vec4(cp / uVPpx * 2. - 1., z, 1.);
  if (i1.z > .5) gl_Position = vec4(2., 2., 2., 1.);  // 被割掉的草
  float fr = 0.;
  float g = sin(dot(P.xz, uWindDir) * .33 - uTime * 1.7) + .55 * sin(dot(P.xz, vec2(.31, -.27)) - uTime * .9 + i1.x * 6.28);
  if (kind < 1.5) {
    fr = g > 1.05 ? 2. : g > .3 ? 1. : g > -.75 ? 0. : 3.;
    vec2 dp = P.xz - uPlayer.xz;
    if (dot(dp, dp) < .5 * .5 && abs(P.y - uPlayer.y) < .6) fr = dot(vec3(dp.x, 0., dp.y), uCamR) < 0. ? 4. : 5.;
  } else {
    fr = (g > .6 && fract(uTime * 3. + i1.x) > .5) ? 1. : 0.;
    if (uRain > .3 && iN.y > .3 && hv(iP.xz + floor(uTime * 5. + i1.x * 3.)) > .72) fr = 1. - fr;
  }
  vCell = int(i0.x + fr + .5);
  vL = aC * 8.;
  vP = P; vN = iN; vMK = vec2(i0.z, kind);
}`;
  S.spriteFS = /* glsl */`
in vec2 vL;
flat in vec3 vP; flat in vec3 vN; flat in int vCell; flat in vec2 vMK;
uniform sampler2D uAtlas;
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oNrm;
${S.common}
void main() {
  ivec2 cell = ivec2(vCell % 32, vCell / 32);
  ivec2 t = cell * 8 + ivec2(clamp(floor(vL), 0., 7.));
  int v = int(texelFetch(uAtlas, t, 0).r * 255. + .5);
  if (v == 0) discard;
#ifdef SHADOW
  oCol = vec4(0); oNrm = vec4(0); return;
#else
  int m = int(vMK.x + .5);
  float kind = vMK.y;
  float off = float(v - 2);
  if (kind > .5 && kind < 1.5) {
    if (v == 5) off = 0.;
    else if (v == 6) { m = M_FLOWERC; off = 0.; }
    else m = M_GRASS;
  }
  float band;
  vec3 N = normalize(vN);
  vec3 col = shade(m, vP, N, off, band);
  oCol = vec4(col, 1.);
  oNrm = packN(N, kind < 1.5 ? 1. : 2., band);
#endif
}`;

  // ---------- 全屏三角形 ----------
  S.fsVS = /* glsl */`
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`;

  // ---------- 描边：深度 + 法线边缘检测 ----------
  S.outlineFS = /* glsl */`
uniform sampler2D uCol, uNrm, uDep;
uniform ivec2 uSize;
uniform float uS, uNear, uFar, uOutline;
uniform vec3 uLV;
uniform int uDbg;
out vec4 o;
float vz(ivec2 p) { p = clamp(p, ivec2(0), uSize - 1); return uNear + texelFetch(uDep, p, 0).r * (uFar - uNear); }
vec4 nr(ivec2 p) { p = clamp(p, ivec2(0), uSize - 1); return texelFetch(uNrm, p, 0); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(uCol, p, 0).rgb;
  float d = texelFetch(uDep, p, 0).r;
  vec4 nc = nr(p);
  int inf = int(nc.a * 255. + .5);
  int cls = inf & 7, band = inf >> 3;
  if (d >= 1.) { o = vec4(c, 1.); return; }
  float z = vz(p);
  vec3 n = normalize(nc.xyz * 2. - 1.);
  vec3 bias = normalize(uLV + vec3(0., 0., -.6));
  float dEdge = 0., cvx = 0., ccv = 0.;
  ivec2 offs[4] = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
  for (int k = 0; k < 4; k++) {
    ivec2 q = p + offs[k];
    float zq = vz(q);
    vec4 nq4 = nr(q);
    int cq = int(nq4.a * 255. + .5) & 7;
    float dz = zq - z;
    if (dz > .34 && cq != 6) dEdge = 1.;
    if (cq == 1 || cq >= 5) continue;
    vec3 nq = normalize(nq4.xyz * 2. - 1.);
    if (dot(n, nq) < .8 && abs(dz) < 1.) {
      float s = dot(vec3(vec2(offs[k]) * uS, dz), n);
      bool mine = dot(n, bias) > dot(nq, bias) + .001;
      if (s < -.1 * uS && mine) cvx = 1.;
      else if (s > .1 * uS && !mine) ccv = 1.;
    }
  }
  vec3 r = c;
  if (uOutline > .5 && cls != 1 && cls < 5) {
    if (dEdge > 0.) r = c * vec3(.52, .5, .6);
    else if (cls != 2 && cvx > 0.) { float lf = band == 3 ? 1. : band == 2 ? .62 : .32; r = c + (c * .42 + .045) * lf; }
    else if (cls != 2 && ccv > 0.) r = c * .8;
  }
  if (uDbg == 1) r = nc.xyz;
  else if (uDbg == 2) r = vec3(fract(z * .5) * .6 + .2, fract(z * .125), 1. - d);
  else if (uDbg == 3) r = dEdge > 0. ? vec3(.1, .1, .3) : cvx > 0. ? vec3(1., .95, .6) : ccv > 0. ? vec3(.8, .3, .3) : vec3(.55) + (c - .5) * .15;
  else if (uDbg == 4) r = vec3(float(cls) / 6., float(band) / 3., .3);
  o = vec4(r, 1.);
}`;

  // ---------- 水：全屏解析求交（正交相机） ----------
  S.waterFS = /* glsl */`
uniform sampler2D uCol, uDep, uRefl;
uniform ivec2 uSize;
uniform float uS, uNear, uFar, uWaterY, uWaterOn, uReflOn, uReflAmt;
uniform vec3 uCamPos;
uniform vec3 uSky, uSkyHi, uShallow, uDeep, uFoam;
uniform float uNight, uRain;
out vec4 o;
${S.common}
float vz(ivec2 p) { p = clamp(p, ivec2(0), uSize - 1); return uNear + texelFetch(uDep, p, 0).r * (uFar - uNear); }
vec3 rayO(ivec2 p) { return uCamPos + uCamR * ((float(p.x) + .5 - float(uSize.x) * .5) * uS) + uCamU * ((float(p.y) + .5 - float(uSize.y) * .5) * uS); }
float waterT(ivec2 p) { return (uWaterY - rayO(p).y) / uCamF.y; }
vec3 skyAt(vec3 Pw) {
  vec3 rd = vec3(uCamF.x, -uCamF.y, uCamF.z);
  vec3 ps = Pw + rd * (28. / max(rd.y, .2));
  float cf = cloudField(ps.xz * 1.3);
  vec3 s = uSky;
  if (cf > .6) s = uSkyHi; else if (cf > .54) s = mix(uSky, uSkyHi, .5);
  if (uNight > .5) {
    vec2 sg = floor(ps.xz * 1.6);
    if (h12(sg) > .994 && cf < .54) s = vec3(.85, .88, 1.);
  }
  return s;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(uCol, p, 0).rgb;
  if (uWaterOn < .5) { o = vec4(c, 1.); return; }
  float t = waterT(p);
  float zs = vz(p);
  if (t <= 0. || t >= zs) { o = vec4(c, 1.); return; }
  vec3 Pw = rayO(p) + uCamF * t;
  float dv = (zs - t) * (-uCamF.y);
  // 像素级水平扰动（折射摆动）
  float w = sin(Pw.z * 2.4 + uTime * 2.1 + sin(Pw.x * 1.3 + uTime * .7) * 1.5);
  int dx = int(floor(w * 1.25 + .5));
  ivec2 q = clamp(p + ivec2(dx, 0), ivec2(0), uSize - 1);
  vec3 under = c;
  if (vz(q) > waterT(q) + .05) under = texelFetch(uCol, q, 0).rgb;
  vec3 wc;
  if (dv < .22) wc = mix(under, uShallow, .22);
  else if (dv < .8) wc = mix(under, uShallow, .5);
  else if (dv < 1.45) wc = mix(under * uShallow, uDeep, .55);
  else wc = mix(under * uShallow, uDeep, .82);
  vec4 rf = texelFetch(uRefl, q, 0);
  vec3 rc = rf.a > .5 ? rf.rgb : skyAt(Pw);
  vec3 col = mix(wc, rc, uReflAmt * uReflOn);
  float cl = cloudAt(Pw);
  if (cl < .999) col *= .84;
  // 世界锚定的屏幕像素坐标：水面上每移动一个屏幕像素正好 +1（相机吸附后稳定不闪）
  vec2 fh = normalize(uCamF.xz);
  float sx = dot(Pw, uCamR) / uS, sy = dot(Pw.xz, fh) * (-uCamF.y) / uS;
  float row = floor(sy);
  // 水纹：每 7 行一条，短横线，慢慢漂移、隐现
  if (mod(row, 7.) < .5) {
    float lane = floor(row / 7.);
    float drift = floor(uTime * (1. + h12(vec2(lane, 3.)) * 1.5));
    float xx = floor(sx) + drift;
    float seg = floor(xx / 11.);
    float hs = h12(vec2(seg, lane) + floor(uTime * .35 + h12(vec2(seg, lane)) * 4.) * 3.7);
    float len = 2. + floor(h12(vec2(seg + 5., lane)) * 4.);
    if (hs > .55 && mod(xx, 11.) < len) col = mix(col, mix(uFoam, rc, .35), .42);
  }
  // 雨点涟漪：世界网格里随机位置扩散的小圆环
  if (uRain > .01) {
    vec2 cell = floor(Pw.xz * 1.1);
    float ph = fract(uTime * .9 + h12(cell * 1.3));
    vec2 cen = (cell + .25 + .5 * vec2(h12(cell + .1), h12(cell + .9))) / 1.1;
    float rr = ph * .42, dd = length(Pw.xz - cen);
    if (h12(cell + 2.2) < uRain * .45 && abs(dd - rr) < .045 + .02 * ph && ph < .8) col = mix(col, uFoam, .45 * (1. - ph));
  }
  // 闪光点：2 像素宽，随机闪烁
  vec2 sg = vec2(floor(sx / 2.), row);
  float sh = h12(sg + floor(uTime * 2. + h12(sg) * 7.) * 7.13);
  if (sh > .9965 && cl > .999) col = mix(col, uFoam, .8);
  // 岸边高光：水下深度不到 1 像素，或者紧邻的像素是露出水面的东西
  bool foam = dv < .075;
  for (int k = 0; k < 3; k++) {
    ivec2 r = p + (k == 0 ? ivec2(0, 1) : k == 1 ? ivec2(1, 0) : ivec2(-1, 0));
    float tr = waterT(r), zr = vz(r);
    if (zr <= tr) {
      vec3 Po = rayO(r) + uCamF * zr;
      if (abs(Po.y - uWaterY) < .45) foam = true;
    }
  }
  if (!foam && dv < .22 && h12(vec2(floor(sx / 2.), row) + floor(uTime * 2.)) > .5) col = mix(col, uFoam, .4);
  if (foam) col = mix(col, uFoam, h12(vec2(floor(sx / 3.), row) + floor(uTime * 1.5)) > .12 ? .82 : .45);
  o = vec4(col, 1.);
}`;


  // ---------- 雨：一次后处理叠出多层效果（雨丝 / 地面水花 / 雾 / 调色 / 闪电） ----------
  S.rainFS = /* glsl */`
uniform sampler2D uCol, uNrm, uDep;
uniform ivec2 uSize;
uniform float uS, uNear, uFar, uWaterY, uRain, uFlash;
uniform vec3 uCamPos;
out vec4 o;
${S.common}
float vz(ivec2 p) { p = clamp(p, ivec2(0), uSize - 1); return uNear + texelFetch(uDep, p, 0).r * (uFar - uNear); }
vec3 rayO(ivec2 p) { return uCamPos + uCamR * ((float(p.x) + .5 - float(uSize.x) * .5) * uS) + uCamU * ((float(p.y) + .5 - float(uSize.y) * .5) * uS); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(uCol, p, 0).rgb;
  if (uRain > .001) {
    float l = dot(c, vec3(.3, .55, .15));
    c = mix(c, vec3(l), .28 * uRain) * mix(vec3(1.), vec3(.8, .86, .97), uRain);
    float d = texelFetch(uDep, p, 0).r;
    vec4 nv = texelFetch(uNrm, p, 0);
    vec3 n = nv.xyz * 2. - 1.;
    vec3 Nw = normalize(n.x * uCamR + n.y * uCamU + n.z * uCamF);
    vec3 P = rayO(p) + uCamF * vz(p);
    // 平地上的水花：世界网格里每格一个随机相位，先 1 像素点，再两边溅开
    if (d < 1. && Nw.y > .7 && P.y > uWaterY + .05) {
      vec2 cell = floor(P.xz * 2.);
      float ph = fract(uTime * 1.1 + h12(cell));
      if (ph < .1 && h12(cell + 5.1) < uRain) {
        vec3 sp = vec3((cell + .2 + .6 * vec2(h12(cell + .3), h12(cell + .7))) / 2., 0.);
        sp = vec3(sp.x, P.y, sp.y);
        vec2 q = floor(vec2(dot(sp - P, uCamR), dot(sp - P, uCamU)) / uS + .5);
        vec3 wc = vec3(.84, .9, 1.);
        if (ph < .05) { if (q == vec2(0.)) c = mix(c, wc, .75); }
        else if (q == vec2(-1., 1.) || q == vec2(1., 1.) || q == vec2(0., 2.)) c = mix(c, wc, .55);
      }
    }
    // 雾：慢慢飘的低频噪声，硬边一档
    vec2 mq = P.xz * .07 + vec2(uTime * .03, uTime * .012);
    if (fbm(mq) > .62) c = mix(c, vec3(.72, .78, .86), .1 * uRain);
    // 雨丝：屏幕斜线，锚定在相机网格上（平移时不会跟着滑）
    vec2 a = floor(vec2(dot(uCamPos, uCamR), dot(uCamPos, uCamU)) / uS);
    vec2 sp2 = vec2(p) + a;
    float lane = sp2.x + floor(sp2.y * .25);
    float yy = sp2.y + uTime * 210. + h12(vec2(lane, 0.)) * 100.;
    float seg = floor(yy / 26.);
    if (h12(vec2(lane, seg)) > 1. - .03 * uRain && mod(yy, 26.) < 4.) c = mix(c, vec3(.78, .85, .97), .42);
  }
  c = mix(c, c * 1.7 + vec3(.1, .11, .14), uFlash);
  o = vec4(c, 1.);
}`;

  // ---------- 萤火虫/火焰等发光精灵（叠加在水之后） ----------
  S.glowVS = /* glsl */`
layout(location = 0) in vec2 aC;
layout(location = 1) in vec4 iP;  // xyz, size(px)
layout(location = 2) in vec4 iC;  // rgb, alpha
uniform mat4 uVP;
uniform vec2 uVPpx;
uniform float uNear, uFar;
out vec2 vL; flat out vec4 vC; flat out float vSz;
void main() {
  vec4 c = uVP * vec4(iP.xyz, 1.);
  vec2 px = floor((c.xy * .5 + .5) * uVPpx);
  float sz = iP.w;
  vec2 cp = px + (aC - .5) * sz + .5 * mod(sz, 2.);
  gl_Position = vec4(cp / uVPpx * 2. - 1., c.z - .2 * 2. / (uFar - uNear), 1.);
  vL = (aC - .5) * sz; vC = iC; vSz = sz;
}`;
  S.glowFS = /* glsl */`
in vec2 vL; flat in vec4 vC; flat in float vSz;
out vec4 o;
void main() {
  vec2 a = abs(floor(vL + .5));
  float s = a.x + a.y;
  float k = s < .5 ? 1. : s < 1.5 ? .35 : 0.;
  if (k <= 0.) discard;
  o = vec4(vC.rgb * vC.a * k, 1.);
}`;

  // ---------- 火焰精灵（CPU 粒子 → 量化色 → 小纹理） ----------
  S.fireVS = /* glsl */`
layout(location = 0) in vec2 aC;
uniform mat4 uVP;
uniform vec2 uVPpx, uFireSize;
uniform vec3 uFirePos;
uniform float uNear, uFar;
out vec2 vL;
void main() {
  vec4 c = uVP * vec4(uFirePos, 1.);
  vec2 px = floor((c.xy * .5 + .5) * uVPpx + .5);
  vec2 off = aC * uFireSize - vec2(floor(uFireSize.x * .5), 1.);
  gl_Position = vec4((px + off) / uVPpx * 2. - 1., c.z - .35 * 2. / (uFar - uNear), 1.);
  vL = aC * uFireSize;
}`;
  S.fireFS = /* glsl */`
in vec2 vL;
uniform sampler2D uFire;
layout(location = 0) out vec4 oCol;
layout(location = 1) out vec4 oNrm;
void main() {
  vec4 t = texelFetch(uFire, ivec2(floor(vL)), 0);
  if (t.a < .5) discard;
  oCol = vec4(t.rgb, 1.);
  oNrm = vec4(.5, .5, 0., 5. / 255.);
}`;

  // ---------- 放大到屏幕：子像素偏移 + t3ssel8r 抗锯齿像素放大 ----------
  S.upFS = /* glsl */`
uniform sampler2D uTex;
uniform vec2 uAlloc, uOff, uMargin;
uniform float uScale, uAA;
out vec4 o;
void main() {
  vec2 p = gl_FragCoord.xy / uScale + uMargin + uOff;
  vec2 uv;
  if (uAA > .5) {
    vec2 fs = clamp(fwidth(p), 1e-5, 1.);
    vec2 tc = p - .5 * fs;
    vec2 off = smoothstep(1. - fs, vec2(1.), fract(tc));
    uv = (floor(tc) + .5 + off) / uAlloc;
  } else uv = (floor(p) + .5) / uAlloc;
  o = vec4(texture(uTex, uv).rgb, 1.);
}`;
  return S;
})();
