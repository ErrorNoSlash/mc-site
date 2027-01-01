/*the small programs the graphics card runs for the meadow (meadow.js), after "Still Sunset Meadow" by Originkit*/

// random numbers and soft noise
const glslNoise = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

// the light of the hour and the haze, shared by the blocks and the ground
const glslLight = `
uniform vec3 uGlow;
uniform vec3 uLight;
uniform float uKeyDir;
uniform vec3 uHazeA;
uniform vec3 uHazeB;
uniform float uHazeK;
uniform vec2 uSunNdc;
uniform float uAspect;
float sunNear(vec2 ndc) { return exp(-length((ndc - uSunNdc) * vec2(uAspect, 1.0)) * 1.3); }
vec3 hazeOf(vec3 col, float depth, float sunP) {
    float fog = 1.0 - exp(-depth * uHazeK);
    return mix(col, mix(uHazeA, uHazeB, sunP), fog);
}
`;

// one block: wind and mouse lean the grass, uTurn turns it to the camera
const voxelVertex = `
attribute vec3 aCenter;
attribute vec3 aSize;
attribute vec4 aColor;
attribute vec4 aBend;
uniform float uTime;
uniform float uWind;
uniform float uAspect;
uniform sampler2D uPush;
uniform vec2 uTurn;
varying vec3 vColor;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vSize;
varying float vTip;
varying float vKind;
varying float vDepth;
varying vec3 vClip;
varying vec3 vView;
vec3 turned(vec3 p) { return vec3(p.x * uTurn.x - p.z * uTurn.y, p.y, p.x * uTurn.y + p.z * uTurn.x); }
void main() {
    float kind = aBend.w;
    vec3 p = aCenter + position * aSize;
    vN = normal;
    // a bush: one plane, turned around its middle
    if (kind > 5.5) {
        vec2 turn = vec2(cos(aBend.x), sin(aBend.x));
        p.xz = aCenter.xz + position.x * aSize.x * turn;
        vN = vec3(-turn.y, 0.0, turn.x);
    }
    if (kind < 1.5 && aBend.z > 0.0) {
        float h = aBend.z;
        vec2 r = aBend.xy;
        float s = sin(uTime * 0.7 - r.x * 0.32 - r.y * 0.04);
        float gust = s > 0.0 ? s * s * s : 0.0;
        float sway = sin(uTime * 2.1 + r.x * 3.7 + r.y * 2.9);
        float lean = uWind * (0.11 * gust + 0.022 * sway);
        vec4 rc = projectionMatrix * viewMatrix * vec4(turned(vec3(r.x, h, r.y)), 1.0);
        lean += texture2D(uPush, rc.xy / rc.w * 0.5 + 0.5).r;
        p.x += lean * h;
        p.y -= 0.5 * lean * lean * h;
    }
    vec4 mv = viewMatrix * vec4(turned(p), 1.0);
    gl_Position = projectionMatrix * mv;
    vColor = aColor.rgb;
    vTip = aColor.a;
    vKind = kind;
    vLocal = position;
    vSize = aSize;
    vDepth = -mv.z;
    vClip = gl_Position.xyw;
    vView = p + viewMatrix[3].xyz;
}
`;

