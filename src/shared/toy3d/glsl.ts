/** Шейдеры деревянного кита (WebGL2). Материалы и отражения — общие для запекания и живого рендера. */

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
`;

/** Шум, дерево, эмаль, фетр, латунь; отражения лампы и окна */
const MATERIALS = `
uniform vec3 uKeyAxis;      // середина лампы
uniform vec3 uKeyColor;
uniform vec3 uWindow;       // куда смотрит окно
uniform vec3 uBounce;
uniform vec3 uView;

float h31(vec3 p){
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 x){
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y),
    f.z);
}
vec3 toLin(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }

vec3 bump(vec3 n, vec3 p, float h){
  vec3 dx = dFdx(p), dy = dFdy(p);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}

struct Surf { vec3 alb; vec3 n; float rough; float coat; float metal; float fuzz; float soft; vec3 emit; };

/** q.z — вдоль волокон */
vec3 wood(vec3 base, vec3 q, float seed, float k, float rings, float flecks, out float h){
  vec3 o = vec3(seed * 1.37, seed * 2.11, seed * 3.73);
  float big = vnoise(vec3(q.xy * 1.9, q.z * .8) + o) - .5;
  float mid = vnoise(vec3(q.xy * 7., q.z * 1.6) + o * 1.7) - .5;
  vec2 c = vec2(.34 + .22 * sin(seed * 3.1), -.26 + .2 * cos(seed * 5.3));
  float r = length(q.xy - c) + big * .2 + mid * .025;
  float t = fract(r * rings);
  float late = smoothstep(.25, .9, t) * (1. - smoothstep(.93, 1., t));
  float fib = vnoise(vec3(q.xy * 58., q.z * 3.2) + o);
  float pore = vnoise(vec3(q.xy * 96., q.z * 12.) + o * 2.3);
  vec3 dark = base * vec3(.72, .62, .51);
  vec3 col = mix(base * 1.05, dark, k * .58 * late);
  col *= 1. + k * .22 * (fib - .5) + k * .3 * big;
  float dash = smoothstep(.72, .88, pore);
  col = mix(col, dark * .78, k * flecks * .72 * dash);
  h = -(late * .0016 + dash * flecks * .002 + (fib - .5) * .0014) * k;
  return col;
}

Surf surface(vec4 col, vec4 mat, vec3 q, vec3 p, vec3 n){
  Surf s;
  int kind = int(mat.x * 16. + .5);
  float grain = col.a, seed = mat.w * 61.7;
  s.alb = toLin(col.rgb);
  s.rough = mat.y; s.coat = mat.z; s.metal = 0.; s.fuzz = 0.; s.soft = 0.; s.emit = vec3(0.);
  float h = 0.;
  if (kind == 0) {
    s.alb = wood(s.alb, q, seed, grain, 9., .45, h);
  } else if (kind == 7) {
    s.alb = wood(s.alb, q, seed, grain, 10., .9, h);
  } else if (kind == 8) {
    // фанера: сверху — долевой шпон, на торце — слои поперёк
    float side = 1. - smoothstep(.25, .6, abs(n.z));
    vec3 face = wood(s.alb, q, seed, grain, 6., .3, h);
    float layer = floor(q.y * 34. + .5);
    float alt = mod(layer, 2.);
    vec3 edge = s.alb * mix(vec3(.96, .90, .80), vec3(.56, .43, .30), alt) * (.92 + .16 * h31(vec3(layer, floor(q.z * 60.), seed)));
    s.alb = mix(face, edge, side);
    h *= 1. - side;
  } else if (kind == 1) {
    vec3 o = vec3(seed);
    float br = vnoise(vec3(q.xy * 30., q.z * 3.5) + o) - .5;
    float bl = vnoise(q * 3.2 + o) - .5;
    s.alb *= 1. + grain * (.16 * br + .2 * bl);
    h = br * .0016 * grain;
  } else if (kind == 2) {
    float br = vnoise(vec3(q.xy * 60., q.z * 5.) + seed) - .5;
    float tar = vnoise(q * 5. + seed);
    s.alb *= .92 + .2 * tar;
    s.rough = clamp(s.rough + br * .12, .05, 1.);
    s.metal = 1.;
  } else if (kind == 3) {
    vec3 o = vec3(seed);
    float f = vnoise(q * 34. + o) * .55 + vnoise(q * 78. + o) * .45;
    float w = vnoise(vec3(q.xy * 120., q.z * 20.) + o);
    s.alb *= .74 + .46 * f + .1 * (w - .5);
    h = f * .006;
    s.fuzz = 1.;
  } else if (kind == 4) {
    float f = vnoise(q * 7. + seed) * .55 + vnoise(q * 17. + seed) * .3 + vnoise(q * 40.) * .15;
    h = f * .05;
    s.alb *= .9 + .14 * f;
    s.fuzz = .7; s.soft = .75;
  } else if (kind == 5) {
    float f = vnoise(q * 40. + seed) * .6 + vnoise(q * 90. + seed) * .4;
    s.alb *= .8 + .4 * f;
    h = (vnoise(vec3(q.xy * vec2(3.2, 5.2), seed)) + .5 * vnoise(vec3(q.xy * vec2(8., 13.), seed + 3.))) * .016;
  } else if (kind == 6) {
    s.emit = s.alb * 1.05;
    s.alb *= .3;
  }
  s.n = h == 0. ? n : bump(n, p, h);
  return s;
}

