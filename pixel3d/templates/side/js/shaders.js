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
out vec3 vP; out vec3 vN; out vec3 vMat;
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
in vec3 vP; in vec3 vN; in vec3 vMat;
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
  // 侧视：正面（朝镜头）的图案用 xy 平面，顶面用 xz
  bool tfront = vMat.y > 63.5;
  vec2 pq = abs(N.z) > .5 ? P.xy : P.xz;
  vec2 g = floor(pq * 8.) / 8.;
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
    float yy = P.y * 4. + vn(vec2(along * 1.3, 0.)) * 1.4;
    float b = floor(yy);
    if (mod(b, 4.) < .5) off = -1.;
    if (h12(floor(vec2(along * 8., P.y * 8.))) > .965) off = 1.;
    if (vn(vec2(along * 1.7, P.y * 1.7)) > .78) off = 1.;
    int topM = int(vMat.y - (tfront ? 64. : 0.) + .5);
    if (topM == M_GRASS && vMat.z > -.5) {
      float lip = .125 + floor(vn(vec2(along * 3.3, 1.)) * 3.) * .0625;
      if (vMat.z - P.y < lip) { m = M_GRASS; off = 0.; }
    }
    // 铺地台地：顶上两层石砌地基
    if (topM == M_PAVING && vMat.z - P.y < .5) {
      m = M_RUIN; off = 0.;
      float row = floor((vMat.z - P.y) / .25);
      if (fract((vMat.z - P.y) / .25) < .25 || fract(P.x / .5 + row * .5) < .125) off = -1.;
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
    // 远景树（aux≈0.5）没有叶子精灵，用叶团噪声代替
    if (vMat.y > .25) { float n = vn(floor(P.xy * 6.) * .55 + P.z); off = n > .64 ? 1. : n < .3 ? -1. : 0.; }
  } else if (m == M_MOSS) {
    if (h12(g * 2.1) > .9) off = 1.;
  }
  // 地形正面：越往下越暗（分档、边界带噪声），像横版里的土层
  if (tfront) {
    float dd = vMat.z - P.y + (vn(vec2(P.x * 1.2, 7.)) - .5) * .8;
    off -= dd > 3.2 ? 2. : dd > 1.3 ? 1. : 0.;
  }
  // 主层里靠后的山脊整体暗一档（层内的空气透视）
  if (P.z < -3.05 && m != M_EMISSIVE) off -= 1.;
  if (m == M_EMISSIVE) {
    oCol = vec4(uEmis, 1.);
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
uniform float uS, uNear, uFar, uTime, uWaterY, uTanPitch;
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
  if (kind < 1.5) z += zs * rows * uS * uTanPitch * 2. / (uFar - uNear);
  else z -= .3 * 2. / (uFar - uNear);
  gl_Position = vec4(cp / uVPpx * 2. - 1., z, 1.);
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
  if (vP.z < -3.05) off -= 1.;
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
  if (d >= 1.) { o = vec4(0.); return; }   // 背景透明（预乘 alpha），合成时露出天空和视差层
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

  // ---------- 侧视水：前立面 z=uWaterZ（水面以下）+ 顶面 y=uWaterY（有俯角时才看得到） ----------
  S.waterSideFS = /* glsl */`
uniform sampler2D uCol, uDep;
uniform ivec2 uSize;
uniform float uS, uNear, uFar, uWaterY, uWaterZ, uWaterBack, uWaterOn, uReflAmt;
uniform vec3 uCamPos, uShallow, uDeep, uFoam;
uniform float uRain;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 oW;
${S.common}
float vz(ivec2 p) { p = clamp(p, ivec2(0), uSize - 1); float d = texelFetch(uDep, p, 0).r; return d >= 1. ? 1e9 : uNear + d * (uFar - uNear); }
vec3 rayO(ivec2 p) { return uCamPos + uCamR * ((float(p.x) + .5 - float(uSize.x) * .5) * uS) + uCamU * ((float(p.y) + .5 - float(uSize.y) * .5) * uS); }
// 返回水面交点距离（没有返回 -1），front=1 表示打在前立面
float waterT(ivec2 p, out float front) {
  vec3 O = rayO(p);
  float tF = (uWaterZ - O.z) / uCamF.z;
  vec3 PF = O + uCamF * tF;
  front = 1.;
  if (tF > 0. && PF.y < uWaterY) return tF;
  front = 0.;
  if (uCamF.y < -1e-4) {
    float tT = (uWaterY - O.y) / uCamF.y;
    vec3 PT = O + uCamF * tT;
    if (tT > 0. && PT.z <= uWaterZ && PT.z >= uWaterBack) return tT;
  }
  return -1.;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 c4 = texelFetch(uCol, p, 0);
  o = c4; oW = vec4(0.);
  if (uWaterOn < .5) return;
  float front;
  float t = waterT(p, front);
  float zs = vz(p);
  if (t < 0. || t >= zs) return;
  vec3 Pw = rayO(p) + uCamF * t;
  float dw = front > .5 ? uWaterY - Pw.y : .3;
  float rows = front > .5 ? dw / uS : 99.;
  // 折射：按行横向偏一像素；偏过去的像素也得在水后面
  float wv = sin(Pw.y * 6.5 + uTime * 2.2 + sin(Pw.x * .7 + uTime * .8) * 1.3);
  int dx = int(floor(wv * 1.2 + .5));
  ivec2 q = clamp(p + ivec2(dx, 0), ivec2(0), uSize - 1);
  vec4 u4 = c4;
  float fq;
  if (vz(q) > waterT(q, fq) + .05) u4 = texelFetch(uCol, q, 0);
  vec3 under = u4.a > .5 ? u4.rgb / max(u4.a, .001) : uDeep;
  vec3 col;
  if (dw < .5) col = mix(under, uShallow, .34);
  else if (dw < 1.4) col = mix(under, uShallow, .6);
  else if (dw < 2.8) col = mix(under * uShallow, uDeep, .6);
  else col = mix(under * uShallow, uDeep, .86);
  float cl = cloudAt(Pw);
  if (cl < .999) col *= .86;
  float sx = Pw.x / uS;
  // 水面附近的横向水纹（世界锚定）
  float row = floor(rows);
  if (row > 1. && row < 14. && mod(row, 4.) < .5) {
    float drift = floor(uTime * (1. + h12(vec2(row, 3.)) * 1.5));
    float xx = floor(sx) + drift * (mod(row, 8.) < .5 ? 1. : -1.);
    float seg = floor(xx / 12.);
    float hs = h12(vec2(seg, row) + floor(uTime * .35 + h12(vec2(seg, row)) * 4.) * 3.7);
    if (hs > .5 && mod(xx, 12.) < 2. + floor(h12(vec2(seg + 5., row)) * 5.)) col = mix(col, uFoam, .3);
  }
  // 水面线：1 像素亮线，偶尔断开；下雨时随机溅起
  if (rows < 1.) {
    float br = h12(vec2(floor(sx / 3.), floor(uTime * 1.5)));
    col = mix(col, uFoam, br > .15 ? .8 : .45);
  } else if (rows < 2. && h12(vec2(floor(sx / 2.), floor(uTime * 2.))) > .7) col = mix(col, uFoam, .35);
  if (uRain > .01 && rows < 1.) {
    float hh = h12(vec2(floor(sx), floor(uTime * 9.)));
    if (hh > 1. - .04 * uRain) col = uFoam;
  }
  float rw = front > .5 ? min(.62, uReflAmt * 1.5) * clamp(1. - dw / 4.5, 0., 1.) : uReflAmt;
  if (rows < 1.) rw = 0.;
  o = vec4(col, 1.);
  oW = vec4(rw, 0., 0., 1.);
}`;

  // ---------- 侧视合成：天空 → 远/中/近视差层（各自子像素偏移）→ 主层 → 镜像倒影 → 前景剪影 → 雨/闪电 ----------
  S.compFS = /* glsl */`
uniform sampler2D uMain, uRefW, uL0, uL1, uL2, uFG;
uniform vec2 uAlloc, uMargin, uOff, uOff0, uOff1, uOff2, uOffF, uSunPx, uDev, uCamPx;
uniform float uScale, uAA, uFog0, uFog1, uFog2, uNight, uYs, uTime, uRain, uFlash, uLayersOn, uReflOn, uCloudOn, uDbgOn;
uniform vec3 uFogC, uFgTint, uSkyTop, uSkyHor, uSunC, uCloudC;
out vec4 o;
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + vec2(17.1, -9.3); a *= .5; } return s / .9375; }
vec4 S(sampler2D t, vec2 p) {
  vec2 uv;
  if (uAA > .5) {
    vec2 fs = clamp(fwidth(p), 1e-5, 1.);
    vec2 tc = p - .5 * fs;
    uv = (floor(tc) + .5 + smoothstep(1. - fs, vec2(1.), fract(tc))) / uAlloc;
  } else uv = (floor(p) + .5) / uAlloc;
  return texture(t, uv);
}
vec3 sky(vec2 frag) {
  vec2 ap = floor(frag / uScale);
  float rowsN = uDev.y / uScale;
  float h = clamp(ap.y / rowsN, 0., 1.);
  float b = floor(h * 7.) / 6.;
  vec3 c = mix(uSkyHor, uSkyTop, pow(b, .85));
  if (uNight > .5 && h > .25) { float st = h12(ap + floor(uCamPx * .02)); if (st > .997) c = vec3(.85, .88, 1.); }
  vec2 sp = floor(uSunPx / uScale);
  float d = length(ap - sp);
  if (d < 4.6) c = uSunC; else if (d < 6.6) c = mix(c, uSunC, .35);
  if (uCloudOn > .5) {
    vec2 cq = vec2(ap.x + uCamPx.x * .04 + uTime * .8, ap.y * 2.2);
    float n = fbm(cq * vec2(.012, .02)) - (1. - h) * .25;
    if (n > .56) c = mix(c, uCloudC, n > .62 ? .8 : .45);
  }
  return c;
}
vec4 lay(sampler2D t, vec2 frag, vec2 off, float fog, vec3 fc) {
  vec4 s = S(t, frag / uScale + uMargin + off);
  s.rgb = mix(s.rgb, fc * s.a, fog);
  return s;
}
vec3 stack(vec2 frag) {
  vec3 c = sky(frag);
  if (uLayersOn > .5) {
    vec4 s = lay(uL0, frag, uOff0, uFog0, uFogC); c = c * (1. - s.a) + s.rgb;
    s = lay(uL1, frag, uOff1, uFog1, uFogC); c = c * (1. - s.a) + s.rgb;
    s = lay(uL2, frag, uOff2, uFog2, uFogC); c = c * (1. - s.a) + s.rgb;
  }
  vec4 m = S(uMain, frag / uScale + uMargin + uOff);
  return c * (1. - m.a) + m.rgb;
}
void main() {
  vec2 frag = gl_FragCoord.xy;
  vec3 c = stack(frag);
  vec2 pm = frag / uScale + uMargin + uOff;
  float rw = texelFetch(uRefW, ivec2(floor(pm)), 0).r * uReflOn;
  if (rw > .01) {
    // Kingdom 式倒影：以水面线为轴镜像整幅画面（天空 + 视差层 + 主层），按行摆动
    float wob = floor(sin(floor(pm.y) * .9 + uTime * 2.4) * 1.3 + .5);
    float my = 2. * uYs - pm.y;
    vec2 fr = vec2(frag.x + wob * uScale, (my - uMargin.y - uOff.y) * uScale);
    vec3 rc = (fr.y < uDev.y - uScale * 2.) ? stack(fr) : sky(fr);
    c = mix(c, rc, rw);
  }
  if (uLayersOn > .5) {
    vec4 f = S(uFG, frag / uScale + uMargin + uOffF);
    f.rgb = mix(f.rgb, uFgTint * .22 * f.a, .88);
    c = c * (1. - f.a) + f.rgb;
  }
  if (uRain > .001 && uDbgOn < .5) {
    float l = dot(c, vec3(.3, .55, .15));
    c = mix(c, vec3(l), .28 * uRain) * mix(vec3(1.), vec3(.8, .86, .97), uRain);
    vec2 ap = floor(frag / uScale) + floor(uCamPx);
    float lane = ap.x + floor(ap.y * .25);
    float yy = ap.y + uTime * 210. + h12(vec2(lane, 0.)) * 100.;
    if (h12(vec2(lane, floor(yy / 26.))) > 1. - .03 * uRain && mod(yy, 26.) < 4.) c = mix(c, vec3(.78, .85, .97), .42);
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

  return S;
})();