// the colour of a block
const voxelFragment = `
uniform vec3 uRim;
uniform float uRimK;
uniform vec3 uCloudLight;
uniform float uCloudWhite;
uniform vec3 uDirt;
uniform vec3 uDirt2;
uniform vec3 uTurf;
uniform vec3 uTurf2;
uniform vec3 uBarkMid;
uniform sampler2D uBark;
uniform sampler2D uLeaves;
uniform sampler2D uBush;
varying vec3 vColor;
varying vec3 vN;
varying vec3 vLocal;
varying vec3 vSize;
varying float vTip;
varying float vKind;
varying float vDepth;
varying vec3 vClip;
varying vec3 vView;
${glslNoise}
${glslLight}
// bark: a drawn picture, four logs high before it repeats
vec4 barkAt(vec2 uv) { return texture2D(uBark, (vec2(mod(floor(uv.x * 16.0), 16.0), mod(floor((uv.y + vTip) * 16.0), 64.0)) + 0.5) / vec2(16.0, 64.0)); }
void main() {
    vec3 n = vN;
    vec3 col = vColor;
    float sunP = sunNear(vClip.xy / vClip.z);
    // a bush: pixels as big as those of the leaves, lighter to the top and to the sun
    if (vKind > 5.5) {
        vec4 leaf = texture2D(uBush, (floor((vLocal.xy + 0.5) * vec2(32.0, 28.0)) + vec2(0.5, 2.5)) / 32.0);
        if (leaf.a < 0.5) discard;
        float toSun = 0.5 + 0.5 * n.x * uKeyDir;
        float light = mix(0.55, 0.95, vLocal.y + 0.5) * mix(0.8, 1.15, toSun);
        vec3 warm = mix(vec3(1.0), uGlow * 1.3, toSun * 0.45 + sunP * 0.3);
        gl_FragColor = vec4(hazeOf(col * mix(0.8, leaf.r * 1.5, 1.0 - smoothstep(24.0, 60.0, vDepth)) * light * warm * uLight, vDepth, sunP), 1.0);
        return;
    }
    // leaves and bark: 16 by 16 pixels, the same on every block like in the game
    if (vKind > 3.5) {
        vec3 lp = vLocal + 0.5;
        vec2 uv = abs(n.y) > 0.5 ? lp.xz : (abs(n.x) > 0.5 ? lp.zy : lp.xy);
        vec2 tx = floor(min(uv, 0.999) * 16.0);
        float near = 1.0 - smoothstep(24.0, 60.0, vDepth);
        // the side of the low sun is warm and light, the other one in its own shade
        float toSun = abs(n.x) > 0.5 ? 0.5 + 0.5 * n.x * uKeyDir : 0.0;
        float light = n.y > 0.5 ? 0.95 : n.y < -0.5 ? 0.45 : abs(n.x) > 0.5 ? mix(0.5, 1.05, toSun) : 0.72;
        vec3 warm = mix(vec3(1.0), uGlow * 1.3, max(n.y, 0.0) * 0.3 + toSun * 0.6 + sunP * 0.3);
        float shade;
        if (vKind < 4.5) {
            // drawn leaves; the sides inside a crown are dark
            float bit = n.x > 0.5 ? 0.0 : n.x < -0.5 ? 1.0 : n.y > 0.5 ? 2.0 : n.y < -0.5 ? 3.0 : 4.0;
            bool isCovered = mod(floor(vTip / exp2(bit) + 0.01), 2.0) > 0.5;
            vec4 leaf = texture2D(uLeaves, (tx + 0.5) / 16.0);
            // you look through the outside into the dark of the crown
            if (!isCovered && leaf.a < 0.5 && vTip < 31.5) discard;
            shade = leaf.r * 1.5;
            if (isCovered) light *= 0.36;
        } else {
            // up close the grooves lie deeper than the ridges: the look goes on into the wood until it hits something
            vec4 bark = barkAt(uv);
            float deep = 0.05 * (1.0 - smoothstep(16.0, 30.0, vDepth));
            if (deep > 0.001 && abs(n.y) < 0.5) {
                vec2 slide = vec2(abs(n.x) > 0.5 ? vView.z : vView.x, vView.y) / max(-dot(vView, n), 0.05);
                float at = 0.0;
                for (int i = 0; i < 12; i++) {
                    if (at >= (1.0 - bark.a) * deep) break;
                    at += deep / 12.0;
                    bark = barkAt(uv + slide * at);
                }
                // a higher pixel above or on the side of the sun gives shade, a lower one leaves an edge of light
                vec2 hit = uv + slide * at;
                float beside = abs(n.x) > 0.5 ? 1.0 : uKeyDir < 0.0 ? -1.0 : 1.0;
                light *= 1.0 + 0.18 * (bark.a - barkAt(hit + vec2(beside / 16.0, 0.0)).a) + 0.12 * (bark.a - barkAt(hit + vec2(0.0, 1.0 / 16.0)).a);
                // the side of a ridge
                if (at - (1.0 - bark.a) * deep > deep / 10.0) light *= 0.85;
            }
            col = mix(uBarkMid, bark.rgb, near);
            gl_FragColor = vec4(hazeOf(col * light * warm * uLight, vDepth, sunP), 1.0);
            return;
        }
        col *= mix(0.8, shade, near) * light;
        gl_FragColor = vec4(hazeOf(col * warm * uLight, vDepth, sunP), 1.0);
        return;
    }
    if (vKind > 2.5) {
        col = mix(col, vec3(1.0), uCloudWhite);
        vec3 top = mix(col, vec3(1.0), 0.45);
        vec3 under = col * mix(vec3(0.88, 0.66, 0.56), vec3(0.86, 0.88, 0.94), uCloudWhite);
        float lit = 0.5 + 0.5 * n.x * uKeyDir;
        if (n.y < -0.5) col = under;
        else if (abs(n.x) > 0.5) col = mix(mix(col, under, 0.5), mix(col, top, 0.4), lit);
        else col = mix(mix(col, under, 0.3), mix(col, top, 0.3), vLocal.y + 0.5);
        gl_FragColor = vec4(mix(col * uCloudLight, uHazeA, 0.08), 1.0);
        return;
    }
    if (vKind > 1.5) {
        vec3 lp = (vLocal + 0.5) * vSize * vTip;
        vec2 uv = abs(n.y) > 0.5 ? lp.xz : (abs(n.x) > 0.5 ? lp.zy : lp.xy);
        vec2 tx = floor(uv);
        float hs = h21(tx + n.xz * 31.0);
        float lip = 1.0 + floor(h21(vec2(tx.x, 7.0)) * 2.5);
        bool turf = n.y > 0.5 || (vSize.y * vTip - lp.y) < lip;
        col = turf ? mix(uTurf, uTurf2, hs) : mix(uDirt, uDirt2, hs);
    }
    float side = abs(n.x) > 0.5 ? 0.5 + 0.5 * n.x * uKeyDir : 0.0;
    float face = n.y > 0.5 ? 0.95 : (abs(n.x) > 0.5 ? mix(0.55, 0.88, side) : 0.68);
    col *= face;
    col = mix(col, col * uGlow * 1.3, max(n.y, 0.0) * 0.2 + side * 0.25);
    col *= uLight;
    if (vKind < 0.5) col += uRim * uRimK * pow(vTip, 2.0) * (0.04 + 0.3 * sunP + 0.5 * smoothstep(5.0, 25.0, vDepth));
    gl_FragColor = vec4(hazeOf(col, vDepth, sunP), 1.0);
}
`;