/** Мягкий прямоугольник с размытием w */
float boxMask(vec2 p, vec2 b, float w){
  vec2 d = smoothstep(b + w, b - w, abs(p));
  return d.x * d.y;
}

/** Отражение лампы — большой тёплый круг абажура */
float lampGlint(vec3 r, float rough){
  float a = acos(clamp(dot(r, uKeyAxis), -1., 1.));
  float R = .2, w = .025 + rough * .75;
  return smoothstep(R + w, R - w, a) / (1. + rough * rough * 26.);
}

/** Отражение окна с переплётом — классический блик на лаке */
float windowGlint(vec3 r, float rough){
  float k = dot(r, uWindow);
  if (k < .1) return 0.;
  vec3 u = normalize(cross(vec3(0., 0., 1.), uWindow));
  vec3 v = cross(uWindow, u);
  vec2 q = vec2(dot(r, u), dot(r, v)) / k;
  float w = .02 + rough * .6;
  float m = boxMask(q, vec2(.36, .46), w);
  float bars = 1. - boxMask(q, vec2(.026, 1.), w * .6);
  bars *= 1. - boxMask(q - vec2(0., .05), vec2(1., .026), w * .6);
  return m * mix(bars, 1., smoothstep(.12, .35, rough)) / (1. + rough * rough * 18.);
}

vec3 room(vec3 r){
  vec3 c = mix(vec3(.050, .042, .040), vec3(.20, .155, .115), smoothstep(-.05, .95, r.z));
  c += vec3(.14, .105, .07) * smoothstep(.25, .95, r.y);
  return mix(c, uBounce * .9, smoothstep(.12, -.45, r.z));
}