// the ground
const groundVertex = `
uniform vec2 uTurn;
varying vec3 vW;
varying float vDepth;
varying vec3 vClip;
void main() {
    vec4 wp = vec4(position, 1.0);
    vW = vec3(wp.x * uTurn.x - wp.z * uTurn.y, wp.y, wp.x * uTurn.y + wp.z * uTurn.x);
    vec4 mv = viewMatrix * wp;
    gl_Position = projectionMatrix * mv;
    vDepth = -mv.z;
    vClip = gl_Position.xyw;
}
`;

const groundFragment = `
uniform float uTile;
uniform vec3 uGDark;
uniform vec3 uGMid;
uniform vec3 uGFar;
uniform vec3 uDapple;
varying vec3 vW;
varying float vDepth;
varying vec3 vClip;
${glslNoise}
${glslLight}
void main() {
    float d = vDepth;
    vec2 cell = floor(vW.xz / uTile);
    float hs = h21(cell);
    float chk = mod(cell.x + cell.y, 2.0);
    vec3 tile = mix(uGDark, uGMid, chk * 0.45 + hs * 0.55);
    float dap = smoothstep(0.5, 0.68, vn(cell * 0.16 + 11.0));
    tile = mix(tile, uDapple * (0.75 + 0.45 * hs), dap * 0.6);
    vec3 far = mix(uGMid, uGFar, smoothstep(3.0, 30.0, d));
    vec3 col = mix(far, tile, clamp(1.4 - d / 14.0, 0.0, 1.0));
    col = mix(col, col * uGlow * 1.3, 0.25) * uLight;
    float sunP = sunNear(vClip.xy / vClip.z);
    gl_FragColor = vec4(hazeOf(col, vDepth, sunP), 1.0);
}
`;