/** visK — видна ли лампа, visD — видна ли комната; diffuse — уже посчитанная освещённость */
vec3 shade(Surf s, vec3 diffuse, float visK, float visD){
  vec3 v = uView;
  float nv = clamp(dot(s.n, v), 0., 1.);
  vec3 r = reflect(-v, s.n);
  float fr = pow(1. - nv, 5.);
  vec3 lamp = uKeyColor * lampGlint(r, s.rough) * visK;
  vec3 win = vec3(.55, .78, 1.15) * windowGlint(r, s.rough) * mix(.3, 1., visD);
  vec3 amb = room(r) * mix(.35, 1., visD);
  if (s.metal > .5) {
    vec3 f0 = s.alb;
    vec3 f = f0 + (1. - f0) * fr;
    return f * (lamp * 4.6 + win * 2.2 + amb * 2.6 + diffuse * .34);
  }
  vec3 c = s.alb * diffuse;
  c += s.alb * s.fuzz * pow(1. - nv, 2.2) * diffuse * .7;
  float f = (.042 + .8 * fr * (1. - s.rough)) * s.coat;
  c *= 1. - f * .5;
  c += f * (lamp * 9.5 + win * 5.2 + amb * 1.5);
  return c + s.emit;
}
`;

const PROJECT = `
uniform vec2 uSize;
uniform vec2 uJitter;
uniform vec3 uRight, uUp, uFwd;
vec4 project(vec2 px, float depth){
  return vec4(2. * (px.x + uJitter.x) / uSize.x - 1., 1. - 2. * (px.y + uJitter.y) / uSize.y, -depth * .08, 1.);
}
`;

export const MAX_ITEMS = 32;

const ITEM_VERT = `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aLoc;
layout(location=2) in vec3 aNrm;
layout(location=3) in vec4 aCol;
layout(location=4) in vec4 aMat;
layout(location=5) in float aPart;
`;

const TILE_SHADOW = `
uniform vec4 uBound[${MAX_ITEMS}];   // центр и радиус предмета — его клетка в карте теней
uniform int uGrid;
vec2 tileOf(int id){ return vec2(float(id % uGrid), float(id / uGrid)); }
`;

export const BAKE_DEPTH_VERT = `${HEAD}${ITEM_VERT}${TILE_SHADOW}
uniform vec3 uLx, uLy, uLz;
void main(){
  int id = int(aPart + .5);
  vec4 b = uBound[id];
  vec3 d = aPos - b.xyz;
  vec3 q = vec3(dot(d, uLx), dot(d, uLy), dot(d, uLz)) / b.w;
  vec2 uv = (q.xy * .5 + .5 + tileOf(id)) / float(uGrid);
  gl_Position = vec4(uv * 2. - 1., -q.z * .5, 1.);
}`;

export const EMPTY_FRAG = `${HEAD}
void main(){}`;

const BAKE_LIGHT = `
uniform sampler2DShadow uKeyMap, uDomeMap;
uniform vec3 uKx, uKy, uKz, uDx, uDy, uDz;
uniform vec3 uDomeColor;
float lit(sampler2DShadow map, vec3 p, vec3 lx, vec3 ly, vec3 lz, int id, float bias){
  vec4 b = uBound[id];
  vec3 d = p - b.xyz;
  vec3 q = vec3(dot(d, lx), dot(d, ly), dot(d, lz)) / b.w;
  if (max(abs(q.x), abs(q.y)) > .985) return 1.;
  vec2 uv = (q.xy * .5 + .5 + tileOf(id)) / float(uGrid);
  return texture(map, vec3(uv, .5 - .25 * q.z - bias / b.w));
}
`;

export const BAKE_VERT = `${HEAD}${ITEM_VERT}${PROJECT}
uniform vec4 uItem[${MAX_ITEMS}];
out vec3 vP; out vec3 vQ; out vec3 vN; out vec4 vCol; out vec4 vMat; out vec2 vPx;
flat out int vId;
void main(){
  int id = int(aPart + .5);
  vec4 it = uItem[id];
  vec2 px = vec2(it.x + dot(aPos, uRight) * it.z, it.y - dot(aPos, uUp) * it.z);
  vP = aPos; vQ = aLoc; vN = aNrm; vCol = aCol; vMat = aMat; vPx = px; vId = id;
  gl_Position = project(px, dot(aPos, uFwd));
}`;

export const BAKE_FRAG = `${HEAD}${MATERIALS}${TILE_SHADOW}${BAKE_LIGHT}
uniform vec4 uRect[${MAX_ITEMS}];
in vec3 vP; in vec3 vQ; in vec3 vN; in vec4 vCol; in vec4 vMat; in vec2 vPx;
flat in int vId;
out vec4 oColor;
void main(){
  vec4 rc = uRect[vId];
  if (vPx.x < rc.x || vPx.y < rc.y || vPx.x > rc.z || vPx.y > rc.w) discard;
  vec3 n = normalize(vN);
  if (dot(n, uView) < 0.) n = -n;
  Surf s = surface(vCol, vMat, vQ, vP, n);
  vec3 p = vP + n * .008;
  float nk = dot(s.n, uKz), nd = dot(s.n, uDz);
  float vk = dot(n, uKz) > 0. ? lit(uKeyMap, p, uKx, uKy, uKz, vId, .004) : 0.;
  float vd = dot(n, uDz) > 0. ? lit(uDomeMap, p, uDx, uDy, uDz, vId, .006) : 0.;
  nk = mix(max(nk, 0.), nk * .5 + .5, s.soft); nd = mix(max(nd, 0.), nd * .5 + .5, s.soft);
  if (s.soft > 0.) { vk = max(vk, s.soft * .5); vd = max(vd, s.soft * .6); }
  float under = mix(.35, 1., smoothstep(0., .45, vP.z));
  vec3 diffuse = uKeyColor * nk * vk + uDomeColor * nd * vd + uBounce * (.62 - .38 * s.n.z) * under;
  oColor = vec4(shade(s, diffuse, vk, vd), 1.);
}`;

/** Тень на земле: сколько света отнял предмет */
export const GROUND_VERT = `${HEAD}${PROJECT}
uniform vec4 uItem[${MAX_ITEMS}];
uniform vec4 uRect[${MAX_ITEMS}];
out vec3 vP;
flat out int vId;
void main(){
  vec4 it = uItem[gl_InstanceID];
  vec4 rc = uRect[gl_InstanceID];
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 px = mix(rc.xy, rc.zw, c);
  // точка земли под пикселем: у камеры сверху-сбоку глубина поля сжата на uUp.y
  float sx = (px.x - it.x) / it.z, sy = (it.y - px.y) / it.z;
  vP = vec3(sx, sy / uUp.y, 0.);
  vId = gl_InstanceID;
  gl_Position = project(px, -5.);
}`;

export const GROUND_FRAG = `${HEAD}${TILE_SHADOW}
uniform vec3 uKeyColor;
${BAKE_LIGHT}
in vec3 vP;
flat in int vId;
out vec4 oColor;
void main(){
  float k = dot(uKeyColor, vec3(.35, .5, .15)) * uKz.z;
  float d = dot(uDomeColor, vec3(.35, .5, .15)) * uDz.z;
  float vk = lit(uKeyMap, vP, uKx, uKy, uKz, vId, .002);
  float vd = lit(uDomeMap, vP, uDx, uDy, uDz, vId, .002);
  // лампа и комната — врозь: при проявке края у них размываются по-разному
  oColor = vec4(k * vk, k + d, d * vd, 1.);
}`;

export const SCREEN_VERT = `${HEAD}
out vec2 vUv;
void main(){
  vUv = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(vUv * 2. - 1., 0., 1.);
}`;

export const COPY_FRAG = `${HEAD}
uniform sampler2D uTex;
out vec4 oColor;
void main(){ oColor = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0); }`;

/** Маячок листа (см. sheet.ts) горит, только если до него дошло ровно столько отметок, сколько ставили */
export const BEACON_FRAG = `${HEAD}
uniform sampler2D uTex;
uniform float uMarks;
out vec4 oColor;
void main(){ oColor = vec4(abs(texelFetch(uTex, ivec2(gl_FragCoord.xy), 0).a - uMarks) < .5 ? 1. : 0.); }`;

/** Мягкая кривая: средние тона не трогает, света закругляет; в тенях чуть холоднее, в светах теплее */
export const TONE = `
vec3 tone(vec3 x){
  x *= uExposure;
  float l = dot(x, vec3(.2126, .7152, .0722));
  x = mix(vec3(l), x, 1.1);
  const float a = .62;
  vec3 hi = a + (1. - a) * tanh((x - a) / (1. - a) * .82);
  x = mix(x, hi, step(a, x));
  x = max(x, 0.);
  vec3 s = mix(12.92 * x, 1.055 * pow(x, vec3(1. / 2.4)) - .055, step(.0031308, x));
  // лёгкий контраст в готовой картинке
  return clamp(mix(s, s * s * (3. - 2. * s), .16), 0., 1.);
}
`;

export const RESOLVE_FRAG = `${HEAD}
uniform sampler2D uTex;
uniform float uExposure;
uniform float uSamples;
${TONE}
out vec4 oColor;
void main(){
  vec4 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0);
  if (c.a <= 0.) { oColor = vec4(0.); return; }
  float a = min(1., c.a / uSamples);
  vec3 s = tone(c.rgb / c.a);
  oColor = vec4(s * a, a);
}`;

/**
 * Проявка тени. Свет набран из пары десятков лучей, и каждый оставил на столе свой слепок с резким
 * краем. Чем выше предмет, тем дальше разошлись слепки, — на столько же и размываются их края. У лампы
 * это доли миллиметра: её тень остаётся чёткой.
 */
export const RESOLVE_SHADOW_FRAG = `${HEAD}
uniform sampler2D uTex;
uniform vec4 uShadowTint;
uniform vec4 uItem[${MAX_ITEMS}];   // z — пикселей в единице, w — высота предмета
uniform vec4 uRect[${MAX_ITEMS}];
uniform vec2 uSize;
flat in int vId;
out vec4 oColor;
const int TAPS = 32;
void main(){
  vec4 rc = uRect[vId];
  // строки в буфере идут снизу вверх; за край своего прямоугольника не выходим — там чужая тень
  vec2 lo = vec2(rc.x, uSize.y - rc.w), hi = vec2(rc.z, uSize.y - rc.y) - 1.;
  vec2 at = floor(gl_FragCoord.xy);
  float unit = uItem[vId].z, tall = uItem[vId].w;
  float soft = clamp(tall * .6, .05, .42) * unit, crisp = clamp(tall * .09, .008, .07) * unit;
  float lamp = 0., room = 0., all = 0.;
  for (int i = 0; i < TAPS; i++) {
    float t = (float(i) + .5) / float(TAPS), a = float(i) * 2.399963;
    vec2 d = sqrt(t) * vec2(cos(a), sin(a));
    lamp += (1. - t) * texelFetch(uTex, ivec2(clamp(round(at + d * crisp), lo, hi)), 0).r;
    room += (1. - t) * texelFetch(uTex, ivec2(clamp(round(at + d * soft), lo, hi)), 0).b;
    all += 1. - t;
  }
  float a = 1. - (lamp + room) / (all * max(texelFetch(uTex, ivec2(at), 0).g, 1e-4));
  // к краю листа тень сходит на нет: иначе был бы виден его прямоугольник
  vec2 e = min(at - lo, hi - at) / (unit * .3);
  a *= smoothstep(0., 1., min(e.x, e.y));
  a = clamp((a - .012) * 1.02, 0., 1.) * uShadowTint.a;
  oColor = vec4(uShadowTint.rgb * a, a);
}`;

// ─────────────────────────── живой рендер ───────────────────────────

export const MAX_BONES = 40;

const LIVE_BONES = `
uniform vec4 uBones[${MAX_BONES * 3}];
vec3 bonePoint(int b, vec3 p){
  vec4 q = vec4(p, 1.);
  return vec3(dot(uBones[b * 3], q), dot(uBones[b * 3 + 1], q), dot(uBones[b * 3 + 2], q));
}
vec3 boneDir(int b, vec3 n){
  return normalize(vec3(dot(uBones[b * 3].xyz, n), dot(uBones[b * 3 + 1].xyz, n), dot(uBones[b * 3 + 2].xyz, n)));
}
`;

export const LIVE_DEPTH_VERT = `${HEAD}${ITEM_VERT}${LIVE_BONES}
uniform vec3 uLx, uLy, uLz;
uniform vec4 uFrame;       // центр и радиус предмета
void main(){
  vec3 d = bonePoint(int(aPart + .5), aPos) - uFrame.xyz;
  vec3 q = vec3(dot(d, uLx), dot(d, uLy), dot(d, uLz)) / uFrame.w;
  gl_Position = vec4(q.xy, -q.z * .5, 1.);
}`;

export const LIVE_VERT = `${HEAD}${ITEM_VERT}${LIVE_BONES}${PROJECT}
uniform vec4 uTile;        // начало координат в пикселях и масштаб
uniform sampler2D uAoMap;
uniform int uAoWidth;
uniform int uAoBase;
out vec3 vP; out vec3 vQ; out vec3 vN; out vec4 vCol; out vec4 vMat; out float vAo;
void main(){
  int b = int(aPart + .5);
  vec3 p = bonePoint(b, aPos);
  vP = p; vQ = aLoc; vN = boneDir(b, aNrm); vCol = aCol; vMat = aMat;
  int i = gl_VertexID + uAoBase;
  vAo = texelFetch(uAoMap, ivec2(i % uAoWidth, i / uAoWidth), 0).r;
  vec2 px = vec2(uTile.x + dot(p, uRight) * uTile.z, uTile.y - dot(p, uUp) * uTile.z);
  gl_Position = project(px, dot(p, uFwd));
}`;

const LIVE_SHADOW = `
uniform sampler2DShadow uKeyMap;
uniform vec3 uLx, uLy, uLz;
uniform vec4 uFrame;
uniform vec4 uMapTile;     // сдвиг и доля листа теней
const vec2 DISK[12] = vec2[](
  vec2(-.326,-.406), vec2(-.840,-.074), vec2(-.696,.457), vec2(-.203,.621), vec2(.962,-.195), vec2(.473,-.480),
  vec2(.519,.767), vec2(.185,-.893), vec2(.507,.064), vec2(.896,.412), vec2(-.322,-.933), vec2(-.792,-.598));
float softLit(vec3 p, float spread, float bias){
  vec3 d = p - uFrame.xyz;
  vec3 q = vec3(dot(d, uLx), dot(d, uLy), dot(d, uLz)) / uFrame.w;
  if (max(abs(q.x), abs(q.y)) > .985) return 1.;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853;
  mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
  float sum = 0.;
  for (int i = 0; i < 12; i++) {
    vec2 o = m * DISK[i] * spread / uFrame.w;
    vec2 uv = clamp((q.xy + o) * .5 + .5, .004, .996) * uMapTile.zw + uMapTile.xy;
    sum += texture(uKeyMap, vec3(uv, .5 - .25 * q.z - bias / uFrame.w));
  }
  return sum / 12.;
}
`;

export const LIVE_FRAG = `${HEAD}${MATERIALS}${LIVE_SHADOW}
uniform vec3 uSH[9];
uniform float uExposure;
uniform float uFade;
${TONE}
in vec3 vP; in vec3 vQ; in vec3 vN; in vec4 vCol; in vec4 vMat; in float vAo;
out vec4 oColor;
vec3 sky(vec3 n){
  return max(vec3(0.), uSH[0] * .282095 + uSH[1] * .488603 * n.y + uSH[2] * .488603 * n.z + uSH[3] * .488603 * n.x
    + uSH[4] * 1.092548 * n.x * n.y + uSH[5] * 1.092548 * n.y * n.z + uSH[6] * .315392 * (3. * n.z * n.z - 1.)
    + uSH[7] * 1.092548 * n.x * n.z + uSH[8] * .546274 * (n.x * n.x - n.y * n.y));
}
void main(){
  vec3 n = normalize(vN);
  if (dot(n, uView) < 0.) n = -n;
  Surf s = surface(vCol, vMat, vQ, vP, n);
  float g = dot(n, uLz);
  float vk = g > 0. ? softLit(vP + n * .012, .03, .008) * smoothstep(0., .12, g) : 0.;
  float nk = mix(max(dot(s.n, uLz), 0.), dot(s.n, uLz) * .5 + .5, s.soft);
  float under = mix(.35, 1., smoothstep(0., .45, vP.z));
  vec3 diffuse = uKeyColor * nk * vk + sky(s.n) * vAo + uBounce * (.62 - .38 * s.n.z) * under;
  vec3 c = tone(shade(s, diffuse, vk, vAo));
  oColor = vec4(c, 1.) * uFade;
}`;

/** Тень живого предмета на земле */
export const LIVE_GROUND_VERT = `${HEAD}${PROJECT}
uniform vec4 uTile;
uniform vec4 uTileRect;
out vec3 vP;
void main(){
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec2 px = mix(uTileRect.xy, uTileRect.zw, c);
  vP = vec3((px.x - uTile.x) / uTile.z, (uTile.y - px.y) / uTile.z / uUp.y, uTile.w);
  gl_Position = project(px, -5.);
}`;

export const LIVE_GROUND_FRAG = `${HEAD}${LIVE_SHADOW}
uniform vec4 uShadowTint;
uniform float uFade;
in vec3 vP;
out vec4 oColor;
void main(){
  // чем дальше от опоры, тем шире полутень: два слоя — плотный у колёс и широкий вокруг
  float near = 1. - softLit(vP, .05, .002);
  float wide = 1. - softLit(vP, .17, .002);
  float a = clamp(near * .46 + wide * .34, 0., 1.) * uShadowTint.a * uFade;
  oColor = vec4(uShadowTint.rgb * a, a);
}`;

/** Затенение вершин: каждая вершина — точка в текстуре, по одному лучу неба за проход */
export const AO_VERT = `${HEAD}${ITEM_VERT}
uniform vec3 uLx, uLy, uLz;
uniform vec4 uFrame;
uniform sampler2DShadow uKeyMap;
uniform int uAoWidth;
uniform int uAoBase;
uniform vec2 uAoSize;
flat out vec2 vSum;
void main(){
  float g = dot(aNrm, uLz);
  vec3 d = aPos + aNrm * .02 - uFrame.xyz;
  vec3 q = vec3(dot(d, uLx), dot(d, uLy), dot(d, uLz)) / uFrame.w;
  float v = g > 0. ? texture(uKeyMap, vec3(q.xy * .5 + .5, .5 - .25 * q.z - .006 / uFrame.w)) : 0.;
  vSum = vec2(v * max(g, 0.), max(g, 0.));
  int i = gl_VertexID + uAoBase;
  gl_Position = vec4((vec2(float(i % uAoWidth), float(i / uAoWidth)) + .5) / uAoSize * 2. - 1., 0., 1.);
  gl_PointSize = 1.;
}`;

export const AO_FRAG = `${HEAD}
flat in vec2 vSum;
out vec4 oColor;
void main(){ oColor = vec4(vSum, 0., 1.); }`;

export const AO_RESOLVE_FRAG = `${HEAD}
uniform sampler2D uTex;
uniform float uMarks;
out vec4 oColor;
void main(){
  // в прозрачности — отметки: одна от чистого буфера и по одной от каждого луча
  vec4 c = texelFetch(uTex, ivec2(gl_FragCoord.xy), 0);
  // сюда лучей не посылали: это вершины других моделей
  if (c.a < 1.5) discard;
  float a = c.g > 0. ? c.r / c.g : 1.;
  // погасший зелёный значит «дошли все лучи»: видеокарта и правда работала
  oColor = vec4(a, abs(c.a - uMarks) < .5 ? 0. : 1., a, 1.);
}`;