// one triangle over the whole picture
const screenVertex = `
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// the sky with the square sun, moon and stars
const skyFragment = `
uniform float uAspect;
uniform float uHy;
uniform vec3 uTop;
uniform vec3 uHor;
uniform vec3 uGlow;
uniform vec3 uSun;
uniform vec2 uSunPos;
uniform float uSunSize;
uniform float uSunK;
uniform vec2 uMoonPos;
uniform float uMoonK;
uniform float uGold;
uniform float uNight;
uniform float uTime;
uniform float uClock;
uniform float uPan;
varying vec2 vUv;
${glslNoise}
void main() {
    vec2 p = vec2(vUv.x * uAspect, 1.0 - vUv.y);
    float t = clamp(p.y / uHy, 0.0, 1.0);
    vec3 peach = mix(mix(uTop, uHor, 0.5), uGlow, 0.12 * uGold);
    vec3 c = mix(uTop, peach, smoothstep(0.0, 0.42, t));
    c = mix(c, uHor, smoothstep(0.5, 0.95, t));
    c = mix(c, c * vec3(0.95, 0.97, 1.06), (1.0 - t) * vUv.x * 0.7 * uGold);
    vec2 q = p - uSunPos;
    float g1 = exp(-dot(q * vec2(4.0, 6.0), q * vec2(4.0, 6.0)));
    float g2 = exp(-length(q * vec2(1.6, 3.0)) * 3.2);
    float pinkB = smoothstep(0.62, 0.8, t) * (1.0 - smoothstep(0.9, 1.0, t)) * smoothstep(0.25, 0.9, vUv.x) * uGold;
    c = mix(c, mix(uHor, vec3(0.96, 0.56, 0.58), 0.45), pinkB * 0.6);
    c = mix(c, uGlow, clamp((g1 * 0.45 + g2 * 0.3) * uSunK, 0.0, 1.0));
    c = mix(c, mix(uGlow, uSun, 0.6), exp(-length(q * vec2(1.0, 1.7)) * 13.0) * 0.6 * uSunK);
    vec2 sg = p * 110.0;
    vec2 cell = floor(sg);
    float hs = h21(cell);
    vec2 sd = abs(fract(sg) - (vec2(h21(cell + 3.1), h21(cell + 7.7)) * 0.6 + 0.2));
    float star = step(0.982, hs) * step(max(sd.x, sd.y), 0.07 + 0.09 * h21(cell + 1.7));
    star *= 0.55 + 0.45 * sin(uClock * (1.5 + hs * 3.0) + hs * 40.0);
    c += vec3(0.92, 0.95, 1.0) * star * uNight * (1.0 - smoothstep(0.55, 0.95, t));
    vec2 sp = vec2((p.x + uPan) * 1.3 + uTime * 0.004, p.y * 15.0);
    float n = fbm(sp + fbm(sp * 0.5) * 1.6);
    float band = smoothstep(0.12, 0.3, t) * (1.0 - smoothstep(0.86, 1.0, t));
    vec3 wisp = mix(mix(uHor, vec3(1.0, 0.88, 0.8), 0.45), uGlow, g2);
    c = mix(c, wisp, smoothstep(0.55, 0.8, n) * band * 0.4 * (1.0 - 0.7 * uNight));
    vec2 mq = p - uMoonPos;
    vec2 msq = abs(mq) - vec2(uSunSize * 0.42);
    float mbox = max(msq.x, msq.y);
    float moonM = (1.0 - smoothstep(-0.0015, 0.0015, mbox)) * uMoonK;
    float sea = step(0.7, h21(floor((mq / (uSunSize * 0.84) + 0.5) * 6.0) + 5.0)) * 0.16;
    c += vec3(0.55, 0.65, 1.0) * exp(-max(mbox, 0.0) / 0.03) * 0.25 * uMoonK;
    c = mix(c, vec3(0.9, 0.93, 1.0) - sea, moonM);
    vec2 sq = abs(q) - vec2(uSunSize * 0.5);
    float box = max(sq.x, sq.y);
    float sunM = 1.0 - smoothstep(-0.0015, 0.0015, box);
    c += uGlow * exp(-max(box, 0.0) / 0.014) * 0.35 * uSunK;
    c = mix(c, uSun, sunM);
    c = mix(c, mix(uHor, uGlow, 0.5), step(uHy, p.y));
    c += (h21(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(c, 1.0);
}
`;

// blurs a layer in one direction
const blurFragment = `
uniform sampler2D tMap;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
    vec4 s = vec4(0.0);
    float w = 0.0;
    for (int i = -6; i <= 6; i++) {
        float fi = float(i);
        float k = exp(-fi * fi / 18.0);
        s += texture2D(tMap, vUv + uStep * fi) * k;
        w += k;
    }
    gl_FragColor = s / w;
}
`;

// puts a layer over the picture
const copyFragment = `
uniform sampler2D tMap;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(tMap, vUv); }
`;

// the glow of the sun, its rays and darker corners
const postFragment = `
uniform float uAspect;
uniform float uHy;
uniform vec2 uSunPos;
uniform vec2 uMoonPos;
uniform float uMoonK;
uniform vec3 uGlow;
uniform float uGlowK;
uniform vec2 uSunNdc;
uniform float uTime;
varying vec2 vUv;
void main() {
    vec2 p = vec2(vUv.x * uAspect, 1.0 - vUv.y);
    vec2 q = p - uSunPos;
    float r = length(q * vec2(0.8, 1.0));
    float g = 0.16 * exp(-r * r / 0.004) + 0.1 * exp(-r / 0.14)
            + 0.1 * exp(-abs(p.y - uHy) / 0.025) * exp(-abs(q.x) / 0.35) * exp(-max(abs(q.y) - 0.08, 0.0) / 0.1);
    vec2 l = abs(vUv * 2.0 - 1.0 - uSunNdc) * vec2(uAspect, 1.0) * 0.5;
    float fan = l.x / (2.2 + uSunNdc.y - vUv.y * 2.0);
    float rays = 0.5 + 0.5 * sin(fan * 10.0 + uTime * 0.06) * sin(fan * 17.0 - uTime * 0.04);
    g += exp(-l.x / 0.6) * 0.06 * exp(-l.y / 0.16) + 0.22 * rays * exp(-l.x / 0.8 - l.y / 0.6);
    vec2 mq = p - uMoonPos;
    float mr = length(mq);
    float gm = (0.16 * exp(-mr * mr / 0.003) + 0.05 * exp(-mr / 0.1)) * uMoonK;
    vec3 glow = uGlow * g * uGlowK + vec3(0.55, 0.65, 1.0) * gm;
    vec2 v = vUv - 0.5;
    float vig = smoothstep(0.35, 0.95, length(v * vec2(1.0, 1.15)) * 1.2) * 0.14;
    gl_FragColor = vec4(glow * (1.0 - vig) + vec3(0.12, 0.03, 0.0) * vig, vig);
}
`;
