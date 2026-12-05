// まとめた版：「降らせる」（最初の見せ場）と「置く」（手で遊ぶ所）を 1 つのページに。
// 同じ東京ドームでつなぐ：テレビの「東京ドーム○杯分（かさ）」が降る、「○個分（広さ）」が置く。
// 前の 2 本は alpha.html（main.js）と oku.html（oku.js）に残してある。公開版（web/）は読むだけ。
//   ?line=0 … 墨の輪郭なし   ?mj=1 … メジャーくんの 1 枚目の絵
import * as THREE from 'three';
import * as SND from './audio.js';
import { loadTown, localFrame, getIndex, muniAt, coveredCodes } from './tiles.js';
import { loadMejaa } from './mejaa3.js';
import { byId as MJA } from './mejaa3_actions.js';
import { LINES } from './lines.js';
import { loadViews } from './mejaa4.js';

const PAPER = '#F3EFE6', INK = '#16181B', TAPE = '#F1C232', RED = '#C8372B', SUB = '#66625A', SKY = '#EDF1F2', WHITE = '#FBF8F1';
const F_NUM = 'Oswald, "Zen Kaku Gothic New", sans-serif';
const F_JP = '"Zen Kaku Gothic New", "Yu Gothic UI", "Hiragino Sans", sans-serif';
const QS = new URLSearchParams(location.search);
let OUTLINE = QS.get('line') !== '0';
const NOMAP = QS.has('nomap');   // 動画の撮影用（12-02）：読んだ街では、下の地図（町名の字が入っている）を出さない
let fogK = 1;   // 撮影用（12-02）：霧の始まりと終わりを遠くへ（__proto.fog）。長い道ぜんぶを引いて撮る時
let camOv = null;   // 撮影用：カメラの位置と見る点を外から決める（__proto.cam2）
const UNAME = QS.get('uname') || null;   // 動画の撮影用（12-02）：選んだ家の呼び名（?uname=自宅）。ふだんは「この家」「あの家」
const OLDFURU = QS.has('oldfuru');   // 見比べ用：今までの降らせる（端数の 1 軒を踏んで切る場面・見上げる回り込みあり）
const PUSHV = QS.has('push');   // 見比べ用：降らせるの終わりに、最後の 1 軒をメジャー君が押し込む（11-29 昼の形）。既定は、止めずに降って着いたら数
const DEV = QS.has('dev');      // 見比べ用の切り替えの字を画面に出す
const GO = 0.8;                 // 明示的な再生操作から動き出すまでの間（秒）
const WAIT = 1e9;               // 選んだ直後は自動再生せず、待機画面で止める（右下の実行ボタンで開始）
let ACT = QS.get('act') !== '0';   // メジャー君の新しい動き（体ごと場面に入る）。false＝今までの動き。見比べ用
const rad = (d) => d * Math.PI / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeIn = (t) => Math.pow(clamp(t, 0, 1), 2.2);
const outBack = (t, s = 1.7) => { t = clamp(t, 0, 1) - 1; return t * t * ((s + 1) * t + s) + 1; };
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const fmt = (n) => Math.round(n).toLocaleString('ja-JP');
const showErr = (e) => { document.getElementById('err').textContent = String(e?.stack || e); };
addEventListener('error', (e) => showErr(e.error || e.message));
addEventListener('unhandledrejection', (e) => showErr(e.reason));

// ====== 1. 描く土台：色の絵＋線のための絵（面の向き・物の番号）→ 重ねる ======
const glc = document.getElementById('gl'), uic = document.getElementById('ui'), ui = uic.getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: glc, antialias: false, powerPreference: 'high-performance' });
renderer.autoClear = false;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
const LITE = matchMedia('(pointer: coarse)').matches || QS.has('touch');   // ?touch：指の端末として扱う（確かめ用。横向きのスマホを PC の画面で見る時）
const scene = new THREE.Scene();
const cPaper = new THREE.Color(PAPER), cSky = new THREE.Color(SKY), cBg = new THREE.Color(PAPER);
scene.fog = new THREE.Fog(PAPER, 620, 1700);
const camera = new THREE.PerspectiveCamera(26, 1, 5, 8000);
const SUN_AZ = 218, SUN_EL = 42;
const sunDir = new THREE.Vector3(Math.sin(rad(SUN_AZ)) * Math.cos(rad(SUN_EL)), Math.sin(rad(SUN_EL)), -Math.cos(rad(SUN_AZ)) * Math.cos(rad(SUN_EL)));
scene.add(new THREE.HemisphereLight('#ffffff', '#cdcbc2', Math.PI * 0.82));
const sun = new THREE.DirectionalLight('#ffffff', Math.PI * 0.18 / Math.sin(rad(SUN_EL)));
sun.castShadow = true; sun.shadow.mapSize.set(LITE ? 2048 : 4096, LITE ? 2048 : 4096);
Object.assign(sun.shadow.camera, { left: -680, right: 680, top: 680, bottom: -680, near: 200, far: 3800 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.7; sun.shadow.radius = 2.8;
scene.add(sun, sun.target);

const gMat = new THREE.ShaderMaterial({
  uniforms: { uPxPerM: { value: 1 }, uUnit: { value: 7 } },
  vertexShader: `
    attribute float aId; uniform float uPxPerM, uUnit; varying vec3 vN; varying float vId; varying float vW;
    void main() {
      vec4 p = vec4(position, 1.0); vec3 n = normal;
      #ifdef USE_INSTANCING
        p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      vec4 mv = modelViewMatrix * p; vN = normalMatrix * n; vId = aId;
      #ifdef USE_INSTANCING
        vW = smoothstep(3.0, 9.0, uPxPerM * uUnit / max(-mv.z, 1.0));   // 小さく見える家は線を薄く
      #else
        vW = 1.0;
      #endif
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `varying vec3 vN; varying float vId; varying float vW;
    void main() { vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; gl_FragColor = vec4(n.xy * 0.5 + 0.5, vId, vW); }`,
  side: THREE.DoubleSide, blending: THREE.NoBlending,
});
const compMat = new THREE.ShaderMaterial({
  uniforms: {
    tColor: { value: null }, tG: { value: null }, tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uR: { value: 1 }, uEdge: { value: 1 },
    uInk: { value: new THREE.Vector3(0x16 / 255, 0x18 / 255, 0x1B / 255) }, uNear: { value: 5 }, uFar: { value: 8000 }, uFade: { value: new THREE.Vector2(600, 1600) }, uVeil: { value: 0 },
    uPaper: { value: new THREE.Vector3(0xF3 / 255, 0xEF / 255, 0xE6 / 255) },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tColor, tG, tDepth; uniform vec2 uTexel, uFade; uniform float uR, uNear, uFar, uVeil, uEdge; uniform vec3 uInk, uPaper; varying vec2 vUv;
    vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
    float lin(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
    void main() {
      vec2 o = uTexel * uR;
      vec4 a = texture2D(tG, vUv + vec2(o.x, o.y)), b = texture2D(tG, vUv - vec2(o.x, o.y));
      vec4 c = texture2D(tG, vUv + vec2(-o.x, o.y)), d = texture2D(tG, vUv + vec2(o.x, -o.y));
      float idE = step(0.5 / 255.0, max(abs(a.b - b.b), abs(c.b - d.b)));
      float nE = smoothstep(0.16, 0.30, max(length(a.rg - b.rg), length(c.rg - d.rg)));
      float w = min(min(a.a, b.a), min(c.a, d.a));
      float dist = lin(texture2D(tDepth, vUv).x);
      float edge = max(idE, nE) * w * (1.0 - smoothstep(uFade.x, uFade.y, dist)) * uEdge;
      vec3 col = toSRGB(texture2D(tColor, vUv).rgb);
      col = mix(col, uInk, edge * 0.9);
      col = mix(col, uPaper, uVeil);
      gl_FragColor = vec4(col, 1.0);
    }`,
  depthTest: false, depthWrite: false,
});
const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), compMat));

let W = 0, H = 0, PR = 1, UPR = 1, forced = null, rtColor = null, rtG = null;
function resize() {
  W = forced ? forced.w : innerWidth; H = forced ? forced.h : innerHeight;
  const dpr = forced?.pr ?? Math.min(devicePixelRatio || 1, 2);
  PR = Math.min(dpr * (LITE ? 1 : 1.5), 3); UPR = Math.max(dpr, 1);
  const st = document.getElementById('stage'); st.style.width = forced ? W + 'px' : '100%'; st.style.height = forced ? H + 'px' : '100%';
  renderer.setPixelRatio(PR); renderer.setSize(W, H, false);
  uic.width = Math.round(W * UPR); uic.height = Math.round(H * UPR);
  rtColor?.dispose(); rtG?.dispose();
  rtColor = new THREE.WebGLRenderTarget(glc.width, glc.height, { samples: 4 });
  rtG = new THREE.WebGLRenderTarget(glc.width, glc.height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  rtG.depthTexture = new THREE.DepthTexture(glc.width, glc.height);
  camera.fov = H > W * 1.15 ? 36 : 26; camera.aspect = W / H; camera.updateProjectionMatrix();
  layout();
}

// ====== 2. 世界：平らな地面（国土地理院の淡色地図）と、PLATEAU の建物 ======
const data = await (await fetch('./data/city.json')).json();
const LAT0 = data.origin.lat, LON0 = data.origin.lon, M_LAT = 110946, M_LON = 111320 * Math.cos(rad(LAT0));   // tools/prep.py と同じ式
const tile2xy = (tx, ty, z) => { const n = 2 ** z, lon = tx / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI; return [(lon - LON0) * M_LON, (lat - LAT0) * M_LAT]; };
const xy2tile = (x, y, z) => { const lon = LON0 + x / M_LON, lat = LAT0 + y / M_LAT, n = 2 ** z; return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2 * n]; };
const ID_GROUND = 2 / 255;
const idAttr = (geo, id) => geo.setAttribute('aId', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(id), 1));
const polyCentroid = (r) => { let a = 0, cx = 0, cy = 0; for (let i = 0; i < r.length; i++) { const [x1, y1] = r[i], [x2, y2] = r[(i + 1) % r.length], c = x1 * y2 - x2 * y1; a += c; cx += (x1 + x2) * c; cy += (y1 + y2) * c; } a *= 0.5; return Math.abs(a) > 1e-9 ? [cx / (6 * a), cy / (6 * a)] : [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length]; };
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

const HALF = 1500;
{ const g = new THREE.PlaneGeometry(9000, 9000); g.rotateX(-Math.PI / 2); g.translate(0, -1.4, 0); idAttr(g, ID_GROUND); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#F2F1EC' })); m.receiveShadow = true; scene.add(m); }
// 紙の幕：「降らせる」の間は地図を紙の色で覆う（「置く」に替わると地図が浮かび上がる）
const veil = (() => { const g = new THREE.PlaneGeometry(9000, 9000); g.rotateX(-Math.PI / 2); g.translate(0, 0.08, 0); idAttr(g, ID_GROUND); const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: PAPER, transparent: true, depthWrite: false })); m.receiveShadow = true; m.renderOrder = -5; scene.add(m); return m; })();
let pending = 0;
const texLoader = new THREE.TextureLoader();
// 街（world）：今の文京区・千代田区（city.json）か、駅の名前で読んだ街（tiles.js の loadTown）。座標の原点は街ごと
function loadTile(w, tx, ty, z) {
  const tiles = w.tiles, key = `${z}/${tx}/${ty}`; if (tiles.has(key)) return;
  const [x0, y0] = w.tile2xy(tx, ty, z), [x1, y1] = w.tile2xy(tx + 1, ty + 1, z), y = z >= 18 ? 0 : -0.7;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, -y0, x1, y, -y0, x0, y, -y1, x1, y, -y1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2)); g.setIndex([0, 2, 1, 1, 2, 3]); g.computeVertexNormals(); idAttr(g, ID_GROUND);
  const mat = new THREE.MeshLambertMaterial({ color: '#ffffff' }), m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.visible = false; w.mapG.add(m);
  tiles.set(key, m); pending++;
  texLoader.load(`https://cyberjapandata.gsi.go.jp/xyz/pale/${key}.png`, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; mat.map = t; mat.needsUpdate = true; m.visible = true; pending--; }, undefined, () => { pending--; });
}
function ensureTiles(w, cx, cz, r, z, max = 1e9) {
  const [ax, ay] = w.xy2tile(cx - r, -cz + r, z), [bx2, by2] = w.xy2tile(cx + r, -cz - r, z), list = [];
  for (let tx = Math.floor(ax); tx <= Math.floor(bx2); tx++) for (let ty = Math.floor(ay); ty <= Math.floor(by2); ty++) if (!w.tiles.has(`${z}/${tx}/${ty}`)) { const [mx, my] = w.tile2xy(tx + 0.5, ty + 0.5, z); list.push([Math.hypot(mx - cx, -my - cz), tx, ty]); }
  list.sort((p, q) => p[0] - q[0]); let n = 0; for (const [, tx, ty] of list) { if (n++ >= max) break; loadTile(w, tx, ty, z); }
}
const tileNum = (lat, lon, z) => { const n = 2 ** z; return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(rad(lat)) + 1 / Math.cos(rad(lat))) / Math.PI) / 2 * n]; };
const tileLatLon = (tx, ty, z) => { const n = 2 ** z; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI, tx / n * 360 - 180]; };
const city = { kind: 'city', key: 'city', label: '文京区・千代田区 2025年度', tiles: new Map(), mapG: new THREE.Group(), tile2xy, xy2tile, traces: [], lim: HALF - 150,
  toLatLon: (x, z) => ({ lat: LAT0 - z / M_LAT, lon: LON0 + x / M_LON }), toXZ: (lat, lon) => ({ x: (lon - LON0) * M_LON, z: -(lat - LAT0) * M_LAT }) };
scene.add(city.mapG);
let Wd = city;
ensureTiles(city, 0, 0, HALF, 16);

const B = data.buildings, NB = B.length;
const domeRec = B.find((b) => b.name === '東京ドームシティー') ?? B.reduce((a, b) => (b.area > a.area ? b : a));
const bx = new Float32Array(NB), bz = new Float32Array(NB), bh = new Float32Array(NB);
const SELN = QS.has('bigtown') ? 256 : 128,   /* 撮影用（12-02）：?bigtown で、広い街（長い道）を読めるように 1 棟 1 マスの表を広げる */
  selData = new Uint8Array(SELN * SELN * 4), selTex = new THREE.DataTexture(selData, SELN, SELN, THREE.RGBAFormat, THREE.UnsignedByteType);   // 1 棟＝1 マス：R＝黄、G＝突き抜けた屋根の高さ（0.25 m 刻み）、B＝選んだ印
selTex.magFilter = selTex.minFilter = THREE.NearestFilter; selTex.needsUpdate = true;
const cleanRing = (r) => { const o = r.map(([x, y]) => [x, -y]); const a = o[0], b = o[o.length - 1]; if (o.length > 3 && Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6) o.pop(); return o; };
// 外形（x, z）を立ち上げた柱。bands：高さの区切り（階の線を出す時）
function prismInto(out, rings, ys, idFn, bi, noTop = false) {
  const tri = (a, b, c, n, id) => {
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2], e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    if ((e1y * e2z - e1z * e2y) * n[0] + (e1z * e2x - e1x * e2z) * n[1] + (e1x * e2y - e1y * e2x) * n[2] < 0) { const t = b; b = c; c = t; }
    out.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); out.nor.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]); out.ids.push(id, id, id); out.bids.push(bi, bi, bi);
  };
  const R = rings.filter((r) => r.length >= 3); if (!R.length) return;
  const contour = R[0].map(([x, z]) => new THREE.Vector2(x, z)), holes = R.slice(1).map((h) => h.map(([x, z]) => new THREE.Vector2(x, z)));
  let tris = []; try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch { tris = []; }
  const all = contour.concat(...holes), yt = ys[ys.length - 1];
  if (!noTop) for (const [i, j, k] of tris) tri([all[i].x, yt, all[i].y], [all[j].x, yt, all[j].y], [all[k].x, yt, all[k].y], [0, 1, 0], idFn(ys.length - 2));
  R.forEach((ring, ri) => {
    let A = 0; for (let i = 0; i < ring.length; i++) { const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length]; A += x1 * z2 - x2 * z1; }
    const sg = (A > 0 ? 1 : -1) * (ri ? -1 : 1);
    for (let i = 0; i < ring.length; i++) {
      const [x1, z1] = ring[i], [x2, z2] = ring[(i + 1) % ring.length]; const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz); if (len < 0.05) continue;
      const n = [dz / len * sg, 0, -dx / len * sg];
      for (let k = 0; k < ys.length - 1; k++) { tri([x1, ys[k], z1], [x2, ys[k], z2], [x2, ys[k + 1], z2], n, idFn(k)); tri([x1, ys[k], z1], [x2, ys[k + 1], z2], [x1, ys[k + 1], z1], n, idFn(k)); }
    }
  });
}
const geoFrom = (o, withBid) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3)); g.setAttribute('aId', new THREE.Float32BufferAttribute(o.ids, 1)); if (withBid) g.setAttribute('aBid', new THREE.Float32BufferAttribute(o.bids, 1)); return g; };
// 建物の材料（どの街でも同じ）：入った建物は黄、突き抜けた所（屋根の高さ）に赤い線、選んだ建物は濃い黄
const bMat = new THREE.MeshLambertMaterial({ color: '#FFFFFF' });
// 突き抜けの赤い線は壁だけ（屋根の面が丸ごと赤くならないよう、高さの変わる面だけ）。黄色は「置いたドームの外形の中」の部分だけに塗る（長い建物が殻の横からはみ出して黄色く見えないように）。外形は下の 3 章で描く
const maskU = { uMask: { value: null }, uDome: { value: new THREE.Vector2() }, uMaskS: { value: 240 }, uYelK: { value: 1 } };
bMat.onBeforeCompile = (sh) => {
  sh.uniforms.uSel = { value: selTex }; sh.uniforms.uYellow = { value: new THREE.Color(TAPE) }; sh.uniforms.uRed = { value: new THREE.Color(RED) }; sh.uniforms.uDeep = { value: new THREE.Color('#E39A12') }; Object.assign(sh.uniforms, maskU);
  sh.vertexShader = 'attribute float aBid;\nuniform sampler2D uSel;\nvarying vec3 vSel;\nvarying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ int bi = int(aBid + 0.5); vSel = texelFetch(uSel, ivec2(bi % ' + SELN + ', bi / ' + SELN + '), 0).rgb; vWp = (modelMatrix * vec4(transformed, 1.0)).xyz; }');
  sh.fragmentShader = 'uniform vec3 uYellow, uRed, uDeep;\nuniform sampler2D uMask;\nuniform vec2 uDome;\nuniform float uMaskS, uYelK;\nvarying vec3 vSel;\nvarying vec3 vWp;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{ vec2 mu = (vWp.xz - uDome) / uMaskS + 0.5; float mk = (mu.x > 0.0 && mu.x < 1.0 && mu.y > 0.0 && mu.y < 1.0) ? texture2D(uMask, mu).r : 0.0;\n  diffuseColor.rgb = mix(diffuseColor.rgb, uYellow, vSel.r * mk * uYelK); diffuseColor.rgb = mix(diffuseColor.rgb, uDeep, vSel.b); }\n{ float py = vSel.g * 255.0 / 4.0, wall = step(0.002, abs(dFdx(vWp.y)) + abs(dFdy(vWp.y))); if (py > 0.2 && wall > 0.5 && abs(vWp.y - py) < 1.3) diffuseColor.rgb = uRed; }');
};
let bMesh;
{
  const o = { pos: [], nor: [], ids: [], bids: [] };
  B.forEach((b, i) => {
    const [cx, cy] = polyCentroid(b.rings[0]); bx[i] = cx; bz[i] = -cy; bh[i] = b.h > 0 ? Math.max(b.h, b.H) : b.H;
    if (b === domeRec) { bh[i] = 0; return; }
    const id = (3 + (i * 7919) % 250) / 255, id2 = (3 + (i * 7919 + 101) % 250) / 255, rings = b.rings.map(cleanRing);
    if (b.tower && b.h > b.H + 3) { prismInto(o, rings, [0, Math.max(b.H, 1.5)], () => id, i); prismInto(o, [cleanRing(b.tower)], [b.H, b.h], () => id2, i); }
    else prismInto(o, rings, [0, Math.max(bh[i], 1.5)], () => id, i);
  });
  bMesh = new THREE.Mesh(geoFrom(o, true), bMat); bMesh.castShadow = bMesh.receiveShadow = true; scene.add(bMesh);
}

// ====== 3. 測られる物（「それ」）：はじめは東京ドーム（PLATEAU の外形。壁 34 m、屋根は中央 54.8 m まで）。置いた街の建物にも替えられる ======
// 記録：ring＝重心からの外形（x＝東、z＝南）、ang＝長い向き、h＝計測高さ、hb＝LOD1 の箱の高さ（かさ＝足元 × hb）、tower＝塔の外形（ある建物だけ）
const [dcx, dcy] = polyCentroid(domeRec.rings[0]);
const HOME = { x: dcx, z: -dcy };
const DOME_T = { key: 'dome', dome: true, name: '東京ドーム', label: '東京ドーム', ring: cleanRing(domeRec.rings[0]).map(([x, z]) => [x - dcx, z + dcy]), ang: 0, h: domeRec.h, hb: domeRec.H, vol: domeRec.vol, area: domeRec.area, hSrc: 'PLATEAU の計測高さ', tower: null };
const meanR = (r) => r.reduce((a, q) => a + Math.hypot(q[0], q[1]), 0) / r.length;
const RM0 = meanR(DOME_T.ring), DH0 = DOME_T.h;
let TG = DOME_T, DH, WALLH, HLOD, DVOL, RING, NR, WIDTH, SEGLEN, PERIM, AREA, RM, RMAX, ROOF_P, RIN, F0 = 0;
let SR = 1, SV = 1, SO = 1, DROP = 135;   // 画面の寸法の倍率（東京ドームを 1 として）：SR＝横、SV＝縦、SO＝駅の街での引き。DROP＝降ってくる高さ
function setDims(T) {
  TG = T; RING = T.ring; NR = RING.length; DH = T.h; HLOD = T.hb; WALLH = T.dome ? 34 : T.hb; DVOL = T.vol; AREA = T.area;
  const xs = RING.map((q) => q[0]); WIDTH = Math.max(...xs) - Math.min(...xs);
  SEGLEN = RING.map((q, i) => Math.hypot(RING[(i + 1) % NR][0] - q[0], RING[(i + 1) % NR][1] - q[1])); PERIM = SEGLEN.reduce((a, b) => a + b, 0);
  RM = meanR(RING); RMAX = Math.max(...RING.map((q) => Math.hypot(q[0], q[1])));
  camera.near = T.ward ? 400 : 5; camera.far = T.ward ? 60000 : 8000; camera.updateProjectionMatrix();   // 区まるごとは、遠くから見下ろす
  ROOF_P = T.dome ? 1 / ((HLOD - WALLH) / (DH - WALLH)) - 1 : 1; RIN = 1 - 2.4 / RM;      // RIN＝壁の内側（厚み 2.4 m。東京ドームだけ）
  SR = T.dome ? 1 : clamp(RM / RM0, 0.15, 4); SV = T.dome ? 1 : clamp(T.hb / DH0, 0.15, 5); SO = clamp(SR, 0.22, 3); DROP = 135 * Math.max(SR, Math.min(SV, 1));
  { let bf = 0, bz = -1e9; for (let k = 0; k < 400; k++) { const q = ringAt(1, k / 400); if (q.z > bz) { bz = q.z; bf = k / 400; } } F0 = bf; }   // なぞる：巻き始め＝外形のいちばん南の点
  // 黄色を塗る範囲（外形の中だけ）の絵
  maskU.uMaskS.value = Math.max(240, RMAX * 2.3); maskU.uMask.value?.dispose();
  maskU.uMask.value = (() => { const N = 512, S = maskU.uMaskS.value, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.fillStyle = '#fff'; g.beginPath(); RING.forEach(([x, z], i) => { const px = (x / S + 0.5) * N, py = (z / S + 0.5) * N; if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath(); g.fill(); const t = new THREE.CanvasTexture(c); t.flipY = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; })();
}
setDims(DOME_T);
const TOPH = () => (TG.dome ? DH : HLOD);   // 描いている形のてっぺん（降らせる・置く）
const tName = () => TG.name, tShort = () => (TG.name.length > 9 ? TG.name.slice(0, 8) + '…' : TG.name);
// 屋根：東京ドームは丸み（足元の広さ × LOD1 の箱の高さ＝PLATEAU 基準の体積と同じ体積になる形。見た目の近似）。建物は平ら（LOD1 の箱）
const roofY = (s) => (TG.dome ? WALLH + (DH - WALLH) * Math.pow(Math.max(0, 1 - Math.min(s, 1) ** 2), ROOF_P) : HLOD);
function sOf(lx, lz) {   // 中心から外形までの比（0＝中心、1＝外形の上）
  if (Math.hypot(lx, lz) < 1e-6) return 0; let best = Infinity;
  for (let i = 0; i < NR; i++) { const [ax, az] = RING[i], [b0, b1] = RING[(i + 1) % NR], ex = b0 - ax, ez = b1 - az, den = lx * ez - lz * ex; if (Math.abs(den) < 1e-12) continue; const t = (ax * ez - az * ex) / den, u = (ax * lz - az * lx) / den; if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) best = Math.min(best, t); }
  return best === Infinity ? 1 : Math.min(1, 1 / best);
}
function inRing(lx, lz) { let c = false; for (let i = 0, j = NR - 1; i < NR; j = i++) { const [xi, zi] = RING[i], [xj, zj] = RING[j]; if ((zi > lz) !== (zj > lz) && lx < (xj - xi) * (lz - zi) / (zj - zi) + xi) c = !c; } return c; }
// 数え方：足元の中心（重心）が、置いたドームの外形の中にある建物
function insideAt(x, z) { const out = [], X = Wd.bx, Z = Wd.bz, Hh = Wd.bh, R = RMAX + 1; for (let i = 0; i < Wd.n; i++) { const lx = X[i] - x, lz = Z[i] - z; if (lx > -R && lx < R && lz > -R && lz < R && Hh[i] > 0 && inRing(lx, lz) && !(TG.src && TG.src.w === Wd.key && TG.src.i === i)) out.push(i); } return out; }
// 突き抜け：描いている箱の高さが、その場所の屋根より高い建物（高さの分からない建物は入れない）
const pokedOf = (list, x, z) => list.filter((i) => Wd.pokeOk[i] && Wd.bh[i] > roofY(sOf(Wd.bx[i] - x, Wd.bz[i] - z)) && !(TG.src && TG.src.w === Wd.key && TG.src.i === i));   // 測っている建物そのものは入れない

function fanGeo(scale, yFn, K) {   // 外形（の縮めた物）から中心までの面
  const pos = [], uv = [], idx = [];
  for (let k = 0; k <= K; k++) { const s = 1 - k / K; for (let i = 0; i < NR; i++) { const x = RING[i][0] * scale * s, z = RING[i][1] * scale * s; pos.push(x, yFn(s * scale), z); uv.push(x / WIDTH + 0.5, z / WIDTH + 0.5); } }
  for (let k = 0; k < K; k++) for (let i = 0; i < NR; i++) { const a = k * NR + i, b = k * NR + (i + 1) % NR, c = a + NR, d = b + NR; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function stripGeo(s0, y0, s1, y1) {   // 2 つの輪をつなぐ帯（壁・縁）。u＝外周の長さ（14 m で 1 周）
  const pos = [], uv = [], idx = []; let acc = 0;
  for (let i = 0; i <= NR; i++) { const p = RING[i % NR]; pos.push(p[0] * s0, y0, p[1] * s0, p[0] * s1, y1, p[1] * s1); uv.push(acc / 14, 0, acc / 14, 1); acc += SEGLEN[i % NR]; }
  for (let i = 0; i < NR; i++) { const a = i * 2, b = a + 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const wallTex = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#F7F4EC'; g.fillRect(0, 0, w, h); g.fillStyle = '#D9D3C6'; g.fillRect(0, h * 0.30, w, h * 0.13); g.fillStyle = 'rgba(22,24,27,0.5)'; g.fillRect(0, h * 0.30, w, 3); g.fillRect(0, h * 0.43, w, 3); g.fillStyle = 'rgba(22,24,27,0.22)'; g.fillRect(0, 0, 4, h); });
wallTex.wrapS = THREE.RepeatWrapping;
const gridLines = (g, w, a, lw) => { g.strokeStyle = `rgba(22,24,27,${a})`; g.lineWidth = lw; for (let k = -w; k < 2 * w; k += w / 12) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + w, w); g.stroke(); g.beginPath(); g.moveTo(k, w); g.lineTo(k + w, 0); g.stroke(); } };
const roofTex = canvasTex(1024, 1024, (g, w) => { g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, w); gridLines(g, w, 0.2, 2.5); });
const floorTex = canvasTex(1024, 1024, (g, w) => {   // 野球場の線だけ
  g.fillStyle = WHITE; g.fillRect(0, 0, w, w); g.strokeStyle = INK; g.lineWidth = 5; g.lineJoin = 'round';
  const hx = w * 0.5, hy = w * 0.86, L = w * 0.6, b = w * 0.17;
  g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - L * 0.7071, hy - L * 0.7071); g.moveTo(hx, hy); g.lineTo(hx + L * 0.7071, hy - L * 0.7071); g.stroke();
  g.beginPath(); g.arc(hx, hy, L, -Math.PI * 0.75, -Math.PI * 0.25); g.stroke();
  g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - b * 0.7071, hy - b * 0.7071); g.lineTo(hx, hy - b * 1.4142); g.lineTo(hx + b * 0.7071, hy - b * 0.7071); g.closePath(); g.stroke();
  g.beginPath(); g.arc(hx, hy - b * 0.7071, w * 0.018, 0, 7); g.stroke(); g.beginPath(); g.arc(hx, hy - b * 0.55, b * 1.12, -Math.PI * 0.80, -Math.PI * 0.20); g.stroke();
});
// 線だけの殻（置く）：格子と縁
const shellRoofTex = canvasTex(1024, 1024, (g, w) => { g.clearRect(0, 0, w, w); g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(0, 0, w, w); gridLines(g, w, 0.6, 4); });
const shellWallTex = canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(22,24,27,0.85)'; g.fillRect(0, 0, w, 9); g.fillRect(0, h - 9, w, 9); g.fillStyle = 'rgba(22,24,27,0.55)'; g.fillRect(0, 0, 5, h); });
shellWallTex.wrapS = THREE.RepeatWrapping;

const dome = new THREE.Group(); dome.position.set(HOME.x, 0, HOME.z); scene.add(dome);
const lid = new THREE.Group(); lid.position.y = WALLH; dome.add(lid);
const DS = THREE.DoubleSide, G0 = () => new THREE.BufferGeometry();
const solidMats = [new THREE.MeshLambertMaterial({ map: wallTex, side: DS }), new THREE.MeshLambertMaterial({ color: '#FFFFFF', side: DS }), new THREE.MeshLambertMaterial({ color: '#F1EDE3', side: DS }), new THREE.MeshLambertMaterial({ map: floorTex, side: DS }), new THREE.MeshLambertMaterial({ map: roofTex, side: DS })];
const solid = [0, 1, 2, 3].map((i) => { const m = new THREE.Mesh(G0(), solidMats[i]); m.castShadow = i < 2; m.receiveShadow = true; dome.add(m); return m; });   // 壁・縁・内壁・床
const roofSolid = new THREE.Mesh(G0(), solidMats[4]); roofSolid.castShadow = roofSolid.receiveShadow = true; lid.add(roofSolid); solid.push(roofSolid);
const lineMats = [new THREE.MeshBasicMaterial({ map: shellRoofTex, transparent: true, depthWrite: false, side: THREE.DoubleSide }), new THREE.MeshBasicMaterial({ map: shellWallTex, transparent: true, depthWrite: false, side: THREE.DoubleSide })];
const shellRoof = new THREE.Mesh(G0(), lineMats[0]); shellRoof.renderOrder = 4;
const shellWall = new THREE.Mesh(G0(), lineMats[1]); shellWall.renderOrder = 3; dome.add(shellRoof, shellWall);
// 影だけ落とす物（殻が線だけになっても、浮いた高さが影で分かるように）。つかむ時の当たりにも使う
const ghostMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const ghostRoof = new THREE.Mesh(G0(), ghostMat), ghostWall = new THREE.Mesh(G0(), ghostMat); ghostRoof.castShadow = ghostWall.castShadow = true; dome.add(ghostRoof, ghostWall);
// 塔の 1 棟のうち、塔でない部分（東京ソラマチなど）：紙の色の面に、墨の輪郭だけ
const restMesh = new THREE.Mesh(G0(), new THREE.MeshBasicMaterial({ color: PAPER, side: DS })); restMesh.visible = false; dome.add(restMesh);
// 形を作る：東京ドームは壁＋丸い屋根。建物は外形を立ち上げた箱＋平らなふた（積む時は計測高さまで。塔のある建物は塔の形で）
let shapeKey = '', shapeGeos = [];
function buildShape(mode) {
  const dm = TG.dome, tsu = !dm && mode === 'tsumu', key = TG.key + (tsu ? '/t' : ''); if (key === shapeKey) return; shapeKey = key;
  for (const g of shapeGeos) g.dispose();
  const prism = (parts, id) => { const o = { pos: [], nor: [], ids: [], bids: [] }; for (const [ring, y0, y1, noTop] of parts) prismInto(o, [ring], [y0, y1], () => id / 255, 0, noTop);
    const g = geoFrom(o, false), P = g.attributes.position, uv = new Float32Array(P.count * 2); for (let k = 0; k < P.count; k++) { uv[k * 2] = P.getX(k) / WIDTH + 0.5; uv[k * 2 + 1] = P.getZ(k) / WIDTH + 0.5; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
  let roofG, wallG, wallS, rimG, innerG, floorG, restG = G0();
  if (dm) { WALLH = 34; roofG = fanGeo(1.004, (q) => roofY(q / 1.004) - WALLH + 0.15, 20); wallG = wallS = stripGeo(1, 0, 1, WALLH); rimG = stripGeo(1, WALLH, RIN, WALLH); innerG = stripGeo(RIN, WALLH, RIN, 0.4); floorG = fanGeo(RIN, () => 0.4, 1); idAttr(rimG, 249 / 255); idAttr(innerG, 250 / 255); idAttr(floorG, 251 / 255); }
  else {
    const tw = tsu && TG.tower ? TG.tower : null, topY = tsu ? DH : HLOD, th = Math.max(0.5, topY * 0.02); WALLH = topY;
    roofG = prism([[tw ?? RING, 0.05, th, false]], 252); wallG = stripGeo(1, 0, 1, tw ? HLOD : topY);
    wallS = prism(tw ? [[RING, 0, HLOD, false], [tw, HLOD, topY, true]] : [[RING, 0, topY, true]], 248); rimG = G0(); innerG = G0(); floorG = prism([[RING, 0.39, 0.4, false]], 251);
    if (TG.tower3d) { const mk = (arr, id) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3)); g.computeVertexNormals(); idAttr(g, id / 255); return g; };   // 三角形ごとに頂点を持つので、面ごとの向きになる
      wallS.dispose(); wallS = mk(TG.tri, 248); if (TG.rest.length) restG = mk(TG.rest, 246); }
  }
  idAttr(roofG, 252 / 255); idAttr(wallG, 248 / 255);
  shapeGeos = [...new Set([roofG, wallG, wallS, rimG, innerG, floorG, restG])];
  [wallS, rimG, innerG, floorG].forEach((g, i) => { solid[i].geometry = g; solid[i].userData.off = (!dm && (i === 1 || i === 2)) || (!!TG.tower3d && i === 3); });
  roofSolid.userData.off = !!TG.tower3d; restMesh.geometry = restG; restMesh.userData.on = !!TG.tower3d && TG.rest.length > 0;
  roofSolid.geometry = shellRoof.geometry = ghostRoof.geometry = roofG; shellWall.geometry = ghostWall.geometry = wallG;
  shellRoof.position.y = ghostRoof.position.y = lid.position.y = WALLH;
  solidMats[0].map = dm ? wallTex : null; solidMats[0].color.set(dm || TG.tower3d ? '#FFFFFF' : '#F7F4EC'); solidMats[3].map = dm ? floorTex : null; solidMats[3].color.set(dm ? '#FFFFFF' : WHITE); solidMats[4].map = dm ? roofTex : null; for (const k of [0, 3, 4]) solidMats[k].needsUpdate = true;
}
buildShape('furu');
// 東京ドームの写し：ほかの物を測っている間、本物の場所に立てておく（数には入れない）
const domeStatic = new THREE.Group(); domeStatic.position.set(HOME.x, 0, HOME.z); domeStatic.visible = false; scene.add(domeStatic);
for (const m of solid) { const c = new THREE.Mesh(m.geometry.clone(), m.material.clone()); c.castShadow = m.castShadow; c.receiveShadow = true; if (m === roofSolid) c.position.y = WALLH; domeStatic.add(c); }
let solidK = 1;
function applySolid() {
  const k = solidK;
  for (const m of solid) { m.visible = k > 0.01 && !m.userData.off; m.material.transparent = k < 0.999; m.material.opacity = k; m.material.depthWrite = k > 0.5; }
  shellRoof.visible = shellWall.visible = k < 0.99; lineMats[0].opacity = lineMats[1].opacity = (1 - k) * (1 - ease(nzK)); maskU.uYelK.value = treeSt() || (top === 'nazoru' && nz?.st === 'len') ? 0 : 1 - ease(nzK);   // スカイツリーで測る間は、置いた跡の黄色を出さない
  ghostRoof.visible = ghostWall.visible = k < 0.5; restMesh.visible = !!restMesh.userData.on && k > 0.5;
  if (pile?.slab && showing()) shellRoof.visible = ghostRoof.visible = false;
}
const DOME_GEO = (() => { const a = stripGeo(1, 0, 1, WALLH).toNonIndexed(), b = fanGeo(1.004, (q) => roofY(q / 1.004) + 0.15, 20).toNonIndexed(), pa = a.attributes.position.array, pb = b.attributes.position.array, pos = new Float32Array(pa.length + pb.length);
  pos.set(pa); pos.set(pb, pa.length); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; })();
// 突き抜けた所の赤い線：表の G に、その建物の所の屋根の高さを書く（建物の壁に線が出る）
let pokeSet = [];
function setPokes(list, x, z) {
  for (const i of pokeSet) selData[i * 4 + 1] = 0;
  for (const i of list) selData[i * 4 + 1] = clamp(Math.round(roofY(sOf(Wd.bx[i] - x, Wd.bz[i] - z)) * 4), 1, 255);
  pokeSet = list.slice(); selTex.needsUpdate = true;
}
let pickSet = -1;
function setPick(i) { if (pickSet >= 0) selData[pickSet * 4 + 2] = 0; pickSet = i; if (i >= 0) selData[i * 4 + 2] = 255; selTex.needsUpdate = true; }
const ST_NAMES = ['本郷三丁目', '神保町', '九段下', '春日', '飯田橋', '水道橋', '御茶ノ水', '後楽園'];
const stations = ST_NAMES.map((n) => { const s = data.stations.find((q) => q.name.replace(/駅$/, '') === n); return s ? { name: n, x: s.x, z: -s.y } : null; }).filter(Boolean);
Object.assign(city, { n: NB, bx, bz, bh, pokeOk: new Uint8Array(NB).fill(1), mesh: bMesh, stations });
const nearStation = (x, z) => Wd.stations.find((s) => Math.hypot(s.x - x, s.z - z) < 45) ?? null;
// 駅の名前で読んだ街（tiles.js の loadTown の結果）を、今の街と同じ見た目の「街」にする。原点は駅
const towns = new Map();
function makeTown(st, t) {
  const F = localFrame(st.lat, st.lon), n = t.buildings.length, g = t.geometry;
  const X = new Float32Array(n), Z = new Float32Array(n), Hh = new Float32Array(n), ok = new Uint8Array(n);
  t.buildings.forEach((b, i) => { X[i] = b.x; Z[i] = b.z; Hh[i] = Math.max(b.hBox ?? b.meshH ?? 0, 0.5); ok[i] = b.heightType ? (/一律/.test(b.heightType) ? 0 : 1) : b.h != null ? 1 : 0; });   // 高さ＝描いている LOD1 の箱。箱が「取得不可のため一律値（3m）」の建物は突き抜けに入れない
  const bid = g.getAttribute('bid'), ids = new Float32Array(bid.count); for (let k = 0; k < bid.count; k++) ids[k] = (3 + (Math.round(bid.getX(k)) * 7919) % 250) / 255;
  g.setAttribute('aBid', bid); g.setAttribute('aId', new THREE.BufferAttribute(ids, 1));
  const mesh = new THREE.Mesh(g, bMat); mesh.castShadow = mesh.receiveShadow = true; mesh.visible = false; scene.add(mesh);
  const mapG = new THREE.Group(); mapG.visible = false; scene.add(mapG);
  const cnt = new Map(); t.buildings.forEach((b) => { if (b.code && Math.hypot(b.x, b.z) < 160) cnt.set(b.code, (cnt.get(b.code) || 0) + 1); });
  const mc = [...cnt].sort((p, q) => q[1] - p[1])[0]?.[0] ?? t.cityCode, others = Object.keys(t.names || {}).filter((c) => c !== mc && t.buildings.some((b) => b.code === c));
  const lab = (c) => `${t.names?.[c] ?? t.cityName ?? ''} ${t.years?.[c] ?? t.dataYear ?? ''}年度`;
  const w = { kind: 'town', key: townKey(st), label: [mc, ...others].map(lab).join('・'), muni: (t.names?.[mc] ?? t.cityName ?? '').replace(/^(北海道|東京都|大阪府|京都府|.{2,3}県)/, ''), tiles: new Map(), mapG, traces: [], lim: 235, n, bx: X, bz: Z, bh: Hh, pokeOk: ok, mesh, recs: t.buildings, stations: [{ name: st.name, x: 0, z: 0 }], st, stats: t.stats,
    tile2xy: (tx, ty, z) => { const [la, lo] = tileLatLon(tx, ty, z), q = F.toLocal(la, lo); return [q.x, -q.z]; },
    xy2tile: (x, y, z) => { const q = F.toLatLon(x, -y); return tileNum(q.lat, q.lon, z); },
    toLatLon: (x, z) => F.toLatLon(x, z), toXZ: (lat, lon) => { const q = F.toLocal(lat, lon); return { x: q.x, z: q.z }; } };
  w.parcels = townParcels(w);   // 敷地（土地利用の区画）。4e
  towns.set(w.key, w);
  for (const [k, o] of towns) { if (towns.size <= 3) break; if (o === Wd || o === w) continue; scene.remove(o.mesh); o.mesh.geometry.dispose(); for (const m of o.mapG.children) { m.material.map?.dispose(); m.material.dispose(); m.geometry.dispose(); } scene.remove(o.mapG); towns.delete(k); }
  return w;
}
const townKey = (st) => `${st.name}@${st.lat.toFixed(4)},${st.lon.toFixed(4)}`;
const haversineKm = (a, b) => { const p = rad(b.lat - a.lat), q = rad(b.lon - a.lon), h = Math.sin(p / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(q / 2) ** 2; return 6371 * 2 * Math.asin(Math.sqrt(h)); };

// ====== 4. 降らせる物（家・建物）と、詰める並び ======
const CAP = 200000;   // 12-05：40000 から上げた（物置ほどの小さな物でも降らせる。いちばん小さい物でスカイツリーが約 19 万個）
const LOAD_TIMEOUT = 30000;   // 街の読み込みの打ち切り（ミリ秒）      // これより多いと降らせない（小さすぎる建物）
const yellow = new THREE.MeshLambertMaterial({ color: TAPE }), redL = new THREE.MeshLambertMaterial({ color: RED }), cutL = new THREE.MeshLambertMaterial({ color: '#FBE9A9' }), shellM = new THREE.MeshLambertMaterial({ color: '#FFFFFF' });   // cutL＝板の切り口（広い面を赤で塗ると結果の絵が赤一色になるので、明るい黄。赤は答えの数とテープの印だけ）
// 見本の家は架空の箱：足元 8 m × 7.5 m（60 m²）、高さ 7 m、2 階。実在の家は見本にしない
const SAMPLE = { key: 'sample', name: '見本の家', ctr: '個', tag: '見本の家', d: 8, w: 7.5, hh: 7, h: 7, area: 60, vol: 420, fl: 2, ring: null };
const DOME_U = { key: 'domeU', name: '東京ドーム', label: '東京ドーム', ctr: '個', tag: '東京ドーム', d: WIDTH, w: WIDTH * 0.92, hh: DOME_T.h, h: DOME_T.h, hSrc: '東京ドームも PLATEAU の計測高さ', area: DOME_T.area, vol: DOME_T.vol, fl: 1, ring: null, geo: DOME_GEO, only: 'tsumu' };   // 高さで比べる時だけ選べる
function unitFromTown(i) {   // 形は本物（その建物の三角形を抜き出す）。詰める時は同じ広さの四角に均す
  const b = Wd.recs[i], g = Wd.mesh.geometry, P = g.attributes.position, N = g.attributes.normal, Bd = g.attributes.aBid, I = g.index.array, vi = [];
  for (let k = 0; k < I.length; k += 3) if (Math.round(Bd.getX(I[k])) === i) vi.push(I[k], I[k + 1], I[k + 2]);
  let cx = 0, cz = 0; for (const v of vi) { cx += P.getX(v) / vi.length; cz += P.getZ(v) / vi.length; }
  let sxx = 0, szz = 0, sxz = 0; for (const v of vi) { sxx += (P.getX(v) - cx) ** 2; szz += (P.getZ(v) - cz) ** 2; sxz += (P.getX(v) - cx) * (P.getZ(v) - cz); }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ca = Math.cos(ang), sa = Math.sin(ang), pos = new Float32Array(vi.length * 3), nor = new Float32Array(vi.length * 3);
  let a = 0.25, c = 0.25, mnU = 1e9, mxU = -1e9, mnV = 1e9, mxV = -1e9;
  vi.forEach((v, k) => { const x = P.getX(v) - cx, z = P.getZ(v) - cz, u = x * ca + z * sa, w = -x * sa + z * ca; pos[k * 3] = u; pos[k * 3 + 1] = P.getY(v); pos[k * 3 + 2] = w; mnU = Math.min(mnU, u); mxU = Math.max(mxU, u); mnV = Math.min(mnV, w); mxV = Math.max(mxV, w);
    const nx = N.getX(v), nz = N.getZ(v); nor[k * 3] = nx * ca + nz * sa; nor[k * 3 + 1] = N.getY(v); nor[k * 3 + 2] = -nx * sa + nz * ca; });
  if (vi.length) { const mu = (mnU + mxU) / 2, mv = (mnV + mxV) / 2; for (let k = 0; k < vi.length; k++) { pos[k * 3] -= mu; pos[k * 3 + 2] -= mv; } a = Math.max((mxU - mnU) / 2, 0.25); c = Math.max((mxV - mnV) / 2, 0.25); }
  const hh = Math.max(b.hBox ?? b.meshH ?? 3, 0.5), area = b.area ?? b.areaMesh ?? 4 * a * c, k = Math.sqrt(area / (4 * a * c)), code = String(b.usageCode ?? ''), txt = String(b.usage ?? '');
  const [name, ctr] = ['411', '413', '415'].includes(code) || /^(住宅|店舗等併用住宅|作業所併用住宅)$/.test(txt) ? [UNAME ?? 'この家', '個'] : ['412', '414'].includes(code) || /共同住宅/.test(txt) ? ['このマンション', '個'] : ['この建物', '個'];
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); idAttr(geo, 238 / 255);
  const label = b.name ? String(b.name).slice(0, 18) : null;
  return { key: Wd.key + '#' + i, name, label, ctr, tag: label ?? name, d: Math.max(2 * a * k, 0.5), w: Math.max(2 * c * k, 0.5), hh, h: b.h ?? hh, hSrc: b.h != null ? '建物も計測高さ' : '建物は LOD1 の箱の高さ', area, vol: area * hh, fl: b.storeys || 1, ring: null, geo };
}
function unitFromBuilding(i) {
  if (Wd.kind === 'town') return unitFromTown(i);
  const b = B[i], ring0 = cleanRing(b.rings[0]), n = ring0.length, area = b.area, vol = b.vol, hh = vol / area;   // 体積＝足元 × LOD1 の高さ
  const [cx, cy] = polyCentroid(b.rings[0]), cz = -cy;
  let sxx = 0, szz = 0, sxz = 0; for (const [x, z] of ring0) { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ca = Math.cos(ang), sa = Math.sin(ang);
  const local = ring0.map(([x, z]) => [(x - cx) * ca + (z - cz) * sa, -(x - cx) * sa + (z - cz) * ca]);   // 長い向きを x に
  let a = 0, c = 0; for (const [u, v] of local) { a = Math.max(a, Math.abs(u)); c = Math.max(c, Math.abs(v)); }
  const k = Math.sqrt(area / (4 * a * c)), u = b.usage;
  const [name, ctr] = ['411', '413', '415'].includes(u) ? [UNAME ?? 'この家', '個'] : ['412', '414'].includes(u) ? ['このマンション', '個'] : ['この建物', '個'];
  const label = b.name || null, towerRing = b.tower && b.h > b.H + 3 ? cleanRing(b.tower).map(([x, z]) => [(x - cx) * ca + (z - cz) * sa, -(x - cx) * sa + (z - cz) * ca]) : null;   // 塔のある建物（LOD1 の箱が低層部）：積む時は塔の形で立てる
  return { key: 'b' + i, bi: i, name, label, towerRing, hPod: b.H, ctr, tag: label ?? name, d: Math.max(2 * a * k, 0.5), w: Math.max(2 * c * k, 0.5), hh, h: b.h > 0 ? b.h : b.H, hSrc: b.h > 0 ? '建物も計測高さ' : '建物は LOD1 の箱の高さ', area, vol, fl: b.fl || 1, ring: local };
}
let unit = SAMPLE, RATIO = DVOL / unit.vol, NW = Math.floor(RATIO + 1e-9), FRAC = RATIO - NW;
const HOUSE_AZ = 246, HOUSE_R = 196;
const housePos = new THREE.Vector3(HOME.x + Math.sin(rad(HOUSE_AZ)) * HOUSE_R, 0.15, HOME.z - Math.cos(rad(HOUSE_AZ)) * HOUSE_R);
const hero = new THREE.Group(); hero.position.copy(housePos); hero.rotation.y = rad(-38); scene.add(hero);
const bigRuler = () => unit.hh > TOPH() * 0.5 || Math.max(unit.d, unit.w) > RM * 0.5;   // 12-05：手前に立てると、測りたい物を隠す大きさのものさし
function buildHero(mode = top) {
  buildShape(mode);
  for (const m of [...hero.children]) { hero.remove(m); m.traverse((o) => o.geometry?.dispose()); } ovGlass = [];
  { const half = Math.max(unit.d, unit.w) / 2, R = mode === 'tsumu' ? (TG.clearR ?? RM) + 34 * SR + half * 1.15 : Math.max(HOUSE_R * SR, RM + 44 * SR + half * 1.1);   // 大きい建物でも東京ドームと重ならない所に立てる。積む時は横に寄せる
    const haz = mode !== 'tsumu' && ((mode === 'furu' && (stillOf(unit)?.why === 'tall' || overOf(unit) || bigRuler())) || (!TG.dome && half * 2 > RM * 0.2)) ? HOUSE_AZ - 80 : HOUSE_AZ;   // 屋根より背の高い物（降らせる絵を出さない時）も、手前に立てると測りたい物を隠すので横へ。その間、まわりの街は出さない（下の city.mesh.visible）   // 同じくらいの大きさの時は、手前ではなく横に立てる（測られる物を隠さない）
    housePos.set(HOME.x + Math.sin(rad(haz)) * R, 0.15, HOME.z - Math.cos(rad(haz)) * R); hero.position.copy(housePos); }
  hero.userData.ov = null;
  if (mode === 'tsumu') { const m = new THREE.Mesh(pillarGeo(238), yellow); m.castShadow = true; hero.add(m); return; }
  // 1 に満たない時（ものさしの方が大きい）：1 個をまるごと立て、測りたい物のかさが届く高さまで黄色、その先は白い殻（切らない・縮めない。箱なので、高さの割合＝かさの割合）
  const st = mode === 'furu' ? stillOf(unit) : null, part = st && st.r < 1 ? clamp(st.r, 0.004, 0.996) : 0;   // 面積（menseki）では割らない
  const split = (g) => { g.computeBoundingBox(); const y0 = g.boundingBox.min.y, gh = g.boundingBox.max.y - y0; g.translate(0, -y0, 0);   // 形の本物の高さで割る（読んだ街の建物は、箱の高さと形の高さが少し違う事がある）
    const full = g.clone(), lo = g.clone(); lo.scale(1, part, 1); g.scale(1, 1 - part, 1); g.translate(0, gh * part + y0, 0); idAttr(lo, 238 / 255); idAttr(g, 235 / 255); const a = new THREE.Mesh(lo, yellow), b = new THREE.Mesh(g, shellM); a.position.y = y0; a.castShadow = b.castShadow = true; hero.add(a, b);
    // 見せ場の部品（12-05）：まるごとの 1 個（はじめの場面）と、中の見える入れ物（押し込む間。黄色 a が下からたまる）
    const gl = full.clone(); idAttr(full, 238 / 255); idAttr(gl, 235 / 255); const f = new THREE.Mesh(full, yellow), w = new THREE.Group(), wm = new THREE.Mesh(gl, glassM), we = new THREE.LineSegments(new THREE.EdgesGeometry(gl, 28), glassLineM); w.add(wm, we); f.position.y = w.position.y = y0; f.castShadow = true; hero.add(f, w);
    ovGlass = [wm, we];   // 入れ物は線の絵（G）に入れない（中の黄色と、押し込まれる物の輪郭が見えるように）。縁は自前の線で描く
    hero.userData.ov = { full: f, lo: a, up: b, glass: w }; ovHero(overOf(unit) ? 'home' : 'still'); };
  if (unit.geo && part && unit.fp) { split(plateGeo(unit.fp, 0, unit.hh, 238)); const H = hero.userData.ov; H.full.geometry.dispose(); H.full.geometry = unit.geo.clone(); idAttr(H.full.geometry, 238 / 255); return; }   // 12-05：塔・城のものさしは、入れ物を PLATEAU の箱（足元 × 高さ。体積もこの箱）にする。はじめの 1 個は本物の形
  if (unit.geo) { if (part) return split(unit.geo.clone()); const m = new THREE.Mesh(unit.geo.clone(), yellow); m.castShadow = true; hero.add(m); return; }
  const fl = unit.fl <= 10 ? Math.max(1, unit.fl) : 1, ys = []; for (let k = 0; k <= fl; k++) ys.push(unit.hh * k / fl);
  const o = { pos: [], nor: [], ids: [], bids: [] }, ring = unit.ring ?? [[-unit.d / 2, -unit.w / 2], [unit.d / 2, -unit.w / 2], [unit.d / 2, unit.w / 2], [-unit.d / 2, unit.w / 2]];
  prismInto(o, [ring], part ? [0, unit.hh] : ys, (k) => (238 + (k % 2)) / 255, 0);       // 階の間に線が出るよう、1 階ごとに番号を替える
  if (part) return split(geoFrom(o, false));
  const m = new THREE.Mesh(geoFrom(o, false), yellow); m.castShadow = true; hero.add(m);
}
// 外形に沿った並び（球場のスタンドのように、外から内へ輪を重ねる）。q＝間隔の詰め具合
function ringAt(scale, f) {   // 外周の f（0〜1）の所の点と、接線の向き
  let d = (((f % 1) + 1) % 1) * PERIM, i = 0; while (i < NR - 1 && d > SEGLEN[i]) { d -= SEGLEN[i]; i++; }
  const a = RING[i], b = RING[(i + 1) % NR], t = SEGLEN[i] > 0 ? d / SEGLEN[i] : 0;
  return { x: lerp(a[0], b[0], t) * scale, z: lerp(a[1], b[1], t) * scale, yaw: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}
// 建物の中に詰める並び：長い向きに沿った格子。箱の四隅（少し内側）が外形の中にある所だけ
function gridCols(u, q, strictOnly = false) {
  const pd = u.d * q, pw = u.w * q, ca = Math.cos(TG.ang), sa = Math.sin(TG.ang), nu = Math.min(160, Math.ceil(RMAX / pd) + 1), nv = Math.min(160, Math.ceil(RMAX / pw) + 1), strict = [], loose = [];
  for (let i = -nu; i <= nu; i++) for (let j = -nv; j <= nv; j++) {
    const a = i * pd, b = j * pw, x = a * ca - b * sa, z = a * sa + b * ca; if (!inRing(x, z)) continue;
    const col = { x, z, yaw: TG.ang, s: Math.min(1, Math.hypot(x, z) / RMAX) }; loose.push(col);
    let ok = true; for (const [da, db] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const a2 = a + da * pd * 0.5, b2 = b + db * pw * 0.5; if (!inRing(a2 * ca - b2 * sa, a2 * sa + b2 * ca)) { ok = false; break; } }
    if (ok) strict.push(col);
  }
  return strict.length || strictOnly ? strict : loose;
}
function columnsFor(u, q) {
  if (!TG.dome) return gridCols(u, q);
  const pr = u.w * q, pt = u.d * q, cols = [], inset = 2.6;
  for (let k = 0; k < 400; k++) {
    const dk = inset + (k + 0.5) * pr, s = 1 - dk / RM; if (s <= 0) break;
    const per = PERIM * s;
    if (per < pt * 2.4) { if (RM - (inset + k * pr) >= Math.min(pr, pt) * 0.5) cols.push({ x: 0, z: 0, yaw: 0, s: 0 }); break; }
    const n = Math.max(1, Math.round(per / pt));
    for (let j = 0; j < n; j++) { const p = ringAt(s, (j + (k % 2) * 0.5) / n); cols.push({ x: p.x, z: p.z, yaw: p.yaw, s }); }
  }
  return cols;
}
let pile = null;
const fracG = new THREE.Group(); fracG.visible = false; scene.add(fracG); let fracKeep = null, fracOff = null;
function buildPile(refit = false) {
  if (pile) { scene.remove(pile.im); pile.im.geometry.dispose(); pile.im.material.dispose(); }
  RATIO = DVOL / unit.vol; NW = Math.min(Math.floor(RATIO + 1e-9), CAP); FRAC = RATIO - Math.floor(RATIO + 1e-9);
  const rand = seeded(20261128), hh = unit.hh;
  // 1 段の数が「ドームの足元の広さ ÷ 物の足元の広さ」に合うように、間隔を詰める（広げる）
  const want = AREA / unit.area; let q = 1, cols = [], bestErr = Infinity;
  if (!TG.ward) for (let t = 1.3; t >= 0.7; t -= TG.dome ? 0.004 : 0.012) { const c = columnsFor(unit, t), e = Math.abs(c.length - want); if (e < bestErr - 1e-9) { bestErr = e; q = t; cols = c; } }
  if (!cols.length) cols = [{ x: 0, z: 0, yaw: 0, s: 0 }];
  // 12-02：東京ドームでない器は、すき間が見えないように詰め直す。器の高さを段の数で割り切り、外形の中に並ぶ数 × 段 が、数にちょうど届く間隔を選ぶ（箱は間隔いっぱい・段は縁まで）
  let fit = null;
  if (refit) { for (const nl of new Set([Math.max(1, Math.floor(HLOD / hh)), Math.max(1, Math.ceil(HLOD / hh))])) for (let t = 1.3; t >= 0.5; t -= 0.01) { const cc = gridCols(unit, t, true); if (cc.length * nl >= NW) { const sc = Math.abs(Math.log(t)) * 2 + Math.abs(Math.log(HLOD / (nl * hh))); if (!fit || sc < fit.sc) fit = { sc, q: t, cols: cc, nl }; break; } }
    if (fit) { q = fit.q; cols = fit.cols; } }
  const lh = fit ? HLOD / fit.nl : hh, boxK = fit ? 0.985 : 0.94, boxH = fit ? 0.985 : 0.96;
  const nOf = (c, col) => (fit ? fit.nl : Math.floor(c * roofY(col.s) / hh + 0.5));
  const total = (c) => cols.reduce((a, col) => a + nOf(c, col), 0);
  let lo = 0.05, hi = 60; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; (total(m) >= NW ? hi = m : lo = m); }
  const c = hi, cells = [];
  cols.forEach((col, ci) => { const n = nOf(c, col); for (let L = 0; L < n; L++) cells.push({ ci, L, key: L + 0.9 * Math.pow(col.s, 1.5) + rand() * 0.18 }); });
  cells.sort((a, b) => a.key - b.key); cells.length = Math.min(cells.length, NW);
  if (!OLDFURU && RATIO >= 10 && cells.length >= 2) {   // 押し込む最後の 1 軒は、いちばん上の段のうち、押し込む所を写すカメラ（方位 228°）から見ていちばん手前の 1 つにする（はみ出しが横から見える）
    const a = rad(228), sa = Math.sin(a), ca = Math.cos(a); let top = 0; for (const c of cells) top = Math.max(top, c.L); let bj = -1, bd = -1e9;
    cells.forEach((c, j) => { if (c.L !== top) return; const cl = cols[c.ci], d = cl.x * sa - cl.z * ca; if (d > bd) { bd = d; bj = j; } }); if (bj >= 0) cells.push(cells.splice(bj, 1)[0]); }
  const n = cells.length, land = new Float32Array(n);
  const DUR = clamp(0.9 + Math.log10(Math.max(n, 10)) * 1.18, 1.6, 5.05); let rushEnd = 2.05;
  // 結果の数が整数で出る時（10 以上）は、最後の 5 軒をゆっくり見せるのをやめ、最後の 1 軒だけを「入りきらずに乗っかる → メジャー君が踏んで押し込む」にする（見比べ用 ?oldfuru で今まで）
  // 既定（11-29 夜）：山は「数える絵」なので、入ったかどうかの芝居を足さない。最後の 1 軒まで止めずに降って、着いたら数（押し込む形は ?push で見比べ）
  const flow = !OLDFURU && RATIO >= 10 && n >= 2, pushMode = flow && PUSHV;
  for (let i = 0; i < n; i++) {
    let t;
    if (n <= 12) t = 0.85 + i * 0.42;
    else if (i < 5) t = [0.85, 1.2, 1.5, 1.75, 1.95][i];
    else if (pushMode ? i === n - 1 : !flow && i >= n - 5) t = pushMode ? 0 : rushEnd + 0.35 + (i - (n - 5)) * 0.3;
    else { t = 2.05 + DUR * Math.pow((i - 4) / (flow ? n - 5 : n - 10), 1 / 2.4); if (i >= 100) t += 0.22; if (i >= 1000) t += 0.3; rushEnd = t; }
    land[i] = t;
  }
  let push = null;
  if (pushMode) { const tL = n <= 12 ? 0.85 + (n - 1) * 0.42 : rushEnd + 0.55; push = { i: n - 1, tL, s1: tL + 0.55, tP: tL + 0.95, up: 0.8, tilt: 0.17 }; land[n - 1] = push.tP; }   // tL＝乗っかる、s1＝1 回目に踏む（半分沈む）、tP＝2 回目で収まる（ここで数が 1 増える）
  const last = n ? land[n - 1] : 0.6;
  // 結果の数が整数で出る時（10 以上）は、端数の 1 軒を降らせて踏んで切る場面を飛ばし、最後の 1 軒が着いたらすぐ決まりへ（切っても数に表れないので）。小数が出る時は残す
  const noFrac = !OLDFURU && RATIO >= 10;
  const T = noFrac ? { pop: 0.12, lidOut: 1.45, first: n ? land[0] : 0.85, fracLand: Infinity, sq0: Infinity, sq1: Infinity, back: Infinity, cut: Infinity, slam: last + 0.45, look0: last + 0.85, look1: Infinity, res0: last + 2.3, res1: last + 3.2, band: last + 2.6, ui: last + 3.05, last5: n > 12 ? (push ? rushEnd : flow ? last - 0.35 : land[n - 5]) : last, noFrac: true }
    : { pop: 0.12, lidOut: 1.45, first: n ? land[0] : 0.85, fracLand: last + 0.6, sq0: last + 0.8, sq1: last + 1.25, back: last + 1.7, cut: last + 1.8, slam: last + 2.0, look0: last + 2.4, look1: last + 3.35, res0: last + 3.85, res1: last + 4.75, band: last + 4.15, ui: last + 4.6, last5: n > 12 ? land[n - 5] : last };
  const kq = q * boxK, geo = new THREE.BoxGeometry(unit.d * kq, lh * boxH, unit.w * kq); geo.translate(0, lh * boxH / 2, 0);
  const ids = new Float32Array(Math.max(n, 1)); for (let i = 0; i < ids.length; i++) ids[i] = (3 + (i * 37) % 230) / 255;
  geo.setAttribute('aId', new THREE.InstancedBufferAttribute(ids, 1));
  const im = new THREE.InstancedMesh(geo, yellow.clone(), Math.max(n, 1)); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const col = new THREE.Color(); for (let i = 0; i < n; i++) { const k = 0.93 + rand() * 0.1; col.setRGB(k, k * (0.985 + rand() * 0.03), k * (0.92 + rand() * 0.12)); im.setColorAt(i, col); }
  im.instanceMatrix.array.fill(0); im.count = n; scene.add(im);
  const xyz = new Float32Array(n * 3), cs = new Float32Array(n * 2), top = new Int32Array(cols.length);
  cells.forEach((cell, i) => { const cl = cols[cell.ci]; xyz[i * 3] = HOME.x + cl.x; xyz[i * 3 + 1] = 0.45 + cell.L * lh; xyz[i * 3 + 2] = HOME.z + cl.z; cs[i * 2] = Math.cos(cl.yaw); cs[i * 2 + 1] = Math.sin(cl.yaw); top[cell.ci] = Math.max(top[cell.ci], cell.L + 1); });
  // 端数の 1 つ：いちばん高い列（真ん中に近い方）の上。下（残る分）と上（切り落とす分）、切り口は赤
  let fc = 0; cols.forEach((cl, ci) => { if (top[ci] > top[fc] || (top[ci] === top[fc] && cl.s < cols[fc].s)) fc = ci; });
  const f = clamp(FRAC, 0.03, 0.97);
  for (const m of [...fracG.children]) { fracG.remove(m); m.geometry.dispose(); }
  const mk = (h0, mats, y) => { const g = new THREE.BoxGeometry(unit.d * kq, lh * h0, unit.w * kq); g.translate(0, lh * h0 / 2, 0); idAttr(g, 236 / 255); const m = new THREE.Mesh(g, mats); m.position.y = y; return m; };
  fracKeep = mk(f, [yellow, yellow, redL, yellow, yellow, yellow], 0); fracOff = mk(1 - f, [yellow, yellow, yellow, redL, yellow, yellow], lh * f); fracG.add(fracKeep, fracOff);
  fracG.position.set(HOME.x + cols[fc].x, 0.45 + top[fc] * lh, HOME.z + cols[fc].z); fracG.rotation.y = -cols[fc].yaw; fracG.visible = false;
  gMat.uniforms.uUnit.value = Math.min(unit.w, unit.d) * q;
  pile = { n, cells, land, im, xyz, cs, T, push, q, c, cols: cols.length, want, fracPos: fracG.position.clone(), topY: 0.45 + (top[fc] + 1) * lh, f, layers: top[fc], lh, fit: fit && { q: fit.q, nl: fit.nl, cols: fit.cols.length } };
  settled = 0; houseTs = -1;
  if (refit) { clearSlab(); return; }
  // 形が合わない時（はみ出す・すき間が大きい・並べられない）は、板にして積む（下の 4c）
  // 縁から出て見えるか（11-29 夜）：柱ごとの丸めで、いちばん高い柱が縁から家の 4 分の 1 以上出る、または山のてっぺんが平均で家の半分以上低い時も、板へ回す（59 軒の例）
  let pokes = false; if (!TG.dome && n) { let mx = -1e9, sum = 0, k = 0; for (let ci = 0; ci < top.length; ci++) { if (!top[ci]) continue; const d = 0.45 + (top[ci] - 1) * hh + 0.96 * hh - HLOD; mx = Math.max(mx, d); sum += d; k++; } pokes = k > 0 && (mx > hh * 0.25 || sum / k < -hh * 0.5); }
  const strictFits = TG.dome || TG.ward || gridCols(unit, 0.94, true).length > 0, misfit = !strictFits || c > 1.08 || c < 0.82 || unit.hh > HLOD * 1.02 || pokes;
  const must = !TG.ward && NW >= 1 && NW <= SLAB_BIG && (unit.area > AREA * 1.001 || unit.hh > HLOD * 1.02 || (NW > SLAB_MAX && !strictFits));   // 今までの降らせ方では入らない（12-05）
  if (must || (!TG.dome && !TG.ward && NW >= 1 && NW <= SLAB_MAX && misfit)) buildSlab(); else if (!TG.dome && !TG.ward && NW >= 2) buildPile(true); else clearSlab();
}
// ====== 4c. 板にして積む：形の合わない物は、まず元の形で 2〜3 棟入れて合わない事を見せ、メジャー君がテープで型を取り、
// 切って並べて踏んでのばし、器と同じ形の板（1 棟分＝厚さ「器の高さ ÷ 何棟分」）にする。残りははじめから板で降らせ、最後の端数はテープで切る ======
const SLAB_MAX = 60;   // これより多い時は、今までの降らせ方（数が多いと板が薄すぎて数えられない）
const SLAB_BIG = 400;  // 12-05：今までの降らせ方で入らない物（背が高い・足元が広い・形が並ばない）は、ここまで板にする
const slabG = new THREE.Group(); slabG.visible = false; scene.add(slabG);
const yellowB = new THREE.MeshLambertMaterial({ color: '#E2A61C' });   // 板は 1 枚おきに濃い黄（数えやすく）
function clearSlab() { for (const m of [...slabG.children]) { slabG.remove(m); m.traverse?.((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); }); } if (pile) pile.slab = null; }
function ringArea(r) { let A = 0; r.forEach((a, i) => { const b = r[(i + 1) % r.length]; A += a[0] * b[1] - b[0] * a[1]; }); return Math.abs(A) / 2; }
function ringPts(n, inset = 0.82) {   // 外形の中に、ばらけた点を n 個（格子を細かくしながら探す）
  const xs = RING.map((q) => q[0]), zs = RING.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), A = ringArea(RING);
  for (let f = 1; f > 0.08; f *= 0.8) { const s = Math.sqrt(A / n) * f, pts = [];
    for (let z = z0 + s / 2; z < z1; z += s) for (let x = x0 + s / 2; x < x1; x += s) if (inRing(x * (1 / inset), z * (1 / inset)) && inRing(x, z)) pts.push({ x, z });
    if (pts.length >= n) return Array.from({ length: n }, (_, j) => pts[Math.floor((j + 0.5) * pts.length / n)]); }
  return Array.from({ length: n }, () => ({ x: 0, z: 0 }));
}
// 東京ドームの形（壁＋丸い屋根）の、床から高さ y までのかさと、その逆（12-05）。屋根の形は roofY（かさの合計＝足元 × LOD1 の高さ）
const domeSAt = (y) => (y <= WALLH ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow(clamp((y - WALLH) / (DH - WALLH), 0, 1), 1 / ROOF_P))));   // 高さ y の輪の縮み
function domeVolAt(y) { if (y <= WALLH) return AREA * y; const P = ROOF_P, u = clamp((y - WALLH) / (DH - WALLH), 0, 1); return AREA * WALLH + AREA * (DH - WALLH) * (u - P / (P + 1) * Math.pow(u, (P + 1) / P)); }
function domeYAt(V) { let lo = 0, hi = DH; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; (domeVolAt(m) < V ? lo = m : hi = m); } return (lo + hi) / 2; }
function domeSlice(ya, yb, id) {   // 東京ドームの形を、高さ ya〜yb で輪切りにした板（足元を 0 に）。壁より上は、屋根に沿って細かく縮める
  const ys = [ya]; if (ya < WALLH && yb > WALLH) ys.push(WALLH); const y0 = Math.max(ya, WALLH); if (yb > WALLH) { const n = Math.max(1, Math.ceil((yb - y0) / 0.9)); for (let k = 1; k < n; k++) ys.push(y0 + (yb - y0) * (1 - Math.pow(1 - k / n, 1.6))); } ys.push(yb);   // 上ほど細かく（てっぺんで急に縮む）
  const parts = [fanGeo(domeSAt(yb), () => yb, 1), fanGeo(domeSAt(ya), () => ya, 1)]; for (let k = 0; k < ys.length - 1; k++) parts.push(stripGeo(domeSAt(ys[k]), ys[k], domeSAt(ys[k + 1]), ys[k + 1]));
  let n = 0; const gs = parts.map((g) => { const q = g.toNonIndexed(); n += q.attributes.position.count; g.dispose(); return q; }), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const q of gs) { pos.set(q.attributes.position.array, o * 3); nor.set(q.attributes.normal.array, o * 3); o += q.attributes.position.count; q.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.translate(0, -ya, 0); idAttr(g, id / 255); return g;
}
function buildSlab() {
  clearSlab(); const S = {}, base = 0.4, A = ringArea(RING), f = FRAC > 0.004 ? FRAC : 0, nLine = NW + (f ? 1 : 0), k0 = Math.min(3, NW), big = Math.max(unit.d, unit.w), dm = TG.dome;
  // 板の境の高さ：箱の器は等間隔。東京ドーム（12-05）は丸い屋根の下を同じかさずつに分ける（上ほど狭いので厚い）。lv(k)＝k 枚目の上の面
  const lvs = [base]; if (dm) { const V0 = domeVolAt(base), per = unit.vol * (DVOL - V0) / DVOL; for (let k = 1; k <= NW; k++) lvs.push(domeYAt(V0 + k * per)); } else { const t0 = (HLOD - base) / RATIO; for (let k = 1; k <= NW; k++) lvs.push(base + k * t0); }
  const ts = lvs[1] - lvs[0];
  Object.assign(S, { k0, base, ts, f, A, nLine, dm, top: dm ? DH : HLOD, rimY: dm ? WALLH : HLOD, offH: 0 });
  S.lv = (k) => (k <= NW ? lvs[Math.max(0, k)] : dm ? DH : base + k * ts); S.lvf = (x) => { const a = Math.floor(x); return lerp(S.lv(a), S.lv(a + 1), x - a); }; S.th = (k) => (k < NW ? S.lv(k + 1) - S.lv(k) : dm ? (DH - S.lv(NW)) + S.offH : ts);
  const prism = (y0, y1, id, ring = RING) => { const o = { pos: [], nor: [], ids: [], bids: [] }; prismInto(o, [ring], [y0, y1], () => id / 255, 0); return geoFrom(o, false); };
  const gA = dm ? null : prism(0, ts, 231), gB = dm ? null : prism(0, ts, 227);
  // 器の形の板（1 棟分）NW 枚。端数の分は、まるごと 1 枚で降らせてから、縁より上を切る
  S.L = []; for (let i = 0; i < NW; i++) { const m = new THREE.Mesh(dm ? domeSlice(S.lv(i), S.lv(i + 1), i % 2 ? 227 : 231) : i % 2 ? gB : gA, i % 2 ? yellowB : yellow); m.position.set(HOME.x, S.lv(i), HOME.z); m.castShadow = true; m.visible = false; m.userData.shared = !dm && i > 1; slabG.add(m); S.L.push(m); }
  if (dm && f) { const sO = Math.max(domeSAt(S.lv(NW)) * 0.6, 0.12); S.offRing = RING.map(([x, z]) => [x * sO, z * sO]); S.offH = (1 - f) * unit.vol / (AREA * sO * sO); }   // 東京ドームの端数：屋根のてっぺんまでが入る分。あふれた分は屋根の上に乗る（切って落とす）
  S.offY = dm ? DH - S.lv(NW) : f * ts;
  if (f) { const g = new THREE.Group(), yb = S.lv(NW), id = NW % 2 ? 227 : 231, lo = new THREE.Mesh(dm ? domeSlice(yb, DH, id) : prism(0, f * ts, id), NW % 2 ? yellowB : yellow), cap = new THREE.Mesh(dm ? prism(-0.04, 0.06, 244, S.offRing) : prism(f * ts - 0.04, f * ts + 0.06, 244), cutL), off = new THREE.Mesh(dm ? prism(0, S.offH, id, S.offRing) : prism(0, (1 - f) * ts, id), NW % 2 ? yellowB : yellow);
    if (dm) cap.position.y = S.offY; off.position.y = S.offY; for (const m of [lo, cap, off]) m.castShadow = true; g.add(lo, cap, off); g.position.set(HOME.x, yb, HOME.z); g.visible = false; slabG.add(g); S.fr = { g, lo, cap, off, yb }; }
  // 手前の縁（見せ場のカメラ＝方位 238° から見て）
  { const a = rad(238), dx = Math.sin(a), dz = -Math.cos(a); let bf = 0, bd = -1e9; for (let j = 0; j < 240; j++) { const q = ringAt(1, j / 240), d = q.x * dx + q.z * dz; if (d > bd) { bd = d; bf = j / 240; } } S.front = bf; }
  S.gAll = clamp(Math.sqrt(0.85 * A / (unit.d * unit.w)), 1, 14); S.yHi = S.top + Math.max(14 * SV, unit.hh * 0.35);   // 残りの棟が板になる広がり・降りてくる高さ
  // 待っている棟（12-01 から、まわりに散らさず 1 つのかたまりに）：何棟分を切り上げた数（8.90 なら 9 棟）を、器の右奥（カメラから見て横の少し奥）に、同じ向き（長い向きを奥へ）・行と列・同じすき間で並べる。ひと目で数えられるように
  // 器の手前や、画面で器と重なる所には置かない（器が隠れる・黄色どうしが混ざる）。縦長の画面などで横だと遠くなる時は、真奥（画面で器の上）へ。行の数と置き場は、カメラの引きがいちばん小さくなるものを選ぶ
  // u＝画面の右、v＝奥（カメラの反対）。器に近い棟から順に（はじめの k0 棟が器へ引かれ、残りもその順に飛ぶので、飛ぶ棟が残っている棟を横切らない）
  { const a = rad(238), bx = -Math.sin(a), bz = Math.cos(a), rx = -bz, rz = bx, el = rad(38), se = Math.sin(el), ce = Math.cos(el), asp = W / Math.max(H, 1), hm = Math.max(unit.hh, HLOD);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [x, z] of RING) { const u = x * rx + z * rz, v = x * bx + z * bz; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const g = Math.max(Math.min(unit.w * 0.3, unit.hh * 0.5 + 2 * SR), 2.5 * SR), gs = Math.max((u1 - u0) * 0.15, unit.w, 8 * SR), gb = HLOD * ce / se + Math.max(unit.w, 8 * SR);   // g＝棟どうしのすき間（平たい物は狭く）、gs＝器との横のすき間、gb＝真奥の時のすき間（画面で器のてっぺんより上に出る）
    let B0 = null;
    for (let rows = 1; rows <= nLine; rows++) { const cols = Math.ceil(nLine / rows); if (rows > 1 && Math.ceil(nLine / (rows - 1)) === cols) continue;   // 列の数が同じなら、行の少ない方だけ
      const bw = cols * unit.w + (cols - 1) * g, bd = rows * unit.d + (rows - 1) * g;
      for (const side of [1, 0]) { const pu = side ? u1 + gs : (u0 + u1) / 2 - bw / 2, pv = side ? Math.max(v1, (v0 + v1) / 2 + bd) - bd : v1 + gb;   // 1＝右奥（後ろの端は器の後ろの端にそろえる）、0＝真奥
        const U0 = Math.min(u0, pu), U1 = Math.max(u1, pu + bw), V0 = Math.min(v0, pv), V1 = Math.max(v1, pv + bd), c = Math.max((U1 - U0) / asp, (V1 - V0) * se + hm * ce) * (side ? 1 : 1.08);
        if (!B0 || c < B0.c) B0 = { c, rows, cols, side, pu, pv }; } }
    const { rows, cols, side, pu, pv } = B0, cells = [];
    if (side) for (let i = 0; i < cols; i++) { const m = Math.min(rows, nLine - i * rows); for (let j = 0; j < m; j++) cells.push([i, j + (rows - m) / 2]); }   // 器に近い列から、手前から奥へ（半端な列は真ん中に）
    else for (let j = 0; j < rows; j++) { const m = Math.min(cols, nLine - j * cols); for (let i = 0; i < m; i++) cells.push([i + (cols - m) / 2, j]); }   // 器に近い行から
    S.line = cells.map(([i, j]) => { const u = pu + i * (unit.w + g) + unit.w / 2, v = pv + j * (unit.d + g) + unit.d / 2; return { x: HOME.x + u * rx + v * bx, z: HOME.z + u * rz + v * bz, ry: -Math.atan2(bz, bx) }; });
    // カメラ（slabWide＝器とかたまりの両方、slabHome＝かたまりが空になってからの器だけ）：器の外形とかたまりの角が画面に収まる真ん中と広さ。手前ほど大きく見えるので、遠近を入れて何度か合わせ直す
    // mx・my＝余白。上は見出し（とその下のぼかし）が広いので、真ん中を画面の高さの 2.5% 下げる
    const tv = Math.tan(rad(camera.fov / 2)), th = tv * asp, ringP = (h) => RING.flatMap(([x, z]) => [[x * rx + z * rz, x * bx + z * bz, 0], [x * rx + z * rz, x * bx + z * bz, h]]);
    const fit = (pts, mx, my) => { let uc = 0, vc = 0, yc = 0, d = 0, ex; for (const [u, v, y] of pts) { uc += u / pts.length; vc += v / pts.length; yc += y / pts.length; } for (const [u, v, y] of pts) d = Math.max(d, Math.abs(u - uc) * mx / th, Math.abs((v - vc) * se + (y - yc) * ce) * my / tv);
      for (let it = 0; it < 6; it++) { ex = [1e9, -1e9, 1e9, -1e9]; for (const [u, v, y] of pts) { const z = d + (v - vc) * ce - (y - yc) * se, X = (u - uc) / z, Y = ((v - vc) * se + (y - yc) * ce) / z; ex = [Math.min(ex[0], X), Math.max(ex[1], X), Math.min(ex[2], Y), Math.max(ex[3], Y)]; }
        const k = Math.max((ex[1] - ex[0]) * mx / 2 / th, (ex[3] - ex[2]) * my / 2 / tv), sy = ((ex[2] + ex[3]) / 2 + 0.05 * tv * k) * d; uc += (ex[0] + ex[1]) / 2 * d; vc += sy * se; yc += sy * ce; d *= k; }
      return { x: HOME.x + uc * rx + vc * bx, y: yc, z: HOME.z + uc * rz + vc * bz, fw: 2 * d * th, fh: 2 * d * tv * 0.999 }; };
    const bw = cols * unit.w + (cols - 1) * g, bd = rows * unit.d + (rows - 1) * g, blk = []; for (const u of [pu, pu + bw]) for (const v of [pv, pv + bd]) for (const y of [0, unit.hh]) blk.push([u, v, y]);
    Object.assign(S, { rows, cols, side, wide: fit([...ringP(S.top), ...blk], 1.1, 1.4), home: fit(ringP(S.yHi + ts), 1.35, 1.45) }); }
  // はじめの k0 棟：器に引き込んでから、切って・踏んで板にする（切る前は 1 つの箱に見えるよう、切れ目の番号を同じにしておく）。k＝何枚に切るか
  const spots = ringPts(k0, 0.7); S.nat = [];
  for (let u = 0; u < k0; u++) { const k = u === 0 ? 6 : 4, hs = unit.hh / k, g = new THREE.BoxGeometry(unit.d, hs, unit.w); g.translate(0, hs / 2, 0); idAttr(g, (236 - u * 3) / 255);
    const P = { x: HOME.x + spots[u].x, z: HOME.z + spots[u].z }, sl = []; for (let s = 0; s < k; s++) { const m = new THREE.Mesh(g, yellow); m.userData.shared = s > 0; m.castShadow = true; m.visible = false; slabG.add(m); sl.push(m); }
    const avoid = spots.slice(u + 1).map((q) => ({ x: HOME.x + q.x, z: HOME.z + q.z })), rr = big * 0.75, cand = ringPts(k * 6, 0.86).map((q) => ({ x: HOME.x + q.x, z: HOME.z + q.z })).filter((q) => avoid.every((a) => Math.hypot(a.x - q.x, a.z - q.z) > rr));
    const Q = cand.length >= k ? Array.from({ length: k }, (_, j) => cand[Math.floor((j + 0.5) * cand.length / k)]) : ringPts(k, 0.86).map((q) => ({ x: HOME.x + q.x, z: HOME.z + q.z }));   // まだ板になっていない箱の所は避ける
    S.nat.push({ P, k, hs, sl, Q, line: S.line[u], grow: clamp(Math.sqrt(1.3 * A / (k * unit.d * unit.w)), 1, 7) }); }
  // 残り（列の k0 番から）：列から浮いて、空中で板になって、降りる
  const gBox = new THREE.BoxGeometry(unit.d, unit.hh, unit.w); gBox.translate(0, unit.hh / 2, 0); idAttr(gBox, 233 / 255);
  S.rest = []; for (let j = k0; j < nLine; j++) { const m = new THREE.Mesh(gBox, yellow); m.userData.shared = j > k0; m.castShadow = true; m.visible = false; slabG.add(m); S.rest.push({ m, j, line: S.line[j] }); }
  // 時刻（見せ場の始まりからの秒）
  S.lineDt = Math.min(0.09, 1.1 / nLine); const lineAt = (j) => 0.3 + j * S.lineDt; S.lineAt = lineAt;
  let t = Math.max(1.8, lineAt(nLine - 1) + 0.5);
  S.nat.forEach((N, u) => { const slow = u === 0; N.enter0 = t; N.enter1 = t + (slow ? 0.7 : 0.45); t = N.enter1;
    if (slow) { S.look0 = t + 0.3; S.mold0 = S.look0 + 1.5; S.mold1 = S.mold0 + 1.3; t = S.mold1 + 0.2; } else t += 0.1;
    N.hop = t; N.cuts = Array.from({ length: N.k - 1 }, (_, j) => N.hop + (slow ? 0.5 : 0.3) + j * (slow ? 0.17 : 0.09));
    N.fly0 = N.cuts[N.cuts.length - 1] + (slow ? 0.35 : 0.2); N.fly1 = N.fly0 + (slow ? 0.75 : 0.45) + N.k * 0.04; N.st = N.fly1 + (slow ? 0.45 : 0.3); N.end = N.st + (slow ? 1.5 : 0.4); t = N.end; });
  S.rest0 = t + 0.2; const nR = S.rest.length, durR = nR > 1 ? clamp(0.35 + 0.22 * nR, 0.5, 4) : 0;
  S.rest.forEach((R, i) => { R.go = S.rest0 + durR * Math.pow(nR > 1 ? i / (nR - 1) : 0, 0.8) + (f && i === nR - 1 && nR > 1 ? 0.45 : 0); R.swap = R.go + 0.45; R.land = R.swap + 0.35; });   // 端数の 1 棟は、少し間をあけて
  S.fracLand = f ? S.rest[nR - 1].land : null; S.cut = f ? S.fracLand + 1.0 : null; S.empty = nR ? S.rest[nR - 1].swap : S.nat[k0 - 1].enter1;   // empty＝待っている棟がなくなる時（カメラを器へ戻す）
  const lastFull = f ? (nR > 1 ? S.rest[nR - 2].land : S.nat[k0 - 1].st) : (nR ? S.rest[nR - 1].land : S.nat[k0 - 1].st), slam = f ? S.cut + 0.35 : lastFull + 0.6;
  pile.T = { pop: 0.12, lidOut: 1.45, first: S.nat[0].st, fracLand: S.fracLand ?? Infinity, sq0: Infinity, sq1: Infinity, back: Infinity, cut: S.cut ?? Infinity, slam, look0: slam + 0.4, look1: slam + 1.35, res0: slam + 1.85, res1: slam + 2.75, band: slam + 2.15, ui: slam + 2.6, last5: lastFull };
  // 数え上げ（見出しの数・音）：器の中に板が 1 枚できるごとに 1。端数の 1 棟も、入った時は 1 と数え（8.90 なら 9）、切ってから 8.90
  pile.n = nLine; pile.land = new Float32Array([...S.nat.map((N) => N.st), ...S.rest.map((R) => R.land)]); pile.xyz = new Float32Array(nLine * 3); pile.cs = new Float32Array(nLine * 2);
  for (let i = 0; i < nLine; i++) pile.xyz.set([HOME.x, S.lv(i + 1) - unit.hh, HOME.z], i * 3);
  pile.im.count = 0; pile.topY = S.top; pile.fracPos = new THREE.Vector3(HOME.x, S.top, HOME.z);
  S.gapS = undefined; pile.slab = S;
}
function setUnit(u, mode = top) { unit = u; if (u !== SAMPLE && u !== DOME_U && !u.towerU) lastU = u; buildHero(mode); buildPile(); }

// ====== 4a. 測られる物を替える（設計図 3.8）：置いた街の建物を、東京ドームの代わりにする ======
const tKey = (i) => 't:' + (Wd.kind === 'town' ? Wd.key + '#' + i : 'b' + i);
// 降らせられるか：数が多すぎる（小さすぎる）・入れ物より大きい物は、数だけ伝えて降らせない
let fitMemo = { k: '', v: null };
// 11-29 夜：「入りません」で止めない。降らせる絵が作れない組み合わせは、はじめの場面のまま、答えの文と数を見出しに出す（1 に満たない時は、ものさし 1 個のうち届く所まで黄色）
//   why … big＝ものさしの方が大きい（1 に満たない・足元が器より広い）／many＝多すぎる（4 万超）／tall＝背が高くて屋根から突き出る（東京ドームは板にできない）／shape＝形が合わず並ばない（61 以上）
function stillOf(u) {
  const k = TG.key + '|' + u.key; if (fitMemo.k === k) return fitMemo.v;
  const r = DVOL / u.vol, n = Math.floor(r + 1e-9);
  const slab = !TG.ward && n >= 1 && n <= SLAB_BIG;   // 12-05：形が合わない物は、板にして積めば見せられる（東京ドームの器でも。屋根の下を同じかさずつに分ける）
  const why = n > CAP ? 'many' : r < 1 - 1e-9 ? 'big' : slab ? null : u.area > AREA * 1.001 ? 'big' : u.hh > HLOD * 1.02 && (TG.dome || n > SLAB_MAX) ? 'tall' : !TG.dome && !TG.ward && n > SLAB_MAX && !gridCols(u, 0.94, true).length ? 'shape' : null;
  const v = why ? { why, r } : null; fitMemo = { k, v }; return v;
}
const volTxt = (v) => (v >= 1e5 ? (v / 1e4).toFixed(1) + ' 万' : fmt(v));
// 見出しの「ものさし ○○ 個分。」の 3 つの部分（前の字・数・後ろの字）。ごく小さい時も「0.036 個分」（問いが「何個分？」なので）
function stillParts(s) { return [uName() + (s.why === 'many' ? ' 約 ' : ' '), s.why === 'many' ? fmt(s.r) : tsNum(s.r), ' ' + unit.ctr + '分。']; }
function stillSub(s) {
  const why = s.why === 'big' ? (s.r < 1 ? uName() + 'の方が大きいので、1 ' + unit.ctr + 'のうち届く所まで黄色にした' : uName() + 'の足元の方が広いので、中には入れずに比べた') : s.why === 'many' ? '数が多すぎるので、降らせる絵は出していない' : s.why === 'tall' ? uName() + 'は背が高く、' + tShort() + 'から突き出るので、降らせる絵は出していない' : '形が合わず並ばないので、降らせる絵は出していない';
  return '体積 ' + volTxt(DVOL) + ' ÷ ' + volTxt(unit.vol) + ' m³。' + why;
}
const fitMsg = (u) => (stillOf(u) && !overOf(u) ? '体積で比べた（この組み合わせは、降らせる絵が出ない）' : null);
// ====== 4e. 1 に満たない時（ものさしの方が大きい）の見せ場（12-05）：降らせる向きを逆にする。
// メジャー君がテープで測りたい物を吊り上げ、ものさし 1 個（中の見える入れ物）の上へ運んで置き、跳び乗って踏んで押し込む。
// 押し込んだ分だけ入れ物の下から黄色がたまり（数も 0 から上がる）、止まった高さを横からテープで示す。最後に測りたい物は元の所へ戻る ======
const overOf = (u) => { const s = stillOf(u); return s && s.why === 'big' && s.r < 1 - 1e-9 ? s : null; };
const noShow = (u) => !!stillOf(u) && !overOf(u);   // 見せ場を出さない（数だけ伝える）組み合わせ
const glassM = new THREE.MeshLambertMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.3, depthWrite: false }), glassLineM = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.85 });
let ovGlass = [];
const ovSc = { xz: 1, y: 1, hide: false };   // 測りたい物（dome）の伸び縮み（updateCamera で掛ける）
let ov = null;
function ovHero(stage, k = 1) {   // home＝まるごとの 1 個／fill＝入れ物と、たまった黄色（k＝たまり具合 0〜1）／still＝届いた所まで黄色・上は白（数だけ伝える時と同じ絵）
  const H = hero.userData.ov; if (!H) return;
  H.full.visible = stage === 'home'; H.glass.visible = stage === 'fill'; H.up.visible = stage === 'still'; H.lo.visible = stage === 'still' || (stage === 'fill' && k > 0.002); const q = stage === 'fill' ? 0.985 : 1; H.lo.scale.set(q, stage === 'fill' ? Math.max(k, 0.002) : 1, q);   // 入れ物の壁と黄色の壁が重なると、線の絵がちらつくので、少し内側に
}
function ovReset() { if (!ov && !ovSc.hide && ovSc.y === 1 && ovSc.xz === 1 && !pos.ry) return; ov = null; ovSc.xz = ovSc.y = 1; ovSc.hide = false; pos.ry = 0; if (atDome()) { pos.x = HOME.x; pos.z = HOME.z; pos.y = 0; } }
function ovBuild(s) {
  const TH = TOPH(), ca = Math.cos(TG.ang), sa = Math.sin(TG.ang); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const [x, z] of RING) { const u = x * ca + z * sa, v = -x * sa + z * ca; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const fit = Math.min(1, 0.92 * unit.d / Math.max(u1 - u0, 0.1), 0.92 * unit.w / Math.max(v1 - v0, 0.1));   // 入れ物の口より大きい物は、運ぶ間に口の大きさまで縮める（向きも口に合わせる）
  const rim = unit.hh, up = rim + Math.max(6 * SV, Math.max(rim, TH) * 0.12);
  const T = { glass: 0.3, lift0: 0.55, lift1: 1.45, carry1: 2.5, land: 3.0, jump: 3.2, st0: 3.55, st1: 5.15 };
  T.slam = T.st1 + 0.15; T.off = T.slam + 0.1; T.look0 = T.slam + 0.4; T.mark = T.slam + 0.6; T.res0 = T.slam + 1.6; T.back = T.res0 + 0.25; T.res1 = T.res0 + 0.9; T.ui = T.res0 + 0.95;
  ov = { r: s.r, part: clamp(s.r, 0.004, 0.996), fit, rim, up, TH, phi: hero.rotation.y + TG.ang, T, small: s.r < 0.095, side: null };
}
const ovTxt = () => tsNum(ov.r);
function ovStep(t, p) {
  const O = ov, T = O.T, ev = (te, fn) => { if (p < te && t >= te) fn(); }, Hp = housePos;
  // 測りたい物：吊り上げる → 入れ物の上へ運ぶ（向きと口の大きさを合わせる）→ 口に置く → 踏まれて入れ物へ入っていく → （見えない）→ 元の所に戻る
  let x = HOME.x, z = HOME.z, y = 0, ry = 0, xz = 1, sy = 1, hide = false;
  if (t < T.lift1) { const k = clamp((t - T.lift0) / (T.lift1 - T.lift0), 0, 1); y = k > 0 ? O.up * outBack(k, 1.25) : 0; }
  else if (t < T.carry1) { const k = ease((t - T.lift1) / (T.carry1 - T.lift1)); x = lerp(HOME.x, Hp.x, k); z = lerp(HOME.z, Hp.z, k); y = O.up + Math.sin(Math.PI * k) * O.up * 0.08; ry = lerp(0, O.phi, k); xz = lerp(1, O.fit, k); }
  else if (t < T.st0) { x = Hp.x; z = Hp.z; ry = O.phi; xz = O.fit; const k = clamp((t - T.carry1) / (T.land - T.carry1), 0, 1); y = lerp(O.up, O.rim, easeIn(k)); if (t >= T.land) { const d = t - T.land; sy = 1 - 0.1 * Math.exp(-d * 12) * Math.cos(d * 30); } }
  else if (t < T.st1) { x = Hp.x; z = Hp.z; ry = O.phi; xz = O.fit; y = O.rim; const k = ease((t - T.st0) / (T.st1 - T.st0)); sy = Math.max(1 - k, 0.002) * (1 - 0.06 * Math.abs(Math.sin((t - T.st0) * 15))); }   // 踏むたびに、ぐっと沈む
  else if (t < T.back) hide = true;
  else { const k = clamp((t - T.back) / 0.5, 0, 1); sy = Math.max(outBack(k, 2.2), 0.002); }   // 元の所に、ぽんと戻る
  pos.x = x; pos.z = z; pos.y = y; pos.ry = ry; pos.tilt = 0; ovSc.xz = xz; ovSc.y = sy; ovSc.hide = hide;
  // 入れ物（ものさし 1 個）：はじめに中の見える入れ物に変わり、押し込む間に下から黄色がたまる
  const fk = t < T.st0 ? 0 : ease((t - T.st0) / (T.st1 - T.st0)); ovHero(t < T.glass ? 'home' : 'fill', fk); O.fk = fk;
  if (t >= T.glass && t < T.glass + 0.4) { const d = t - T.glass; const e = 1 + 0.05 * Math.exp(-d * 10) * Math.cos(d * 28); hero.scale.set(e, 1, e); } else hero.scale.set(1, 1, 1);
  // メジャー君：帯からテープで吊る → 置いたら跳び乗って踏む → 押し込んだら横へ跳び下り、たまった高さへテープを張る
  const topY = pos.y + O.TH * ovSc.y;
  if (t < T.land + 0.12) { const hk = S3(pos.x, topY + 2, pos.z); Object.assign(tape, { on: true, ex: clamp(hk.x, -100, W + 100), ey: clamp(hk.y, -200, H) }); }
  ev(T.glass, () => { SND.pop(); kick = 0.6; mjSay(LINES.furuOverCup(uName())); });
  ev(T.lift0, () => { SND.reel(0.8, true); kick = 0.6; });
  ev(T.land, () => { SND.thump(0.9); kick = 1; });
  ev(T.jump, () => { mjGo({ x: Hp.x, y: topY, z: Hp.z }, -1); mjs.noStub = true; mjs.hopH = 72; mjSay(LINES.furuOverPush()); });
  if (t >= T.jump && t < T.off && mjs.out && !mjs.wFrom) mjs.wTo = { x: Hp.x, y: Math.max(topY, O.rim), z: Hp.z };
  if (t >= T.st0 && t < T.st1) kick = Math.max(kick, 0.55 + 0.45 * Math.sin((t - T.st0) * 30));
  ev(T.st0, () => SND.squeeze()); ev(T.st0 + (T.st1 - T.st0) * 0.5, () => SND.squeeze());
  { const n = Math.floor(fk * 20 + 1e-6), n0 = O.cnt ?? 0; if (n > n0 && t < T.slam) { SND.koto(n % 40, 0.5); countPulse = Math.max(countPulse, 0.5); } O.cnt = n; }
  ev(T.slam, () => { SND.don(); kick = 1; mjDo('surprise', { from: 0.25, dur: 1.3 }); });
  // 押し込んだら、画面の右の縁へ跳び、たまった高さに合わせて横からテープを張る（積むと同じ。地面から斜めに張ると、高さの印に見えない）。答えのボタンが出る前に巻き戻し、赤い線と札だけ残す
  ev(T.off, () => { _v.setFromMatrixColumn(camera.matrixWorld, 0); const e = Math.max(unit.d, unit.w) * 0.5; O.far = { x: Hp.x - _v.x * e, z: Hp.z - _v.z * e }; O.near = { x: Hp.x + _v.x * e, z: Hp.z + _v.z * e }; mjHome(); });
  const lv = O.rim * O.part;
  if (O.far && t >= T.off + 0.3 && t < T.ui) { const A = S3(O.near.x, lv, O.near.z), mh = L.mh * 0.82, sy = clamp(A.y + (L.tailR ?? 0.45) * mh, L.headY + L.headPx * 2.6 + mh, L.by - 8); if (!O.perch) { mjPerch({ x: W - mh * 0.2, y: sy }, mh); mjs.noStub = true; O.perch = true; } else if (mjs.sp) mjs.sp.y = sy; }
  if (O.perch && t >= T.ui) { mjHome(); O.perch = false; }
  if (O.far && t >= T.mark && t < T.ui) { const c = S3(O.far.x, lv, O.far.z), k = easeOut(clamp((t - T.mark) / 0.3, 0, 1)) * (1 - easeIn(clamp((t - T.ui + 0.22) / 0.22, 0, 1))); Object.assign(tape, { on: k > 0.02, ex: lerp(L.tail.x, c.x, k), ey: lerp(L.tail.y, c.y, k) }); }
  ev(T.ui - 0.22, () => SND.zip(0.2));
  O.markP = O.far && t >= T.mark + 0.3 ? S3(O.far.x, lv, O.far.z) : null; O.markQ = O.far ? S3(O.near.x, lv, O.near.z) : null;
  ev(T.mark, () => { mjDo('shoot', { from: 0.42, dur: 0.5 }); SND.zip(0.18); }); ev(T.mark + 0.3, () => { SND.latch(); kick = 0.6; });
  ev(T.res0, () => { mjDo('surprise'); mjSay(LINES.furuOver(ovTxt() + ' ' + unit.ctr + '分', uName())); if (ACT) mjLens(ovTxt(), 1.6); });
  ev(T.back, () => { SND.pop(); kick = 0.7; });
}
// 読んだ街の建物の外形：上を向いた面の、外まわりの辺をつないだ輪（いちばん広い輪）
function footprintOfTown(i) {
  const g = Wd.mesh.geometry, P = g.attributes.position, N = g.attributes.normal, Bd = g.attributes.aBid, I = g.index.array, edges = new Map(), pts = new Map();
  const key = (v) => Math.round(P.getX(v) * 50) + ',' + Math.round(P.getZ(v) * 50);
  for (let k = 0; k < I.length; k += 3) {
    if (Math.round(Bd.getX(I[k])) !== i || N.getY(I[k]) < 0.7) continue;
    for (const [u, v] of [[I[k], I[k + 1]], [I[k + 1], I[k + 2]], [I[k + 2], I[k]]]) { const ku = key(u), kv = key(v); if (ku === kv) continue; pts.set(ku, [P.getX(u), P.getZ(u)]); pts.set(kv, [P.getX(v), P.getZ(v)]); const e = ku < kv ? ku + '|' + kv : kv + '|' + ku; edges.set(e, (edges.get(e) || 0) + 1); }
  }
  const adj = new Map(), link = (a, b) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); };
  for (const [e, n] of edges) if (n === 1) { const [u, v] = e.split('|'); link(u, v); link(v, u); }
  let best = null, bestA = 0; const seen = new Set();
  for (const s0 of adj.keys()) {
    if (seen.has(s0)) continue; const loop = [s0]; seen.add(s0); let prev = null, cur = s0;
    for (let guard = 0; guard < 4000; guard++) { const nx = adj.get(cur).find((q) => q !== prev && !seen.has(q)); if (!nx) break; loop.push(nx); seen.add(nx); prev = cur; cur = nx; }
    if (loop.length < 3) continue; const r = loop.map((k) => pts.get(k)); let A = 0; r.forEach((a, j) => { const b = r[(j + 1) % r.length]; A += a[0] * b[1] - b[0] * a[1]; });
    if (Math.abs(A) > bestA) { bestA = Math.abs(A); best = r; }
  }
  return best;
}
function targetFromBuilding(i) {
  let ring, h, hb, area, label, kind, hs, tower = null;
  if (Wd.kind === 'town') { const b = Wd.recs[i], code = String(b.usageCode ?? ''), txt = String(b.usage ?? ''); ring = footprintOfTown(i); if (!ring) return null; hb = Math.max(b.hBox ?? b.meshH ?? 3, 0.5); h = b.h ?? hb; hs = b.h != null; area = b.area ?? b.areaMesh ?? null; label = b.name ? String(b.name).slice(0, 18) : null;
    kind = ['411', '413', '415'].includes(code) || /^(住宅|店舗等併用住宅|作業所併用住宅)$/.test(txt) ? '家' : ['412', '414'].includes(code) || /共同住宅/.test(txt) ? 'マンション' : '建物'; }
  else { const b = B[i]; ring = cleanRing(b.rings[0]); area = b.area; hb = b.vol / b.area; h = b.h > 0 ? b.h : b.H; hs = b.h > 0; label = b.name || null; kind = ['411', '413', '415'].includes(b.usage) ? '家' : ['412', '414'].includes(b.usage) ? 'マンション' : '建物'; if (b.tower && b.h > b.H + 3) tower = cleanRing(b.tower); }
  if (ring.length < 3) return null;
  const c = polyCentroid(ring); ring = ring.map(([x, z]) => [x - c[0], z - c[1]]); if (tower) tower = tower.map(([x, z]) => [x - c[0], z - c[1]]);
  let A = 0, sxx = 0, szz = 0, sxz = 0; ring.forEach((a, j) => { const b = ring[(j + 1) % ring.length]; A += a[0] * b[1] - b[0] * a[1]; sxx += a[0] * a[0]; szz += a[1] * a[1]; sxz += a[0] * a[1]; }); A = Math.abs(A) / 2;
  area ??= A; if (!(area >= 8) || !(A >= 8) || !(hb > 0)) return null;   // 小さすぎる物（8 m² 未満）は測らない
  return { key: tKey(i), dome: false, name: label ?? (UNAME && kind === '家' ? UNAME : 'あの' + kind), label, ring, ang: 0.5 * Math.atan2(2 * sxz, sxx - szz), h, hb, vol: area * hb, area, hSrc: hs ? 'PLATEAU の計測高さ' : 'LOD1 の箱の高さ', tower, at: { x: c[0], z: c[1] }, src: { w: Wd.key, i } };
}
// 塔の記録。積む（高さ）だけで使う。高さ＝形のてっぺん（属性の計測高さは、スカイツリーでは形と合わない）
let towersP = null; const towerRecs = {};
const getTowers = () => (towersP ??= fetch('./data/towers.json').then((r) => r.json()));
function towerTarget(id, d) {
  if (towerRecs[id]) return towerRecs[id]; let A = 0; d.ring.forEach((a, j) => { const b = d.ring[(j + 1) % d.ring.length]; A += a[0] * b[1] - b[0] * a[1]; }); A = Math.abs(A) / 2;
  return (towerRecs[id] = { key: 'tw:' + id, dome: false, tower3d: true, name: d.name, label: d.name, ring: d.ring, ang: 0, h: d.h, hb: d.h, vol: A * d.h, area: A, hSrc: 'PLATEAU の LOD2 の形のてっぺん', tower: null, clearR: d.clearR, tri: new Float32Array(d.tower), rest: new Float32Array(d.rest), note: d.note, city: d.city });
}
// 区まるごと（12-02）：文京区の境（国土数値情報の行政区域）を、面積で比べる時だけの測りたい物にする。足元＝境の中の広さ
let wardP = null;
const getWard = () => (wardP ??= fetch('./data/ward_bunkyo.json').then((r) => r.json()).then((w) => {
  let ring = w.poly.map(([x, y]) => [x, -y]); const c = polyCentroid(ring); ring = ring.map(([x, z]) => [x - c[0], z - c[1]]); const A = ringArea(ring);
  return { key: 'ward:' + w.code, dome: false, ward: true, only: 'menseki', name: '文京区', label: '文京区', ring, ang: 0, h: 6, hb: 6, vol: A * 6, area: A, hSrc: '', tower: null, note: '区の境：国土数値情報（行政区域）' };
}));
function chooseWard() {   // 文京区を測りたい物にして、敷くの場面へ（ものさしは東京ドーム）
  return getWard().then((T) => { if (fs === 'ret' || busy() || !atDome()) return false; if (top === 'nazoru') nzLeave(); tsumuClear(); top = 'menseki'; setTarget(T); if (unit !== DOME_U) setUnit(DOME_U, 'menseki'); farVeil = 1; startBlend(0.6); mensekiHome(WAIT); return true; }).catch(() => false);
}
function chooseTower(id) {   // LOD2 の建物を測りたい物にする（今のタブを保持したまま待機画面へ）
  return getTowers().then((d) => { if (!d[id] || fs === 'ret' || (atTown() && os !== 'rest')) return false; const T = towerTarget(id, d[id]);
    if (top === 'nazoru') nzLeave();
    if (setTarget(T)) restartScene();
    return true; });
}
function setTarget(T) {
  if (T.key === TG.key) return false; if (T.only) T.prev = TG.only ? TG.prev : TG;   // 塔を出る時に戻す物
  setDims(T); shapeKey = ''; if (!T.dome && !T.tower3d && !T.ward) lastT = T;
  buildHero(top); buildPile();   // 入らない組み合わせでも、ものさしを勝手に戻さない（答えは見出しに出す。stillOf）
  for (const w of [city, ...towns.values()]) { w.traces.length = 0; w.widthDone = false; } best = 0;   // 置いた跡・最高は、前の物の数なので消す
  setInside([], false); poked = []; setPokes([], 0, 0); counting = null; place = null; picked = null; if (wm) { wm = null; mjHome(); }
  return true;
}

// ====== 4b. 積む（高さ）：選んだ物を、東京ドームの高さまで積む。端数は、メジャー君が張ったテープの所で切る（設計図 3.3） ======
// 東京ドームはいつも「それ」（測られる側）。東京ドームより高い建物は、1 棟がテープの所で切られて「0.40 棟分」
const stackG = new THREE.Group(); scene.add(stackG);
let tm = null;
const tsDec = (n) => (n >= 100 ? 0 : n >= 10 ? 1 : n >= 0.095 ? 2 : n > 0 ? Math.min(9, Math.ceil(-Math.log10(n)) + 1) : 2);   // 小数の桁。ごく小さい時は、0 でない数字が 2 つ出るまで（12-05：「1/28」ではなく「0.036 個分」と答える）
const tsNum = (n) => (n >= 100 ? fmt(n) : n.toFixed(tsDec(n)));
function pillarGeo(id0) {   // 積む形：計測高さまで伸ばした柱（公開版と同じ扱い）。id0＝輪郭の線の番号（重ねた境に線が出るよう、1 つおきに替える）
  if (unit.geo) { const g = unit.geo.clone(); g.scale(1, unit.h / unit.hh, 1); idAttr(g, id0 / 255); return g; }
  const fl = unit.fl <= 10 ? Math.max(1, unit.fl) : 1, ys = []; for (let k = 0; k <= fl; k++) ys.push(unit.h * k / fl);
  const o = { pos: [], nor: [], ids: [], bids: [] }, ring = unit.ring ?? [[-unit.d / 2, -unit.w / 2], [unit.d / 2, -unit.w / 2], [unit.d / 2, unit.w / 2], [-unit.d / 2, unit.w / 2]];
  prismInto(o, [ring], ys, (k) => (id0 + (k % 2)) / 255, 0); return geoFrom(o, false);
}
function tsumuBuild() {
  for (const m of [...stackG.children]) stackG.remove(m);
  const hU = Math.max(unit.h, 0.5), n = DH / hU, full = Math.floor(n + 1e-6), frac = n - full, hasFrac = frac > 0.004, total = Math.min(full, 400) + (hasFrac ? 1 : 0);
  const gA = pillarGeo(238), gB = pillarGeo(234), gCap = pillarGeo(244), items = [], gap = total <= 9 ? 0.4 : Math.max(0.05, 3.2 / total);
  for (let j = 0; j < total; j++) {   // j＝下から何番目（0＝地面に立っている 1 つ目）
    const isFrac = hasFrac && j === total - 1, g = j % 2 ? gB : gA, it = { y: j * hU, land: j === 0 ? -9 : 1.3 + (j - 1) * gap, isFrac };
    it.obj = new THREE.Mesh(g, yellow);
    if (isFrac) { const lo = new THREE.Mesh(g, yellow), cap = new THREE.Mesh(gCap, redL); lo.scale.y = frac; lo.castShadow = true; cap.scale.y = 0.004; cap.position.y = frac * hU + 0.05; it.low = new THREE.Group(); it.low.add(lo, cap); it.off = new THREE.Mesh(g, total === 1 ? shellM : yellow); it.off.scale.y = 1 - frac; }   // 1 に満たない時（1 個だけ）は、切った上を飛ばさず、白い殻として残す（1 個のうち、どこまでかが見える）
    for (const o of [it.obj, it.low, it.off]) if (o) { o.position.set(housePos.x, housePos.y + it.y, housePos.z); o.rotation.y = hero.rotation.y; o.castShadow = true; o.visible = false; stackG.add(o); }
    items.push(it);
  }
  const lastLand = total > 1 ? items[total - 1].land : 0.9, one = total === 1 && hasFrac, T = { shoot: 0.5, first: 1.3, cut: hasFrac ? lastLand + (one ? 1.3 : 0.65) : null, slam: lastLand + (hasFrac ? (one ? 2.1 : 1.0) : 0.45) }; T.res0 = T.slam + 1.15; T.ui = T.res0 + 0.55;   // one＝1 に満たない（12-05：前は 0.65 秒で切って、すぐ大きな数で隠れた）
  tm = { n, full, frac, hasFrac, total, items, T, hU, st: 'home', t0: clock, auto: 1, landed: 1, prev: -1 };
}
function tsumuItems(t) {   // 積む物の姿勢。返すのは、着いた数
  const T = tm.T; let landed = 0;
  for (const it of tm.items) {
    const d = t - it.land, cut = it.isFrac && T.cut != null && t >= T.cut, o = cut ? it.low : it.obj;
    it.obj.visible = !cut && d > -FALL; if (it.low) it.low.visible = cut;
    if (d > -FALL) { let y = it.y, sx = 1, sy = 1; if (d < 0) { const q = (d + FALL) / FALL; y += DROP * (1 - q * q); } else if (d < SETTLE) { const e = Math.exp(-d * 15) * Math.cos(d * 34); sy = 1 - 0.16 * e; sx = 1 + 0.07 * e; } o.position.y = housePos.y + y; if (!cut) o.scale.set(sx, sy, sx); }
    if (d >= 0) landed++;
    if (it.off && tm.total === 1) { const q = T.cut != null ? t - T.cut : -1; it.off.visible = q >= 0; if (q >= 0) { it.off.position.set(housePos.x, housePos.y + it.y + tm.frac * tm.hU, housePos.z); it.off.rotation.set(0, hero.rotation.y, 0); } }
    else if (it.off) { const q = T.cut != null ? t - T.cut : -1; it.off.visible = q >= 0 && q < 1.8; if (q >= 0) { it.off.position.set(housePos.x - 30 * q, housePos.y + it.y + tm.frac * tm.hU + 16 * q - 46 * q * q, housePos.z + 14 * q); it.off.rotation.set(q * 1.3, hero.rotation.y, q * 2.4); } }
  }
  return landed;
}
function tsumuHome(autoAt = 1) {
  mjs.line = null;   // 12-05：前の組の答えの一言を、待機画面に残さない
  ovReset(); top = 'tsumu'; fs = 'tsumu'; buildHero('tsumu'); tsumuBuild(); tm.auto = autoAt; hero.visible = false; pile.im.visible = false; fracG.visible = false; poseLid(0); city.mesh.visible = false; solidK = 1;
  pull = retract = autoShoot = null; toast = null; mjHome(); tsumuItems(-5); lastInput = clock;
}
function tsumuClear() { if (!tm && top !== 'tsumu') return; for (const m of [...stackG.children]) stackG.remove(m); tm = null; city.mesh.visible = Wd === city; hero.visible = true; mjHome(); farVeil = 1; }
function tsumuStep() {
  if (!tm) return; const t = clock - tm.t0, T = tm.T;
  if (tm.st === 'home') { if (t >= tm.auto) { tm.st = 'show'; tm.t0 = clock; tm.prev = -1e-6; } tsumuItems(-5); return; }
  const p = tm.prev, ev = (te, fn) => { if (te != null && p < te && t >= te) fn(); };
  // メジャー君：画面の右の縁へ跳び、東京ドームのてっぺんの高さにテープを張る（比べる 2 つの間には立たない）
  const A = S3(HOME.x, DH, HOME.z), E = S3(housePos.x, DH, housePos.z), mh = L.mh * 0.82, sy = A.y + (L.tailR ?? 0.45) * mh;
  if (ACT && mjv) climbStep(t, T, A, E, ev); else if (!mjs.sp || !mjs.out) { mjPerch({ x: W - mh * 0.2, y: sy }, mh); mjs.noStub = true; } else mjs.sp.y = sy;
  if (!(ACT && mjv)) { ev(T.shoot, () => { mjDo('shoot', { from: 0.42, dur: 0.5 }); SND.zip(0.18); }); ev(T.shoot + 0.3, () => { SND.latch(); kick = 0.6; }); }
  const tk = easeOut(clamp((t - T.shoot) / 0.3, 0, 1)); if (tk > 0.01 && mjs.outK > 0.8 && !(ACT && mjv)) Object.assign(tape, { on: true, ex: lerp(L.tail.x, E.x - 56, tk), ey: lerp(L.tail.y, A.y, tk) });
  const landed = tsumuItems(t);
  if (landed > tm.landed) { SND.koto(landed, 0.9); SND.thump(0.4); countPulse = 1; kick = Math.max(kick, 0.5); tm.landed = landed; }
  ev(T.cut, () => { SND.slice(); kick = 1; }); ev(T.slam, () => { SND.don(); kick = 1; });
  ev(T.res0, () => { const txt = tsNum(tm.n) + ' ' + unit.ctr + '分'; if (tm.n < 1) { mjDo('surprise'); mjSay(LINES.tsumuOver(txt, uName())); } else { mjDo('smile', { dur: 2.2 }); mjSay(LINES.tsumu(txt)); } });
  if (t >= T.ui) tm.st = 'result'; tm.prev = t;
}

// ====== 4d. 面積（敷く）：測りたい物の足元に、ものさしの「同じ広さの四角」を、本物の大きさのまま角から敷く（設計図_面積_11-29）。
// 境からはみ出す四角は境で切り、切れた四角は残った割合で数える（公開版 tileArea と同じ数え方。だから、見える数＝足元 ÷ 足元）。
// 1 に満たない時は、ものさし 1 個の足元（白）の上に、測りたい物の足元（黄）を重ねる。測りたい物・ものさしは、札で選んだ物そのまま ======
const areaG = new THREE.Group(); scene.add(areaG);
let ms = null, domeFlat = 1;   // domeFlat＝測りたい物を足元へつぶす倍率（1＝立っている。updateCamera で dome の高さに掛ける）
const MS_CAP = 12000, MFALL = 0.28;   // これより多い時は絵を出さない／四角が降りてくる秒
function clipRect(P, x0, z0, x1, z1) {   // 多角形 P を、四角 [x0, x1]×[z0, z1] で切る（Sutherland–Hodgman。公開版から）
  let out = P;
  const edges = [[(p) => p[0] >= x0, (a, b) => [x0, a[1] + (b[1] - a[1]) * (x0 - a[0]) / (b[0] - a[0])]], [(p) => p[0] <= x1, (a, b) => [x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0])]],
    [(p) => p[1] >= z0, (a, b) => [a[0] + (b[0] - a[0]) * (z0 - a[1]) / (b[1] - a[1]), z0]], [(p) => p[1] <= z1, (a, b) => [a[0] + (b[0] - a[0]) * (z1 - a[1]) / (b[1] - a[1]), z1]]];
  for (const [inside, cross] of edges) { const inp = out; out = []; for (let i = 0; i < inp.length; i++) { const a = inp[(i + inp.length - 1) % inp.length], b = inp[i]; if (inside(b)) { if (!inside(a)) out.push(cross(a, b)); out.push(b); } else if (inside(a)) out.push(cross(a, b)); } if (!out.length) break; }
  return out;
}
function plateGeo(ring, y0, y1, id) { const o = { pos: [], nor: [], ids: [], bids: [] }; prismInto(o, [ring], [y0, y1], () => id / 255, 0); return geoFrom(o, false); }
function mensekiWipe() { for (const m of [...areaG.children]) { areaG.remove(m); m.geometry?.dispose(); } }
function mensekiBuild() {
  mensekiWipe(); areaG.position.set(HOME.x, 0, HOME.z); areaG.rotation.y = -TG.ang;   // areaG の中は「測りたい物の長い向き」にそろえた座標（u＝長い向き、v＝それと直角）
  const n = AREA / unit.area, K = n > MS_CAP ? Math.ceil(Math.sqrt(n / 4000)) : 1, kU = Math.sqrt(unit.area / (unit.d * unit.w)), cd = unit.d * kU * K, cw = unit.w * kU * K;   // 12-05：数が多すぎる時は、K × K 個をまとめた 1 枚で敷く（1 枚＝K² 個分）   // ものさしの「同じ広さの四角」（縦横の比は今の d：w）
  // 外形の線で測った広さと、PLATEAU の属性の足元の広さが少し違う時は、外形をその分だけ伸び縮みさせて、敷いた数と答えを合わせる（15% より違う時はそのまま）
  const ca = Math.cos(TG.ang), sa = Math.sin(TG.ang), A0 = ringArea(RING), s0 = A0 > 0 ? Math.sqrt(AREA / A0) : 1, sc = Math.abs(s0 - 1) < 0.15 ? s0 : 1;
  const P = RING.map(([x, z]) => [(x * ca + z * sa) * sc, (-x * sa + z * ca) * sc]);
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [u, v] of P) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  const th = Math.max(0.08, RM * 0.012), base = TG.ward ? HLOD + 1.5 : Math.max(DH, HLOD) * 0.004 + 0.06, mode = n < 1 - 1e-9 ? 'lay' : 'tile';
  const M = ms = { K, u0, u1, n, cd, cw, mode, st: 'home', t0: clock, auto: GO, prev: -1, cells: [], base, th, drop: Math.max(6, RM * 0.5), shown: 0, landedK: 0, im: null, plate: null, ext: RMAX, sum: 0, heroWhite: false, pBase: base };
  if (mode === 'tile') {
    for (let j = 0; v0 + j * cw < v1 - 1e-6; j++) for (let i = 0; u0 + i * cd < u1 - 1e-6; i++) {
      const a0 = u0 + i * cd, b0 = v0 + j * cw, c = clipRect(P, a0, b0, a0 + cd, b0 + cw); if (c.length < 3) continue;
      const f = Math.min(ringArea(c) / (cd * cw), 1); if (f < 1e-4) continue;
      M.cells.push({ i, j, a0, b0, c, f, full: f > 0.9995 });
    }
    M.cells.sort((a, b) => a.j - b.j || (a.j % 2 ? b.i - a.i : a.i - b.i));   // 角から、列ごとに行って戻る
    M.intro = ACT && !!mjv && M.cells.length >= 2 && M.K === 1; M.I = { J0: 0.45, S0: 1.05, S1: 1.4, R1: 1.95, F0: 2.45 };   // 12-02：敷く前に、横の 1 個をメジャー君が踏んで平らにし、同じ広さの四角 1 枚に変えて、1 枚目として敷く
    const N = M.cells.length, dur = clamp(0.35 * N, 0.8, 0.9 + 0.13 * Math.sqrt(N)), first = M.intro ? 3.15 : 1.35;
    M.cells.forEach((c, k) => { c.land = first + dur * (N > 1 ? Math.pow(k / (N - 1), 0.85) : 0); M.sum += c.f * K * K; });
    const fulls = M.cells.filter((c) => c.full);
    if (fulls.length) { const g = new THREE.BoxGeometry(cd, th, cw); g.translate(0, th / 2, 0); const ids = new Float32Array(fulls.length); for (let k = 0; k < ids.length; k++) ids[k] = (3 + (k * 37) % 230) / 255; g.setAttribute('aId', new THREE.InstancedBufferAttribute(ids, 1));
      const im = new THREE.InstancedMesh(g, yellow.clone(), fulls.length); im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceMatrix.array.fill(0); areaG.add(im); M.im = im; fulls.forEach((c, k) => { c.inst = k; }); }
    for (const c of M.cells) if (!c.full) { const m = new THREE.Mesh(plateGeo(c.c, 0, th, 3 + (c.i * 53 + c.j * 97) % 230), cutL); m.visible = false; areaG.add(m); c.mesh = m; }   // 12-05：境で切れた四角は薄い黄（数えた数と、見えるまとまりの数を合わせる）
    if (M.intro) { const g = new THREE.BoxGeometry(cd, th, cw); g.translate(0, th / 2, 0); idAttr(g, 237 / 255); const m = new THREE.Mesh(g, yellow); m.visible = false; areaG.add(m); M.one = m; }
    M.T = { first, slam: (N ? M.cells[N - 1].land : first) + 0.5 };
  } else if (mode === 'lay') {   // 測りたい物の足元（黄）。ものさし 1 個は、横に立っている本物（hero）を白くして、足元へつぶして下へ滑らせる
    const m = new THREE.Mesh(plateGeo(P, 0, th, 236), yellow); m.visible = false; areaG.add(m); M.plate = m;
    M.ext = Math.max(RMAX, Math.hypot(cd, cw) * 0.5); M.pBase = 0.15 + Math.max(unit.hh, DH, HLOD) * 0.004 + 0.08; M.T = { first: 1.2, slam: 2.6 }; M.sum = n;
  } else { M.T = { first: 1.2, slam: 1.7 }; M.sum = n; }
  M.T.res0 = M.T.slam + 1.15; M.T.ui = M.T.res0 + 0.55;
}
function mensekiItems(t) {   // 四角・札の姿勢。返すのは、着いた数と、その分の合計
  const M = ms, T = M.T; let k = 0, sum = 0;
  if (M.mode === 'tile' && M.intro) {   // 横の 1 個：踏まれて平らに → 同じ広さの四角 → 1 枚目の所へ飛ぶ
    const I = M.I, sq = ease(clamp((t - I.S0) / (I.S1 - I.S0), 0, 1)), c0 = M.cells[0]; hero.visible = t < I.S1 + 0.04; hero.scale.set(1 + 0.08 * sq, lerp(1, 0.012, sq), 1 + 0.08 * sq);
    const o = M.one; o.visible = t >= I.S1 && t < T.first;
    if (o.visible) { areaG.updateMatrixWorld(); const h = areaG.worldToLocal(new THREE.Vector3(housePos.x, 0, housePos.z)), m = ease(clamp((t - I.S1) / (I.R1 - I.S1), 0, 1)), f = ease(clamp((t - I.F0) / (T.first - I.F0), 0, 1)), pop = t < I.R1 + 0.3 ? 1 + 0.06 * Math.exp(-(t - I.S1) * 9) * Math.cos((t - I.S1) * 26) : 1;
      o.position.set(lerp(h.x, c0.a0 + M.cd / 2, f), lerp(housePos.y + 0.1, M.base, f) + Math.max(M.drop * 0.35, unit.hh) * Math.sin(Math.PI * f), lerp(h.z, c0.b0 + M.cw / 2, f));
      o.rotation.y = lerp(hero.rotation.y - areaG.rotation.y, 0, f); o.scale.set(lerp(unit.d / M.cd, 1, m) * pop, 1, lerp(unit.w / M.cw, 1, m) * pop); }
  } else if (M.mode !== 'lay') hero.visible = t < 0.6;   // 敷く間は、横の 1 個を片づける（見下ろす構図の端に、半分だけ写り込むため）。重ねる時は、その 1 個が下の札になる
  if (M.mode === 'tile') {
    const arr = M.im ? M.im.instanceMatrix.array : null;
    for (const c of M.cells) {
      const d = t - c.land, vis = M.intro && c === M.cells[0] ? d >= 0 : d > -MFALL; if (d >= 0) { k++; sum += c.f * M.K * M.K; }   /* 1 枚目は、横から飛んでくる四角が着いた所で入れ替わる */
      let y = M.base, s = vis ? 1 : 0; if (vis && d < 0) { const q = (d + MFALL) / MFALL; y += M.drop * (1 - q * q); } else if (vis && d < SETTLE) s = 1 + 0.05 * Math.exp(-d * 15) * Math.cos(d * 34);
      if (c.inst != null) { const o = c.inst * 16; arr[o] = s; arr[o + 5] = vis ? 1 : 0; arr[o + 10] = s; arr[o + 12] = c.a0 + M.cd / 2; arr[o + 13] = y; arr[o + 14] = c.b0 + M.cw / 2; arr[o + 15] = 1; }
      else { c.mesh.visible = vis; c.mesh.position.y = y; }
    }
    if (M.im) M.im.instanceMatrix.needsUpdate = true;
  } else if (M.mode === 'lay') {
    const q1 = ease(clamp((t - 0.35) / 0.65, 0, 1)), q2 = ease(clamp((t - T.first) / 0.9, 0, 1));
    if (t >= 0.35 && !M.heroWhite) { const fp = unit.geo && unit.fp; if (fp) { for (const m of [...hero.children]) { hero.remove(m); m.geometry.dispose(); } const m = new THREE.Mesh(plateGeo(fp, 0, unit.hh, 236), shellM); m.castShadow = true; hero.add(m); }   // 12-05：LOD2 の形をそのままつぶすと、重なった面がちらつくので、足元の板に替える
      for (const m of hero.children) m.material = shellM; M.heroWhite = true; }
    hero.scale.set(1, lerp(1, 0.004, q1), 1); hero.position.set(lerp(housePos.x, HOME.x, q2), housePos.y, lerp(housePos.z, HOME.z, q2)); hero.rotation.y = lerp(rad(-38), -TG.ang, q2);
    M.plate.visible = t >= 0.95; M.plate.position.y = M.pBase; { const d = t - 0.95, e = d >= 0 && d < SETTLE ? Math.exp(-d * 15) * Math.cos(d * 34) : 0; M.plate.scale.set(1 + 0.04 * e, 1, 1 + 0.04 * e); }
    if (t >= T.first + 0.9) { k = 1; sum = M.n; }
  } else if (t >= T.first) { k = 1; sum = M.n; }
  return { k, sum };
}
function mensekiHome(autoAt = GO) {
  mjs.line = null;
  ovReset(); top = 'menseki'; fs = 'menseki'; buildHero('menseki'); hero.visible = true; hero.scale.set(1, 1, 1); hero.rotation.y = rad(-38); hero.position.copy(housePos); mensekiBuild(); ms.auto = autoAt; domeFlat = 1;
  pile.im.visible = false; fracG.visible = false; poseLid(0); city.mesh.visible = false; solidK = 1; pull = retract = autoShoot = null; toast = null; mjHome(); mjs.line = null; mensekiItems(-5); lastInput = clock;
}
function mensekiClear() { if (!ms && top !== 'menseki') return; mensekiWipe(); ms = null; domeFlat = 1; hero.scale.set(1, 1, 1); hero.rotation.y = rad(-38); hero.position.copy(housePos); hero.visible = true; city.mesh.visible = Wd === city; mjHome(); farVeil = 1; }
function mensekiStep() {
  if (!ms) return; const t = clock - ms.t0, T = ms.T;
  if (ms.st === 'home') { domeFlat = 1; if (t >= ms.auto) { ms.st = 'show'; ms.t0 = clock; ms.prev = -1e-6; } mensekiItems(-5); return; }
  const p = ms.prev, ev = (te, fn) => { if (te != null && p < te && t >= te) fn(); };
  domeFlat = TG.ward ? 1 : lerp(1, 0.004, ease(clamp((t - 0.35) / 0.65, 0, 1)));   // 測りたい物が、足元の形へつぶれる
  ovSc.hide = !!TG.tower3d && t > 1.0 && !atTown();   // 12-05：塔・城（LOD2 の形）は、つぶれたら消す（重なった面がギザギザに見え、スカイツリーは長い線が画面の外まで出ていた）
  if (!ms.intro) { ev(0.3, () => { SND.squeeze(); mjDo('shoot', { from: 0.42, dur: 0.5 }); }); ev(1.0, () => { SND.thump(0.6); kick = 0.5; }); }
  const r = mensekiItems(t); ms.shown = r.sum;
  if (ms.mode === 'tile' && ms.intro) { const I = ms.I, topY = () => housePos.y + unit.hh * hero.scale.y;
    ev(I.J0, () => { mjGo({ x: housePos.x, y: topY(), z: housePos.z }, -1); mjs.noStub = true; mjs.hopH = 64; ms.onHero = true; });
    if (ms.onHero && t < I.F0 + 0.2 && !mjs.wFrom) mjs.wTo = { x: housePos.x, y: t < I.S1 ? topY() : housePos.y + ms.th, z: housePos.z };
    if (t >= I.S0 && t < I.S1) kick = Math.max(kick, 0.6 + 0.4 * Math.sin((t - I.S0) * 30));   // 踏む
    ev(I.S0, () => SND.squeeze()); ev(I.S1, () => { SND.thump(1); kick = 1; mjSay(LINES.mensekiOne(uName())); }); ev(I.R1, () => SND.koto(2, 0.7)); ev(I.F0, () => SND.whoosh(0.5, true)); }
  if (ACT && mjv && ms.mode === 'tile') mensekiRun(t, T);
  if (r.k > ms.landedK) { const N = ms.cells.length, dn = r.k - ms.landedK; if (N <= 40) { SND.koto(r.k, 0.8); SND.thump(0.3); kick = Math.max(kick, 0.35); } else if (clock - rushT > 0.05) { SND.rush(dn, r.k / N); rushT = clock; } countPulse = Math.max(countPulse, N <= 40 ? 1 : 0.35); ms.landedK = r.k; }
  ev(T.slam, () => { SND.don(); kick = 1; });
  ev(T.res0, () => { const txt = tsNum(ms.n) + ' ' + unit.ctr + '分'; if (ms.n < 1) { mjDo('surprise'); mjSay(LINES.mensekiOver(txt, uName())); } else { mjDo('smile', { dur: 2.2 }); mjSay(LINES.menseki(txt)); } });
  if (t >= T.ui) ms.st = 'result'; ms.prev = t;
}
// 敷く時のメジャー君（12-02、2 回目）：1 枚ずつ追うと速すぎて見えないので、測りたい物の端を、敷かれていく列に合わせてゆっくり 1 回だけ歩く。テープを横いっぱいに張り、その線まで敷かれていく
function mensekiRun(t, T) {
  const C = ms.cells, N = C.length; if (N < 2) return;
  if (t < T.first - (ms.intro ? 0.35 : 0.7)) return; ms.onHero = false;
  if (t >= T.slam + 0.1) { if (ms.runOn) { mjHome(); ms.runOn = false; } return; }
  if (!ms.rowK) { const cnt = {}; for (const c of C) cnt[c.j] = (cnt[c.j] ?? 0) + 1; const seen = {}; for (const c of C) { seen[c.j] = (seen[c.j] ?? 0) + 1; c.rk = seen[c.j] / cnt[c.j]; } ms.rowK = true; }
  let k = 0; while (k < N - 1 && C[k + 1].land <= t) k++;
  const c0 = C[k], c1 = C[Math.min(k + 1, N - 1)], f = c1 === c0 ? 1 : clamp((t - c0.land) / Math.max(1e-3, c1.land - c0.land), 0, 1);
  const v = t < C[0].land ? C[0].b0 : lerp(c0.b0 + ms.cw * c0.rk, c1.b0 + ms.cw * c1.rk, f), side = ms.u0 - Math.max(ms.cd * 0.6, (ms.u1 - ms.u0) * 0.05);
  areaG.updateMatrixWorld(); const y = ms.base + ms.th, w = new THREE.Vector3(side, y, v).applyMatrix4(areaG.matrixWorld), e = new THREE.Vector3(ms.u1 + (ms.u1 - ms.u0) * 0.03, y, v).applyMatrix4(areaG.matrixWorld), g = { x: w.x, y: w.y, z: w.z };
  if (!ms.runOn) { mjGo(g, -1); mjs.noStub = true; mjs.hopH = 40; ms.runOn = true; mjs.line = null; return; }   // 敷き始めたら、「1 個分の広さ」の吹き出しは消す
  if (mjs.wFrom) return;   // 跳び下りている間
  mjs.wTo = g; const a = S3(w.x, w.y, w.z), q = S3(e.x, e.y, e.z), moving = t >= C[0].land && k < N - 1;
  mjs.vflip = q.x >= a.x ? 1 : -1; mjs.view = 'side'; mjs.walk = moving ? clock * 9 : null;
  Object.assign(tape, { on: true, ex: q.x, ey: q.y });   // 敷く線：端から端まで張ったテープ
}
function mensekiPose() {   // はじめは降らせると同じ構図（区まるごとは、はじめから真上寄り）。動き出したら、横の 1 個へ寄って四角になる所を見せ、飛ぶのに合わせて、真上寄りから足元ぜんぶを見下ろす
  const D0 = RMAX * 2, Wq = TG.ward ? mkShot([HOME.x, 0, HOME.z], 200, 62, D0 * 1.45, D0 * Math.sin(rad(62)) * 2.0) : null, A = Wq ?? furuShot('intro');
  if (!ms || fs === 'ret' || ms.st === 'home') return A;
  const t = clock - ms.t0, D = (ms.mode === 'lay' ? ms.ext : RMAX) * 2, el = 58, Bq = Wq ?? mkShot([HOME.x, 0, HOME.z], 238, el, D * 1.4, D * Math.sin(rad(el)) * (ms.intro ? 2.25 : 1.8));   // 端を歩くメジャー君が下の帯にかからないよう、少し引く
  if (ms.mode === 'tile' && ms.intro) { const I = ms.I, sz = Math.max(unit.d, unit.w, ms.cd, ms.cw), C = mkShot([housePos.x, unit.hh * 0.25, housePos.z], 222, 30, sz * 3.6, unit.hh * 3.2 + sz * 0.8), kin = ease(clamp((t - 0.1) / 0.55, 0, 1)), kout = ease(clamp((t - I.F0 + 0.15) / (ms.T.first - I.F0 + 0.45), 0, 1));
    const P = A.pos.clone().lerp(C.pos, kin).lerp(Bq.pos, kout), G = A.tgt.clone().lerp(C.tgt, kin).lerp(Bq.tgt, kout); return { pos: P, tgt: G }; }
  const k = ease(clamp((t - 0.25) / 1.1, 0, 1));
  return { pos: A.pos.clone().lerp(Bq.pos, k), tgt: A.tgt.clone().lerp(Bq.tgt, k) };
}

// ====== 4e. 敷地（12-01）：PLATEAU の土地利用モデルの区画（data/parcels.json）の広さを、東京ドームの足元で数える。その場（街）で敷く ======
// 1 個目は、置いた東京ドームそのもの（形のまま入る所を入口にしてある）。残りは、東京ドームと同じ広さずつ、1 個目の縁から敷地の形に合わせて流し込む
let PARCELS = []; const parcelsP = fetch('./data/parcels.json').then((r) => r.json()).then((j) => (PARCELS = j.parcels || [])).catch(() => []);
const parcelOf = (name) => PARCELS.find((p) => p.short === name) ?? null;
const PLACES = new Set();   // 住所・地名から選んだ所（12-01）
const stn = (name) => (parcelOf(name) || PLACES.has(name) ? name : name + '駅');   // 駅でない入口（敷地・住所・地名）には「駅」を付けない
function inPoly(r, x, z) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, zi] = r[i], [xj, zj] = r[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; }
function townParcels(w) {   // その街に入る区画を、街の座標に直す。境は赤い帯（地面の上）
  const out = []; w.parcelG = new THREE.Group(); scene.add(w.parcelG);
  for (const p of PARCELS) {
    const ring = p.ring.map(([la, lo]) => { const q = w.toXZ(la, lo); return [q.x, q.z]; }), cen = polyCentroid(ring);
    if (Math.hypot(cen[0], cen[1]) > 700) continue;
    const o = { pos: [], nor: [], ids: [], bids: [] }, bw = 2.4;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], L0 = Math.hypot(dx, dz) || 1, nx = -dz / L0 * bw / 2, nz = dx / L0 * bw / 2;
      prismInto(o, [[[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]], [0.25, 0.9], () => 251 / 255, 0);
      prismInto(o, [[[a[0] - bw / 2, a[1] - bw / 2], [a[0] + bw / 2, a[1] - bw / 2], [a[0] + bw / 2, a[1] + bw / 2], [a[0] - bw / 2, a[1] + bw / 2]]], [0.25, 0.9], () => 251 / 255, 0); });
    w.parcelG.add(new THREE.Mesh(geoFrom(o, false), redL));
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    out.push({ p, ring, cen, bb: [x0, z0, x1, z1], area: p.area });
  }
  return out;
}
const atParcel = () => Wd.kind === 'town' && !!place?.station && !!parcelOf(place.station) && !!Wd.parcels?.length;
let sk = null; const skG = new THREE.Group(); scene.add(skG);
function skClear() { if (!sk) return; for (const m of [...skG.children]) { skG.remove(m); m.geometry?.dispose(); } sk = null; camWOver = null; }
function startSk() {
  const Pc = Wd.parcels?.[0]; if (!Pc || top !== 'oku' || os !== 'rest' || !TG.dome || !place) return false;
  skClear(); picked = null; if (wm) { wm = null; mjHome(); }
  const R = Pc.ring, [bx0, bz0, bx1, bz1] = Pc.bb, cs = 3, nx = Math.ceil((bx1 - bx0) / cs), nz = Math.ceil((bz1 - bz0) / cs), N = nx * nz, st = new Int8Array(N);
  let nDome = 0; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = bx0 + (i + 0.5) * cs, z = bz0 + (j + 0.5) * cs; if (!inPoly(R, x, z)) continue; if (inRing(x - pos.x, z - pos.z)) { st[j * nx + i] = 2; nDome++; } else st[j * nx + i] = 1; }
  const full1 = nDome > 0 && RING.every(([x, z]) => inPoly(R, x + pos.x, z + pos.z)) ? 1 : 0;
  // 1 個目の縁から、敷地の中だけを通って近い順（8 方向、斜めは √2）
  const dist = new Float32Array(N).fill(Infinity), heap = [], push = (d, k) => { heap.push([d, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } }, pop = () => { const top0 = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top0; };
  for (let k = 0; k < N; k++) if (st[k] === 2) { dist[k] = 0; push(0, k); }
  if (!heap.length) { let bk = -1, bd = Infinity; for (let k = 0; k < N; k++) if (st[k] === 1) { const d = Math.hypot(bx0 + ((k % nx) + 0.5) * cs - pos.x, bz0 + (Math.floor(k / nx) + 0.5) * cs - pos.z); if (d < bd) { bd = d; bk = k; } } if (bk >= 0) { dist[bk] = 0; push(0, bk); } }
  const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.length) { const [d, k] = pop(); if (d > dist[k]) continue; const i = k % nx, j = Math.floor(k / nx); for (const [di, dj, w] of NB) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue; const kk = jj * nx + ii; if (st[kk] !== 1) continue; const nd = d + w; if (nd < dist[kk]) { dist[kk] = nd; push(nd, kk); } } }
  const free = []; for (let k = 0; k < N; k++) if (st[k] === 1) free.push(k); free.sort((a, b) => dist[a] - dist[b]);
  const D = DOME_T.area, n = Pc.area / D, cpd = free.length * D / Math.max(1, Pc.area - full1 * D), regs = [], cellXZ = (k) => [bx0 + ((k % nx) + 0.5) * cs, bz0 + (Math.floor(k / nx) + 0.5) * cs];
  for (let j = 0, s = 0; s < free.length; j++) {
    const e = Math.min(free.length, Math.round((j + 1) * cpd)), cells = free.slice(s, e), part = e - s < cpd * 0.999, o = { pos: [], nor: [], ids: [], bids: [] }, id = 240 + (j % 8), y = 0.55;
    for (const k of cells) { const x = bx0 + (k % nx) * cs, z = bz0 + Math.floor(k / nx) * cs, q = [[x, y, z], [x + cs, y, z], [x + cs, y, z + cs], [x, y, z + cs]];
      o.pos.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]); for (let v = 0; v < 6; v++) { o.nor.push(0, 1, 0); o.ids.push(id / 255); o.bids.push(0); } }
    const mat = part ? cutL : j % 2 ? yellow : yellowB, m = new THREE.Mesh(geoFrom(o, false), mat); m.geometry.setDrawRange(0, 0); m.receiveShadow = true; skG.add(m);
    const tg = Array.from({ length: 6 }, (_, q) => cellXZ(cells[Math.min(cells.length - 1, Math.floor((q + 0.5) * cells.length / 6))]));   // 切り身の落ちる先（その色の所に、ばらけて）
    regs.push({ m, mat, cells: cells.length, part, frac: (e - s) / cpd, no: full1 + j + 1, ks: cells, tg }); s = e;
  }
  { const regOf = new Int16Array(N).fill(-1); sk_regsAnchor(regs, regOf, nx, nz, bx0, bz0, cs); }   // 札は、その色がまとまっている所に
  // 形のまま入らない東京ドーム（2 個目から）：空から降りる → 重なる・はみ出す → 跳び乗って輪切り → 切り身が飛ぶ → 踏むと敷地の形に広がる。最後の 1 個は、はみ出た分をテープで切る
  const xs = RING.map((q) => q[0]), zs = RING.map((q) => q[1]), rx0 = Math.min(...xs), rx1 = Math.max(...xs), rz0 = Math.min(...zs), rz1 = Math.max(...zs), dia = Math.max(rx1 - rx0, rz1 - rz0);
  const th = 2.2, mkStrips = (k, mat, id) => Array.from({ length: k }, (_, q) => { const a = rx0 + (rx1 - rx0) * q / k, b = rx0 + (rx1 - rx0) * (q + 1) / k, c = clipRect(RING, a, rz0 - 1, b, rz1 + 1); const m = new THREE.Mesh(c.length >= 3 ? plateGeo(c, 0, th, id) : new THREE.BufferGeometry(), mat); m.castShadow = true; m.visible = false; skG.add(m); return { m, cx: (a + b) / 2 }; });
  const cen = Pc.cen, T = { cam: 1.0, one: 1.0, mold0: 1.9, mold1: 4.1 }, drops = [];
  let t = T.mold1 + 0.3;
  regs.forEach((r, j) => {
    const slow = j === 0, k = slow ? 6 : 5, last = j === regs.length - 1;
    let dx = r.c[0] - pos.x, dz = r.c[1] - pos.z; const L0 = Math.hypot(dx, dz) || 1; dx /= L0; dz /= L0;
    let P = slow ? null : { x: r.c[0], z: r.c[1] };
    if (slow) { for (const [ux, uz] of [[0.93, 0.37], [1, 0], [0.7, 0.7], [0.37, 0.93], [-0.93, 0.37], [-1, 0], [-0.7, 0.7]]) { const cx = pos.x + ux * dia * 0.72, cz = pos.z + uz * dia * 0.72; if (inPoly(R, cx, cz) && RING.some(([x, z]) => !inPoly(R, x + cx, z + cz))) { P = { x: cx, z: cz }; break; } } P ??= { x: pos.x + dx * dia * 0.72, z: pos.z + dz * dia * 0.72 }; }   // 2 個目は、画面の右か下寄り（見出しの裏に隠れないよう、北へは置かない）。敷地からはみ出す所
    const Dp = { r, k, P, slow, last, strips: mkStrips(k, r.mat, r.part ? 244 : 236 - j * 3) };
    Dp.drop = t; Dp.land = t + (slow ? 0.7 : 0.5); t = Dp.land + (slow ? 1.5 : 0.35);   // 降りて、合わない所を見せる
    Dp.hop = t; Dp.cuts = Array.from({ length: k - 1 }, (_, q) => Dp.hop + (slow ? 0.5 : 0.3) + q * (slow ? 0.17 : 0.1));
    Dp.fly0 = Dp.cuts[k - 2] + (slow ? 0.35 : 0.2); Dp.fly1 = Dp.fly0 + (slow ? 0.75 : 0.5); Dp.st = Dp.fly1 + (slow ? 0.35 : 0.25); Dp.e = Dp.st + (slow ? 1.4 : 1.1);
    if (last && r.part) {   // 入りきらない分（切れ端）：最後の切り身を、敷地の外の縁ぎわに残す
      let ox = r.c[0] - cen[0], oz = r.c[1] - cen[1]; const lo = Math.hypot(ox, oz) || 1; ox /= lo; oz /= lo; let lx = r.c[0], lz = r.c[1];
      for (let d = 10; d < 400 && inPoly(R, lx, lz); d += 10) { lx = r.c[0] + ox * d; lz = r.c[1] + oz * d; } Dp.left = { x: lx + ox * 22, z: lz + oz * 22 };
      Dp.cut = Dp.e + 0.7; Dp.e = Dp.cut + 0.9; }
    t = Dp.e + 0.25; drops.push(Dp);
  });
  T.end = t; T.ui = t + 0.6;
  sk = { w: Wd, P: Pc, regs, drops, n, full1, cpd, t0: clock, T, st: 'show', shown: full1, big: null, fired: new Set(), th, rx0, rw: rx1 - rx0 };
  const mx = (bx0 + bx1) / 2, mz = (bz0 + bz1) / 2 + (bz1 - bz0) * 0.06;   // 敷地の外枠の真ん中（下の帯に隠れないよう少し南へ）
  startBlend(1.0); panTo = { x: mx, z: mz }; camT.set(mx, 0, mz); camWOver = camW = Math.max(bx1 - bx0, bz1 - bz0) * 1.75; orb.el = 62;
  // 型のテープ：敷地の縁の長さ（手前＝画面の下から 1 周）
  const per = [0]; for (let q = 0; q < R.length; q++) { const a = R[q], b = R[(q + 1) % R.length]; per.push(per[q] + Math.hypot(b[0] - a[0], b[1] - a[1])); } sk.per = per;
  { let bq = 0, bz = -1e9; R.forEach((q, i) => { if (q[1] > bz) { bz = q[1]; bq = i; } }); sk.f0 = per[bq] / per[R.length]; }
  SND.click(6); return true;
}
function skRingAt(f) {   // 敷地の縁の上の点（f＝1 周を 1 として、手前から）
  const R = sk.P.ring, per = sk.per, Ltot = per[R.length], d = ((((sk.f0 + f) % 1) + 1) % 1) * Ltot; let q = 0; while (q < R.length - 1 && per[q + 1] < d) q++;
  const a = R[q], b = R[(q + 1) % R.length], k = (d - per[q]) / Math.max(1e-6, per[q + 1] - per[q]); return { x: lerp(a[0], b[0], k), z: lerp(a[1], b[1], k) };
}
function sk_regsAnchor(regs, regOf, nx, nz, bx0, bz0, cs) {
  regs.forEach((r, j) => { for (const k of r.ks) regOf[k] = j; });
  regs.forEach((r, j) => { let best = -1, bk = r.ks[0], R0 = 6; for (let q = 0; q < r.ks.length; q += 2) { const k = r.ks[q], i = k % nx, jj = Math.floor(k / nx); let c = 0; for (let dj = -R0; dj <= R0; dj++) for (let di = -R0; di <= R0; di++) { const ii = i + di, j2 = jj + dj; if (ii >= 0 && j2 >= 0 && ii < nx && j2 < nz && regOf[j2 * nx + ii] === j) c++; } if (c > best) { best = c; bk = k; } }
    if (bk != null) r.c = [bx0 + ((bk % nx) + 0.5) * cs, bz0 + (Math.floor(bk / nx) + 0.5) * cs]; delete r.ks; });
}
const skCutX = (Dp, j, t) => Dp.P.x + sk.rx0 + (j + 1) * sk.rw / Dp.k + (j + 1) * 3.5 - (Dp.k - 1) * 1.75 * (t >= Dp.cuts[Dp.k - 2] ? 1 : 0) - 1.75;   // j 番目の切れ目の x
function stepSk() {
  for (const w of towns.values()) if (w.parcelG) w.parcelG.visible = w === Wd && atTown();
  if (!sk) return; if (top !== 'oku' || os !== 'rest' || Wd !== sk.w || !place) { skClear(); mjHome(); return; }
  const t = clock - sk.t0, T = sk.T, ev = (at, name, fn) => { const key = name + '@' + at.toFixed(3); if (t >= at && !sk.fired.has(key)) { sk.fired.add(key); fn(); } };
  const pullTo = (E, k) => Object.assign(tape, { on: k > 0.02, ex: lerp(L.tail.x, E.x, k), ey: lerp(L.tail.y, E.y, k) });
  let v = sk.full1, big = t >= T.one ? sk.full1 : null; _v.setFromMatrixColumn(camera.matrixWorld, 0);
  ev(T.one, 'one', () => { pulse = 1; SND.thump(0.6); mjSay(LINES.skOne()); });
  ev(T.mold0, 'mold0', () => { mjSay(LINES.skMold()); SND.zip(0.4); }); ev(T.mold1, 'mold1', () => { SND.latch(); kick = 0.6; });
  // メジャー君：型を取る（縁を 1 周走る）→ 各ドームに跳び乗る → 踏む → 端数を切る
  let key = null, g = null, view = null, hopH = 34, follow = false;
  if (t >= T.mold0 && t < T.mold1) { const k = ease((t - T.mold0) / (T.mold1 - T.mold0)), a = skRingAt(k), b = skRingAt(k + 0.01), sa = S3(a.x, 0, a.z), sb = S3(b.x, 0, b.z); key = 'run'; g = { x: a.x, y: 0, z: a.z }; view = 'side'; follow = true; if (Math.abs(sb.x - sa.x) > 0.3) mjs.vflip = sb.x > sa.x ? 1 : -1; }
  for (const Dp of sk.drops) {
    const r = Dp.r, k = Dp.k, nm = 'd' + r.no;
    // 東京ドームの形の板（切り身を並べた物）：降りる → 切れ目で少しずつ離れる → 飛ぶ → 踏まれて沈む
    const fall = t < Dp.drop ? -1 : clamp((t - Dp.drop) / (Dp.land - Dp.drop), 0, 1), y0 = fall < 0 ? 0 : fall < 1 ? 90 * (1 - fall * fall) : 0;
    Dp.strips.forEach((S, q) => {
      const m = S.m, isLeft = !!Dp.left && q === k - 1;
      if (t < Dp.drop || (!isLeft && t >= Dp.st + 0.35) || (isLeft && t >= Dp.cut + 1.2)) { m.visible = false; return; } m.visible = true;
      const nCut = Dp.cuts.filter((c, j) => t >= c && j < q).length;
      let x = Dp.P.x + nCut * 3.5 - (k - 1) * 1.75 * (t >= Dp.cuts[k - 2] ? 1 : 0), z = Dp.P.z, y = y0, ry = 0, sx = 1, sy = 1;
      if (fall >= 1) { const d = t - Dp.land; if (d < SETTLE) { const ee = Math.exp(-d * 15) * Math.cos(d * 34); sy = 1 - 0.3 * ee; sx = 1 + 0.05 * ee; } }
      const f0 = Dp.fly0 + q * 0.04, ff = Dp.fly1 - Dp.fly0;
      if (t >= f0) { const qq = clamp((t - f0) / ff, 0, 1), e = ease(qq), to = isLeft ? [Dp.left.x, Dp.left.z] : r.tg[q % r.tg.length], arc = 40 * Math.sin(Math.PI * qq);
        x = lerp(Dp.P.x + S.cx, to[0], e) - S.cx; z = lerp(Dp.P.z, to[1], e); y = arc; ry = (1 - e) * (q % 2 ? 1 : -1) * 0.12; }
      if (!isLeft && t >= Dp.st) { const qq = easeOut(clamp((t - Dp.st) / 0.3, 0, 1)); sy = lerp(1, 0.05, qq); }   // 踏まれて、のびて地面に広がる
      if (isLeft && Dp.cut != null && t >= Dp.cut) { const qq = t - Dp.cut; x += -_v.x * 90 * qq; z += -_v.z * 90 * qq; y += 30 * qq - 40 * qq * qq; ry += qq * 0.3; }   // 切れ端が飛んでいく
      m.position.set(x, y, z); m.rotation.y = ry; m.scale.set(sx, sy, 1);
    });
    // 広がる：踏んだ所から、敷地の形に（数は 1 個ずつ増える）
    const spanE = Dp.cut != null ? Dp.cut - 0.7 : Dp.e, kk = clamp((t - Dp.st) / Math.max(0.2, spanE - Dp.st), 0, 1), c = Math.round(easeOut(kk) * r.cells); r.m.geometry.setDrawRange(0, c * 6);
    v += (c / Math.max(1, r.cells)) * r.frac;
    if (t >= Dp.land) big = r.no;   // 入った時に「2 個」「3 個」（端数の 1 個も、まず 3 と数える）
    ev(Dp.drop, nm + 'drop', () => SND.whoosh(0.45, true)); ev(Dp.land, nm + 'land', () => { SND.thump(0.9); kick = Math.max(kick, 0.6); pulse = 1; if (Dp.slow) mjSay(LINES.skMisfit()); });
    Dp.cuts.forEach((cc, j) => ev(cc, nm + 'cut' + j, () => { SND.slice(); kick = Math.max(kick, 0.5); }));
    ev(Dp.hop + 0.1, nm + 'hop', () => { if (Dp.slow) mjSay(LINES.skCut()); }); ev(Dp.fly0, nm + 'fly', () => SND.whoosh(0.4, true)); ev(Dp.st, nm + 'st', () => { SND.thump(1); SND.squeeze(); kick = 1; if (Dp.slow) mjSay(LINES.skPress()); });
    if (Dp.cut != null) { ev(Dp.cut - 0.9, nm + 'over', () => mjSay(LINES.skOver(String(r.no)))); ev(Dp.cut - 0.16, nm + 'shoot', () => mjDo('shoot', { from: 0.42, dur: 0.45 })); ev(Dp.cut, nm + 'snip', () => { SND.slice(); kick = 0.7; pulse = 1; }); }
    if (t >= Dp.hop && t < Dp.fly0) { key = 'top' + r.no; g = { x: Dp.P.x, y: sk.th + 1, z: Dp.P.z }; hopH = 50; }
    else if (t >= Dp.fly0 && t < Dp.st - 0.3) { key = 'low' + r.no; g = { x: Dp.P.x, y: 0, z: Dp.P.z }; hopH = 20; }
    else if (t >= Dp.st - 0.3 && t < (Dp.cut != null ? Dp.cut - 0.9 : Dp.e)) { key = 'stomp' + r.no; g = { x: r.c[0], y: 0.6, z: r.c[1] }; hopH = 90; }
    else if (Dp.cut != null && t >= Dp.cut - 0.9 && t < Dp.e) { key = 'cut'; g = { x: lerp(r.c[0], Dp.left.x, 0.62), y: 0, z: lerp(r.c[1], Dp.left.z, 0.62) }; hopH = 40; }
    if (Dp.cut != null && t >= Dp.cut - 0.16 && t < Dp.cut + 0.24) { const E = S3(Dp.left.x, 3, Dp.left.z); pullTo(E, t < Dp.cut ? easeOut((t - Dp.cut + 0.16) / 0.16) : 1 - easeOut((t - Dp.cut - 0.06) / 0.18)); }   // 端数を切る刃
    Dp.cuts.forEach((cc, j) => { const d = t - cc; if (d < -0.08 || d > 0.1) return; const E = S3(skCutX(Dp, j, t), sk.th + 1, Dp.P.z + (j % 2 ? 1 : -1) * 80); pullTo(E, Math.sin(Math.PI * clamp((d + 0.08) / 0.18, 0, 1))); });   // テープを刃にして切る
  }
  if (key) { if (!mjs.out || sk.mk !== key) { mjGo(g, -1); mjs.noStub = true; mjs.hopH = hopH; sk.mk = key; } else if (follow && !mjs.wFrom) mjs.wTo = g; mjs.view = view; mjs.walk = view ? clock * 22 : null; }
  else if (t >= T.end && sk.mk) { mjHome(); sk.mk = null; }
  sk.shown = v; sk.big = big;
  if (sk.st === 'show' && t >= T.end) { sk.st = 'result'; sk.shown = sk.n; pulse = 1; kick = 1; SND.don(); mjDo('smile', { dur: 2.2 }); mjSay(LINES.sk(sk.n.toFixed(2) + ' 個')); }
}
function skDone(t) { const DL = sk.drops.at(-1); return sk.st === 'result' || (DL?.cut != null && t >= DL.cut + 0.15); }
function drawSkHead(hp) {
  const P = sk.P, px = hp * 1.6 * (1 + 0.2 * pulse), t = clock - sk.t0;
  if (t < sk.T.one) rich([{ t: P.p.short + 'の敷地は、' + tName() + ' 何個分？', font: jp(hp) }], W / 2, L.headY + 4, 'center', '#FFFFFF');
  else { const done = skDone(t), txt = done ? sk.n.toFixed(2) : String(sk.big ?? sk.full1);
    rich([{ t: P.p.short + 'の敷地は、' + tName() + ' ', font: jp(hp) }, { t: txt, font: num(px), fill: RED, dy: 2 }, { t: done ? ' 個分。' : ' 個', font: jp(hp) }], W / 2, L.headY + 4, 'center', '#FFFFFF'); }
  const fpx = clamp(hp * 0.56, 11.5, 15), parts = [{ t: '敷地 ' + fmt(Math.round(P.area)) + ' m²（PLATEAU の土地利用モデル）÷ ' + tName() + 'の足元 ' + fmt(Math.round(DOME_T.area)) + ' m²', font: jp(fpx, 700) }];
  L.infoB = L.headY + hp * 0.62 + infoBox(parts, L.headY + hp * 0.62, fpx);
}
function drawSkTags(hp) {   // 型のテープ・合わない所の札・切れ目・色の見本・端数の札
  const t = clock - sk.t0, T = sk.T, fpx = clamp(hp * 0.56, 11.5, 15);
  const tag = (txt, x, z, red, y = 3) => { const p = S3(x, y, z); if (!p.ok) return; ui.font = jp(14, 900); const w = ui.measureText(txt).width + 18; roundRect(p.x - w / 2, p.y - 15, w, 30, 4); ui.fillStyle = 'rgba(255,255,255,0.96)'; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = red ? RED : INK; ui.stroke(); rich([{ t: txt, font: jp(14, 900), fill: red ? RED : INK }], p.x, p.y + 6, 'center', null); };
  // 型：敷地の縁に貼るテープ（画面の上に描く）
  const D0 = sk.drops[0];
  if (t >= T.mold0 && t < (D0 ? D0.st + 0.3 : T.end)) { const k = ease(clamp((t - T.mold0) / (T.mold1 - T.mold0), 0, 1)), n = 160, pts = []; for (let q = 0; q <= n * k; q++) { const a = skRingAt(q / n), s = S3(a.x, 1.2, a.z); if (s.ok) pts.push(s); }
    if (pts.length > 1) { ui.lineJoin = 'round'; ui.lineCap = 'round'; ui.beginPath(); pts.forEach((s, q) => (q ? ui.lineTo(s.x, s.y) : ui.moveTo(s.x, s.y))); ui.lineWidth = 8; ui.strokeStyle = INK; ui.stroke(); ui.lineWidth = 5.5; ui.strokeStyle = TAPE; ui.stroke(); }
    if (t >= T.mold1 - 0.2 && t < (D0 ? D0.land : T.end)) { const a = skRingAt(0.5); tag('型　敷地 ' + fmt(Math.round(sk.P.area)) + ' m²', a.x, a.z, false, 6); } }
  if (sk.full1 && t >= T.one && t < T.mold0 + 0.6) tag('1 個目（そのまま入る）', pos.x, pos.z, false, 8);
  // 2 個目：重なる・はみ出す
  if (D0 && t >= D0.land + 0.2 && t < D0.hop + 0.3) { const R = sk.P.ring; let out = null, od = -1; for (const [x, z] of RING) { const X = x + D0.P.x, Z = z + D0.P.z; if (!inPoly(R, X, Z)) { const d = Math.hypot(X - sk.P.cen[0], Z - sk.P.cen[1]); if (d > od) { od = d; out = [X, Z]; } } }
    if (out) tag('はみ出す', out[0], out[1], true); tag('1 個目と重なる', lerp(pos.x, D0.P.x, 0.42), lerp(pos.z, D0.P.z, 0.42), true); }
  // 切った所の赤い線
  for (const Dp of sk.drops) if (t >= Dp.cuts[0] && t < Dp.fly0) Dp.cuts.forEach((cc, j) => { if (t < cc) return; const xx = skCutX(Dp, j, t), a = S3(xx, sk.th + 0.4, Dp.P.z - 95), b = S3(xx, sk.th + 0.4, Dp.P.z + 95); if (!a.ok || !b.ok) return; ui.beginPath(); ui.moveTo(a.x, a.y); ui.lineTo(b.x, b.y); ui.lineWidth = 3; ui.strokeStyle = RED; ui.stroke(); });
  // 色の見本（見出しの下）。入った分だけ
  const items = []; if (sk.full1 && t >= T.one) items.push(['#F1C232', '1 個目（そのまま入る）']);
  for (const r of sk.regs) { const Dp = sk.drops.find((d) => d.r === r); if (Dp && t >= Dp.st) items.push([r.part ? '#FBE9A9' : r.no % 2 ? '#F1C232' : '#E2A61C', r.part ? r.frac.toFixed(2) + ' 個（はみ出た分は切った）' : r.no + ' 個目（形を変えて敷地に）']); }
  if (items.length && L.cmp) {   // 狭い画面：入る分ずつ行に分ける
    ui.font = jp(fpx, 700); const iw = ([, s]) => fpx * 1.3 + ui.measureText(s).width, rows = [[]]; let rw = 0;
    for (const it of items) { const w1 = iw(it); if (rows.at(-1).length && rw + fpx * 1.2 + w1 > W - 40) { rows.push([]); rw = 0; } rw += (rows.at(-1).length ? fpx * 1.2 : 0) + w1; rows.at(-1).push(it); }
    let yy = (L.infoB ?? L.headY + hp * 0.62 + fpx + 13) + 9;
    for (const row of rows) { ui.font = jp(fpx, 700); const w = row.reduce((a, it, k) => a + iw(it) + (k ? fpx * 1.2 : 0), 0); let x = W / 2 - w / 2; roundRect(x - 12, yy, w + 24, fpx + 13, 4); ui.fillStyle = 'rgba(255,255,255,0.94)'; ui.fill();
      for (const [c, s2] of row) { ui.fillStyle = c; ui.fillRect(x, yy + 6, fpx, fpx); ui.lineWidth = 1; ui.strokeStyle = INK; ui.strokeRect(x, yy + 6, fpx, fpx); x += fpx * 1.3; rich([{ t: s2, font: jp(fpx, 700) }], x, yy + fpx + 4.5, 'left', null); ui.font = jp(fpx, 700); x += ui.measureText(s2).width + fpx * 1.2; }
      yy += fpx + 17; } }
  else if (items.length) { ui.font = jp(fpx, 700); let w = 0; for (const [, s] of items) w += fpx * 1.3 + ui.measureText(s).width + fpx * 1.2; w -= fpx * 1.2;
    const yy = L.headY + hp * 0.62 + fpx + 22; let x = W / 2 - w / 2; roundRect(x - 12, yy, w + 24, fpx + 13, 4); ui.fillStyle = 'rgba(255,255,255,0.94)'; ui.fill();
    for (const [c, s] of items) { ui.fillStyle = c; ui.fillRect(x, yy + 6, fpx, fpx); ui.lineWidth = 1; ui.strokeStyle = INK; ui.strokeRect(x, yy + 6, fpx, fpx); x += fpx * 1.3; rich([{ t: s, font: jp(fpx, 700) }], x, yy + fpx + 4.5, 'left', null); ui.font = jp(fpx, 700); x += ui.measureText(s).width + fpx * 1.2; } }
  const DL = sk.drops.at(-1); if (DL?.cut != null && t >= DL.cut + 0.2) tag(DL.r.frac.toFixed(2) + ' 個', DL.r.c[0], DL.r.c[1], true);
}
function drawParcelCard(by) {   // 敷地の札：広さと「東京ドームを敷く」
  const Pc = Wd.parcels[0], p = S3(Pc.cen[0], 3, Pc.cen[1]), title = Pc.p.name + 'の敷地', cw = 330, ch = 100;
  const cx = clamp(p.x - cw / 2, 8, W - cw - 8), cy = clamp(p.y - 150, L.nar ? L.headY + L.headPx * 3 : 74, by - ch - (chipsOn() && !L.nar ? 80 : 10));
  roundRect(cx, cy, cw, ch, 4); ui.fillStyle = WHITE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = RED; ui.stroke();
  rich([{ t: title, font: jp(14, 900) }], cx + 14, cy + 25, 'left', null);
  rich([{ t: '広さ ', font: jp(11.5, 700), fill: SUB }, { t: fmt(Math.round(Pc.area)), font: num(17) }, { t: ' m²', font: num(12, 600) }, { t: '　PLATEAU の土地利用モデル', font: jp(11.5, 700), fill: SUB }], cx + 14, cy + 49, 'left', null);
  button('skStart', tName() + 'を敷く', cx + 12, cy + 60, 32, true, null, 14, 16);
  hits.push({ id: 'card', x: cx, y: cy, w: cw, h: ch });
}

// ====== 5. 状態 ======
let clock = 0, prevClock = 0, paused = false, soundTried = false, lastInput = -1e9;
let top = 'furu';   // furu（降らせる）・tsumu（積む）＝東京ドームの前 ／ oku（置く）・nazoru（なぞる）＝駅の街
const atDome = () => top === 'furu' || top === 'tsumu' || top === 'menseki', atTown = () => !atDome();   // menseki（面積・敷く）も東京ドームの前
function sceneHome(a) { if (top === 'tsumu') tsumuHome(a); else if (top === 'menseki') mensekiHome(a); else homeIntro(true, a); }   // 今のタブの、はじめの場面から
// 降る：home（はじめ）/ show / result / ret（置くから戻る途中）
let fs = 'home', tShow = 0, prevTs = -1, measured = false, landedPrev = 0, rushAcc = 0, rushT = 0, settled = 0, houseTs = -1, clearT0 = null;
let intro = { t0: 0, m0: 2.3, m1: 2.75, m2: 3.4, hint0: 4.2, hint1: 7.7, auto: QS.has('film') ? 8.0 : WAIT, first: true };
let pull = null, retract = null, autoShoot = null, lidHook = new THREE.Vector3(), ret = null;
// 置く：prep（山を片づけてふたを戻す）/ move（吊って運ぶ）/ rest / drag / drop
let os = 'rest', move = null, drag = null, dropT = 0, prepT0 = 0, lastPlace = null;
let inside = [], poked = [], shown = 0, counting = null, best = 0, firstDone = 0, place = null, picked = null;
const pos = { x: HOME.x, z: HOME.z, y: 0, tilt: 0, ry: 0 };   // ry＝測りたい物の向き（1 に満たない時に運ぶ間だけ回す）
const tOn = new Float32Array(SELN * SELN).fill(Infinity), cur = new Float32Array(SELN * SELN), active = new Set();
let traces = city.traces;
let far = null, farVeil = 0, notice = null;   // 別の街の駅へ運ぶ間／紙の幕／帯に出す一言
let pulse = 0, kick = 0, landFlash = 0, countPulse = 0, toast = null, mapK = 0;
const camT = new THREE.Vector3(HOME.x, 0, HOME.z); let camW = 560, camWOver = null, blend = null;
const ts = () => clock - tShow;
const showing = () => top === 'furu' && (fs === 'show' || fs === 'result');

// ====== 6. カメラ（構図は作り手が決める） ======
function furuShot(name) {
  const portrait = H > W * 1.15, vf = rad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * (W / H));
  const mk0 = (t, az, el, fitW, fitH = 0) => { const d = Math.max((fitW / 2) / Math.tan(hf / 2), (fitH / 2) / Math.tan(vf / 2)), a = rad(az), e = rad(el), tgt = new THREE.Vector3(...t); return { tgt, pos: tgt.clone().add(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(d)) }; };
  // 寸法は東京ドームの時の値。ほかの物を測る時は横を SR 倍・縦を SV 倍にし、背の高い物が切れないよう高さでも合わせる（gH＝てっぺんの何倍を画面に入れるか）
  const TH = TOPH(), mk = (t, az, el, fitW, fitHp = 0, gH = 0) => mk0(t, az, el, fitW * SR, Math.max(portrait ? fitHp * SV : 0, TG.dome ? 0 : gH * TH));
  const hd = Math.hypot(housePos.x - HOME.x, housePos.z - HOME.z), hx = lerp(housePos.x, HOME.x, 0.42), hz = lerp(housePos.z, HOME.z, 0.42), topY = pile ? pile.topY : TH;
  switch (name) {
    case 'intro': { const bigU = !TG.dome || stillOf(unit)?.why === 'tall' || !!overOf(unit) || bigRuler();   // 東京ドームの前でも、ものさしが大きい・背が高い時は、両方が入るように引く
      return mk0([hx, (portrait ? 30 : 18) * SV, hz], 246, portrait ? 17 : 14, Math.max((portrait ? 150 : 225) * SR, bigU ? hd * 1.25 + unit.d : 0), Math.max(portrait ? 300 * SV : 0, bigU ? Math.max(TH, unit.hh) * 2.3 : 0)); }
    case 'wide': return mk([HOME.x, 24 * SV, HOME.z], 238, 27, portrait ? 235 : 335, 300, 3.1);
    case 'wide2': return mk([HOME.x, 32 * SV, HOME.z], 235, 33, portrait ? 245 : 355, 320, 3.3);
    case 'summit': return mk([HOME.x, topY - 24 * SV, HOME.z], 232, 31, portrait ? 190 : 262, 270, 2.5);
    case 'push': { const Pp = pile.push, x = pile.xyz[Pp.i * 3], y = pile.xyz[Pp.i * 3 + 1], z = pile.xyz[Pp.i * 3 + 2]; return mk0([x, y + unit.hh * 0.6, z], 228, 15, portrait ? 60 * SR : Math.max(80 * SR, unit.d * 7), portrait ? 110 * SV : 0); }   // 最後の 1 軒を押し込む所
    case 'cut': return mk0([fracG.position.x, topY - 5 * SV, fracG.position.z], 228, 21, portrait ? 62 * SR : Math.max(96 * SR, unit.d * 7), portrait ? 110 * SV : 0);
    case 'slabWide': case 'slabHome': { const S = pile.slab, hm = Math.max(unit.hh, HLOD); if (!S) return mk0([HOME.x, hm * 0.3, HOME.z], 238, 38, RMAX * 3.2, hm * 2.4);   // 板にする時：器と、待っている棟のかたまりまで（Home＝かたまりが空になってからの、器だけ）
      const F = name === 'slabHome' ? S.home : S.wide; return mk0([F.x, F.y, F.z], 238, 38, F.fw, F.fh); }   // 12-05：霧は見ている物より遠くから始まる（fogFloor）ので、引く距離の上限（前は 720 m。都庁などが画面から切れた）は外した
    case 'slab1': { const P = pile.slab?.nat[0]?.P ?? HOME, big = Math.max(unit.d, unit.w, unit.hh * 0.8), c = mk([lerp(HOME.x, P.x, 0.45), Math.max(unit.hh, HLOD) * 0.35, lerp(HOME.z, P.z, 0.45)], 238, 36, portrait ? 230 : 300, 280, 2.4);   // 12-05：大きいものさし（都庁など）は、その大きさまで引く
      const need = mk0([lerp(HOME.x, P.x, 0.45), Math.max(unit.hh, HLOD) * 0.4, lerp(HOME.z, P.z, 0.45)], 238, 36, big * (portrait ? 1.6 : 2.4), (unit.hh + big * 0.5) * 1.5); return need.pos.distanceTo(need.tgt) > c.pos.distanceTo(c.tgt) ? need : c; }   // 板にする所：1 棟目と器の真ん中の間
    case 'summit2': return mk([HOME.x, topY - 20 * SV, HOME.z], 230, 28, portrait ? 175 : 236, 250, 2.3);
    case 'lookup': { const a = rad(portrait ? 248.6 : 251), r = RM + (portrait ? 215 : 172) * SR; return { pos: new THREE.Vector3(HOME.x + Math.sin(a) * r, 2.4, HOME.z - Math.cos(a) * r), tgt: new THREE.Vector3(HOME.x, (portrait ? 40 : 30) * SV, HOME.z) }; }
    case 'ovAll': case 'ovEnd': {   // 1 に満たない時：測りたい物と入れ物の両方（ovAll は吊り上げた高さまで）
      const O = ov, hu = Math.max(unit.d, unit.w) / 2, top = name === 'ovAll' ? O.up + O.TH : Math.max(O.rim, O.TH), a = rad(246), rx = -Math.cos(a), rz = -Math.sin(a);   // 画面の右の向き（r）に並べた両方の端から、真ん中と幅を決める。右にはメジャー君が立つ分を空ける
      const sH = HOME.x * rx + HOME.z * rz, sP = housePos.x * rx + housePos.z * rz, s0 = Math.min(sH - RMAX, sP - hu), s1 = Math.max(sH + RMAX, sP + hu) + Math.max(hu * 0.35, 14 * SR), mx = (HOME.x + housePos.x) / 2, mz = (HOME.z + housePos.z) / 2, dc = (s0 + s1) / 2 - (mx * rx + mz * rz);
      return mk0([mx + rx * dc, top * 0.5, mz + rz * dc], 246, portrait ? 17 : 14, (s1 - s0) * 1.5, top * (portrait ? 1.55 : 1.4)); }   // 霧は見ている物より遠くから始まる（fogFloor）ので、引く距離に上限は付けない
    case 'ovHero': { const O = ov, hu = Math.max(unit.d, unit.w) / 2, top = O.rim + O.TH; return mk0([housePos.x, top * 0.45, housePos.z], 246, portrait ? 17 : 14, Math.max(hu * 3.4, 40 * SR), top * (portrait ? 1.6 : 1.4)); }
    case 'tallRes': { const TH = TOPH(), c = mk0([HOME.x, TH * 0.5, HOME.z], 238, 12, RMAX * 2 * 4, TH * 1.35), a = rad(238), sh = c.pos.distanceTo(c.tgt) * Math.tan(rad(camera.fov / 2)) * (W / H) * 0.3, d = new THREE.Vector3(-Math.cos(a) * sh, 0, -Math.sin(a) * sh); c.pos.add(d); c.tgt.add(d); return c; }   // 器は画面の左寄りに（右下の答えのボタン・メジャー君に重ねない）   // 細くて背の高い器の結果：器の全体だけ（遠くから引くと霧で消える）
    case 'track': {   // 12-05：細くて背の高い器（スカイツリーなど）は、全体を入れると線にしか見えないので、積もっていく山のてっぺんを追う
      const n = showing() ? Math.min(landedAt(ts()), pile.n) : 0, topY = n ? 0.45 + (pile.cells[n - 1].L + 1) * pile.lh : 0, hw = Math.max(RMAX * 2 * 3.2, unit.hh * 10, 40), y = Math.max(topY - hw * 0.2, hw * 0.42);
      return mk0([HOME.x, Math.min(y, TOPH()), HOME.z], 238, 16, Math.max(RMAX * 2 * 3, hw * 0.8), hw); }
    default: { const c = mk([HOME.x, (portrait ? -8 : 4) * SV, HOME.z], 240, 23, Math.max(portrait ? 250 : 370, RMAX * 2 * (portrait ? 1.35 : 1.8) / SR), 330, 3.3); if (portrait) return c; const a = rad(240), sh = c.pos.distanceTo(c.tgt) * Math.tan(rad(camera.fov / 2)) * (W / H) * 0.12, d = new THREE.Vector3(-Math.cos(a) * sh, 0, -Math.sin(a) * sh); c.pos.add(d); c.tgt.add(d); return c; }   // 結果：器を少し左へ（右下の答えのボタンに重ねない）。横は、形のいちばん遠い所（RMAX）でも収める（文京区役所のような横に長い形が切れた）
  }
}
function furuPose() {
  const t = showing() ? ts() : -1, T = pile.T;
  const S = pile.slab, O = showing() ? ov : null, slim = !S && !O && TOPH() > RMAX * 2, KF = slim ? [[-1e9, 'intro'], [0.15, 'intro'], [1.4, 'track'], [T.slam + 0.4, 'track'], [T.res1, 'tallRes'], [1e9, 'tallRes']] : O ? [[-1e9, 'intro'], [0.15, 'intro'], [1.0, 'ovAll'], [O.T.land, 'ovAll'], [O.T.st0 + 0.3, 'ovHero'], [O.T.slam + 0.3, 'ovHero'], [O.T.res1, 'ovEnd'], [1e9, 'ovEnd']] : S ? [[-1e9, 'intro'], [0.15, 'intro'], [1.1, 'slabWide'], [S.mold1, 'slabWide'], [S.nat[0].hop + 0.3, 'slab1'], [S.nat[0].end, 'slab1'], [S.nat[0].end + 0.6, 'slabWide'], [S.empty, 'slabWide'], [S.empty + 0.8, 'slabHome'], [T.slam + 0.3, 'slabHome'], [T.res1, TOPH() > RMAX * 2 ? 'tallRes' : 'result'], [1e9, TOPH() > RMAX * 2 ? 'tallRes' : 'result']] : [[-1e9, 'intro'], [0.15, 'intro'], [2.5, 'wide'], [Math.max(3, T.last5 - 0.6), 'wide2'], [T.last5 + 0.2, 'summit'],
    ...(pile.push ? [[pile.push.tL - 0.25, 'summit'], [pile.push.tL + 0.3, 'push'], [pile.push.tP + 0.2, 'push'], [T.slam + 0.35, 'summit2']] : T.noFrac ? [[T.slam + 0.05, 'summit'], [T.slam + 0.35, 'summit2']] : [[T.fracLand - 0.45, 'summit'], [T.sq0, 'cut'], [T.cut + 0.12, 'cut'], [T.slam + 0.3, 'summit2']]),
    [T.look0 + (OLDFURU ? 0 : 0.3), 'summit2'], ...(OLDFURU ? [[T.look1, 'lookup'], [T.res0, 'lookup']] : []), [T.res1, 'result'], [1e9, 'result']];   // 決まりのあとは、見上げる回り込みをせず、大きな数が見出しへ縮む間に結果の構図へ
  for (let j = 2; j < KF.length - 1; j++) KF[j][0] = Math.max(KF[j][0], KF[j - 1][0] + 0.05);   // 数が少ない時も、時刻が後戻りしないように
  let i = 0; while (i < KF.length - 2 && t >= KF[i + 1][0]) i++;
  const A = furuShot(KF[i][1]), Bp = furuShot(KF[i + 1][1]), k = KF[i][0] < -1e8 ? 0 : ease((t - KF[i][0]) / Math.max(1e-3, KF[i + 1][0] - KF[i][0]));
  const p = A.pos.clone().lerp(Bp.pos, k), tgt = A.tgt.clone().lerp(Bp.tgt, k), off = p.clone().sub(tgt);
  off.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(clock * 0.35) * rad(0.45));
  const TS = O ? O.T.slam : T.slam; if (t >= TS) off.multiplyScalar(1 - 0.07 * Math.exp(-(t - TS) * 9));
  return { pos: tgt.clone().add(off), tgt };
}
// 駅の街は、見る人が回せる・寄れる（何もない所を引く／輪を回す）。az＝どちらから見るか（180＝南から）、el＝見下ろす角度
const orb = { az: 180, el: 50, zoom: 1, to: null };
const orbMoved = () => Math.abs(orb.az - 180) > 2 || Math.abs(orb.el - 50) > 2 || Math.abs(orb.zoom - 1) > 0.03;
// 地図を動かす（置くで、止まっている間だけ）：panTo＝見ている所。null ならドームの所を見る。ドームが動くと null に戻る
let panTo = null, zoomT = -9;
function clampMap(x, z) { if (Wd.kind === 'town') { const d = Math.hypot(x, z), lim = Wd.lim; return d > lim ? [x * lim / d, z * lim / d] : [x, z]; } return [clamp(x, -Wd.lim, Wd.lim), clamp(z, -Wd.lim, Wd.lim)]; }
function panBy(g0, p) {   // 押した所の地面（g0）が、ずっと指の下にあるように動かす
  const g = groundAt(p.x, p.y), b = panTo ?? { x: camT.x, z: camT.z }, [x, z] = clampMap(b.x + g0.x - g.x, b.z + g0.z - g.z);
  panTo = { x, z }; camT.x = x; camT.z = z; updateCamera();
}
function mkShot(t, az, el, fitW, fitH = 0) { const vf = rad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * (W / H)), d = Math.max((fitW / 2) / Math.tan(hf / 2), (fitH / 2) / Math.tan(vf / 2)), a = rad(az), e = rad(el), tgt = new THREE.Vector3(...t); return { tgt, pos: tgt.clone().add(new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(d)) }; }
// 積む：真横に近い低い位置から、選んだ物（左）と東京ドーム（右）が並ぶ向き。右の縁にメジャー君の場所を空ける
function tsumuPose() {
  const hm = Math.max(unit.h, DH), half = Math.max(unit.d, unit.w) / 2, dx = HOME.x - housePos.x, dz = HOME.z - housePos.z, dist = Math.hypot(dx, dz), ux = dx / dist, uz = dz / dist;
  let px = -uz, pz = ux; if (pz < 0) { px = -px; pz = -pz; } const az = Math.atan2(px, -pz) * 180 / Math.PI, span = dist + RM + half, mid = (dist + RM - half) / 2 + span * 0.045;
  let cyv = hm * 0.66, fh = hm * 2.25 + 24 * SR;   // 上を広めに空ける（前は 0.46・1.66。塔のてっぺんに立つメジャー君と一言が、見出しに重なっていた）
  if (ACT && mjv && tm && tm.st === 'show' && tm.n > 12) { const kb = ease(clamp((clock - tm.t0 - tm.T.slam + 0.2) / 1.0, 0, 1)), win = Math.max(unit.h * 10, hm * 0.2); cyv = lerp(clamp((tm.yc ?? 0) - win * 0.1, win * 0.42, hm), cyv, kb); fh = lerp(win * 1.66, fh, kb); }   // ものさしが小さい時は、登っていく先を追い、最後に引く
  const S = mkShot([housePos.x + ux * mid, cyv, housePos.z + uz * mid], az, 8, span * (H > W * 1.15 ? 1.75 : 1.4) + 30 * SR, fh), off = S.pos.clone().sub(S.tgt);
  off.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.sin(clock * 0.35) * rad(0.35)); if (tm && tm.st !== 'home') { const t = clock - tm.t0; if (t >= tm.T.slam) off.multiplyScalar(1 - 0.05 * Math.exp(-(t - tm.T.slam) * 9)); }
  return { pos: S.tgt.clone().add(off), tgt: S.tgt };
}
function okuPose() {
  const vf = rad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * (W / H)), d = (camW / 2) / Math.tan(hf / 2), el = rad(lerp(lerp(orb.el, 80, ease(nzK)), 22, ease(treeK))), az = rad(orb.az + Math.sin(clock * 0.3) * 0.5 * (1 - nzK));   // スカイツリーを並べる時は、横から低く（立っている形が分かるように）
  const tgt = new THREE.Vector3(camT.x - Math.sin(az) * 26 * SO, 18 * SO, camT.z + Math.cos(az) * 26 * SO);
  return { tgt, pos: tgt.clone().add(new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(d)) };
}
const lastPose = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() };
function updateCamera() {
  let P = top === 'tsumu' ? tsumuPose() : top === 'menseki' ? mensekiPose() : top === 'furu' ? furuPose() : okuPose();
  if (camOv) { P = { pos: new THREE.Vector3(...camOv.pos), tgt: new THREE.Vector3(...camOv.tgt) }; blend = null; }
  if (blend) { const k = ease((clock - blend.t0) / blend.dur); P = { pos: blend.pos.clone().lerp(P.pos, k), tgt: blend.tgt.clone().lerp(P.tgt, k) }; if (k >= 1) blend = null; }
  camera.position.copy(P.pos); camera.lookAt(P.tgt); camera.updateMatrixWorld(); lastPose.pos.copy(P.pos); lastPose.tgt.copy(P.tgt);
  const sx = atDome() ? HOME.x : camT.x, sz = atDome() ? HOME.z : camT.z;
  sun.target.position.set(sx, 0, sz); sun.position.copy(sun.target.position).addScaledVector(sunDir, 2000);
  dome.position.set(pos.x, pos.y, pos.z); dome.rotation.set(0, pos.ry, pos.tilt); maskU.uDome.value.set(pos.x, pos.z); dome.visible = !pickView() && !(nzDrawing() && nzK > 0.97) && !treeSt();   /* 地図で選ぶだけの間は、ドームを出さない */
  const sq = landFlash > 0 ? 1 - 0.07 * Math.exp(-(1 - landFlash) * 9) * Math.cos((1 - landFlash) * 26) : 1; dome.scale.set((1 + (1 - sq) * 0.5) * ovSc.xz, sq * (top === 'menseki' ? domeFlat : 1) * ovSc.y, (1 + (1 - sq) * 0.5) * ovSc.xz); if (ovSc.hide) dome.visible = false;
  dome.updateMatrixWorld(true);
}
const startBlend = (dur) => { blend = { pos: lastPose.pos.clone(), tgt: lastPose.tgt.clone(), t0: clock, dur }; };
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
function toScreen(p) { _v.copy(p).project(camera); return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, ok: _v.z < 1 }; }
const S3 = (x, y, z) => toScreen(_v2.set(x, y, z));
const ray = new THREE.Raycaster();
const setRay = (sx, sy) => ray.setFromCamera(new THREE.Vector2(sx / W * 2 - 1, -(sy / H) * 2 + 1), camera);
function groundAt(sx, sy) { setRay(sx, sy); const o = ray.ray.origin, d = ray.ray.direction, t = d.y < -1e-4 ? clamp(-o.y / d.y, 0, 6000) : 6000; return new THREE.Vector3(o.x + d.x * t, 0, o.z + d.z * t); }
function hitDome(sx, sy) { setRay(sx, sy); const h = ray.intersectObjects([ghostRoof, ghostWall], false); return h.length ? h[0].point : null; }
function hitBuilding(sx, sy) { setRay(sx, sy); const h = ray.intersectObject(Wd.mesh, false); if (!h.length) return -1; const i = Math.round(Wd.mesh.geometry.attributes.aBid.getX(h[0].face.a)); return Wd === city && B[i] === domeRec ? -1 : i; }

// ====== 7. 画面の割り付け・字・帯・テープ・メジャーくん ======
const L = {};
const cornerX = () => (L.nar ? L.mx : W - L.mh * 1.3 * 0.86 - 26);   // 右下の角へ跳び下りた時（1.3 倍）のメジャー君の左の端
// メジャー君（3 枚目の絵を部品に切った物。描き方は mejaa3.js、動きは mejaa3_actions.js、見本は mejaa.html）
const mj = await loadMejaa('./assets/v3/'); mj.lid = 'silver';
const mjv = await loadViews('./assets/v4/').catch(() => null);   // 斜め・横・後ろの絵（無ければ、新しい動きのうち向きを替える物は使わない）
function layout() {
  L.portrait = H > W * 1.15; L.nar = W < 600; L.short = !L.nar && LITE && H < 520; L.cmp = L.nar || L.short;   /* short＝指の端末の横向き（高さが低い）。cmp＝字を縮める・折り返す画面 */ // 狭い画面（スマホの縦）：下の帯を 3 段（札・その場面の操作・タブ）にする。PC と幅のある横向きは今までどおり
  { const cs = document.getElementById('sa') && getComputedStyle(document.getElementById('sa')); L.sb = L.nar && cs ? parseFloat(cs.paddingBottom) || 0 : 0; }   // iPhone の下の余白
  L.bandH = BARE ? 0 : L.nar ? 150 + L.sb : 62; L.by = H - L.bandH; L.headY = L.nar ? 76 : 58; L.headPx = clamp(W / 44, 19, 29);
  if (L.nar) { L.yC = L.by + 7; L.yM = L.yC + 44; L.yT = L.yM + 40; L.yCr = L.yT + 42 + 14; }   // 札の段・操作の段・タブの段・出典の行
  // 下の帯の縁に立つ（足が帯の上の線）。ふだんは帯に沈んで、上半分（金具とレンズ）だけ覗く。絵は左右を返す（テープの出口が街の側）
  L.mh = L.nar ? clamp(W * 0.3, 96, 124) : L.short ? clamp(H * 0.27, 80, 112) : clamp(H * 0.2, 112, 168); L.mhW = L.nar ? clamp(W * 0.2, 60, 84) : L.short ? clamp(H * 0.2, 56, 80) : clamp(H * 0.118, 68, 92); /* 狭い画面では幅で決める（高さで決めると、幅の 4 割を覆う） */ L.mw = L.mh * 0.86; L.mcx = W - L.mw / 2 - 26; L.mx = L.mcx - L.mw / 2; L.mfy = L.by + 4; L.peekDy = L.mh * 0.5;
  L.tail ??= { x: L.mx, y: L.by - L.mh * 0.15 }; L.tailW ??= 10;
}

// ====== 7b. メジャー君の監督：今の場面から、続ける動き（吊る・数える）と 1 回だけの動き（撃つ・巻き戻し・反応）を決める ======
// 一言（仮。文はユーザーが書く。設計書 4.7）
const MJ_LINES = LINES;   // 文は lines.js（数は字にして渡す）
const mjs = { out: false, outK: 0, wp: { x: 0, y: 0, z: 0 }, wFrom: null, wTo: null, wT0: 0, hopY: 0, facing: -1, noStub: false, rulerK: 0, rulerOn: false, scale: 1, down: 0, one: null, cont: null, contT0: 0, prevCont: null, peek: 0, look: [0, 0], ptr: null, ptrT: -1e9, blinkAt: 2.2, line: null, lastBusy: 0, rnd: seeded(7) };
// 1 回だけの動き。from＝その動きの何秒目から始めるか（溜めを飛ばす時）、dur＝何秒で切り上げるか
function mjDo(id, { from = 0, dur = null, keepTape = false } = {}) { const a = MJA[id]; mjs.one = { id, t0: clock - from, start: clock, until: clock + (dur ?? a.dur - from), keepTape }; mjs.lastBusy = clock; }
function mjSay(text) { mjs.line = { text, t0: clock }; }
// 今のメジャー君の大きさと置き場所（テープを引き出す時は前へ出て大きくなる）
// 居場所は 3 つ（設計図 4.2）：帯の縁（ふだん）／右下の角（down。帯の手前、1.3 倍）／街の中・ドームの前（out。地面の点 wp に立つ、小さい）。移る時は跳ぶ
const mjGeom = () => { const d = mjs.down, e = d * d * (3 - 2 * d), hop = d > 0 && d < 1 ? Math.sin(Math.PI * d) * 34 : 0;
  let mh = L.mh * mjs.scale, mcx = W - mh * 0.86 / 2 - 26, fy = L.mfy + mjs.peek * L.peekDy + e * (H - 3 - L.mfy) - hop, front = d > 0.5;
  if (mjs.outK > 0) { const s = mjs.sp ?? S3(mjs.wp.x, mjs.wp.y, mjs.wp.z), k = mjs.outK, q = k * k * (3 - 2 * k); mh = lerp(mh, mjs.outH ?? L.mhW, q); mcx = lerp(mcx, s.x, q); fy = lerp(fy, s.y, q) - (k < 1 ? Math.sin(Math.PI * k) * 84 : 0) - mjs.hopY; front = true; }
  return { sc: mh / L.mh, mh, mw: mh * 0.86, mcx, fy, front }; };
// 街の中の点へ：帯にいれば跳び出し、もう街の中なら点から点へ跳ぶ。facing＝テープの出口の向き（-1＝左、1＝右）
function mjGo(p, facing = null) { const to = { x: p.x, y: p.y ?? 0, z: p.z }; mjs.sp = null; mjs.outH = null; mjs.hopH = 24; mjs.wFrom = mjs.out ? { ...mjs.wp } : null; mjs.wTo = to; mjs.wT0 = clock; if (!mjs.out) { mjs.out = true; Object.assign(mjs.wp, to); } if (facing) mjs.facing = facing; mjs.lastBusy = clock; SND.click(5); }
// 画面の縁の点へ（積む：右の縁から覗いて、高さの線にテープを張る）。h＝その時の大きさ
function mjPerch(sp, h) { mjs.sp = sp; mjs.outH = h; mjs.wTo = null; mjs.wFrom = null; mjs.hopY = 0; mjs.out = true; mjs.facing = -1; mjs.lastBusy = clock; SND.click(5); }
function mjHome() { mjs.view = null; mjs.walk = null; mjs.vtilt = 0; if (!mjs.out) return; mjs.out = false; mjs.wFrom = null; mjs.facing = -1; mjs.noStub = false; mjs.lastBusy = clock; }
// 数え終わった時の反応：数で決める
function mjReact(pl) {
  const n = pl.n, k = poked.length, prev = pl.prevBest ?? 0;
  if (n === 0) { mjDo('meh'); mjSay(MJ_LINES.zero()); }
  else if (k > 0) { mjDo('poke'); mjSay(MJ_LINES.poke(k, pl.tallest.toFixed(1))); }
  else if (prev > 0 && n > prev) { mjDo('smile'); mjSay(MJ_LINES.best(fmt(n))); }
  else if (n >= 150) { mjDo('surprise'); mjSay(MJ_LINES.many(fmt(n))); }
  else if (n <= 5) { mjDo('meh'); mjSay(MJ_LINES.few(n)); }
  else if (pl.houses * 2 >= n) { mjDo('smile', { dur: 1.8 }); mjSay(MJ_LINES.houses(fmt(n), fmt(pl.houses))); }
  else { mjDo('smile', { dur: 1.8 }); mjSay(MJ_LINES.count(fmt(n))); }
}
// 続ける動き：テープで物を吊っている・引いている間は「踏ん張る」、建物が黄色くなる間は「数える」
function mjCont() {
  if (top === 'nazoru') return nz && nz.st === 'wrap' && clock - nz.t0 < nz.T.end ? 'pull' : null;
  if (top === 'tsumu') { if (fs === 'ret') return ret?.far ? 'pull' : null; return tm && tm.st !== 'home' && clock - tm.t0 >= tm.T.shoot ? 'hold' : null; }
  if (top === 'menseki') return fs === 'ret' && ret?.far ? 'pull' : null;
  if (wm) return clock - wm.t0 > 0.45 && clock - wm.t0 < 3.9 ? 'hold' : null;
  if (top === 'furu') {
    if (pull) return 'pull';
    if ((fs === 'show' || fs === 'result') && ov) { const t = ts(), T = ov.T; return t < T.land + 0.12 ? 'pull' : t >= T.mark + 0.3 && t < T.ui ? 'hold' : null; }
    if (fs === 'show' || fs === 'result') { const t = ts(), T = pile.T; if (t < 1.05 || (!ACT && t >= T.sq0 - 0.25 && t < T.cut + 0.05)) return 'pull'; if (t >= T.first && t < T.slam) return 'count'; if (t >= T.band) return 'hold'; return null; }
    if ((fs === 'ret' && ret?.far) || (fs === 'home' && tape.on)) return 'pull';
    return null;
  }
  if (os === 'move' || os === 'far' || os === 'drag' || os === 'drop') return 'pull';
  if (counting) return 'count';
  return null;
}
function mjStep(dt) {
  const c = mjCont(), pc = mjs.prevCont;
  if (c !== pc) {
    if (c === 'pull') mjDo('shoot', { from: 0.42, dur: 0.5 });                       // 撃つ：溜めは飛ばし、撃ち出しと反動だけ
    else if (pc === 'pull' && !(mjs.one && clock - mjs.one.start < 0.05)) mjDo('reel', { from: 0.62, dur: 0.75 });   // 巻き戻し：最後の「カチッ」（同じコマで反応が始まっていれば、そちらを優先）
    mjs.cont = c; mjs.contT0 = clock; mjs.prevCont = c;
  }
  if (mjs.one && clock > mjs.one.until) mjs.one = null;
  // ものさし＝メジャー君のテープ：「降らせる」の結果で引き出し（0.4 秒）、場面が替わると巻き戻す（0.35 秒）
  const rOn = top === 'furu' && (fs === 'show' || fs === 'result') && !ov && ts() >= pile.T.band;
  if (rOn) mjs.rulerK = clamp((ts() - pile.T.band) / 0.4, 0, 1);
  else { if (mjs.rulerOn && mjs.rulerK > 0.2) mjDo('reel', { from: 0.3, dur: 0.6 }); mjs.rulerK = Math.max(0, mjs.rulerK - dt / 0.35); }
  mjs.rulerOn = rOn;
  // テープを出す前に、帯の縁から右下の角へ跳び下りて前へ出る（大きくなる）。テープをしまうと縁へ跳び上がって戻る
  { const want = !L.nar && ((top === 'furu' && (fs === 'show' || fs === 'result') && !ov && ts() >= pile.T.band - 0.45) || mjs.rulerK > 0.02), d0 = mjs.down;   /* 狭い画面では跳び下りない（帯の札とタブを覆う）。テープは帯の 2 段目に出す */
    mjs.down = clamp(mjs.down + (want ? 1 : -1) * dt / 0.32, 0, 1); if ((d0 < 1 && mjs.down >= 1) || (d0 > 0 && mjs.down <= 0)) { kick = 1; SND.thump(0.5); }
    const to = want ? 1.3 : 1; mjs.scale += (to - mjs.scale) * (1 - Math.exp(-dt * (to > mjs.scale ? 9 : 5))); }
  // 街の中へ出る・帯へ戻る（0.42 秒の弧）。街の中では点から点へ（0.24 秒）
  { const k0 = mjs.outK; mjs.outK = clamp(mjs.outK + (mjs.out ? 1 : -1) * dt / 0.42, 0, 1); if (!mjs.out && mjs.outK <= 0) { mjs.sp = null; mjs.outH = null; } if ((k0 < 1 && mjs.outK >= 1) || (k0 > 0 && mjs.outK <= 0)) { kick = 1; SND.thump(0.45); }
    if (mjs.wTo) { const f = mjs.wFrom, k = f ? clamp((clock - mjs.wT0) / 0.24, 0, 1) : 1, e2 = easeOut(k), a = f ?? mjs.wTo; mjs.wp.x = lerp(a.x, mjs.wTo.x, e2); mjs.wp.y = lerp(a.y, mjs.wTo.y, e2); mjs.wp.z = lerp(a.z, mjs.wTo.z, e2); mjs.hopY = f && k < 1 ? Math.sin(Math.PI * k) * (mjs.hopH ?? 24) : 0; if (f && k >= 1) { mjs.wFrom = null; kick = Math.max(kick, 0.7); SND.koto(3, 0.5); } } }
  if (c || mjs.one || tape.on || mjs.out) mjs.lastBusy = clock;
  // 立つか覗くか：「降らせる」の間・何かしている間・終わってから 5 秒・マウスが近い・建物を選んでいる間は立つ
  const fy = L.mfy + mjs.peek * L.peekDy, near = mjs.ptr && clock - mjs.ptrT < 2 && Math.hypot(mjs.ptr.x - L.mcx, mjs.ptr.y - (fy - L.mh * 0.5)) < L.mh * 1.2;
  const stand = top !== 'oku' || mjs.outK > 0 || !!c || !!mjs.one || clock - mjs.lastBusy < 5 || near || !!picked;
  const to = stand ? 0 : 1; if (to === 0 && mjs.peek > 0.6) kick = Math.max(kick, 0.6);   // 飛び出す時に少しつぶれる
  mjs.peek += (to - mjs.peek) * (1 - Math.exp(-dt * (to < mjs.peek ? 11 : 1.8)));
  // 目の向き（画面の上で）：吊る・数える間はドーム、ほかはマウス（少し遅れて）、マウスが止まっていれば前
  const G = mjGeom(), ly = G.fy - G.mh * 0.52, tgt = top === 'tsumu' && tm && c ? S3(housePos.x, Math.min(tm.landed * tm.hU, DH), housePos.z) : wm && c ? S3(wm.b.x, 0, wm.b.z) : c === 'hold' && L.rulerXN != null ? { x: L.rulerXN, y: L.rulerY } : c && top === 'oku' ? S3(pos.x, DH * 0.5, pos.z) : c && top === 'furu' ? S3(HOME.x, DH * 0.6, HOME.z) : mjs.ptr && clock - mjs.ptrT < 4 ? mjs.ptr : null;
  let lx = 0, lyy = 0.1; if (tgt) { const dx = tgt.x - G.mcx, dy = tgt.y - ly, d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 260) * 0.95; lx = dx / d * m; lyy = dy / d * m; }
  const kk = 1 - Math.exp(-dt * 7); mjs.look[0] += (lx - mjs.look[0]) * kk; mjs.look[1] += (lyy - mjs.look[1]) * kk;
}
function mjPose() {
  const one = mjs.one, c = mjs.cont, a = one ? MJA[one.id] : c ? MJA[c] : null;
  const p = { ...(a ? a.f(one ? Math.min(clock - one.t0, a.dur - 1e-3) : (clock - mjs.contT0) % a.dur) || {} : {}) };
  if (!(one && one.keepTape)) p.tape = null;
  if (!a) { p.squash = 0.014 * Math.sin(clock * 2.6); p.clip = 0.03 * Math.sin(clock * 2.3); }
  // まばたき（2〜5 秒おき）
  if (clock > mjs.blinkAt + 0.3) mjs.blinkAt = clock + 2 + mjs.rnd() * 3;
  { const d = clock - mjs.blinkAt, b = d < 0 || d > 0.23 ? 0 : d < 0.07 ? (d / 0.07) ** 2 : d < 0.11 ? 1 : 1 - (d - 0.11) / 0.12; p.blink = Math.max(p.blink || 0, b); }
  // 目：動きが決めていなければ、監督の目の向き（画面の向き → 絵の向き：左右反転なので x を返す）
  const scr = mjs.look; if (!p.look || c === 'pull' || c === 'count' || c === 'hold') p.look = [scr[0] * mjs.facing, scr[1]];
  if (c === 'hold' || mjs.rulerK > 0.01) p.tape = null;   // テープは帯の上に描く（ものさし）
  // 放っておかれると、うとうと（16 秒から）
  const idle = clock - Math.max(lastInput, mjs.lastBusy, mjs.ptrT);   // マウスを動かしただけでも起きる
  if (!a && idle > 16) { const k = clamp((idle - 16) / 3, 0, 1); p.upper = 0.65 * k; p.upperBend = -0.2; p.fx = [{ k: 'zzz', t: (clock * 0.45) % 1, fade: k }]; p.look = [0, 0.3]; }
  p.squash = (p.squash || 0) + 0.07 * kick + (ACT && clock < (mjs.pant ?? 0) ? 0.03 * (1 + Math.sin(clock * 21)) : 0);   // 数が多いと、息を切らす
  // ふだんは、元の絵のとおりテープの先が少し出ている
  if (!p.tape && !tape.on && mjs.rulerK < 0.01 && !mjs.noStub) p.tape = { len: 56, angle: 0.03, hook: true };
  p.facing = mjs.facing; if (mjs.sp && mjs.outK > 0) p.noShadow = true;   // 画面の縁から覗いている時は、足元の影を描かない
  return p;
}
for (const t of ['東京ドーム 1 杯は、の体積個分名古屋城天守閣文京区まるごとこの家何軒分？このマンション棟建物かさ（PLATEAU の箱 万 m³）で数えた見本の高さ', '駅に東京ドーム 1 個を置くと、建物が棟入った。ここ（は屋根を突き抜けた）幅動かせますこれまでの最高もとの場所へ降らせる置くを駅にもう回小さすぎてきれません約分', ST_NAMES.join(''), '3D都市モデル：国土交通省 PLATEAU（文京区・千代田区 2025年度）を加工 ／ 地図：国土地理院 ／ 数え方：足元の中心が、置いた東京ドームの外形の中にある建物。屋根の丸みは見た目の近似 メジャーくんのテープを、まで引っぱる']) for (const w of ['400', '700', '900']) document.fonts?.load(`${w} 20px "Zen Kaku Gothic New"`, t);
for (const w of ['500', '600', '700']) document.fonts?.load(`${w} 20px Oswald`, '0123456789,. m');
const jp = (px, w = 900) => `${w} ${px}px ${F_JP}`, num = (px, w = 700) => `${w} ${px}px ${F_NUM}`;
function rich(parts, x, y, align = 'center', halo = PAPER, hw = 0.3) {
  let w = 0; for (const p of parts) { ui.font = p.font; p.w = ui.measureText(p.t).width; w += p.w; }
  let sc = 1; if (L.cmp && align !== 'right') { const room = align === 'center' ? W - 16 : W - 8 - x; if (w > room && room > 60) sc = room / w; }   // 狭い画面：はみ出す字は、その場で縮める（PC は今までどおり）
  if (sc < 1) { ui.save(); ui.translate(x, y); ui.scale(sc, sc); ui.translate(-x, -y); }
  const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; ui.textAlign = 'left'; ui.textBaseline = 'alphabetic'; ui.lineJoin = 'round';
  if (halo) { let q = x0; for (const p of parts) { ui.font = p.font; ui.lineWidth = parseFloat(p.font.match(/([\d.]+)px/)[1]) * hw; ui.strokeStyle = halo; ui.strokeText(p.t, q, y + (p.dy || 0)); q += p.w; } }
  let q = x0; for (const p of parts) { ui.font = p.font; ui.fillStyle = p.fill || INK; ui.fillText(p.t, q, y + (p.dy || 0)); q += p.w; }
  if (sc < 1) ui.restore();
  return w * sc;
}
// 狭い画面の折り返し：字ごとに切る。句読点・閉じ括弧は行の頭に来ないよう前の行にぶら下げ、切る所は後ろ 16 字の中の「、。）÷」の後か「「（」の前を選ぶ
function wrapText(t, font, maxW) {
  ui.font = font; if (ui.measureText(t).width <= maxW) return [t];
  const out = [], good = '、。）」 ÷＝・', noHead = '、。）」';
  let line = '';
  for (const ch of t) {
    const nl = line + ch; if (ui.measureText(nl).width <= maxW || !line || noHead.includes(ch)) { line = nl; continue; }
    let cut = line.length; for (let i = line.length - 1; i >= Math.max(1, line.length - 16); i--) { if (good.includes(line[i])) { cut = i + 1; break; } if ('「（'.includes(line[i])) { cut = i; break; } }   /* 開き括弧の前でも切れる */
    out.push(line.slice(0, cut).trimEnd()); line = line.slice(cut).trimStart() + ch;
  }
  if (line) out.push(line); return out;
}
// 見出しの下の説明（1 行）。狭い画面では折り返す
function subText(t, y, font, fill, halo) {
  if (!L.cmp) return rich([{ t, font, fill }], W / 2, y, 'center', halo);
  const lh = parseFloat(font.match(/([\d.]+)px/)[1]) * 1.4; wrapText(t, font, W - 24).forEach((s, i) => rich([{ t: s, font, fill }], W / 2, y + i * lh, 'center', halo));
}
// 白い札（街の上でも読める説明の 1 行）。狭い画面では、部分ごとに行を分けて折り返す。返すのは札の高さ
function infoBox(parts, yy, fpx) {
  let w = 0; for (const q of parts) { ui.font = q.font; w += ui.measureText(q.t).width; }
  let lines = [parts]; if (L.cmp && w > W - 40) { lines = []; for (const q of parts) for (const s of wrapText(q.t.trim(), q.font, W - 40)) lines.push([{ ...q, t: s }]); }
  const lh = fpx + 7, ws = lines.map((ln) => ln.reduce((a, q) => { ui.font = q.font; return a + ui.measureText(q.t).width; }, 0)), bw = Math.max(...ws), bh = lines.length * lh + 6;
  roundRect(W / 2 - bw / 2 - 12, yy, bw + 24, bh, 4); ui.fillStyle = 'rgba(255,255,255,0.94)'; ui.fill(); ui.lineWidth = 1.5; ui.strokeStyle = INK; ui.stroke();
  lines.forEach((ln, i) => rich(ln, W / 2 - ws[i] / 2, yy + fpx + 4.5 + i * lh, 'left', null)); return bh;
}
function roundRect(x, y, w, h, r) { ui.beginPath(); ui.moveTo(x + r, y); ui.arcTo(x + w, y, x + w, y + h, r); ui.arcTo(x + w, y + h, x, y + h, r); ui.arcTo(x, y + h, x, y, r); ui.arcTo(x, y, x + w, y, r); ui.closePath(); }
// テープ：メジャーくん（手前の右下）から街へ。world があれば、街の中の本当の長さで 10 m ごとに目盛り
const tape = { on: false, ex: 0, ey: 0, world: null, label: null };
function drawTape(ex, ey, world, sx = L.tail.x, sy = L.tail.y, w0 = Math.max(8, L.tailW * 1.5), w1 = null) {
  const dx = ex - sx, dy = ey - sy, len = Math.hypot(dx, dy); if (len < 3) return; const nx = -dy / len, ny = dx / len; w1 = w1 ?? clamp(w0 * 0.5, 3.5, w0);
  const P = (t, s) => [sx + dx * t + nx * s * lerp(w0, w1, t) / 2, sy + dy * t + ny * s * lerp(w0, w1, t) / 2];
  ui.beginPath(); ui.moveTo(...P(0, -1)); ui.lineTo(...P(1, -1)); ui.lineTo(...P(1, 1)); ui.lineTo(...P(0, 1)); ui.closePath(); ui.fillStyle = TAPE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.lineJoin = 'round'; ui.stroke();
  ui.strokeStyle = INK; ui.lineWidth = 1.2; ui.beginPath();
  if (world) {
    const S = groundAt(sx, sy), E = world, Lm = Math.hypot(E.x - S.x, E.z - S.z), n = Math.min(160, Math.floor(Lm / 10));
    for (let i = 1; i <= n; i++) { const f = i * 10 / Lm, q = S3(lerp(S.x, E.x, f), lerp(S.y, E.y, f), lerp(S.z, E.z, f)), t = clamp(((q.x - sx) * dx + (q.y - sy) * dy) / (len * len), 0, 1), k = i % 5 === 0 ? 1 : 0.45, a = P(t, -1), b = P(t, -1 + 2 * k); ui.moveTo(a[0], a[1]); ui.lineTo(b[0], b[1]); }
  } else for (let t = 14 / len; t < 1; t += 14 / len) { const k = Math.round(t * len / 14) % 5 === 0 ? 0.9 : 0.45, a = P(t, -1), b = P(t, -1 + 2 * k); ui.moveTo(a[0], a[1]); ui.lineTo(b[0], b[1]); }
  ui.stroke();
  const a = P(1, -1.5), b = P(1, 1.5), hx = dx / len * w1 * 0.9, hy = dy / len * w1 * 0.9;   // 先の爪
  ui.beginPath(); ui.moveTo(a[0], a[1]); ui.lineTo(a[0] + hx, a[1] + hy); ui.lineTo(b[0] + hx, b[1] + hy); ui.lineTo(b[0], b[1]); ui.closePath(); ui.fillStyle = WHITE; ui.fill(); ui.lineWidth = 2; ui.stroke();
}
// ものさし＝メジャー君のテープ。右下の角へ跳び下りたメジャー君の体の横から、帯の上をまっすぐ左へ伸びる（根元は体の奥）。先（爪）が 0、メジャー君に近いほど大きい。
// 目盛りはテープに付いているので、伸びる間はテープと一緒に動き、伸び切った所で数の所に赤い印が立つ
function drawRulerTape(gx0, by, t, T) {
  if (mjs.outK < 0.01) L.rulerRoot = { x: L.tail.x, y: L.tail.y };   // 根元＝帯にいる時のメジャー君。街へ出ている時は、最後に帯にいた所
  const R0 = L.rulerRoot ?? { x: cornerX() + 30, y: by + 30 }, K = easeOut(mjs.rulerK), hgt = 24, yc = L.nar ? L.yM + 17 : clamp(R0.y, by + 14, L.short ? by + 30 : by + 46), xr = L.nar ? W - 14 : Math.max(R0.x + 10, gx0 + 180), xl = lerp(xr, gx0, K);   // 狭い画面：帯の 2 段目を、右の端（メジャー君の足元）から左へ
  const Nn = Math.max(RATIO, 1), span = (xr - 30 - gx0) * 0.86, xN = xl + span;
  ui.save(); ui.lineJoin = 'round';
  ui.beginPath(); ui.rect(xl, yc - hgt / 2, xr - xl, hgt); ui.fillStyle = TAPE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke();
  // 目盛り（テープの上の、爪から測った長さ。テープと一緒に動く）
  ui.save(); ui.beginPath(); ui.rect(xl, yc - hgt / 2, xr - xl, hgt); ui.clip();
  const step = Math.pow(10, Math.max(0, Math.floor(Math.log10(Nn)) - 1)), big = step * 10; ui.strokeStyle = INK; ui.lineWidth = 1.3; ui.beginPath();
  for (let v = step; v <= Nn * 1.4; v += step) { const xx = xl + span * v / Nn, k = Math.round(v / step) % 10 === 0 ? 0.6 : Math.round(v / step) % 5 === 0 ? 0.4 : 0.22; if (xx > xr) break; ui.moveTo(xx, yc + hgt / 2); ui.lineTo(xx, yc + hgt / 2 - hgt * k); }
  ui.stroke();
  ui.font = num(18); const redW = ui.measureText(bigNum() + ' ' + unit.ctr).width + 12;
  for (let v = big; v <= Nn * 1.4; v += big) { const xx = xl + span * v / Nn; if (xx > xr - 8) break; ui.font = num(12, 600); const w = ui.measureText(fmt(v)).width; ui.fillStyle = INK; ui.textAlign = 'left'; ui.textBaseline = 'alphabetic'; if (mjs.rulerK < 1 || xx + 4 + w < xN - redW || xx > xN + 4) ui.fillText(fmt(v), xx + 3, yc + 1); }
  ui.restore();
  // 先の爪（テープに直角の板）
  ui.beginPath(); ui.rect(xl - 7, yc - hgt / 2 - 7, 7, hgt + 11); ui.fillStyle = '#E9DFA0'; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke();
  // 数の所に赤い印（伸び切ってから）
  const mk = mjs.rulerOn ? clamp((t - T.band - 0.4) / 0.25, 0, 1) : 0;
  if (mk > 0) { ui.fillStyle = RED; ui.fillRect(xN - 1.5, yc - hgt / 2 - 9 * outBack(mk), 3, hgt + 9 * outBack(mk)); ui.font = num(18); ui.textAlign = 'right'; ui.textBaseline = 'alphabetic'; ui.fillStyle = RED; ui.fillText(bigNum() + ' ' + unit.ctr, xN - 5, yc + 7); }
  L.rulerXN = xN; L.rulerY = yc;
  ui.restore();
}
function ringPath(x, z, y = 0.6) { ui.beginPath(); RING.forEach(([lx, lz], i) => { const p = S3(x + lx, y, z + lz); if (i) ui.lineTo(p.x, p.y); else ui.moveTo(p.x, p.y); }); ui.closePath(); }
const landedAt = (t) => { const a = pile.land; let lo = 0, hi = pile.n; while (lo < hi) { const m = (lo + hi) >> 1; (a[m] <= t ? lo = m + 1 : hi = m); } return lo; };
const bigNum = () => (RATIO >= 10 ? fmt(Math.floor(RATIO + 1e-9)) : RATIO.toFixed(2));
const uName = () => unit.label ?? unit.name;
const hits = [];   // 押せる所 { id, x, y, w, h, data }
// 量 1 つに動詞 1 つ。舞台は 2 つ（降らせる・積む＝東京ドームの前、置く・なぞる＝駅の街）
const TABS = [['furu', '降らせる', '体積'], ['menseki', '敷く', '面積'], ['tsumu', '積む', '高さ'], ['nazoru', 'なぞる', 'まわり'], ['oku', '置く', '街に']];   // [場面, 動詞, 量]。タブには量の名前を小さく添える
const hov = (x, y, w, h) => !!mjs.ptr && clock - mjs.ptrT < 30 && mjs.ptr.x > x && mjs.ptr.x < x + w && mjs.ptr.y > y && mjs.ptr.y < y + h;
const HOVER = '#F8E7A6';
const hitAt = (p) => hits.find((q) => p.x > q.x && p.x < q.x + q.w && p.y > q.y && p.y < q.y + q.h);
function button(id, text, x, y, h, main, dataV = null, px = 15, padX = 20) {
  ui.font = jp(px); const w = ui.measureText(text).width + padX * 2; if (shotMode) return w;
  roundRect(x, y, w, h, 6); if (main) { ui.fillStyle = INK; ui.fill(); } else { ui.fillStyle = hov(x, y, w, h) ? HOVER : WHITE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke(); }
  ui.font = jp(px); ui.textAlign = 'center'; ui.textBaseline = 'middle'; ui.fillStyle = main ? '#FFFFFF' : INK; ui.fillText(text, x + w / 2, y + h / 2 + 1);
  hits.push({ id, x, y, w, h, data: dataV }); return w;
}

const FILM = new URLSearchParams(location.search).has('film');   // 動画の撮影（12-05）：絵を保存する時と同じく、押す物を描かない
const BARE = FILM && new URLSearchParams(location.search).get('film') === 'bare';   // 動画用（12-02）：字と帯をぜんぶ消す（絵とメジャー君とテープだけ）。数は __proto.count() で読んで、動画の側で描く
let shotMode = FILM;   // 絵を保存する時：押す物（タブ・ボタン・候補）を描かない
// 積む：見出し（問い → 数え上げ → 決まり → 答え）と、高さの札
function drawTsumuHead(hp, haloC, by) {
  const q = [{ t: tName() + 'の高さは、' + uName() + ' ', font: jp(hp) }, { t: '何' + unit.ctr + '分？', font: jp(hp), fill: RED }];
  if (!tm || fs === 'ret' || tm.st === 'home') {
    ui.globalAlpha = fs === 'ret' ? clamp((clock - ret.t0) / 0.5, 0, 1) : 1; rich(q, W / 2, L.headY, 'center', haloC); ui.globalAlpha = 1;
    if (tm && tm.st === 'home' && fs !== 'ret' && !shotMode && tm.auto > 2) {
      const c = clock - tm.t0; if (c > 0.12) { ui.globalAlpha = clamp((c - 0.12) / 0.25, 0, 1); ui.font = jp(16); const lab = '積む ▶', w1 = ui.measureText(lab).width + 48, bx0 = Math.min(L.mx, cornerX()) - 16 - w1;
        button('tsGo', lab, bx0, bx0 < (L.chipsR ?? 0) + 12 ? by - CHIP_H - 12 - 24 - 48 : by - 14 - 48, 48, true, null, 16, 24); ui.globalAlpha = 1; }
    }
    return;
  }
  const t = clock - tm.t0, T = tm.T, txt = tsNum(tm.n);
  if (t < T.first) { ui.globalAlpha = 1 - clamp((t - T.first + 0.3) / 0.3, 0, 1); rich(q, W / 2, L.headY, 'center', haloC); ui.globalAlpha = 1; }
  else if (t < T.slam) { const px = hp * 2.5 * (1 + 0.16 * countPulse); rich([{ t: String(tm.landed), font: num(px) }, { t: ' ' + unit.ctr, font: jp(px * 0.36), dy: -px * 0.06 }], W / 2, L.headY + hp, 'center', haloC); }
  if (t >= T.slam && t < T.res0 + 0.5) {   // 決まり：1 回だけ弾んで、上へ戻る
    const k = outBack(clamp((t - T.slam) / 0.32, 0, 1), 2.6), out = ease(clamp((t - T.slam - 0.55) / 0.6, 0, 1));
    const lo = tm.n < 1; ui.font = num(100); const base = ui.measureText(txt).width + 100 * 0.62 * 2.1, big = (W * (L.portrait ? 0.9 : lo ? 0.42 : 0.74)) / base * 100, small = hp * 2.5, px = lerp(big * (0.55 + 0.45 * k), small, out), y = lerp((lo ? H * 0.2 : H * 0.42) + px * 0.3, L.headY + hp, out);   // 1 に満たない時は、小さく上に（切った所とメジャー君を隠さない）
    ui.globalAlpha = 1 - clamp((t - T.res0) / 0.45, 0, 1); rich([{ t: txt, font: num(px) }, { t: ' ' + unit.ctr + '分', font: jp(px * 0.5), dy: -px * 0.05 }], W / 2, y, 'center', haloC, 0.22); if (out < 0.05) { const w = base / 100 * px * 0.9; ui.fillStyle = RED; ui.fillRect(W / 2 - w / 2, y + px * 0.14, w * clamp((t - T.slam - 0.1) / 0.25, 0, 1), Math.max(4, px * 0.045)); } ui.globalAlpha = 1;
  }
  if (t >= T.res0 + 0.35) { ui.globalAlpha = clamp((t - T.res0 - 0.35) / 0.5, 0, 1);
    rich([{ t: tName() + 'の高さは、' + uName() + ' ', font: jp(hp) }, { t: txt, font: num(hp * 1.6), fill: RED, dy: 2 }, { t: ' ' + unit.ctr + '分。', font: jp(hp) }], W / 2, L.headY + 4, 'center', haloC);
    subText('高さ ' + DH.toFixed(1) + ' m ÷ ' + tm.hU.toFixed(1) + ' m（' + tName() + 'は ' + TG.hSrc + '。' + (unit === SAMPLE ? '家は架空の見本' : unit.hSrc ?? '') + '）', L.headY + hp * 1.15, jp(hp * 0.52, 700), SUB, haloC); ui.globalAlpha = 1; }
  if (t >= T.ui && !shotMode) { const a = clamp((t - T.ui) / 0.35, 0, 1), up = (1 - easeOut(a)) * 14; ui.globalAlpha = a; ui.font = jp(16);
    againButtons('tsAgain', up, W - 22, !TG.only); ui.globalAlpha = 1; }
}
// 面積：見出し（問い → 数え上げ → 決まり → 答え）。数の所の 3 つの部分（前の字・数・後ろの字）。ごく小さい時も「0.036 個分」
const msParts = () => [uName() + ' ', tsNum(ms.n), ' ' + unit.ctr + '分。'];
const m2txt = (a) => (a >= 100 ? fmt(a) : a.toFixed(1));
function drawMensekiHead(hp, haloC, by) {
  const q = [{ t: tName() + 'の面積は、' + uName() + ' ', font: jp(hp) }, { t: '何' + unit.ctr + '分？', font: jp(hp), fill: RED }];
  if (!ms || fs === 'ret' || ms.st === 'home') {
    ui.globalAlpha = fs === 'ret' ? clamp((clock - ret.t0) / 0.5, 0, 1) : 1; rich(q, W / 2, L.headY, 'center', haloC); ui.globalAlpha = 1;
    if (ms && ms.st === 'home' && fs !== 'ret' && !shotMode && ms.auto > 2) {
      const c = clock - ms.t0; if (c > 0.12) { ui.globalAlpha = clamp((c - 0.12) / 0.25, 0, 1); ui.font = jp(16); const lab = '敷く ▶', w1 = ui.measureText(lab).width + 48, bx0 = Math.min(L.mx, cornerX()) - 16 - w1;
        button('msGo', lab, bx0, bx0 < (L.chipsR ?? 0) + 12 ? by - CHIP_H - 12 - 24 - 48 : by - 14 - 48, 48, true, null, 16, 24); ui.globalAlpha = 1; }
    }
    return;
  }
  const t = clock - ms.t0, T = ms.T, small = false, txt = tsNum(ms.n), tail = ' ' + unit.ctr + '分';
  if (t < T.first) { ui.globalAlpha = 1 - clamp((t - T.first + 0.3) / 0.3, 0, 1); rich(q, W / 2, L.headY, 'center', haloC); ui.globalAlpha = 1; }
  else if (t < T.slam && ms.mode === 'tile') { const px = hp * 2.5 * (1 + 0.16 * countPulse), s = ms.n >= 10 ? fmt(Math.floor(ms.shown + 1e-6)) : ms.shown.toFixed(2); rich([{ t: s, font: num(px) }, { t: ' ' + unit.ctr, font: jp(px * 0.36), dy: -px * 0.06 }], W / 2, L.headY + hp, 'center', haloC);
    if (ms.K > 1) subText('多いので、' + fmt(ms.K * ms.K) + ' ' + unit.ctr + 'ずつまとめた 1 枚で敷いた', L.headY + hp * 1.55, jp(hp * 0.52, 700), SUB, haloC); }
  if (t >= T.slam && t < T.res0 + 0.5) {   // 決まり：1 回だけ弾んで、上へ戻る
    const k = outBack(clamp((t - T.slam) / 0.32, 0, 1), 2.6), out = ease(clamp((t - T.slam - 0.55) / 0.6, 0, 1));
    const lo = ms.n < 1; ui.font = num(100); const base = ui.measureText(txt).width + 100 * 0.62 * 2.1, big = (W * (L.portrait ? 0.9 : lo ? 0.42 : 0.74)) / base * 100, small2 = hp * 2.5, px = lerp(big * (0.55 + 0.45 * k), small2, out), y = lerp((lo ? H * 0.2 : H * 0.42) + px * 0.3, L.headY + hp, out);   // 1 に満たない時は、小さく上に（重ねた足元を隠さない）
    ui.globalAlpha = 1 - clamp((t - T.res0) / 0.45, 0, 1); rich([{ t: txt, font: num(px) }, { t: tail, font: jp(px * 0.5), dy: -px * 0.05 }], W / 2, y, 'center', haloC, 0.22); if (out < 0.05) { const w = base / 100 * px * 0.9; ui.fillStyle = RED; ui.fillRect(W / 2 - w / 2, y + px * 0.14, w * clamp((t - T.slam - 0.1) / 0.25, 0, 1), Math.max(4, px * 0.045)); } ui.globalAlpha = 1;
  }
  if (t >= T.res0 + 0.35) { ui.globalAlpha = clamp((t - T.res0 - 0.35) / 0.5, 0, 1); const [a, b, c] = msParts();
    rich([{ t: tName() + 'の面積は、' + a, font: jp(hp) }, { t: b, font: num(hp * 1.6), fill: RED, dy: 2 }, { t: c, font: jp(hp) }], W / 2, L.headY + 4, 'center', haloC);
    subText('足元 ' + m2txt(AREA) + ' m² ÷ ' + m2txt(unit.area) + ' m²（' + (TG.ward ? '文京区は区の境の中の広さ。東京ドームは PLATEAU の建物の足元' : 'PLATEAU の建物の足元。敷地ではない' + (unit === SAMPLE ? '。家は架空の見本' : '')) + '）', L.headY + hp * 1.15, jp(hp * 0.52, 700), SUB, haloC); ui.globalAlpha = 1; }
  if (t >= T.ui && !shotMode) { const a = clamp((t - T.ui) / 0.35, 0, 1), up = (1 - easeOut(a)) * 14; ui.globalAlpha = a; ui.font = jp(16);
    againButtons('msAgain', up, Math.min(L.mx, cornerX()) - 16); ui.globalAlpha = 1; }
}
function drawMenseki() {   // 1 に満たない時：重ねた足元に「ここまで 0.28」
  if (!ms || ms.mode !== 'lay' || ms.st === 'home' || fs === 'ret') return; const a = clamp((clock - ms.t0 - ms.T.slam) / 0.3, 0, 1); if (a <= 0) return;
  const p = S3(HOME.x, ms.pBase, HOME.z), e = S3(HOME.x + RMAX, ms.pBase, HOME.z), rr = Math.hypot(e.x - p.x, e.y - p.y), tiny = rr < 26; ui.globalAlpha = a;
  if (tiny) { const R = Math.max(rr + 7, 13) * (1 + 0.25 * Math.exp(-(clock - ms.t0 - ms.T.slam) * 5)); ui.strokeStyle = RED; ui.lineWidth = 3; ui.beginPath(); ui.arc(p.x, p.y, R, 0, 7); ui.stroke(); ui.beginPath(); ui.moveTo(p.x - R * 0.7, p.y - R * 0.7); ui.lineTo(p.x - 46, p.y - 58); ui.stroke(); }   // 12-05：測りたい物の足元が小さすぎて札に隠れる時は、赤い丸で囲み、札は線でつないで外へ
  inkTag(tiny ? p.x - 46 : p.x, tiny ? p.y - 74 : rr < 70 ? p.y - rr * 0.8 - 26 : p.y - 30, [{ t: 'ここまで ', font: jp(12.5, 700), fill: TAPE }, { t: tsNum(ms.n), font: num(17), fill: TAPE }]); ui.globalAlpha = 1;
}
function drawTsumu() {   // テープの上の札「高さ 54.8 m」（テープ自体はメジャー君の体から出ている）
  if (!tm || tm.st === 'home' || fs === 'ret') return; const t = clock - tm.t0, na = ACT && mjv && tm.Ts != null;
  if (na && tm.st === 'show' && t < tm.Ts && tm.yc > 1) { const G = mjGeom(); inkTag(G.mcx + G.mw * 0.55, G.fy - G.mh * 0.78, [{ t: fmt(tm.yc), font: num(17), fill: TAPE }, { t: ' m', font: num(12, 600), fill: TAPE }], 'left'); return; }   // 登りながら読む
  const a = clamp((t - (na ? tm.Ts : tm.T.shoot) - 0.3) / 0.2, 0, 1); if (a <= 0 || !tape.on) return;
  const A = S3(HOME.x, DH, HOME.z), parts = [{ t: '高さ ', font: jp(12, 700), fill: TAPE }, { t: DH.toFixed(1), font: num(19), fill: TAPE }, { t: ' m', font: num(13, 600), fill: TAPE }]; let w = 0; for (const q of parts) { ui.font = q.font; w += ui.measureText(q.t).width; }
  const tx = na ? A.x + 120 : lerp(A.x, L.tail.x, 0.62), ty = A.y + 12; ui.globalAlpha = a; roundRect(tx - w / 2 - 11, ty, w + 22, 28, 4); ui.fillStyle = INK; ui.fill(); rich(parts, tx - w / 2, ty + 20, 'left', null); ui.globalAlpha = 1;
}
// ====== 7c. 選ぶ所：帯のすぐ上の左に「測りたい物」「ものさし」の札。押すと一覧（設計図_UI整理 2 章）。「おすすめの比べ」は、選ぶと自動で動く ======
let menu = null, chipsSeen = 0, lastT = null, lastU = null, towerData = null; const cityT = {};
const TOWER_IDS = ['skytree', 'tokyotower', 'tocho', 'kyototower', 'nagoyajo', 'osakajo', 'himejijo', 'matsumotojo'];
const TOWER_U = {};
let CASTLE_U = null;   // ものさしの LOD2 建物（名古屋城・大阪城・姫路城・松本城・京都タワー・東京都庁・東京タワー・スカイツリー）
function ensureTowerUnits(d) {
  if (!d) return;
  towerData = d;
  for (const id of TOWER_IDS) {
    if (TOWER_U[id] || !d[id]) continue;
    const c = d[id];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.tower), 3)); g.computeVertexNormals();
    const xs = c.ring.map((q) => q[0]), zs = c.ring.map((q) => q[1]), A = ringArea(c.ring);
    TOWER_U[id] = { key: 'twU:' + id, towerU: true, name: c.name, label: c.name, ctr: '個', tag: c.name, d: Math.max(...xs) - Math.min(...xs), w: Math.max(...zs) - Math.min(...zs), hh: c.h, h: c.h, hSrc: c.name + 'も PLATEAU の LOD2 の形', area: A, vol: A * c.h, fl: 1, ring: null, fp: c.ring, geo: g };   // fp＝足元の外形（敷く時に、つぶした形の代わりに使う）
  }
  CASTLE_U = TOWER_U.nagoyajo ?? null;
}
getTowers().then(ensureTowerUnits).catch(() => {});
const perimOf = (r) => r.reduce((a, q, i) => a + Math.hypot(r[(i + 1) % r.length][0] - q[0], r[(i + 1) % r.length][1] - q[1]), 0);
const qtyOf = (o) => (top === 'tsumu' ? o.h.toFixed(1) + ' m' : top === 'menseki' ? fmt(o.area) + ' m²' : top === 'furu' ? (o.vol >= 1e5 ? (o.vol / 1e4).toFixed(1) + ' 万 m³' : fmt(o.vol) + ' m³') : top === 'oku' ? fmt(o.area) + ' m²' : o.ring ? '1 周 ' + fmt(perimOf(o.ring)) + ' m' : '');
const PRESETS = [
  { t: '文京区役所の体積は、私立東洋高等学校 何個分？（板にして積む）', tab: 'furu', T: 'b:文京区役所', U: 'b:私立東洋高等学校' },
  { t: '東京ドームの体積は、見本の家 何個分？', tab: 'furu', T: 'dome', U: 'sample' },
  { t: '東京ドームの面積は、見本の家 何個分？', tab: 'menseki', T: 'dome', U: 'sample' },
  { t: '文京区の面積は、東京ドーム 何個分？', tab: 'menseki', T: 'ward', U: 'dome' },
  { t: '東京ドームの高さは、松本城 何個分？', tab: 'tsumu', T: 'dome', U: 'tw:matsumotojo' },
  { t: '東京スカイツリーの高さは、東京ドーム 何個分？', tab: 'tsumu', T: 'tw:skytree', U: 'dome' },
  { t: '東京スカイツリーの高さは、名古屋城 何個分？', tab: 'tsumu', T: 'tw:skytree', U: 'tw:nagoyajo' },
  { t: '東京スカイツリーの高さは、姫路城 何個分？', tab: 'tsumu', T: 'tw:skytree', U: 'tw:himejijo' },
  { t: '東京都庁の高さは、大阪城 何個分？', tab: 'tsumu', T: 'tw:tocho', U: 'tw:osakajo' },
  { t: '東京タワーの高さは、京都タワー 何個分？', tab: 'tsumu', T: 'tw:tokyotower', U: 'tw:kyototower' },
  { t: '文京区役所の体積は、見本の家 何個分？', tab: 'furu', T: 'b:文京区役所', U: 'sample' },
  { t: '駅に東京ドームを置くと、建物は何棟入る？', tab: 'oku', T: 'dome', U: 'sample' },
];
const busy = () => (atDome() ? fs === 'ret' : os !== 'rest');
function chipsOn() {   // 東京ドームの前では、いつも出す（動いている途中でも替えられる。替えると、はじめの場面からやり直す）。街では止まっている間だけ
  if (shotMode || !chipsSeen || busy()) return false;
  if (top === 'furu') return true; if (top === 'tsumu') return !!tm; if (top === 'menseki') return !!ms;
  if (top === 'oku') return !counting && !pickView(); /* 地図で選ぶだけの間は出さない（やめるで戻る） */ return !!nz && nz.st !== 'wrap' && !(nz.st === 'draw' && nz.pts.length > 0);
}
const CHIP_H = 38;
function drawChips(by, halo) {
  if (!chipsOn()) { L.chipsR = 0; return; } if (L.nar) return drawChipsNar(); const age = clock - chipsSeen, y = by - CHIP_H - 12 + (1 - outBack(clamp(age / 0.3, 0, 1))) * 22; let x = 14; ui.globalAlpha = clamp(age / 0.2, 0, 1);
  const cut = (s) => (s.length > 10 ? s.slice(0, 9) + '…' : s);
  const chip = (id, cap, text) => { ui.font = jp(15, 900); const w = Math.max(112, ui.measureText(text).width + 46); if (cap) rich([{ t: cap, font: jp(11.5, 700), fill: SUB }], x + 2, y - 5, 'left', halo, 0.5);
    roundRect(x, y, w, CHIP_H, 7); ui.fillStyle = menu?.kind === id || hov(x, y, w, CHIP_H) ? HOVER : WHITE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke();
    ui.font = jp(15, 900); ui.textAlign = 'left'; ui.textBaseline = 'middle'; ui.fillStyle = INK; ui.fillText(text, x + 13, y + CHIP_H / 2 + 1); const ay = y + CHIP_H / 2 - 3; ui.beginPath(); ui.moveTo(x + w - 25, ay); ui.lineTo(x + w - 13, ay); ui.lineTo(x + w - 19, ay + 7); ui.closePath(); ui.fill();
    hits.push({ id: 'chip', x, y, w, h: CHIP_H, data: id }); L['chip' + id] = { x, y, w }; x += w + 10; };
  // 街（置く・なぞる）ではものさしが決まっているので、押せない札として同じ場所に残す（札の並びをタブで変えない）
  const fixed = (cap, text) => { ui.font = jp(15, 900); const w = Math.max(112, ui.measureText(text).width + 30); rich([{ t: cap, font: jp(11.5, 700), fill: SUB }], x + 2, y - 5, 'left', halo, 0.5);
    roundRect(x, y, w, CHIP_H, 7); ui.fillStyle = 'rgba(251,248,241,0.82)'; ui.fill(); ui.lineWidth = 1.5; ui.setLineDash([4, 4]); ui.strokeStyle = SUB; ui.stroke(); ui.setLineDash([]);
    ui.font = jp(15, 700); ui.textAlign = 'left'; ui.textBaseline = 'middle'; ui.fillStyle = SUB; ui.fillText(text, x + 13, y + CHIP_H / 2 + 1); x += w + 10; };
  chip('T', '測りたい物', cut(tShort()));
  if (atDome()) chip('U', 'ものさし', cut(uName())); else fixed('ものさし', top === 'nazoru' ? 'いつもの道' : '街の建物');
  x += 8; chip('P', '', 'おすすめの比べ');
  L.chipsR = x; ui.globalAlpha = 1;
}
// 狭い画面の札：帯の 1 段目に、幅いっぱいに並べる。呼び名（測りたい物・ものさし）は札の中の上に小さく
function drawChipsNar() {
  const age = clock - chipsSeen, h = 40, y = L.yC, gap = 8, room = W - 28 - gap * 2; ui.globalAlpha = clamp(age / 0.2, 0, 1);
  const its = [{ id: 'T', cap: '測りたい物', text: tShort() }, atDome() ? { id: 'U', cap: 'ものさし', text: uName() } : { cap: 'ものさし', text: top === 'nazoru' ? 'いつもの道' : '街の建物', fixed: true }, { id: 'P', cap: '', text: 'おすすめ' }];
  let ws = [];
  for (let n = 12; n >= 4; n--) { ui.font = jp(14, 900); ws = its.map((it) => { it.s = it.text.length > n ? it.text.slice(0, n - 1) + '…' : it.text; return ui.measureText(it.s).width + (it.fixed ? 22 : 38); }); if (ws.reduce((a, b) => a + b, 0) <= room) break; }   // はみ出す時は、名前を短くする
  const extra = room - ws.reduce((a, b) => a + b, 0); if (extra > 0) { ws[0] += extra / 2; ws[1] += extra / 2; }   // 余りは測りたい物・ものさしへ（押しやすく）
  let x = 14;
  its.forEach((it, k) => { const w = ws[k]; roundRect(x, y, w, h, 7);
    if (it.fixed) { ui.fillStyle = 'rgba(251,248,241,0.82)'; ui.fill(); ui.lineWidth = 1.5; ui.setLineDash([4, 4]); ui.strokeStyle = SUB; ui.stroke(); ui.setLineDash([]); }
    else { ui.fillStyle = menu?.kind === it.id ? HOVER : WHITE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke(); }
    ui.textAlign = 'left'; ui.textBaseline = 'middle';
    if (it.cap) { ui.font = jp(9.5, 700); ui.fillStyle = SUB; ui.fillText(it.cap, x + 10, y + 11); }
    ui.font = jp(14, it.fixed ? 700 : 900); ui.fillStyle = it.fixed ? SUB : INK; ui.fillText(it.s, x + 10, it.cap ? y + 27 : y + h / 2 + 1);
    if (!it.fixed) { const ay = y + h / 2 - 3; ui.fillStyle = INK; ui.beginPath(); ui.moveTo(x + w - 23, ay); ui.lineTo(x + w - 11, ay); ui.lineTo(x + w - 17, ay + 7); ui.closePath(); ui.fill(); hits.push({ id: 'chip', x, y, w, h, data: it.id }); L['chip' + it.id] = { x, y, w }; }
    x += w + gap; });
  L.chipsR = 0; ui.globalAlpha = 1;
}
// 狭い画面のタブ：帯のいちばん下の段に、幅いっぱいで等分（指で押しやすい高さ 42）
function drawTabsNar() {
  if (shotMode) return; const gap = 5, sep = 8, n = TABS.length, w = (W - 28 - gap * (n - 1) - sep) / n, h = 42, y = L.yT; let x = 14;
  for (const [id, label, qn] of TABS) { if (id === 'nazoru') x += sep; const on = (pickView() ? pickRole.from : top) === id;   // 地図で選ぶだけの間は、来たタブのまま
    roundRect(x, y, w, h, 6); ui.fillStyle = on ? INK : WHITE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke(); ui.textAlign = 'center'; ui.textBaseline = 'middle';
    ui.font = jp(9.5, 700); ui.fillStyle = on ? '#CFCBC0' : SUB; ui.fillText(qn, x + w / 2, y + 11.5); ui.font = jp(14); ui.fillStyle = on ? '#FFFFFF' : INK; ui.fillText(label, x + w / 2, y + 28, w - 6);
    hits.push({ id: 'tab_' + id, x, y, w, h }); x += w + gap; }
}
// 結果のあとのボタン（置くへ／もう 1 回）。x1＝右の端。狭い画面は字を短く・少し小さく
function againButtons(againId, up, x1, oku = true) {
  if (TG.ward) oku = false;   // 区まるごとは、駅に置けない
  const nar = L.nar, px = nar ? 15 : 16, h = nar ? 44 : 48, lab = nar ? '駅に置く' : tShort() + 'を駅に置く'; ui.font = jp(px);
  const w2 = ui.measureText('もう 1 回').width + (nar ? 32 : 40), w1 = oku ? ui.measureText(lab).width + (nar ? 36 : 48) : 0; let bx0 = x1 - w2 - (oku ? w1 + 10 : 0);
  const y = (bx0 < (L.chipsR ?? 0) + 12 ? L.by - CHIP_H - 12 - 24 - h : L.by - 14 - h) + up;   // 左下の札と重なる幅の時は、札の上の段へ
  if (oku) bx0 += button('toOku', lab, bx0, y, h, true, null, px, nar ? 18 : 24) + 10; button(againId, 'もう 1 回', bx0, y, h, false, null, px, nar ? 16 : 20);
}
function menuRows() {
  const rows = [], k = menu.kind;
  if (k === 'T') {   // いちばん上は「地図で選ぶ」（選ぶのは地図から。下は、すぐ戻せる物と LOD2 建物）
    rows.push({ t: '地図で選ぶ（建物を押す）', id: 'mPick', data: 'T', main: true });
    if (!TG.dome || unit !== SAMPLE) rows.push({ t: 'はじめに戻す（東京ドーム × 見本の家）', id: 'mReset' });
    rows.push({ t: '東京ドーム', s: qtyOf(DOME_T), id: 'mT', data: DOME_T, cur: TG.dome });
    if (towerData) for (const id of TOWER_IDS) if (towerData[id]) { const tw = towerTarget(id, towerData[id]); rows.push({ t: tw.name, s: qtyOf(tw), id: 'mTower', data: id, cur: TG.key === 'tw:' + id }); }
    if (top === 'menseki') rows.push({ t: '文京区（区まるごと）', s: '11.3 km²', id: 'mWard', cur: !!TG.ward });   // 区は、面積で比べる時だけ
    if (lastT && !lastT.dome) rows.push({ t: lastT.name, s: qtyOf(lastT), id: 'mT', data: lastT, cur: TG.key === lastT.key });
  } else if (k === 'U') {
    rows.push({ t: '地図で選ぶ（建物を押す）', id: 'mPick', data: 'U', main: true });
    rows.push({ t: '見本の家（架空）', s: qtyOf(SAMPLE), id: 'mU', data: SAMPLE, cur: unit === SAMPLE });
    if (top === 'tsumu' || top === 'menseki') rows.push({ t: '東京ドーム', s: qtyOf(DOME_U), id: 'mU', data: DOME_U, cur: unit === DOME_U });   // ものさしの東京ドームは、高さと面積で
    if (atDome()) for (const id of TOWER_IDS) if (id !== 'skytree' && TOWER_U[id]) rows.push({ t: TOWER_U[id].name, s: qtyOf(TOWER_U[id]), id: 'mU', data: TOWER_U[id], cur: unit === TOWER_U[id] });
    if (lastU) rows.push({ t: lastU.label ?? lastU.name, s: qtyOf(lastU), id: 'mU', data: lastU, cur: unit.key === lastU.key });
  } else if (k === 'P') PRESETS.forEach((c, i) => rows.push({ t: c.t, id: 'mPreset', data: i }));
  return rows;
}
function drawMenu(by) {
  if (!menu) return; ui.lineJoin = 'round';
  if (menu.kind === 'I') {   // 数え方と出典（帯の長い 1 行を、ここにまとめた）
    const lines = L.nar ? (L.credit ?? '').split(' ／ ').flatMap((t) => wrapText(t, jp(12, 700), W - 56)) : (L.credit ?? '').split(' ／ '); ui.font = jp(12, 700); let w = 260; for (const t of lines) w = Math.max(w, ui.measureText(t).width + 28); w = Math.min(w, W - 28); const h = lines.length * 22 + 16, y0 = by - 10 - h;
    roundRect(14, y0, w, h, 6); ui.fillStyle = '#FFFFFF'; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke(); ui.textAlign = 'left'; ui.textBaseline = 'middle'; ui.fillStyle = INK; lines.forEach((t, i) => ui.fillText(t, 28, y0 + 19 + i * 22, w - 28)); return; }
  const rows = menuRows(), a = L['chip' + menu.kind] ?? { x: 14, y: by - CHIP_H - 12, w: 150 }, rh = Math.min(31, Math.max(22, Math.floor((a.y - 34) / Math.max(1, rows.length)))), fsM = rh < 27 ? 12 : 13; let w = Math.max(a.w, 200);
  for (const r of rows) { ui.font = jp(fsM, 900); w = Math.max(w, ui.measureText(r.t).width + (r.s ? 148 : 44)); } if (L.nar) w = Math.min(w, W - 16);
  const x = clamp(a.x, 8, W - w - 8), y0 = Math.max(8, a.y - 16 - rows.length * rh);
  roundRect(x, y0, w, rows.length * rh, 6); ui.fillStyle = '#FFFFFF'; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke();
  rows.forEach((r, i) => { const yy = y0 + i * rh; if (r.main) { roundRect(x + 3, yy + 2, w - 6, rh - 4, 4); ui.fillStyle = hov(x, yy, w, rh) ? '#3A3D42' : INK; ui.fill(); } else if (hov(x, yy, w, rh)) { roundRect(x + 3, yy + 2, w - 6, rh - 4, 4); ui.fillStyle = HOVER; ui.fill(); }
    if (r.cur) { ui.beginPath(); ui.arc(x + 13, yy + rh / 2, 3.5, 0, 7); ui.fillStyle = INK; ui.fill(); }
    ui.textAlign = 'left'; ui.textBaseline = 'middle'; ui.font = jp(fsM, r.cur || r.main ? 900 : 700); ui.fillStyle = r.main ? '#FFFFFF' : INK; if (L.nar) ui.fillText(r.t, x + 24, yy + rh / 2 + 1, w - (r.s ? 114 : 34)); else ui.fillText(r.t, x + 24, yy + rh / 2 + 1);
    if (r.s) { ui.textAlign = 'right'; ui.font = num(fsM, 600); ui.fillStyle = SUB; ui.fillText(r.s, x + w - 12, yy + rh / 2 + 1); }
    hits.push({ id: r.id, x, y: yy, w, h: rh, data: r.data, menu: true }); });
}
// 一覧から選んだ時：今のタブの待機画面で止める（置くは、今ある場所に置き直して数え直す）
function restartScene() { if (atTown()) { pos.y = 0; pos.tilt = 0; solidK = 0; land(true); } else sceneHome(WAIT); }
// 見せ場が動いている間（結果まで飛ばせる間）
function showRunning() {
  if (top === 'furu') return fs === 'show' && ts() > 0.9 && ts() < (ov ? ov.T.slam : pile.T.slam) - 0.3;   // 決まりの直前からは出さない（大きな数の横にボタンを残さない）
  if (top === 'tsumu') return tm?.st === 'show' && clock - tm.t0 > 0.6 && clock - tm.t0 < tm.T.slam - 0.3;
  if (top === 'menseki') return ms?.st === 'show' && clock - ms.t0 > 0.6 && clock - ms.t0 < ms.T.slam - 0.3;
  if (top === 'oku') return os === 'prep' || os === 'move' || (os === 'rest' && !!counting);
  return false;
}
const showDone = () => (top === 'furu' ? fs !== 'show' : top === 'tsumu' ? tm?.st !== 'show' : top === 'menseki' ? ms?.st !== 'show' : !(os === 'prep' || os === 'move' || (os === 'rest' && !!counting)));
// 結果まで飛ばす：絵は描かずに、時間だけを細かく進める（途中の出来事を全部通るので、終わりの形は普通に見た時と同じ）。音は止める
function skipShow() {
  if (!showRunning()) return; const snd = SND.soundOn; SND.setSound(false);
  for (let g = 0; g < 3000 && !showDone(); g++) { step(1 / 30); updateCamera(); }
  if (atDome()) for (let g = 0; g < 20; g++) { step(1 / 30); updateCamera(); }   // 結果の字とボタンが出そろう所まで
  SND.setSound(snd); lastInput = clock;
}
function applyT(T) { if (busy()) return; if (top === 'nazoru') nzLeave(); if (setTarget(T)) restartScene(); }
function applyU(U) {
  if (busy() || !atDome()) return;
  if (U.only === 'tsumu' && top !== 'tsumu') { mensekiClear(); if (TG.only === 'menseki') setTarget(TG.prev ?? DOME_T); top = 'tsumu'; setUnit(U, 'tsumu'); farVeil = 1; startBlend(0.6); tsumuHome(WAIT); return; }
  if (U === unit) return;
  setUnit(U, top); restartScene();
}
function resetAll() { if (busy()) return; if (top === 'nazoru') nzLeave(); const a = setTarget(DOME_T); if (unit !== SAMPLE) setUnit(SAMPLE, atTown() ? 'furu' : top); else if (!a) return; restartScene(); }
// 地図で選ぶ：札から地図（置くの街）へ行き、建物を押して「測りたい物にする／ものさしにする」。東京ドームの前から来た時は、選んだらその場面の待機画面へ戻る
let pickRole = null;   // { role: 'T'|'U', from: 'furu'|'tsumu'|'menseki'|'nazoru'|null, keepT, keepU, nz }
// 地図で選ぶだけの地図（12-01）：東京ドームの前・なぞるから来た時は、置くに替えない。ドームは置かず・数えず・最高も替えず、タブは来た所のまま。置くから来た時（from＝null）は今までどおり
const pickView = () => top === 'oku' && !!pickRole?.from;
const unplace = () => { setInside([], false); poked = []; setPokes([], 0, 0); counting = null; place = null; };   // 置いたドームの数を片づける
const pickHome = () => { if (Wd !== city) { setWorld(city); farVeil = 1; } pos.x = HOME.x; pos.z = HOME.z; pos.y = 0; pos.tilt = 0; };   // 地図を見ただけ（ドームは置いていない）なので、東京ドームの前へは飛ばずに戻る
function goPick(role) {
  if (busy()) return; const r = { role, from: atDome() || top === 'nazoru' ? top : null, keepT: null, keepU: null, t0: clock };
  pickRole = r; picked = null; notice = null;   // enterOku より先に（ドームを置かずに地図だけ出すのに使う）
  if (atDome()) { if (TG.only) { r.keepT = TG; setTarget(TG.prev ?? DOME_T); } if (unit.only) { r.keepU = unit; setUnit(SAMPLE, 'furu'); } enterOku(true); }   // 選びに行く時は、吊る・運ぶを飛ばしてすぐ地図へ。塔・ものさしの東京ドームは街に置けないので、戻る時に戻す
  else if (top === 'nazoru') { r.nz = nz; nzLeave(); unplace(); }   // なぞるから：置いてあるドームと数は片づけて、地図だけに（戻る時に置き直す）
}
function pickBack(r, u = null) {   // 来た場面へ戻る（u＝新しいものさし）。戻れなければ false
  if (!r?.from) return false; if (r.keepT && r.role !== 'T') setTarget(r.keepT);
  if (r.from === 'nazoru') { land(false, true); if (r.role || !r.nz) enterNazoru(); else { top = 'nazoru'; nz = r.nz; } return true; }   // なぞる：ドームを元の所に置き直して戻る（やめた時は、なぞりかけのまま）
  pickHome(); return enterFuru(u ?? (r.role !== 'U' ? r.keepU : null), WAIT, r.from);
}
// おすすめの比べ：測りたい物・ものさし・タブを替えて待機画面へ（置くはそのまま駅へ）
async function runPreset(i) {   // i＝一覧の番号（確かめ用に、一覧に無い組み合わせ { tab, T, U } も渡せる）
  const c = typeof i === 'object' ? i : PRESETS[i]; if (busy()) return; if (c.T === 'ward') { return void chooseWard(); } if (top === 'nazoru') nzLeave();
  let T = DOME_T;
  if (c.T.startsWith('tw:') || c.U.startsWith('tw:') || c.U === 'castle') { const d = await getTowers().catch(() => null); if (!d || busy()) return; ensureTowerUnits(d); if (c.T.startsWith('tw:')) T = towerTarget(c.T.slice(3), d[c.T.slice(3)]); }
  if (c.T.startsWith('b:')) { if (Wd !== city) { setWorld(city); pos.x = HOME.x; pos.z = HOME.z; pos.y = 0; camT.set(HOME.x, 0, HOME.z); farVeil = 1; lastPlace = null; } const bi = B.findIndex((b) => b.name === c.T.slice(2)); if (bi >= 0) T = (cityT[bi] ??= targetFromBuilding(bi)) ?? DOME_T; }
  let U = c.U === 'dome' ? DOME_U : c.U === 'castle' ? (CASTLE_U ?? SAMPLE) : c.U.startsWith('tw:') ? (TOWER_U[c.U.slice(3)] ?? SAMPLE) : SAMPLE;
  if (c.U.startsWith('b:')) { if (Wd !== city) { setWorld(city); pos.x = HOME.x; pos.z = HOME.z; pos.y = 0; camT.set(HOME.x, 0, HOME.z); farVeil = 1; lastPlace = null; } const bi = B.findIndex((b) => b.name === c.U.slice(2)); if (bi >= 0) U = unitFromBuilding(bi); }
  if (c.tab === 'oku') { if (unit.only) setUnit(SAMPLE, 'furu'); const ch = setTarget(T); if (atDome()) enterOku(!!firstDone); else if (ch) restartScene(); return; }
  if (atTown()) { setTarget(T); enterFuru(U, WAIT, c.tab); return; }
  if (c.tab === 'tsumu') { mensekiClear(); setTarget(T); if (unit !== U) setUnit(U, 'tsumu'); farVeil = 1; startBlend(0.6); tsumuHome(WAIT); }
  else if (c.tab === 'menseki') { tsumuClear(); top = 'menseki'; setTarget(T); if (unit !== U) setUnit(U, 'menseki'); farVeil = 1; startBlend(0.6); mensekiHome(WAIT); }
  else { tsumuClear(); mensekiClear(); top = 'furu'; setTarget(T); if (unit !== U) setUnit(U, 'furu'); else buildHero('furu'); startBlend(0.8); homeIntro(true, WAIT); }
}
// ====== 7d. メジャー君の新しい動き（ACT）：体ごと場面に入る。向きは mejaa4.js の絵（後ろ＝登る、横＝走る、斜め＝運ばれる） ======
function drawMj(MG, fy, p) {
  if (ACT && mjs.view && mjv) { const fly = mjs.view === 'q' && clock - (mjs.rotor ?? -9) < 0.1;
    if (fly && mjs.sling && !pickView()) for (const q of mjs.sling) tapeStroke([{ x: MG.mcx, y: fy - MG.mh * 0.12 }, q], 4.5);   // 測りたい物を吊るテープ（地図移動だけなら出さない）
    mjv.draw(ui, mjs.view, MG.mcx, fy, MG.mh, { facing: mjs.vflip ?? 1, squash: p.squash, walk: mjs.walk, tilt: mjs.vtilt || 0 });
    if (fly) drawRotor(MG, fy); }
  else { mj.draw(ui, MG.mcx, fy, MG.mh, p); drawLensNum(MG, fy); }
}
// 運ぶ時：頭の上でテープを回して飛ぶ（軸・回る残像・羽 2 枚）
function drawRotor(MG, fy) {
  const cx = MG.mcx, cy = fy - MG.mh * 1.08, R = MG.mh * 0.95, th = clock * 31; ui.save(); ui.lineCap = 'round';
  ui.strokeStyle = INK; ui.lineWidth = 3; ui.beginPath(); ui.moveTo(cx, fy - MG.mh * 0.98); ui.lineTo(cx, cy); ui.stroke();
  ui.globalAlpha = 0.26; ui.fillStyle = TAPE; ui.beginPath(); ui.ellipse(cx, cy, R, R * 0.2, 0, 0, 7); ui.fill(); ui.globalAlpha = 1;
  for (const o of [0, Math.PI]) { const x = cx + Math.cos(th + o) * R, y = cy + Math.sin(th + o) * R * 0.2; ui.strokeStyle = INK; ui.lineWidth = 9; ui.beginPath(); ui.moveTo(cx, cy); ui.lineTo(x, y); ui.stroke(); ui.strokeStyle = TAPE; ui.lineWidth = 5.5; ui.beginPath(); ui.moveTo(cx, cy); ui.lineTo(x, y); ui.stroke(); }
  ui.restore();
}
// 読んだ数を、レンズの中に一瞬映す
function mjLens(text, dur = 1.2) { mjs.lens = { text, t0: clock, dur }; }
function drawLensNum(MG, fy) {
  const l = mjs.lens; if (!ACT || !l || clock - l.t0 > l.dur) return;
  const sc = MG.mh / mj.H, lx = MG.mcx + (mj.m.lens.x - mj.foot.x) * sc * mjs.facing, ly = fy + (mj.m.lens.y - mj.foot.y) * sc, r = mj.m.lens.rIn * sc * 0.97, a = Math.min(1, (clock - l.t0) / 0.12, (l.t0 + l.dur - clock) / 0.25);
  ui.save(); ui.globalAlpha = clamp(a, 0, 1); ui.beginPath(); ui.arc(lx, ly, r, 0, 7); ui.fillStyle = 'rgba(22,24,27,0.92)'; ui.fill(); ui.clip();
  let px = r * 1.15; ui.font = num(px); const w = ui.measureText(l.text).width; if (w > r * 1.7) px *= r * 1.7 / w; ui.font = num(px); ui.textAlign = 'center'; ui.textBaseline = 'middle'; ui.fillStyle = TAPE; ui.fillText(l.text, lx, ly + px * 0.06); ui.restore();
}
// 積む：テープの爪を地面に掛けて、測りたい物をてっぺんまで登る（後ろ姿）。着いたら、数える柱へ水平にテープを張り、端数はそのテープで切る
function climbStep(t, T, A, E, ev) {
  const last = tm.total > 1 ? tm.items[tm.total - 1].land : 0.9, Ts = last + 0.15, yc = DH * ease(clamp((t - 0.7) / Math.max(0.5, last - 0.7), 0, 1)); tm.yc = yc; tm.Ts = Ts;
  // 足元＝カメラから見て手前の縁。壁を登り、東京ドームは屋根の上をてっぺんへ寄っていく
  const dxc = camera.position.x - HOME.x, dzc = camera.position.z - HOME.z, dl = Math.hypot(dxc, dzc) || 1, ux = dxc / dl, uz = dzc / dl, so = sOf(ux, uz), rb = TG.tower3d ? 6 : (so > 0 ? Math.min(1 / so, RMAX) : RM) * 0.98;
  const base = { x: HOME.x + ux * rb, z: HOME.z + uz * rb }, sIn = TG.dome && yc > WALLH ? (yc - WALLH) / (DH - WALLH) : 0; tm.base = base;
  if (!mjs.out || mjs.sp) { mjs.sp = null; mjs.outH = null; mjGo({ x: base.x, y: 0, z: base.z }, -1); mjs.noStub = true; }
  mjs.wFrom = null; mjs.wTo = { x: lerp(base.x, HOME.x, sIn), y: yc, z: lerp(base.z, HOME.z, sIn) };
  const climbing = t > 0.7 && t < Ts && mjs.outK >= 1; mjs.view = climbing ? 'back' : null; mjs.walk = climbing ? clock * 15 : null; mjs.vflip = 1;
  if (t < Ts) { if (yc > 1 && mjs.outK > 0.8) { const b = S3(base.x, 0, base.z); Object.assign(tape, { on: true, ex: b.x, ey: b.y }); } }
  else { const tk = easeOut(clamp((t - Ts) / 0.3, 0, 1)), sw = T.cut != null && t >= T.cut ? Math.exp(-(t - T.cut) * 9) * 70 : 0; Object.assign(tape, { on: true, ex: lerp(L.tail.x, E.x - 56 - sw, tk), ey: lerp(L.tail.y, A.y, tk) }); }
  ev(Ts, () => { mjDo('shoot', { from: 0.42, dur: 0.5 }); SND.zip(0.18); SND.latch(); kick = 0.6; }); ev(T.cut, () => mjDo('shoot', { from: 0.42, dur: 0.4 }));
}
// 降らせる：積もっていく山のてっぺんに乗って上がる → 最後の 1 軒に跳び乗って踏む → 弾かれて横へ下り、テープで切る
let rideK = null, rideY = 0;
function rideStep(t, T, n, ev) {
  const t0 = Math.max(T.first, T.lidOut - 0.2); if (t < t0) { rideK = null; return; }
  if (t >= (T.noFrac && !pile.push ? T.slam - 0.3 : T.slam + 0.25)) { if (rideK) { mjHome(); rideK = null; } return; }   // 止めずに降る時は、最後の 1 軒が着いたら角へ跳び下りる（着地に合わせて大きな数）   // 帯へ戻す。ここより後は二度と山へ出さない（前は戻した次のコマでまた山へ呼んでいて、結果の間ずっと山の上に残っていた）
  const fp = pile.fracPos, hh = unit.hh, layer = n > 0 ? pile.cells[n - 1].L + 1 : 0; _v.setFromMatrixColumn(camera.matrixWorld, 0); const off = Math.max(unit.d, unit.w) * 1.05 + 2; let g;
  const side = { x: fp.x + _v.x * off, y: fp.y, z: fp.z + _v.z * off };
  const Pp = pile.push;
  if (Pp) { const hx = pile.xyz[Pp.i * 3], hz = pile.xyz[Pp.i * 3 + 2], sd = { x: hx + _v.x * off, y: pile.xyz[Pp.i * 3 + 1] + hh, z: hz + _v.z * off };   // 横で待つ所：となりの家の上
    if (t < Pp.tL - 0.45) g = { x: HOME.x, y: 0.45 + layer * hh, z: HOME.z, k: 'pile' }; else if (t < Pp.tL + 0.12) g = { ...sd, k: 'wait' }; else if (t < Pp.tP + 0.35) g = { x: hx, y: pushPose(t).top, z: hz, k: 'frac' }; else g = { ...sd, k: 'side' };
    ev(Pp.tL, () => { SND.thump(0.8); kick = Math.max(kick, 0.4); }); ev(Pp.s1, () => { SND.squeeze(); kick = 1; }); ev(Pp.tP, () => { SND.thump(1); kick = 1; }); }
  else if (t < T.fracLand - 0.45) g = { x: HOME.x, y: 0.45 + layer * hh, z: HOME.z, k: 'pile' };
  else if (t < T.sq0 - 0.3) g = { ...side, k: 'wait' };                                          // 最後の 1 軒が降ってくるので、横へよけて待つ
  else if (t < T.sq1 + 0.02) g = { x: fp.x, y: fp.y + hh * fracG.scale.y, z: fp.z, k: 'frac' };   // 高く跳んで乗り、踏みつけて押し込む
  else g = { ...side, k: 'side' };                                                                // 弾かれて、横へ
  if (!mjs.out || rideK !== g.k) { mjGo(g, -1); mjs.noStub = true; mjs.hopH = g.k === 'frac' ? 72 : g.k === 'side' ? 48 : 24; rideK = g.k; rideY = g.y; }
  else if (!mjs.wFrom) { rideY = g.k === 'frac' ? g.y : rideY + (g.y - rideY) * 0.35; mjs.wTo = { x: g.x, y: rideY, z: g.z }; }
  if (rideK === 'frac' && !mjs.wFrom && t >= T.sq0 && t < T.sq1) kick = Math.max(kick, 0.55 + 0.45 * Math.sin((t - T.sq0) * 30));   // 踏む：体が沈んでは戻る
  if (t >= T.cut - 0.14 && t < T.cut + 0.24) {   // テープを刃にして、切り口の高さを横に払う
    const c = S3(fp.x - _v.x * off * 1.3, fp.y + hh * pile.f, fp.z - _v.z * off * 1.3), k = t < T.cut ? easeOut((t - T.cut + 0.14) / 0.14) : 1 - easeOut((t - T.cut - 0.08) / 0.16);
    Object.assign(tape, { on: k > 0.02, ex: lerp(L.tail.x, c.x, k), ey: lerp(L.tail.y, c.y, k) }); }
  ev(T.cut - 0.14, () => mjDo('shoot', { from: 0.42, dur: 0.45 }));
}
// 板にして積む（4c）の動き。t＝見せ場の秒
const slabFront = () => pile.slab.front;
const rimAt = (f, y = pile?.slab?.rimY ?? HLOD) => { const q = ringAt(1, f); return { x: HOME.x + q.x, y, z: HOME.z + q.z }; };
const slabLift = (t) => { const S = pile.slab; return S.lvf(S.nat.reduce((a, N) => a + clamp((t - N.st) / 0.3, 0, 1), 0)); };   // まだ板になっていない箱の足元（できた板の上）
const cutGap = (N) => Math.min(1.2, N.hs * 0.12);
function slabStep(t, T, ev) {
  const S = pile.slab, ts = S.ts, lift = slabLift(t);
  solidK = 1 - ease(clamp((t - T.lidOut + 0.2) / 0.7, 0, 1));   // ふたが取れたら、器は線だけの殻に（中に積んだ板が見えるように）
  hero.visible = t < 0.8;   // 見本の 1 棟の代わりに、待っている列を出す
  const appear = (j) => { const dl = t - S.lineAt(j); if (dl < -FALL) return null; let y = 0, sx = 1, sy = 1; if (dl < 0) { const q = (dl + FALL) / FALL; y = DROP * 0.5 * (1 - q * q); } else if (dl < SETTLE) { const e = Math.exp(-dl * 15) * Math.cos(dl * 34); sy = 1 - 0.18 * e; sx = 1 + 0.08 * e; } return { y, sx, sy }; };
  S.line.forEach((_, j) => ev(S.lineAt(j), () => SND.koto(j, 0.45)));
  S.nat.forEach((N, u) => {
    const ap = appear(u), y0 = S.lv(u), ff = N.fly1 - N.fly0 - N.k * 0.04;
    let bx = N.line.x, bz = N.line.z, by = ap ? ap.y : 0, bry = N.line.ry, bsx = ap ? ap.sx : 1, bsy = ap ? ap.sy : 1;   // 箱の足元：列 → 器の中へ跳ぶ（テープで引かれて）→ できた板の上
    if (t >= N.enter0) { const q = clamp((t - N.enter0) / (N.enter1 - N.enter0), 0, 1), e = ease(q); bx = lerp(N.line.x, N.P.x, e); bz = lerp(N.line.z, N.P.z, e); by = lerp(0, lift, e) + (unit.hh * 0.35 + 12 * SV) * Math.sin(Math.PI * q); bry = lerp(N.line.ry, -TG.ang, e); bsx = bsy = 1;
      if (q >= 1) { by = lift; const d = t - N.enter1; if (d < SETTLE) { const ee = Math.exp(-d * 15) * Math.cos(d * 34); bsy = 1 - 0.2 * ee; bsx = 1 + 0.09 * ee; } } }
    N.sl.forEach((m, s) => {
      if (!ap || t >= N.st + 0.22) { m.visible = false; return; } m.visible = true;
      let x = bx, z = bz, y = by + s * N.hs * bsy, sx = bsx, sy = bsy, ry = bry;
      y += cutGap(N) * N.cuts.filter((c, j) => t >= c && N.k - 1 - j <= s).length;   // 切れた所から上が、少しずつ浮く
      const f0 = N.fly0 + s * 0.05, f1 = f0 + ff;
      if (t >= f0) {   // 切り身が、器の床へばらけて飛ぶ
        const q = clamp((t - f0) / ff, 0, 1), e = ease(q), Q = N.Q[s], arc = Math.max(N.hs * 2.2, 14 * SV) * Math.sin(Math.PI * q);
        x = lerp(bx, Q.x, e); z = lerp(bz, Q.z, e); y = lerp(y, y0, e) + arc; ry = -TG.ang + (1 - e) * (s % 2 ? 1 : -1) * 2.2;
        if (q >= 1) { const d = t - f1; if (d < SETTLE) { const ee = Math.exp(-d * 15) * Math.cos(d * 34); sy = 1 - 0.25 * ee; sx = 1 + 0.1 * ee; } }
      }
      if (t >= N.st - 0.04) { const q = easeOut(clamp((t - N.st + 0.04) / 0.2, 0, 1)); sy = lerp(sy, S.th(u) / N.hs * 0.9, q); sx = lerp(sx, N.grow, q); y = y0; }   // 踏まれて、のびる
      m.position.set(x, y, z); m.rotation.y = ry; m.scale.set(sx, sy, sx);
    });
    const L = S.L[u]; L.visible = t >= N.st;   // その棟の板：踏まれた所から、下から湧くように
    if (L.visible) { const d = t - N.st, q = d / 0.34; L.scale.set(1, Math.max(0.02, q < 1 ? outBack(q, 2.2) : 1 + 0.05 * Math.exp(-(d - 0.34) * 9) * Math.cos(d * 30)), 1); }
    ev(N.enter0, () => { SND.zip(0.3); SND.whoosh(0.4, true); }); ev(N.enter1, () => { SND.thump(0.7); kick = Math.max(kick, 0.4); });
    N.cuts.forEach((c) => ev(c, () => { SND.slice(); kick = Math.max(kick, 0.5); }));
    ev(N.fly0, () => SND.whoosh(0.45, true)); ev(N.st, () => { SND.thump(1); SND.squeeze(); kick = 1; });
  });
  S.rest.forEach((R) => {   // 残り：列から浮いて、空中で板になって、器へ降りる
    const ap = appear(R.j), m = R.m, isF = R.j >= NW, Ls = isF ? S.fr.g : S.L[R.j], yb = isF ? S.fr.yb : S.lv(R.j);
    if (!ap || t >= R.swap) m.visible = false;
    else { m.visible = true; let x = R.line.x, z = R.line.z, y = ap.y, sx = ap.sx, sy = ap.sy, ry = R.line.ry;
      if (t >= R.go) { const q = clamp((t - R.go) / (R.swap - R.go), 0, 1), e = ease(q); x = lerp(R.line.x, HOME.x, e); z = lerp(R.line.z, HOME.z, e); y = S.yHi * easeOut(q); ry = lerp(R.line.ry, -TG.ang, e); sy = lerp(1, S.th(R.j) / unit.hh, e); sx = lerp(1, S.gAll, e); }
      m.position.set(x, y, z); m.rotation.y = ry; m.scale.set(sx, sy, sx); }
    Ls.visible = t >= R.swap;
    if (Ls.visible) { const d = t - R.land; if (d < 0) { const q = clamp((t - R.swap) / (R.land - R.swap), 0, 1); Ls.position.y = yb + (S.yHi - yb) * (1 - q * q); Ls.scale.set(1, 1, 1); } else { Ls.position.y = yb; const e = d < SETTLE ? Math.exp(-d * 15) * Math.cos(d * 34) : 0; Ls.scale.set(1, 1 - 0.3 * e, 1); } }
    ev(R.go, () => SND.whoosh(0.3, true));
  });
  if (S.fr) {   // 端数：縁より上に出た分をテープで切る（切り口は赤）
    const F = S.fr; F.cap.visible = t >= S.cut;
    if (t >= S.cut) { const q = t - S.cut; _v.setFromMatrixColumn(camera.matrixWorld, 0); F.off.position.set(-_v.x * 60 * SR * q, S.offY + 14 * SV * q - 60 * SV * q * q, -_v.z * 60 * SR * q); F.off.rotation.set(q * 1.6, 0, q * 0.9); F.off.visible = q < 2; }
    else { F.off.position.set(0, S.offY, 0); F.off.rotation.set(0, 0, 0); F.off.visible = true; }
    ev(S.fracLand, () => { SND.thump(0.9); kick = 0.6; });
  }
  if (!S.mold && t >= S.look0) S.mold = moldTape(slabFront());   // 型：縁の上に貼るテープ（3D なので、手前の箱に正しく隠れる）
  if (S.mold) { const k = ease(clamp((t - S.mold0) / (S.mold1 - S.mold0), 0, 1)); S.mold.visible = t >= S.mold0 && t < S.nat[0].st + 0.3; S.mold.geometry.setDrawRange(0, 6 * Math.floor(S.mold.userData.n * k)); }
  slabMj(t, T, ev);
}
function moldTape(f0) {   // 外形の縁に沿った帯（f0 から 1 周）
  const n = 240, w = clamp(RM * 0.028, 0.9, 4.5), pos = [], nor = [];
  for (let j = 0; j < n; j++) { const a = ringAt(1, f0 + j / n), b = ringAt(1, f0 + (j + 1) / n), ra = Math.hypot(a.x, a.z) || 1, rb = Math.hypot(b.x, b.z) || 1, ai = [a.x * (1 - w / 2 / ra), a.z * (1 - w / 2 / ra)], ao = [a.x * (1 + w / 2 / ra), a.z * (1 + w / 2 / ra)], bi = [b.x * (1 - w / 2 / rb), b.z * (1 - w / 2 / rb)], bo = [b.x * (1 + w / 2 / rb), b.z * (1 + w / 2 / rb)];
    for (const q of [ai, ao, bo, ai, bo, bi]) { pos.push(q[0], 0, q[1]); nor.push(0, 1, 0); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); idAttr(g, 241 / 255);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: TAPE, side: THREE.DoubleSide })); m.position.set(HOME.x, (pile?.slab?.rimY ?? HLOD) + 0.35, HOME.z); m.userData.n = n; m.visible = false; slabG.add(m); return m;
}
// メジャー君：手前の縁に立ち、列の箱をテープで引き込む → 縁を走って型を取る → 箱に乗って切る → 板の上に跳び乗って踏む → 次の箱を引き込む → 縁へ戻る → 端数を切る
function slabMj(t, T, ev) {
  const S = pile.slab, N0 = S.nat[0]; if (t < N0.enter0 - 0.5) return;
  if (t >= T.slam + 0.25) { if (S.mk) { mjHome(); S.mk = null; } return; }
  const fr = slabFront(), lift = slabLift(t), u = S.nat.findIndex((q) => t < q.end), N = u >= 0 ? S.nat[u] : null; _v.setFromMatrixColumn(camera.matrixWorld, 0);
  let key = 'rim', g = rimAt(fr), view = null, hopH = 34, follow = false;
  if (t >= S.mold0 && t < S.mold1) { const k = ease((t - S.mold0) / (S.mold1 - S.mold0)); key = 'run'; g = rimAt(fr + k); view = 'side'; follow = true;
    const a = S3(g.x, g.y, g.z), b = rimAt(fr + k + 0.01), bs = S3(b.x, b.y, b.z); if (Math.abs(bs.x - a.x) > 0.3) mjs.vflip = bs.x > a.x ? 1 : -1; }
  else if (N && t >= N.hop && t < N.fly0) { key = 'top' + u; g = { x: N.P.x, y: lift + N.k * N.hs + cutGap(N) * N.cuts.filter((c) => t >= c).length, z: N.P.z }; follow = true; hopH = 50; }
  else if (N && t >= N.fly0 && t < N.st - 0.24) { key = 'low' + u; g = { x: N.P.x, y: lift, z: N.P.z }; hopH = 20; }
  else if (N && t >= N.st - 0.24) { key = 'stomp' + u; g = { x: HOME.x, y: S.lv(u + 1), z: HOME.z }; hopH = 90; }
  else if (N && u > 0) { key = 'stomp' + (u - 1); g = { x: HOME.x, y: S.lv(u), z: HOME.z }; }   // 次の箱を引き込む間は、板の上のまま
  if (!mjs.out || S.mk !== key) { mjGo(g, -1); mjs.noStub = true; mjs.hopH = hopH; S.mk = key; } else if (follow && !mjs.wFrom) mjs.wTo = g;
  mjs.view = view; mjs.walk = view ? clock * 22 : null;
  const pullTo = (E, k) => Object.assign(tape, { on: k > 0.02, ex: lerp(L.tail.x, E.x, k), ey: lerp(L.tail.y, E.y, k) });
  for (const M of S.nat) if (t >= M.enter0 - 0.14 && t < M.enter1 + 0.08) { const p = M.sl[M.k - 1].position, E = S3(p.x, p.y + M.hs, p.z); pullTo(E, t < M.enter0 ? easeOut((t - M.enter0 + 0.14) / 0.14) : t > M.enter1 ? 1 - (t - M.enter1) / 0.08 : 1); }   // 列の箱を、テープで引っかけて引き込む
  for (const R of S.rest) if (t >= R.go - 0.1 && t < R.swap) { const p = R.m.position, E = S3(p.x, p.y + unit.hh * R.m.scale.y, p.z); pullTo(E, t < R.go ? easeOut((t - R.go + 0.1) / 0.1) : 1); }   // 残りも、テープで引き上げる
  for (const M of S.nat) M.cuts.forEach((c, j) => { const d = t - c; if (d < -0.08 || d > 0.1) return; const half = Math.max(unit.d, unit.w) * 0.8, h = lift + unit.hh * (M.k - 1 - j) / M.k, E = S3(M.P.x - _v.x * half, h, M.P.z - _v.z * half); pullTo(E, Math.sin(Math.PI * clamp((d + 0.08) / 0.18, 0, 1))); });   // 箱を切る刃
  if (S.cut != null && t >= S.cut - 0.16 && t < S.cut + 0.24) { const p = S.dm ? { x: HOME.x, y: DH + 0.3, z: HOME.z } : rimAt(fr + 0.5, HLOD + 0.3), E = S3(p.x, p.y, p.z); pullTo(E, t < S.cut ? easeOut((t - S.cut + 0.16) / 0.16) : 1 - easeOut((t - S.cut - 0.06) / 0.18)); }   // 端数を切る刃
  ev(S.look0, () => mjSay(LINES.slabMisfit())); ev(S.mold0, () => { mjSay(LINES.slabMold()); SND.zip(0.4); }); ev(S.mold1, () => { SND.latch(); kick = 0.6; });
  ev(N0.hop + 0.1, () => mjSay(LINES.slabCut())); ev(N0.st, () => mjSay(LINES.slabPress())); if (S.rest.length > (S.f ? 1 : 0)) ev(S.rest0, () => mjSay(LINES.slabRest()));
  if (S.cut != null) { ev(S.fracLand + 0.15, () => mjSay(LINES.slabOver(fmt(S.nLine)))); ev(S.cut - 0.16, () => mjDo('shoot', { from: 0.42, dur: 0.45 })); }
}
// 板の見せ場の字と線（型の広さ・合わない所・切った所・1 棟分の板の厚さ・積んだ枚数のテープ）
function edgeShot(y) {   // 外形の縁のうち、画面で手前（下）に見える所
  let best = null; for (let j = 0; j < 96; j++) { const p = rimAt(j / 96, y), s = S3(p.x, p.y, p.z); if (s.x < W * 0.18 || s.x > W * 0.82 || s.y > L.by - 110) continue; if (!best || s.y > best.y) best = s; }
  return best ?? S3(HOME.x, y, HOME.z);
}
function natRect(N, y0, y1) {   // 箱の、画面の上での範囲
  let x0 = 1e9, x1 = -1e9, ya = 1e9, yb = -1e9; const ca = Math.cos(TG.ang), sa = Math.sin(TG.ang);
  for (const y of [y0, y1]) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const lx = a * unit.d / 2, lz = b * unit.w / 2, q = S3(N.P.x + lx * ca - lz * sa, y, N.P.z + lx * sa + lz * ca); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); ya = Math.min(ya, q.y); yb = Math.max(yb, q.y); }
  return { x0, x1, y0: ya, y1: yb };
}
function drawSlabUI(t) {
  const S = pile?.slab; if (!S || !showing() || shotMode) return; const fr = S.front ?? 0, N0 = S.nat[0], lift = slabLift(t);
  if (t >= S.mold1 && t < N0.hop + 0.8) {   // 型の広さ（型はテープの帯。3D で描いている）
    const p = rimAt(fr), s = S3(p.x, p.y, p.z); ui.globalAlpha = clamp(Math.min((t - S.mold1) / 0.2, (N0.hop + 0.8 - t) / 0.3), 0, 1);
    inkTag(s.x, s.y + 16, [{ t: '型　足元 ', font: jp(12, 700), fill: TAPE }, { t: fmt(S.A), font: num(17), fill: TAPE }, { t: ' m²', font: num(12, 600), fill: TAPE }]); ui.globalAlpha = 1;
  }
  if (t >= S.look0 && t < S.mold0 + 0.3) {   // 合わない所：はみ出す（縁より上）・すき間（画面で箱に隠れていない、いちばん広く空いた所）
    ui.globalAlpha = clamp(Math.min((t - S.look0) / 0.2, (S.mold0 + 0.3 - t) / 0.25), 0, 1);
    if (unit.hh > S.top + 0.3) { const s = S3(N0.P.x, S.base + unit.hh, N0.P.z); inkTag(s.x, s.y - 42, [{ t: 'はみ出す', font: jp(13, 700), fill: TAPE }]); }
    if (S.gapS === undefined) { const rs = S.nat.map((N) => natRect(N, S.base, S.base + unit.hh)), mp = rimAt(fr), ms = S3(mp.x, mp.y, mp.z); rs.push({ x0: ms.x - 150, x1: ms.x + 70, y0: ms.y - 150, y1: ms.y + 20 }); let best = null, bd = -1;   // 箱と、メジャー君（と一言）の所は避ける
      for (const q of ringPts(90, 0.85)) { const p = { x: HOME.x + q.x, z: HOME.z + q.z }, sc = S3(p.x, S.base, p.z); if (rs.some((r) => sc.x > r.x0 - 40 && sc.x < r.x1 + 40 && sc.y > r.y0 - 20 && sc.y < r.y1 + 30)) continue;
        const d = Math.min(...S.nat.map((N) => Math.hypot(N.P.x - p.x, N.P.z - p.z))); if (d > bd) { bd = d; best = p; } }
      S.gapS = bd > Math.max(unit.d, unit.w) * 0.8 ? best : null; }
    if (S.gapS) { const s = S3(S.gapS.x, S.base, S.gapS.z); inkTag(s.x, s.y - 14, [{ t: 'すき間', font: jp(13, 700), fill: TAPE }]); }
    ui.globalAlpha = 1;
  }
  for (const N of S.nat) N.cuts.forEach((c, j) => {   // 切った所に、赤い線が一瞬（切れ目に沿って、見えている 2 面に）
    const d = t - c; if (d < 0 || d > 0.35 || t >= N.fly0) return; const up = N.sl[N.k - 1 - j], h = up.position.y - cutGap(N) / 2, ca = Math.cos(TG.ang), sa = Math.sin(TG.ang), pts = [];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const lx = a * unit.d * 0.52, lz = b * unit.w * 0.52; pts.push(S3(N.P.x + lx * ca - lz * sa, h, N.P.z + lx * sa + lz * ca)); }
    pts.sort((p, q) => p.x - q.x); const fr2 = pts[1].y > pts[2].y ? pts[1] : pts[2];
    ui.globalAlpha = 1 - d / 0.35; ui.strokeStyle = RED; ui.lineWidth = 3.5; ui.lineCap = ui.lineJoin = 'round'; ui.beginPath(); ui.moveTo(pts[0].x, pts[0].y); ui.lineTo(fr2.x, fr2.y); ui.lineTo(pts[3].x, pts[3].y); ui.stroke(); ui.globalAlpha = 1;
  });
  if (t >= N0.st + 0.3 && t < N0.end + 0.6) {   // 1 棟分の板の厚さ（板の、手前に見える縁に）
    const s = edgeShot(S.lv(1)); ui.globalAlpha = clamp(Math.min((t - N0.st - 0.3) / 0.2, (N0.end + 0.6 - t) / 0.3), 0, 1);
    inkTag(s.x, Math.min(s.y + 12, L.by - 140), [{ t: '1 ' + unit.ctr + '分 ＝ 厚さ ', font: jp(13, 700), fill: TAPE }, { t: S.ts.toFixed(2), font: num(18), fill: TAPE }, { t: ' m の板', font: jp(13, 700), fill: TAPE }]); ui.globalAlpha = 1;
  }
  if (t >= N0.st + 0.3) {   // 積んだ枚数のテープ：手前の縁の外に立て、板の境目ごとに番号。端数の 1 枚が入ると縁より上まで伸び、切ったら縁の所に赤で数
    const nf = S.nat.filter((N) => t >= N.st).length + S.rest.filter((R) => t >= R.land).length, frOk = S.cut != null && t >= S.cut + 0.1, a = clamp((t - N0.st - 0.3) / 0.3, 0, 1);
    const p0 = rimAt(fr), r = Math.hypot(p0.x - HOME.x, p0.z - HOME.z) || 1, off = clamp(RM * 0.06, 2, 10), ox = (p0.x - HOME.x) / r * off, oz = (p0.z - HOME.z) / r * off;
    const at = (y) => S3(p0.x + ox, y, p0.z + oz), A = at(S.base), Bq = at(frOk ? S.top : Math.max(S.top, S.lvf(nf))), px = Math.abs(at(S.lv(1)).y - A.y), step = px >= 13 ? 1 : px >= 6.5 ? 2 : 5; ui.save(); ui.globalAlpha = a;   // 番号は、画面で重ならない間隔で
    ui.lineCap = 'butt'; ui.strokeStyle = INK; ui.lineWidth = 16; ui.beginPath(); ui.moveTo(A.x, A.y); ui.lineTo(Bq.x, Bq.y); ui.stroke(); ui.strokeStyle = TAPE; ui.lineWidth = 12; ui.stroke();
    ui.font = num(12, 600); ui.textBaseline = 'middle'; const nt = frOk ? NW : nf;
    for (let i = 1; i <= nt; i++) { const q = at(S.lvf(i)); ui.strokeStyle = INK; ui.lineWidth = 1.5; ui.beginPath(); ui.moveTo(q.x - 8, q.y); ui.lineTo(q.x + 3, q.y); ui.stroke(); if (i % step === 0 || i === nt) { ui.textAlign = 'right'; ui.fillStyle = INK; ui.lineWidth = 3; ui.strokeStyle = 'rgba(255,255,255,0.9)'; ui.strokeText(String(i), q.x - 12, q.y); ui.fillText(String(i), q.x - 12, q.y); } }
    if (frOk) { const q = at(S.top); ui.fillStyle = RED; ui.fillRect(q.x - 12, q.y - 1.5, 18, 3); ui.font = num(16); ui.textAlign = 'right'; ui.lineWidth = 3.5; ui.strokeStyle = 'rgba(255,255,255,0.9)'; ui.strokeText(bigNum(), q.x - 14, q.y - 1); ui.fillText(bigNum(), q.x - 14, q.y - 1); }
    ui.restore();
  }
}
// 置く：運ぶ間は、測りたい物のてっぺんに乗って一緒に飛ぶ（斜めの絵。進む向きを向く）。着いたら帯へ跳んで戻る
let carryX = null;
function carryRide() {
  const lift = Math.min(pos.y, TOPH() * 0.35 + 6), g = { x: pos.x, y: pos.y + TOPH() * 0.98 + lift, z: pos.z }, sx = S3(g.x, g.y, g.z).x;
  _v.setFromMatrixColumn(camera.matrixWorld, 0); const rr = RM * 0.82, yr = pos.y + (TG.dome ? WALLH : TOPH());   // 吊る所：手前から見て左右の縁
  mjs.rotor = clock; mjs.sling = !pickView() && lift > 1 && farVeil < 0.5 ? [S3(pos.x - _v.x * rr, yr, pos.z - _v.z * rr), S3(pos.x + _v.x * rr, yr, pos.z + _v.z * rr)].map((q) => ({ x: q.x, y: q.y })) : null;
  if (!mjs.out) { mjGo(g, -1); mjs.noStub = true; carryX = sx; } else if (!mjs.wFrom) mjs.wTo = g;
  const dx = sx - (carryX ?? sx); carryX = sx; mjs.view = 'q'; mjs.walk = null; if (Math.abs(dx) > 0.4) mjs.vflip = dx > 0 ? 1 : -1; mjs.vtilt = lerp(mjs.vtilt || 0, clamp(dx * 0.02, -0.25, 0.25), 0.2);
}
// 置く：数え上げの間、いま黄色くなった建物をテープの先で指す
const pointer = { x: 0, y: 0, t0: -1, bi: -1, next: 0, hit: -9, tx: null, ty: 0 };
function pointStep() {
  if (!ACT || !counting || top !== 'oku') return; if (pointer.t0 !== counting.t0) Object.assign(pointer, { t0: counting.t0, x: L.tail.x, y: L.tail.y, bi: -1, next: 0, tx: null });
  if (clock >= pointer.next) { let bi = -1, bt = -1; for (const i of active) if (tOn[i] <= clock && tOn[i] > bt) { bt = tOn[i]; bi = i; } if (bi >= 0 && bi !== pointer.bi) { pointer.bi = bi; pointer.hit = clock; pointer.next = clock + 0.3; } }   // 全部は指さない。0.3 秒に 1 棟だけ、止まって指す
  if (pointer.bi < 0) return; const i = pointer.bi, q = S3(Wd.bx[i], Wd.bh[i], Wd.bz[i]); pointer.x += (q.x - pointer.x) * 0.45; pointer.y += (q.y - pointer.y) * 0.45; pointer.tx = q.x; pointer.ty = q.y;
  Object.assign(tape, { on: true, ex: pointer.x, ey: pointer.y });
}
function drawPointRing() { if (!ACT || !counting || top !== 'oku' || pointer.tx == null) return; const d = clock - pointer.hit; if (d < 0.08 || d > 0.4) return; const k = (d - 0.08) / 0.32; ui.globalAlpha = 1 - k; ui.lineWidth = 3; ui.strokeStyle = INK; ui.beginPath(); ui.ellipse(pointer.tx, pointer.ty, 8 + 22 * k, (8 + 22 * k) * 0.55, 0, 0, 7); ui.stroke(); ui.globalAlpha = 1; }
// なぞる：打った点へ、テープを引いて走る（横の絵）
function nzRunStep() {
  const r = nz?.run; if (!r || top !== 'nazoru' || !ACT) { if (nz) nz.run = null; if (mjs.view === 'side' && !(nz && nz.st === 'wrap') && !(top === 'menseki' && ms?.runOn)) { mjs.view = null; mjs.walk = null; } return; }
  const k = clamp((clock - r.t0) / r.dur, 0, 1); mjs.wFrom = null; mjs.wTo = { x: lerp(r.a.x, r.b.x, k), y: 0, z: lerp(r.a.z, r.b.z, k) }; mjs.view = 'side'; mjs.walk = clock * 22; mjs.vflip = S3(r.b.x, 0, r.b.z).x >= S3(r.a.x, 0, r.a.z).x ? 1 : -1; nz.runK = k;
  if (k >= 1) { nz.run = null; nz.runK = null; mjs.view = null; mjs.walk = null; mjs.facing = mjs.vflip > 0 ? -1 : 1; kick = 0.6; SND.koto(3, 0.5); }
}
const nzShown = () => (nz.run && nz.runK != null ? nz.len - (1 - nz.runK) * Math.hypot(nz.run.b.x - nz.run.a.x, nz.run.b.z - nz.run.a.z) : nz.len);
// 駅の欄と駅のボタン（置く・なぞる前）。返すのは、使った右の端
function drawStationRow(gx0, by) {
  rich([{ t: '場所', font: jp(12, 700), fill: SUB }], gx0, by + 29, 'left', null); let x = gx0 + 32;
  // 駅の名前を打つ欄（本物の入力欄を上に重ねる。ここの絵は、保存する絵に写すため）
  L.q = { x, y: by + 9, w: L.nar ? clamp(W * 0.4, 130, 200) : clamp(W * 0.14, 130, 200), h: 30 }; roundRect(L.q.x, L.q.y, L.q.w, L.q.h, 6); ui.fillStyle = '#FFFFFF'; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke();
  ui.font = jp(13, 700); ui.textAlign = 'left'; ui.textBaseline = 'middle'; ui.fillStyle = qEl.value ? INK : '#A7A39A'; ui.fillText(qEl.value || '駅・住所・地名（全国）', L.q.x + 9, L.q.y + L.q.h / 2 + 1); x += L.q.w + 10;
  if (os === 'far' || (notice && clock - notice.t0 < (notice.sug ? 16 : 7))) {
    const txt = os === 'far' ? (far.tg.w === city || far.cached ? far.label : far.res && far.res.status !== 'ok' ? '…' : `${far.label}　${(far.loaded / 1e6).toFixed(1)} MB 読んだ`) : notice.text;
    if (os === 'far' && !(far.tg.w === city || far.cached)) { const w = clamp(far.loaded / 50e6, 0.02, 1) * (L.nar ? 70 : 220); ui.fillStyle = TAPE; ui.fillRect(x, by + 12, w, 24); ui.lineWidth = 2; ui.strokeStyle = INK; ui.strokeRect(x, by + 12, w, 24); x += w + 10;
      if (!far.res && far.ac) { ui.font = jp(13, 700); const tw = ui.measureText(txt).width; button('cancelFar', 'やめる', x + tw + 14, by + 10, 28, false, null, 12, 12); } }
    const tw2 = rich([{ t: txt, font: jp(13, 700), fill: INK }], x, by + 29, 'left', null); x += tw2;
    if (os !== 'far' && notice?.sug) { const sg = notice.sug; rich([{ t: '近くなら', font: jp(12, 700), fill: SUB }], x + 14, by + 29, 'left', null); x += 70 + button('sug', sg.name + '駅へ（' + (sg.km >= 10 ? fmt(sg.km) : sg.km.toFixed(1)) + ' km）', x + 70, by + 10, 28, true, sg, 12, 12); }
  } else for (const s of pickView() ? [] : (Wd === city ? stations : [Wd.stations[0], ...stations])) { ui.font = jp(13, 700); const here = Wd !== city && s === Wd.stations[0], w = ui.measureText(s.name).width + 20, on = (here || Wd === city) && (place?.station === s.name || (os === 'move' && move?.to === s)); if (x + w > (L.nar ? W - 14 : L.mx - 210)) break;
    roundRect(x, by + 10, w, 28, 14); ui.fillStyle = on ? INK : hov(x, by + 10, w, 28) ? HOVER : WHITE; ui.fill(); ui.lineWidth = 1.5; ui.strokeStyle = INK; ui.stroke(); ui.textAlign = 'center'; ui.textBaseline = 'middle'; ui.fillStyle = on ? '#FFFFFF' : INK; ui.fillText(s.name, x + w / 2, by + 24.5); hits.push({ id: 'st', x, y: by + 10, w, h: 28, data: here ? Wd.st : s }); x += w + 6; }
  L.candBy = by;   // 候補は、札（測りたい物・ものさし・おすすめの比べ）より上に描くので、最後に drawCands で（12-02。前は札が候補の名前を隠していた）
  return x;
}
function drawCands() {   // 候補（8 件まで。端末の中の一覧だけで探す）
  const by = L.candBy; if (!L.q || by == null) return; const h0 = hits.length;
  if (cands.length) { const rh = 32, cw = L.nar ? Math.min(Math.max(L.q.w, 330), W - L.q.x - 8) : Math.max(L.q.w, 330), y0 = (L.nar ? L.by : by) - 8 - cands.length * rh;   /* 狭い画面：帯の上へ（帯の中だと札に隠れる） */ roundRect(L.q.x, y0, cw, cands.length * rh, 6); ui.fillStyle = '#FFFFFF'; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke();
    cands.forEach((c, k) => { const yy = y0 + k * rh; if (k === 0) { roundRect(L.q.x + 3, yy + 3, cw - 6, rh - 6, 4); ui.fillStyle = 'rgba(241,194,50,0.45)'; ui.fill(); } ui.textAlign = 'left'; ui.textBaseline = 'middle'; ui.font = jp(14, 900); ui.fillStyle = INK; ui.fillText(c[0], L.q.x + 12, yy + rh / 2 + 1); const nw = ui.measureText(c[0]).width; ui.font = jp(10.5, 400); ui.fillStyle = SUB; let ln = c[3]; while (ln.length > 4 && ui.measureText(ln).width > cw - nw - 34) ln = ln.slice(0, -2) + '…'; ui.fillText(ln, L.q.x + 20 + nw, yy + rh / 2 + 1); hits.push({ id: 'cand', x: L.q.x, y: yy, w: cw, h: rh, data: c }); }); }
  hits.unshift(...hits.splice(h0));   // 押した時も、候補を札より先に見る
}
// 1 に満たない時の見出し（4e）：押し込む間は 0 から上がる数、決まりで大きな数、そのあと答えの文。届いた高さに「ここまで」
function drawOverHead(t, hp, haloC) {
  const O = ov, T = O.T, ctr = ' ' + unit.ctr + '分';
  if (t >= T.st0 - 0.1 && t < T.slam) { const px = hp * 2.5 * (1 + 0.16 * countPulse); rich([{ t: (O.r * (O.fk ?? 0)).toFixed(tsDec(O.r)), font: num(px) }, { t: ' ' + unit.ctr, font: jp(px * 0.36), dy: -px * 0.06 }], W / 2, L.headY + hp, 'center', haloC); }
  if (t >= T.slam && t < T.res0 + 0.5) {   // 決まり：ふつうの降らせると同じ、幅いっぱいに 1 回弾んで上へ戻る
    const k = outBack(clamp((t - T.slam) / 0.32, 0, 1), 2.6), out = ease(clamp((t - (T.look0 + 0.5)) / 0.8, 0, 1)), txt = ovTxt();
    ui.font = num(100); const base = ui.measureText(txt + ctr).width + 100 * 0.3, big = (W * (L.portrait ? 0.9 : 0.6)) / base * 100, small = hp * 2.5, px = lerp(big * (0.55 + 0.45 * k), small, out), y = lerp(H * 0.42 + px * 0.3, L.headY + hp, out);
    ui.globalAlpha = 1 - clamp((t - T.res0) / 0.45, 0, 1); rich([{ t: txt, font: num(px) }, ...(ctr ? [{ t: ctr, font: jp(px * 0.5), dy: -px * 0.05 }] : [])], W / 2, y, 'center', haloC, 0.22);
    if (out < 0.05) { const w = base / 100 * px * 0.9; ui.fillStyle = RED; ui.fillRect(W / 2 - w / 2, y + px * 0.14, w * clamp((t - T.slam - 0.1) / 0.25, 0, 1), Math.max(4, px * 0.045)); } ui.globalAlpha = 1;
  }
  if (t >= T.res0 + 0.35) { ui.globalAlpha = clamp((t - T.res0 - 0.35) / 0.5, 0, 1); const [a, b, c] = stillParts(O);
    rich([{ t: tName() + 'の体積は、' + a, font: jp(hp) }, { t: b, font: num(hp * 1.6), fill: RED, dy: 2 }, { t: c, font: jp(hp) }], W / 2, L.headY + 4, 'center', haloC);
    subText('体積 ' + volTxt(DVOL) + ' ÷ ' + volTxt(unit.vol) + ' m³。' + uName() + 'の方が大きいので、' + tShort() + 'を 1 ' + unit.ctr + 'に押し込んだ', L.headY + hp * 1.15, jp(hp * 0.52, 700), SUB, haloC); ui.globalAlpha = 1; }
  if (O.markP) {   // テープの先に「ここまで」。テープを巻き戻した後は、入れ物を横切る赤い線を残す
    const p = O.markP, q = O.markQ, a = clamp((t - T.mark - 0.3) / 0.25, 0, 1), b = clamp((t - T.ui + 0.1) / 0.3, 0, 1); ui.globalAlpha = a; ui.strokeStyle = RED; ui.lineWidth = 3; ui.beginPath(); ui.moveTo(p.x - 18, p.y); ui.lineTo(b > 0 && q ? lerp(p.x + 4, q.x, b) : p.x + 4, b > 0 && q ? lerp(p.y, q.y, b) : p.y); ui.stroke();
    inkTag(Math.max(p.x - 70, 64), p.y - 16, [{ t: 'ここまで ', font: jp(12.5, 700), fill: TAPE }, { t: ovTxt(), font: num(17), fill: TAPE }]); ui.globalAlpha = 1; }
}
function drawUI() {
  ui.setTransform(UPR, 0, 0, UPR, 0, 0); ui.clearRect(0, 0, W, H); hits.length = 0; L.q = null; L.infoB = null; L.candBy = null;
  const t = ts(), T = pile.T, sh = showing(), by = L.by, hp = L.headPx, furu = top === 'furu', domeSt = atDome(), haloC = mapK > 0.5 ? '#FFFFFF' : PAPER;
  // メジャー君の今の姿勢と、テープの出口（テープはこの後で描く。体はその上に描くので、テープは体の奥から出て見える）
  const mjp = mjPose(), MG = mjGeom(), mjFy = MG.fy; { const tl = ACT && mjs.view && mjv ? mjv.tail(mjs.view, MG.mcx, mjFy, MG.mh, { facing: mjs.vflip ?? 1 }) : mj.tail(MG.mcx, mjFy, MG.mh, mjp); L.tail = { x: tl.x, y: tl.y }; L.tailW = tl.w; L.tailR = (mjFy - tl.y) / MG.mh; } L.mxNow = MG.mcx - MG.mw / 2;

  if (!domeSt || mapK > 0.02) {
    ui.globalAlpha = mapK;
    // 駅の印と名前（自前で描く。建物に隠れない）
    for (const s of NOMAP && BARE ? [] : Wd.stations) { const p = S3(s.x, 0.5, s.z); if (p.y > by - 6 || p.y < 90) continue; ui.beginPath(); ui.arc(p.x, p.y, 6.5, 0, 7); ui.fillStyle = '#FFFFFF'; ui.fill(); ui.lineWidth = 3; ui.strokeStyle = INK; ui.stroke(); ui.beginPath(); ui.arc(p.x, p.y, 2.2, 0, 7); ui.fillStyle = INK; ui.fill(); rich([{ t: s.name, font: jp(13, 900) }], p.x, p.y - 12, 'center', '#FFFFFF', 0.42); }
    // 置いた跡：点線の輪と数
    for (const tr of pickView() || nzDrawing() || treeSt() ? [] : traces) {   // なぞっている間も出さない（12-02：いつもの道を測る所に、東京ドームの跡と「0 棟」は要らない）
   // 地図で選ぶだけの間は出さない
      if (os === 'rest' && place && Math.hypot(tr.x - pos.x, tr.z - pos.z) < 30) continue;   // 今ドームが置いてある所の跡は出さない（数が重なる）
      ringPath(tr.x, tr.z); ui.setLineDash([7, 6]); ui.lineWidth = 2.2; ui.strokeStyle = INK; ui.stroke(); ui.setLineDash([]);
      const p = S3(tr.x, 0.6, tr.z);
      if (tr.n != null) rich([{ t: fmt(tr.n), font: num(22) }, { t: ' 棟', font: jp(11, 700) }], p.x, p.y + 8, 'center', '#FFFFFF', 0.34); else rich([{ t: tr.label, font: jp(12, 700) }], p.x, p.y + 4, 'center', '#FFFFFF', 0.4);
    }
    ui.globalAlpha = 1;
  }
  // 降る：見本（選んだ建物）の札
  if (!BARE && domeSt && (top === 'tsumu' || !sh || t < 1.2) && fs !== 'ret') {
    const tsu = top === 'tsumu', men = top === 'menseki', a = men ? (ms ? (ms.st === 'home' ? clamp((clock - ms.t0) / 0.4, 0, 1) : 1 - clamp((clock - ms.t0 - 0.2) / 0.3, 0, 1)) : 0) : tsu ? (tm ? (tm.st === 'home' ? clamp((clock - tm.t0) / 0.4, 0, 1) : 1 - clamp((clock - tm.t0 - tm.T.first + 0.5) / 0.3, 0, 1)) : 0) : sh ? 1 - clamp(t / 0.8, 0, 1) : clamp((clock - intro.t0 - (intro.first ? 1.2 : 0.2)) / 0.5, 0, 1);
    if (a > 0.01) {
      ui.font = jp(12, 700); const p = S3(housePos.x, housePos.y + (tsu ? unit.h : unit.hh), housePos.z), two = measured || tsu, bw = Math.max(two ? (men || tsu ? 100 : 136) : 82, ui.measureText(unit.tag).width + 20), bh2 = two ? 44 : 24, bx0 = tsu ? p.x - 14 - bw : p.x + 14, by0 = Math.max(p.y - 34 - bh2, L.headY + hp * 1.6);   // 背の高い物でも、名札を見出しに重ねない
      ui.globalAlpha = a; ui.strokeStyle = INK; ui.lineWidth = 1.5; ui.beginPath(); ui.moveTo(p.x, p.y - 2); ui.lineTo(tsu ? bx0 + bw - 10 : bx0 + 10, by0 + bh2); ui.stroke();
      roundRect(bx0, by0, bw, bh2, 3); ui.fillStyle = WHITE; ui.fill(); ui.stroke();
      rich([{ t: unit.tag, font: jp(12, 700) }], bx0 + bw / 2, by0 + 16, 'center', null);
      if (two) rich(men ? [{ t: '足元 ', font: jp(12, 700) }, { t: fmt(unit.area), font: num(17) }, { t: ' m²', font: num(13, 600) }] : tsu ? [{ t: '高さ ', font: jp(12, 700) }, { t: unit.h.toFixed(1), font: num(17) }, { t: ' m', font: num(13, 600) }] : [{ t: '体積 ', font: jp(12, 700) }, { t: volTxt(unit.vol), font: num(17) }, { t: ' m³', font: num(13, 600) }], bx0 + bw / 2, by0 + 36, 'center', null);   // 12-05：比べる量で（前は、どのタブでも高さ）
      ui.globalAlpha = 1;
    }
  }
  // 降る：最初と最後の 5 つは、着いた所に輪
  if (sh && t < T.slam && pile.n) { const n = pile.n, list = n > 12 ? (pile.push ? [0, 1, 2, 3, 4, n - 1] : [0, 1, 2, 3, 4, n - 5, n - 4, n - 3, n - 2, n - 1]) : [...Array(n).keys()];
    for (const i of list) { const dt = t - pile.land[i]; if (dt < 0 || dt > 0.5) continue; const p = S3(pile.xyz[i * 3], pile.xyz[i * 3 + 1] + unit.hh, pile.xyz[i * 3 + 2]), k = easeOut(dt / 0.5); ui.globalAlpha = 1 - k; ui.lineWidth = 3; ui.strokeStyle = INK; ui.beginPath(); ui.ellipse(p.x, p.y, 10 + 34 * k, (10 + 34 * k) * 0.55, 0, 0, 7); ui.stroke(); ui.globalAlpha = 1; } }
  // 置く：幅の札（テープはメジャー君の体から出ている。下の「テープ」で描く）
  if (wm && clock - wm.t0 > 0.85 && clock - wm.t0 < 3.9) {
    const a = S3(wm.a.x, 0.6, wm.a.z), b = S3(wm.b.x, 0.6, wm.b.z), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 + 14, lw = 92, al = Math.min(1, (clock - wm.t0 - 0.85) / 0.15, (wm.t0 + 3.9 - clock) / 0.25);
    ui.globalAlpha = clamp(al, 0, 1); roundRect(mx - lw / 2, my, lw, 28, 4); ui.fillStyle = INK; ui.fill(); rich([{ t: '幅 ', font: jp(13, 700), fill: TAPE }, { t: fmt(WIDTH), font: num(19), fill: TAPE }, { t: ' m', font: num(13, 600), fill: TAPE }], mx, my + 20, 'center', null); ui.globalAlpha = 1;
  }
  // テープ（引いている・飛んでいる・吊っている）
  if (tape.on) drawTape(tape.ex, tape.ey, tape.world);
  drawPointRing();
  if (furu && sh) drawSlabUI(t);
  if (tape.on && tape.label) {   // 引いている間の読み：メートルだけ
    const parts = [{ t: tape.label, font: num(22), fill: TAPE }, { t: ' m', font: num(15, 600), fill: TAPE }]; let w = 0; for (const p of parts) { ui.font = p.font; w += ui.measureText(p.t).width; }
    const bx0 = clamp(tape.ex - w / 2 - 12, 6, W - w - 30), by0 = clamp(tape.ey - 66, 8, H - 60); roundRect(bx0, by0, w + 24, 36, 5); ui.fillStyle = INK; ui.fill(); rich(parts, bx0 + 12, by0 + 26, 'left', null);
  }
  if (top === 'oku' && os === 'rest' && !picked && !sk && !pickRole && atParcel() && TG.dome && place?.done != null && !counting && !shotMode) drawParcelCard(by);   // 敷地の札（4e）
  // 置く：タップした建物と「この建物を降らせる」
  if (top === 'oku' && picked && os === 'rest' && (!shotMode || FILM)) {   // 撮影（FILM）では、札の名前と寸法だけ出す   // 押した建物の札：呼び方・高さと足元・できる事 3 つ（設計図 5.3）
    const i = picked.i, u = picked.u ??= unitFromBuilding(i), p = S3(Wd.bx[i], Wd.bh[i] + 0.3, Wd.bz[i]), age = clock - picked.t0, k = outBack(clamp(age / 0.22, 0, 1)), title = u.label ?? u.name;
    ui.font = jp(14, 900); const isT = TG.key === tKey(i), pr = pickRole?.role, cw = Math.min(Math.max(306, ui.measureText(title).width + 28), L.nar ? W - 16 : 1e9), ch = FILM ? 62 : pr ? 108 : isT ? 100 : 136, cx = clamp(p.x - cw / 2, 8, W - cw - 8), cy = clamp(p.y - 20 - ch, L.nar ? L.headY + L.headPx * 3 : 74, by - ch - (chipsOn() && !L.nar ? 80 : 10));
    ui.save(); ui.translate(p.x, p.y); ui.scale(k, k); ui.translate(-p.x, -p.y);
    ui.strokeStyle = INK; ui.lineWidth = 1.5; ui.beginPath(); ui.moveTo(p.x, p.y - 2); ui.lineTo(clamp(p.x, cx + 14, cx + cw - 14), cy + ch); ui.stroke();
    roundRect(cx, cy, cw, ch, 4); ui.fillStyle = WHITE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke();
    rich([{ t: title, font: jp(14, 900) }], cx + 14, cy + 25, 'left', null);
    rich([{ t: '高さ ', font: jp(11.5, 700), fill: SUB }, { t: u.h.toFixed(1), font: num(17) }, { t: ' m', font: num(12, 600) }, { t: '　足元 ', font: jp(11.5, 700), fill: SUB }, { t: fmt(u.area), font: num(17) }, { t: ' m²', font: num(12, 600) }], cx + 14, cy + 49, 'left', null);
    ui.restore();
    if (age > 0.2 && pr && !FILM) { const yb = cy + 62;   // 地図で選んでいる時は、ボタン 1 つだけ（何をするかは来た札で決まっている）
      if (pr === 'T' && isT) rich([{ t: '今の測りたい物です', font: jp(12.5, 700), fill: SUB }], cx + 14, yb + 22, 'left', null);
      else button(pr === 'T' ? 'target' : 'pickU', pr === 'T' ? 'これを測りたい物にする' : 'これをものさしにする', cx + 12, yb, 34, true, i, 14, 16); }
    else if (age > 0.2 && !FILM) { const yb = cy + 60; let bx0 = cx + 14 + rich([{ t: 'これをものさしに', font: jp(11.5, 700), fill: SUB }], cx + 14, yb + 20, 'left', null) + 10; bx0 += button('rain', '降らせる', bx0, yb, 30, false, i, 12.5, 11) + 6; bx0 += button('shiku', '敷く', bx0, yb, 30, false, i, 12.5, 11) + 6; button('stack', '積む', bx0, yb, 30, false, i, 12.5, 11); if (!isT) button('target', 'これを測る（' + tShort() + 'と入れ替える）', cx + 12, yb + 36, 30, false, i, 12.5, 11); }
    hits.push({ id: 'card', x: cx, y: cy, w: cw, h: ch });
  }
  if (top === 'tsumu') drawTsumu(); if (top === 'menseki') drawMenseki();
  if (top === 'nazoru') drawNazoru();
  // メジャー君（帯の縁に立つ。覗いている時は、下半分が次の帯に隠れる。跳び下りた時は帯の手前に、帯を描いた後で描く）
  if (!MG.front) drawMj(MG, mjFy, mjp);
  // 下の帯（紙の色はここだけ全面）：切り替え・駅・ものさし
  if (!BARE) {
  ui.fillStyle = PAPER; ui.fillRect(0, by, W, L.bandH); ui.fillStyle = INK; ui.fillRect(0, by - 1, W, 2);
  let x = 14;
  if (L.nar) drawTabsNar(); else for (const [id, label, qn] of shotMode ? [] : TABS) { if (id === 'nazoru') x += 10; /* 東京ドームの前の 3 つ｜街の 2 つ */ ui.font = jp(9.5, 700); const wq = ui.measureText(qn).width; ui.font = jp(14); const w = Math.max(wq, ui.measureText(label).width) + 22, on = (pickView() ? pickRole.from : top) === id;   // タブが 5 つになったので、量の名前を上・動詞を下の 2 段にして幅を詰める
    roundRect(x, by + 5, w, 37, 6); ui.fillStyle = on ? INK : hov(x, by + 5, w, 37) ? HOVER : WHITE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke(); ui.textAlign = 'center'; ui.textBaseline = 'middle';
    ui.font = jp(9.5, 700); ui.fillStyle = on ? '#CFCBC0' : SUB; ui.fillText(qn, x + w / 2, by + 14.5); ui.font = jp(14); ui.fillStyle = on ? '#FFFFFF' : INK; ui.fillText(label, x + w / 2, by + 30); hits.push({ id: 'tab_' + id, x, y: by + 5, w, h: 37 }); x += w + 5; }
  x += 14; const gx0 = L.nar ? 14 : x, gx1 = L.mx - 14, rowBy = L.nar ? L.yM - 6 : by;   // rowBy：その場面の操作を描く段の上の端（狭い画面は帯の 2 段目）
  if (shotMode && !(furu && mjs.rulerK > 0.001)) { /* 押す物は描かない */ }
  else if (domeSt) {
    if (furu && mjs.rulerK > 0.001) drawRulerTape(gx0, by, t, T);   // ものさし＝メジャー君のテープ（体の横から、帯の上をまっすぐ左へ）
    else { let xx = gx0; 
      const fm = furu && !sh ? fitMsg(unit) : null; rich([{ t: furu ? (sh ? '' : fm ?? 'メジャーくんのテープを、' + tShort() + 'まで引っぱる') : top === 'menseki' ? uName() + 'を、' + tShort() + 'の足元に敷く' : uName() + 'を、' + tShort() + 'の高さまで積む', font: jp(12, 700), fill: fm ? INK : SUB }], xx, rowBy + 29, 'left', null); }
  } else if (top === 'nazoru') { drawNazoruBand(gx0, rowBy); }
  else if (pickView()) drawStationRow(gx0, rowBy);   // 地図で選ぶだけの間（12-02）：場所の欄だけ出す（自宅のある街へ行けるように）。駅のボタンと最高は出さない
  else {
    x = drawStationRow(gx0, rowBy);
    if (!L.nar && best > 0 && x + 190 < L.mx - 10) rich([{ t: 'これまでの最高 ', font: jp(12, 700), fill: SUB }, { t: fmt(best), font: num(24) }, { t: ' 棟', font: jp(12, 700) }], x + 14, by + 31, 'left', null);   // メジャー君に隠れないよう、駅のボタンの続きに
  }
  ui.font = jp(9.5, 400); ui.textAlign = 'left'; ui.textBaseline = 'alphabetic'; ui.fillStyle = SUB;
  const credit = ('3D都市モデル：国土交通省 PLATEAU（' + Wd.label + (TG.city ? '・' + TG.city : '') + '）を加工 ／ 地図：国土地理院 ／ 駅：国土数値情報 ／ ' + (furu ? '体積＝PLATEAU の箱（足元 × LOD1 の高さ）。並べやすいよう、同じ広さの四角に均して詰めている' : top === 'menseki' ? '面積＝PLATEAU の建物の足元（敷地ではない）。ものさしは、同じ広さの四角に均して敷き、境からはみ出す分は切って割合で数えている' : top === 'tsumu' ? '高さ＝PLATEAU の計測高さ（無い建物は LOD1 の箱の高さ）。積む形は、その高さまで伸ばした柱。見本の家は架空' : top === 'nazoru' ? '長さ＝打った点を結んだ線（地面は平らとして）。' + (treeSt() ? 'スカイツリー＝PLATEAU の東京スカイツリー（東京都墨田区 2025年度）の形。高さは形のてっぺん' : tShort() + 'の 1 周＝PLATEAU の外形の周りの長さ') : '数え方：建物の中心が、置いた' + tShort() + 'の外形の中にある建物' + (Wd.kind === 'town' ? '。高さは PLATEAU の LOD1 の箱' : '')) + (TG.dome ? ' ／ 屋根の丸みは見た目の近似' : TG.note ? ' ／ ' + TG.note : '')); L.credit = credit;
  if (L.nar) {   // 狭い画面：出典は短く 1 行（保存する絵では、全文を折り返して帯に）
    if (shotMode) { const ls = wrapText(credit, jp(9.5, 400), W - 28); ui.fillStyle = SUB; ls.forEach((s, i) => ui.fillText(s, 14, H - 8 - L.sb - (ls.length - 1 - i) * 13)); }
    else { const lk = 'ⓘ 数え方と出典'; ui.font = jp(10.5, 900); const lw = ui.measureText(lk).width; ui.textAlign = 'right'; ui.fillStyle = INK; ui.fillText(lk, W - 14, L.yCr); hits.push({ id: 'info', x: W - 14 - lw - 6, y: L.yCr - 16, w: lw + 12, h: 24 });
      ui.font = jp(9.5, 400); ui.textAlign = 'left'; ui.fillStyle = SUB; ui.fillText('出典：国土交通省 PLATEAU（加工）・国土地理院・国土数値情報', 14, L.yCr, W - 28 - lw - 12); } }
  else if (shotMode) ui.fillText(credit, 14, H - 8, W - 28); else { const c0 = '出典：国土交通省 PLATEAU（加工して使用）・国土地理院・国土数値情報　'; ui.fillText(c0, 14, H - 8); const wc = ui.measureText(c0).width; ui.font = jp(10.5, 900); ui.fillStyle = INK; ui.fillText('ⓘ 数え方と出典', 14 + wc, H - 8); hits.push({ id: 'info', x: 14 + wc - 4, y: H - 21, w: 104, h: 19 });
    if (DEV) { const ta = 'メジャー君の動き：' + (ACT ? '新しい' : '今まで') + '（押すと切り替え）', xa = 14 + wc + 122; ui.fillText(ta, xa, H - 8); hits.push({ id: 'actT', x: xa - 4, y: H - 21, w: ui.measureText(ta).width + 8, h: 19 }); } }
  }
  if (MG.front) drawMj(MG, mjFy, mjp);
  if (BARE) return;
  // メジャー君の一言（口が無いので字で。頭の上に、テープの色の札）
  if (mjs.line && clock - mjs.line.t0 < 2.8) {
    const k = clock - mjs.line.t0, a = Math.min(1, k / 0.12, (2.8 - k) / 0.3), s = outBack(clamp(k / 0.22, 0, 1)); ui.font = jp(14, 900); const tw = ui.measureText(mjs.line.text).width + 24;
    let hx = MG.mcx, hy = mjFy - MG.mh - 12 - (mjp.hop || 0) * MG.mh / mj.H, bx = clamp(hx - tw + 30, 8, W - tw - 8); const side = hy - 34 < L.headY + L.headPx * 1.15 + 16;   // 12-05：頭の上だと見出しの下の小さい字に重なる時は、体の左に
    if (side) { hy = clamp(mjFy - MG.mh * 0.55, L.headY + L.headPx * 1.15 + 50, H) ; bx = clamp(MG.mcx - MG.mw * 0.55 - tw - 10, 8, W - tw - 8); hx = bx + tw + 10; }
    ui.save(); ui.globalAlpha = clamp(a, 0, 1); ui.translate(hx, hy); ui.scale(s, s); ui.translate(-hx, -hy);
    roundRect(bx, hy - 34, tw, 30, 5); ui.fillStyle = TAPE; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke();
    if (side) { ui.beginPath(); ui.moveTo(hx - 10, hy - 26); ui.lineTo(hx, hy - 19); ui.lineTo(hx - 10, hy - 12); ui.closePath(); ui.fillStyle = TAPE; ui.fill(); ui.stroke(); ui.fillRect(hx - 12, hy - 25, 3, 12); }
    else { ui.beginPath(); ui.moveTo(hx - 6, hy - 5); ui.lineTo(hx + 2, hy + 6); ui.lineTo(hx + 8, hy - 5); ui.closePath(); ui.fillStyle = TAPE; ui.fill(); ui.stroke(); ui.fillRect(hx - 5, hy - 7, 12, 3); }
    ui.textAlign = 'left'; ui.textBaseline = 'middle'; ui.fillStyle = INK; ui.fillText(mjs.line.text, bx + 12, hy - 18.5); ui.restore();
  }
  // 指の絵
  if (furu && !shotMode && fs === 'home' && clock - intro.t0 > intro.hint0 && clock - intro.t0 < intro.hint1 && !pull && !autoShoot && !fitMsg(unit)) {
    const f = ((clock - intro.t0 - intro.hint0) / 1.75) % 1, k = ease(clamp((f - 0.1) / 0.6, 0, 1)), a = Math.min(1, f / 0.1, (1 - f) / 0.18), tgt = S3(HOME.x, TOPH() * 0.75, HOME.z), px = lerp(L.tail.x - 8, tgt.x, k), py = lerp(L.tail.y - 4, tgt.y, k);
    ui.globalAlpha = clamp(a, 0, 1) * 0.9; ui.setLineDash([5, 6]); ui.strokeStyle = INK; ui.lineWidth = 2; ui.beginPath(); ui.moveTo(L.tail.x - 8, L.tail.y - 4); ui.lineTo(px, py); ui.stroke(); ui.setLineDash([]);
    ui.beginPath(); ui.arc(px, py, 15, 0, 7); ui.fillStyle = 'rgba(251,248,241,0.92)'; ui.fill(); ui.lineWidth = 2.5; ui.stroke(); ui.beginPath(); ui.arc(px, py, 5.5, 0, 7); ui.fillStyle = INK; ui.fill(); ui.globalAlpha = 1;
  }
  if (top === 'oku' && os === 'rest' && !picked && !wm && !shotMode && firstDone && place && clock - firstDone > 4.2 && clock - firstDone < 8.0 && lastInput < firstDone) {
    const f = ((clock - firstDone - 4.2) / 1.9) % 1, k = Math.sin(Math.PI * clamp(f / 0.85, 0, 1)), a = Math.min(1, f / 0.1, (1 - f) / 0.15), c = S3(pos.x, TOPH() * 0.7, pos.z), px = c.x + k * 120, py = c.y;
    ui.globalAlpha = clamp(a, 0, 1); ui.beginPath(); ui.arc(px, py, 16, 0, 7); ui.fillStyle = 'rgba(255,255,255,0.92)'; ui.fill(); ui.lineWidth = 2.5; ui.strokeStyle = INK; ui.stroke(); ui.beginPath(); ui.arc(px, py, 6, 0, 7); ui.fillStyle = INK; ui.fill();
    ui.font = jp(13, 700); const tw2 = ui.measureText('動かせます').width + 20; roundRect(px - tw2 / 2, py - 52, tw2, 28, 4); ui.fillStyle = 'rgba(255,255,255,0.97)'; ui.fill(); ui.lineWidth = 1; ui.strokeStyle = 'rgba(22,24,27,0.3)'; ui.stroke(); ui.textAlign = 'center'; ui.textBaseline = 'middle'; ui.fillStyle = INK; ui.fillText('動かせます', px, py - 37.5); ui.globalAlpha = 1;
  }
  // 上の見出しの下地：街の線の上でも字が読めるよう、上の帯を紙（地図の上では白）へぼかす。積むは紙の上で、塔のてっぺんが来るので掛けない
  if (top !== 'tsumu') { const gh = L.headY + hp * 2.3, g = ui.createLinearGradient(0, 0, 0, gh), c = mapK > 0.5 ? '255,255,255' : '243,239,230'; g.addColorStop(0, 'rgba(' + c + ',0.9)'); g.addColorStop(0.6, 'rgba(' + c + ',0.72)'); g.addColorStop(1, 'rgba(' + c + ',0)'); ui.fillStyle = g; ui.fillRect(0, 0, W, gh); }
  // 上の見出し
  if (furu) {
    const O = sh ? ov : null, qEnd = O ? O.T.st0 - 0.1 : pile.slab ? T.first - 0.1 : 0.4;   // 1 に満たない時は、押し込み始めるまで問いを出しておく   // 板にする時は、最初の板ができるまで問いを出しておく（数は器に入った分だけ）
    if (!sh || t < qEnd + 0.1) { ui.globalAlpha = (sh ? 1 - clamp((t - qEnd + 0.4) / 0.4, 0, 1) : clamp((clock - intro.t0 - (intro.first ? 0.5 : 0)) / 0.5, 0, 1)) * (fs === 'ret' ? clamp((clock - ret.t0) / 0.5, 0, 1) : 1);
      const st = sh || overOf(unit) ? null : stillOf(unit);
      if (st) {   // 降らせる絵が出ない組み合わせ：問いではなく、答えの文を出す。1 に満たない時は、ものさしの届いた高さに印
        const [a, b, c] = stillParts(st); rich([{ t: tName() + 'の体積は、' + a, font: jp(hp) }, { t: b, font: num(hp * 1.6), fill: RED, dy: 2 }, { t: c, font: jp(hp) }], W / 2, L.headY + 4, 'center', haloC);
        subText(stillSub(st), L.headY + hp * 1.15, jp(hp * 0.52, 700), SUB, haloC);
        if (st.r < 1 && hero.visible && fs === 'home') { _v.setFromMatrixColumn(camera.matrixWorld, 0); const e = Math.max(unit.d, unit.w) * 0.62, p = S3(housePos.x + _v.x * e, housePos.y + unit.hh * st.r, housePos.z + _v.z * e);
          ui.strokeStyle = RED; ui.lineWidth = 3; ui.beginPath(); p.x = Math.min(p.x, W - 150); ui.moveTo(p.x - 4, p.y); ui.lineTo(p.x + 22, p.y); ui.stroke(); inkTag(p.x + 62, p.y - 16, [{ t: 'ここまで ', font: jp(12.5, 700), fill: TAPE }, { t: tsNum(st.r), font: num(17), fill: TAPE }]); }
      } else rich([{ t: tName() + 'の体積は、' + uName() + ' ', font: jp(hp) }, { t: '何' + unit.ctr + '分？', font: jp(hp), fill: RED }], W / 2, L.headY, 'center', haloC);
      ui.globalAlpha = 1; }
    if (O) drawOverHead(t, hp, haloC);
    else if (sh && t >= T.first && t < T.slam) { const n = Math.min(landedAt(t), pile.slab ? pile.n : NW), px = hp * 2.5 * (1 + 0.16 * countPulse); rich([{ t: fmt(n), font: num(px) }, { t: ' ' + unit.ctr, font: jp(px * 0.36), dy: -px * 0.06 }], W / 2, L.headY + hp, 'center', haloC); }
    if (sh && !O && t >= T.slam && t < T.res0 + 0.5) {   // 決まり：幅いっぱいに 1 回だけ弾んで、上へ戻る
      const k = outBack(clamp((t - T.slam) / 0.32, 0, 1), 2.6), out = ease(clamp((t - (T.look0 + 0.5)) / 0.8, 0, 1)), txt = bigNum();
      ui.font = num(100); const base = ui.measureText(txt).width + 100 * 0.62 * 2.1, big = (W * (L.portrait ? 0.9 : 0.74)) / base * 100, small = hp * 2.5, px = lerp(big * (0.55 + 0.45 * k), small, out), y = lerp(H * 0.42 + px * 0.3, L.headY + hp, out);
      ui.globalAlpha = 1 - clamp((t - T.res0) / 0.45, 0, 1); rich([{ t: txt, font: num(px) }, { t: ' ' + unit.ctr + '分', font: jp(px * 0.5), dy: -px * 0.05 }], W / 2, y, 'center', haloC, 0.22);
      if (out < 0.05) { const w = base / 100 * px * 0.9; ui.fillStyle = RED; ui.fillRect(W / 2 - w / 2, y + px * 0.14, w * clamp((t - T.slam - 0.1) / 0.25, 0, 1), Math.max(4, px * 0.045)); } ui.globalAlpha = 1;
    }
    if (sh && !O && t >= T.res0 + 0.35) { ui.globalAlpha = clamp((t - T.res0 - 0.35) / 0.5, 0, 1);
      rich([{ t: tName() + 'の体積は、' + uName() + ' ', font: jp(hp) }, { t: bigNum(), font: num(hp * 1.6), fill: RED, dy: 2 }, { t: ' ' + unit.ctr + '分。', font: jp(hp) }], W / 2, L.headY + 4, 'center', haloC);
      subText('体積（PLATEAU の箱 ' + (DVOL >= 1e5 ? (DVOL / 1e4).toFixed(1) + ' 万' : fmt(DVOL)) + ' m³）で数えた', L.headY + hp * 1.15, jp(hp * 0.52, 700), SUB, haloC); ui.globalAlpha = 1; }
    if (sh && t >= (O ? O.T.ui : T.ui)) {   // 結果のあと：置くへ／もう 1 回
      const a = clamp((t - (O ? O.T.ui : T.ui)) / 0.35, 0, 1), up = (1 - easeOut(a)) * 14; ui.globalAlpha = a; ui.font = jp(16);
      againButtons('again', up, Math.min(L.mx, cornerX()) - 16); ui.globalAlpha = 1;
    }
    // はじめの場面：テープを引っぱる操作に気づかなくても始められるよう、右下に主のボタン（選んだ直後の待機画面でもすぐ出す）
    { const b0 = intro.first ? (FILM ? intro.m2 + 0.2 : 0.4) : 0.15, c = clock - intro.t0;
      if (!sh && fs === 'home' && !shotMode && intro.auto > 2 && !autoShoot && !pull && !noShow(unit) && c > b0) { ui.globalAlpha = clamp((c - b0) / 0.25, 0, 1); ui.font = jp(16); const lab = '降らせる ▶', w1 = ui.measureText(lab).width + 48, bx0 = Math.min(L.mx, cornerX()) - 16 - w1;
        button('go', lab, bx0, bx0 < (L.chipsR ?? 0) + 12 ? by - CHIP_H - 12 - 24 - 48 : by - 14 - 48, 48, true, null, 16, 24); ui.globalAlpha = 1; } }
  } else if (top === 'tsumu') drawTsumuHead(hp, haloC, by);
  else if (top === 'menseki') drawMensekiHead(hp, haloC, by);
  else if (top === 'nazoru') drawNazoruHead(hp, by);
  else {
    if (sk && os === 'rest') { drawSkHead(hp); drawSkTags(hp); }
    else if (os === 'far') { rich([{ t: far.label + ' ', font: jp(hp, 900) }, { t: far.km >= 10 ? fmt(far.km) : far.km.toFixed(1), font: num(hp * 1.5), fill: RED, dy: 2 }, { t: ' km', font: num(hp * 0.9, 600) }], W / 2, L.headY + 4, 'center', haloC); }
    else if (os === 'prep' || os === 'move') rich([{ t: os === 'move' ? move.label : tName() + ' 1 個分の広さって、どのくらい？', font: jp(hp * (os === 'move' ? 0.86 : 1), os === 'move' ? 700 : 900) }], W / 2, L.headY, 'center', haloC);
    else if (counting || os === 'drag' || os === 'drop') { const px = hp * 2.3 * (1 + 0.14 * pulse); rich([{ t: fmt(shown), font: num(px) }, { t: ' 棟', font: jp(px * 0.38), dy: -px * 0.05 }], W / 2, L.headY + hp * 0.9, 'center', '#FFFFFF'); }
    else if (os === 'rest' && pickRole) {   // 地図で選んでいる間：何を選ぶかと、地図の動かし方
      rich([{ t: (pickRole.role === 'T' ? '測りたい物' : 'ものさし') + 'にする建物を、地図で押す', font: jp(hp) }], W / 2, L.headY, 'center', '#FFFFFF');
      { const tip = TOUCH ? '1 本指で引く：動かす　2 本指：つまむ＝寄る・ひねる＝回す' : '引く：地図を動かす　右ボタン（Shift）で引く：回す　輪：寄る・引く', fp = Math.max(11.5, hp * 0.55); ui.font = jp(fp, 700); const tw = ui.measureText(tip).width; roundRect(W / 2 - tw / 2 - 12, L.headY + hp * 1.05 - fp - 5, tw + 24, fp + 12, 5); ui.fillStyle = 'rgba(255,255,255,0.94)'; ui.fill();
        rich([{ t: tip, font: jp(fp, 700), fill: INK }], W / 2, L.headY + hp * 1.05, 'center', null); }
      if (!shotMode) { ui.font = jp(12.5); const bw = ui.measureText('やめる').width + 28; button('pickCancel', 'やめる', W / 2 - bw / 2, L.headY + hp * 1.4, 28, false, null, 12.5, 14); } }
    else if (os === 'rest' && place?.self) rich([{ t: tName() + 'を、測りたい物にした。', font: jp(hp) }, { t: '駅へ運ぶか、引いて動かす', font: jp(hp * 0.8, 700), fill: SUB }], W / 2, L.headY, 'center', '#FFFFFF');
    else if (os === 'rest' && place) { const px = hp * 1.6 * (1 + 0.2 * pulse); ui.globalAlpha = clamp((clock - place.t) / 0.3, 0, 1);
      rich([{ t: (place.station ? stn(place.station) : 'ここ') + 'に' + tName() + ' 1 個を置くと、建物が ', font: jp(hp) }, { t: fmt(place.n), font: num(px), fill: RED, dy: 2 }, { t: ' 棟入った。', font: jp(hp) }], W / 2, L.headY + 4, 'center', '#FFFFFF');
      if (place.done != null && place.n > 0) {   // PLATEAU の属性（用途・高さ）を 1 行で。白い札にして、街の上でも読めるように
        const fpx = clamp(hp * 0.56, 11.5, 15), parts = [{ t: '住宅 ' + fmt(place.houses) + '・マンション ' + fmt(place.apts) + '・そのほか ' + fmt(place.n - place.houses - place.apts), font: jp(fpx, 700) }];
        if (poked.length) parts.push({ t: '　屋根を突き抜けた ' + poked.length + ' 棟（いちばん高い建物 ' + place.tallest.toFixed(1) + ' m）', font: jp(fpx, 700), fill: RED });
        L.infoB = L.headY + hp * 0.62 + infoBox(parts, L.headY + hp * 0.62, fpx); }
      ui.globalAlpha = 1; }
  }
  // 結果を持ち帰る（文をコピー・絵を保存）。結果が出ている時だけ、右上に
  if (resultText() && L.nar) { const sv = TG.label && !(top === 'nazoru' && nz?.st === 'len'); ui.font = jp(12); const wc = ui.measureText('文をコピー').width + 24, wv = ui.measureText('絵を保存').width + 24, x0 = W - 14 - wc - (sv ? wv + 8 : 0);   // 狭い画面：いちばん上の段の右（見出しの下だと、選ぶ時の「やめる」と重なる）
    button('copy', '文をコピー', x0, 10, 28, false, null, 12, 12); if (sv) button('save', '絵を保存', x0 + wc + 8, 10, 28, false, null, 12, 12); }
  else if (resultText()) { const yb = W < 1180 ? L.headY + hp * 2.2 : 16, x0 = W - 204; /* どのタブでも右上（前は、積むだけ左上だった） */ button('copy', '文をコピー', x0, yb, 28, false, null, 12, 12); if (TG.label && !(top === 'nazoru' && nz?.st === 'len')) button('save', '絵を保存', x0 + 104, yb, 28, false, null, 12, 12); }
  // 街の向きを戻す・タブの一言
  let tly = L.nar ? 10 : 16;
  if (atTown() && (orbMoved() || panTo) && !orb.to && !shotMode) button('orbReset', panTo ? (pickView() ? 'はじめの所へ戻る' : 'ドームの所へ戻る') : '向きを戻す', 14, tly, 28, false, null, 12, 12);
  { const q = mjs.ptr && clock - mjs.ptrT < 8 ? hits.find((o) => o.tip && mjs.ptr.x > o.x && mjs.ptr.x < o.x + o.w && mjs.ptr.y > o.y && mjs.ptr.y < o.y + o.h) : null;
    if (q && !shotMode) { ui.font = jp(12, 700); const w = ui.measureText(q.tip).width + 18; roundRect(q.x, q.y - 34, w, 26, 4); ui.fillStyle = INK; ui.fill(); ui.textAlign = 'left'; ui.textBaseline = 'middle'; ui.fillStyle = TAPE; ui.fillText(q.tip, q.x + 9, q.y - 20.5); } }
  // 見せ場の途中：結果まで飛ばす（長い見せ場でも、自分で止められる）
  if (!shotMode && showRunning()) { ui.font = jp(13); const w = ui.measureText('結果へ ▸').width + 30, bx0 = Math.min(L.mx, cornerX()) - 16 - w; button('skip', '結果へ ▸', bx0, bx0 < (L.chipsR ?? 0) + 12 ? by - CHIP_H - 12 - 24 - 36 : by - 14 - 36, 36, false, null, 13, 15); }
  drawChips(by, haloC); drawMenu(by); drawCands();
  if (toast && clock - toast.t0 < 2.4) { const ta = Math.min(1, (clock - toast.t0) / 0.15, (2.4 - (clock - toast.t0)) / 0.3); ui.globalAlpha = clamp(ta, 0, 1); ui.font = jp(13, 700); const w = ui.measureText(toast.text).width + 28; const ty = L.chipsR ? by - CHIP_H - 12 - 24 - 42 : by - 54; roundRect(W / 2 - w / 2, ty, w, 34, 5); ui.fillStyle = 'rgba(255,255,255,0.97)'; ui.fill(); ui.lineWidth = 1; ui.strokeStyle = 'rgba(22,24,27,0.3)'; ui.stroke(); ui.textAlign = 'center'; ui.textBaseline = 'middle'; ui.fillStyle = INK; ui.fillText(toast.text, W / 2, ty + 17.5); ui.globalAlpha = 1; }
}

// ====== 8. 動き ======
const FLYAZ = 318, FLY = new THREE.Vector3(Math.sin(rad(FLYAZ)), 0, -Math.cos(rad(FLYAZ)));
function poseLid(t, back = null) {   // t＝当ててからの秒。back＝戻ってくる時の進み（0〜1）
  lid.visible = true; lid.scale.set(1, 1, 1); lid.quaternion.identity(); lid.position.set(0, WALLH, 0);
  if (back != null) { if (back < 1) lid.position.y = WALLH + 150 * SR * (1 - easeIn(back)); else { const q = (back - 1) * 3; lid.scale.y = 1 - 0.08 * Math.exp(-q * 9) * Math.cos(q * 24); } return; }
  if (t <= 0) return;
  if (t >= pile.T.lidOut) { lid.visible = false; return; }
  if (t < pile.T.pop) { lid.scale.y = 1 - 0.07 * Math.sin(Math.PI * t / pile.T.pop); return; }
  const a = (t - pile.T.pop) / 0.42, up = 46 * SR * outBack(a, 2.4), wob = t > 0.54 ? Math.sin((t - 0.54) * 19) * Math.exp(-(t - 0.54) * 6) : 0, b = clamp((t - 0.8) / (pile.T.lidOut - 0.8), 0, 1), fly = b * b;
  lid.position.set(FLY.x * fly * 640 * SR, WALLH + up + wob * 3 + fly * 330 * SR, FLY.z * fly * 640 * SR);
  lid.quaternion.setFromAxisAngle(new THREE.Vector3(-FLY.z, 0, FLY.x), rad(13) * ease(a) + wob * rad(4) + fly * 3.6);
}
const FALL = 0.5, SETTLE = 0.32;
// 最後の 1 軒（押し込む）：y＝足元、sx・sy＝伸び縮み、top＝てっぺん（メジャー君が乗る所）
const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pe = new THREE.Euler(), _pp = new THREE.Vector3(), _ps = new THREE.Vector3();
function pushPose(t) {
  const Pp = pile.push, yb = pile.xyz[Pp.i * 3 + 1], hh = unit.hh, up = yb + hh * Pp.up, mid = lerp(up, yb, 0.55); let y = yb, sx = 1, sy = 1;
  let tilt = Pp.tilt;   // 引っかかって、少し傾いている
  if (t < Pp.tL) { const s = clamp((t - Pp.tL + FALL) / FALL, 0, 1); y = up + DROP * (1 - s * s); sx = sy = Math.min(1, s / 0.14); }
  else if (t < Pp.s1) { y = up; const d = t - Pp.tL; if (d < SETTLE) { const e = Math.exp(-d * 15) * Math.cos(d * 34); sy = 1 - 0.2 * e; sx = 1 + 0.09 * e; tilt *= 1 + 0.35 * e; } }   // 入りきらずに、はみ出して傾いて乗っかる
  else if (t < Pp.tP) { const d = t - Pp.s1, e = Math.exp(-d * 13) * Math.cos(d * 30); y = lerp(up, mid, 1 - Math.exp(-d * 22)); sy = 1 - 0.22 * e; sx = 1 + 0.1 * e; tilt *= lerp(1, 0.4, 1 - Math.exp(-d * 18)); }   // 1 回目：半分沈む
  else { const d = t - Pp.tP, e = Math.exp(-d * 15) * Math.cos(d * 34); y = lerp(mid, yb, 1 - Math.exp(-d * 28)); sy = 1 - 0.3 * e; sx = 1 + 0.13 * e; tilt *= 0.4 * Math.exp(-d * 16); }   // 2 回目：まっすぐ収まる
  return { y, sx, sy, tilt, top: y + hh * sy };
}
function updateHouses(t, clearK = 0) {
  if (pile.slab) return;
  const arr = pile.im.instanceMatrix.array, land = pile.land, xyz = pile.xyz, cs = pile.cs, n = pile.n;
  if (t < houseTs || clearK > 0) { if (t < houseTs) arr.fill(0); settled = 0; }
  houseTs = t; let touched = false; const lift = clearK > 0 ? 420 * SR * clearK * clearK : 0, shrink = clearK > 0 ? 1 - ease(clamp((clearK - 0.55) / 0.45, 0, 1)) : 1;
  for (let i = settled; i < n; i++) {
    if (pile.push && i === pile.push.i && clearK <= 0) {   // 最後の 1 軒：乗っかって、踏まれて収まる
      if (t < pile.push.tL - FALL) continue; const q = pushPose(t);
      _pe.set(q.tilt, -Math.atan2(cs[i * 2 + 1], cs[i * 2]), 0, 'YXZ'); _pm.compose(_pp.set(xyz[i * 3], q.y, xyz[i * 3 + 2]), _pq.setFromEuler(_pe), _ps.set(q.sx, q.sy, q.sx)); _pm.toArray(arr, i * 16); touched = true; continue;
    }
    const dt = t - land[i]; if (dt < -FALL) break;
    let y = xyz[i * 3 + 1] + lift * (0.6 + 0.4 * ((i * 7) % 10) / 10), sx = shrink, sy = shrink;
    if (dt < 0) { const s = (dt + FALL) / FALL; y += DROP * (1 - s * s); sx = sy = Math.min(1, s / 0.14); }
    else if (dt < SETTLE) { const e = Math.exp(-dt * 15) * Math.cos(dt * 34), heavy = i < 5 || i >= n - 5 ? 1.6 : 1; sy = 1 - 0.2 * heavy * e; sx = 1 + 0.09 * heavy * e; }
    const o = i * 16, ca = cs[i * 2], sa = cs[i * 2 + 1];
    arr[o] = ca * sx; arr[o + 1] = 0; arr[o + 2] = sa * sx; arr[o + 3] = 0; arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = 0;
    arr[o + 8] = -sa * sx; arr[o + 9] = 0; arr[o + 10] = ca * sx; arr[o + 11] = 0; arr[o + 12] = xyz[i * 3]; arr[o + 13] = y; arr[o + 14] = xyz[i * 3 + 2]; arr[o + 15] = 1;
    touched = true; if (clearK <= 0 && dt >= SETTLE && i === settled) settled++;
  }
  if (touched || t < 1) pile.im.instanceMatrix.needsUpdate = true;
}
function poseFrac(t) {
  const T = pile.T; fracG.visible = t > T.fracLand - FALL; if (!fracG.visible) return;
  fracG.position.copy(pile.fracPos); fracG.scale.set(1, 1, 1); fracOff.visible = true; fracOff.position.set(0, unit.hh * pile.f, 0); fracOff.rotation.set(0, 0, 0);
  const dt = t - T.fracLand;
  if (dt < 0) { const s = (dt + FALL) / FALL; fracG.position.y += DROP * (1 - s * s); fracG.scale.setScalar(Math.min(1, s / 0.14)); return; }
  if (dt < SETTLE) { const e = Math.exp(-dt * 15) * Math.cos(dt * 34); fracG.scale.set(1 + 0.14 * e, 1 - 0.32 * e, 1 + 0.14 * e); }
  if (t >= T.sq0 && t < T.cut) {   // 押し込む（ギュッ）→ 戻される（びよん）。縮まない事を見せる
    let sy = 1; if (t < T.sq1) sy = lerp(1, pile.f + 0.03, easeOut((t - T.sq0) / (T.sq1 - T.sq0))); else { const q = t - T.sq1; sy = 1 + (pile.f + 0.03 - 1) * Math.exp(-q * 9) * Math.cos(q * 21); }
    const w = 1 / Math.sqrt(Math.max(sy, 0.3)); fracG.scale.set(lerp(1, w, 0.45), sy, lerp(1, w, 0.45));
  }
  if (t >= T.cut) { const q = t - T.cut; fracOff.position.set(6.8 * q * unit.d / 8, unit.hh * pile.f + 3.2 * q - 50 * q * q, 30 * q * unit.w / 7.5); fracOff.rotation.set(q * 5.2, 0, q * 1.7); fracOff.visible = q < 2.2; }
}
function startShow() {
  if (fs === 'show') return; if (noShow(unit)) { pull = retract = autoShoot = null; intro.auto = 1e9; return; } ovReset(); { const o = overOf(unit); if (o) ovBuild(o); } fs = 'show'; tShow = clock; prevTs = -1e-6; landedPrev = 0; settled = 0; houseTs = 1e9; rushAcc = 0; pull = retract = autoShoot = null; pile.im.visible = true; SND.latch();
  let bd = Infinity; for (const p of RING) { const s = S3(HOME.x + p[0], WALLH + 1, HOME.z + p[1]), d = Math.hypot(s.x - L.tail.x, s.y - L.tail.y); if (d < bd) { bd = d; lidHook.set(p[0], 0.5, p[1]); } }
}
// はじめの場面へ。途中で測りたい物・ものさしを替えた時も、メジャー君は帯へ戻してから
function homeIntro(short, autoAt) { rideK = null; ovReset(); ovHero(overOf(unit) ? 'home' : 'still'); hero.scale.set(1, 1, 1); mjHome(); mjs.line = null; solidK = 1; if (pile?.slab) { const S = pile.slab; S.gapS = undefined; if (S.mold) { slabG.remove(S.mold); S.mold.geometry.dispose(); S.mold.material.dispose(); S.mold = null; } } fs = 'home'; measured = false; intro = short ? { t0: clock, m0: 0.5, m1: 0.95, m2: 1.5, hint0: 1.9, hint1: 1.9 + 3.5, auto: autoAt ?? WAIT, first: false } : { t0: clock, m0: 2.3, m1: 2.75, m2: 3.4, hint0: 4.2, hint1: 7.7, auto: autoAt ?? (FILM ? 8.0 : WAIT), first: true }; lastInput = clock; poseLid(0); fracG.visible = false; pile.im.instanceMatrix.array.fill(0); pile.im.instanceMatrix.needsUpdate = true; settled = 0; houseTs = -1; hero.visible = true; pull = retract = autoShoot = null; toast = null; }
// 置く → 降る：東京ドームを本物の場所へ戻して、（選んだ物で）降らせる
function enterFuru(u, autoAt, mode = 'furu') {   // mode＝'furu'（降らせる）か 'tsumu'（積む）。どちらも東京ドームの前
  ovReset(); if (wm) { wm = null; mjHome(); } pickRole = null;   // 地図で選んでいた時も、ここで終わり
  if (u && u !== unit) setUnit(u, mode); else buildHero(mode);
  if (!TG.dome) farVeil = 1;   // ほかの物を測る時の舞台は、紙の上（まわりの街は出さない）
  if (atTown() && Wd.kind === 'town') lastPlace = { st: Wd.st }; else if (atTown() && os === 'rest' && place) lastPlace = { x: pos.x, z: pos.z, name: place.station };
  far = null; if (Wd !== city) { setWorld(city); pos.x = HOME.x; pos.z = HOME.z; pos.y = 92 * SO; farVeil = 1; camT.set(HOME.x, 0, HOME.z); }   // 読んだ街からは、紙の幕をはさんで本物の場所へ
  top = mode; fs = 'ret'; ret = { t0: clock, from: { x: pos.x, z: pos.z, y: pos.y }, far: Math.hypot(pos.x - HOME.x, pos.z - HOME.z) > 10, autoAt, k0: solidK };
  setInside([], false); poked = []; setPokes([], 0, 0); counting = null; place = null; picked = null; move = null; drag = null; os = 'rest'; startBlend(1.5); poseLid(0); hero.visible = true; pile.im.visible = false; fracG.visible = false; SND.whoosh(0.7, false);
  return true;
}
// 降る → 置く：山を片づけ、ふたを戻し、線だけの殻にして吊り上げる
function enterOku(direct = false) {
  if (atTown()) return; ovReset(); tsumuClear(); mensekiClear(); buildHero('furu'); top = 'oku'; pull = retract = autoShoot = null; picked = null;
  if (direct) {   // 紙の幕を 1 回はさんで、前にいた所（無ければ最初の駅）に置いてある場面から
    let q = null; if (lastPlace?.st) { const w = towns.get(townKey(lastPlace.st)); if (w) { setWorld(w); q = { x: 0, z: 0 }; } }
    if (!q) q = lastPlace && lastPlace.x != null ? { x: lastPlace.x, z: lastPlace.z } : stations[0];
    clearT0 = null; pile.im.visible = false; fracG.visible = false; poseLid(0); hero.visible = false; farVeil = 1; blend = null; mapK = 1;
    pos.x = q.x; pos.z = q.z; pos.y = 0; pos.tilt = 0; solidK = 0; camT.set(q.x, 0, q.z); camW = 500 * (pickRole?.from ? 1 : SO);
    if (pickRole?.from) { os = 'rest'; panTo = null; unplace(); mjHome(); } else { land(false, true); if (!firstDone) firstDone = clock; }   // 地図で選ぶだけの時は、ドームを置かない（数えない・最高も替えない）
    ensureTiles(Wd, q.x, q.z, 540, 18); SND.whoosh(0.4, true); return;
  }
  os = 'prep'; prepT0 = clock; startBlend(1.7); camT.set(HOME.x, 0, HOME.z); camW = 560 * SO;
  clearT0 = fs === 'show' || fs === 'result' ? clock : null; SND.whoosh(0.5, true);
}
function setInside(list, wave) {
  const now = new Set(list); for (const i of active) if (!now.has(i)) tOn[i] = Infinity;
  if (wave) { const X = Wd.bx, Z = Wd.bz, o = list.slice().sort((a, b) => Math.hypot(X[a] - pos.x, Z[a] - pos.z) - Math.hypot(X[b] - pos.x, Z[b] - pos.z)), dur = clamp(0.5 + o.length * 0.03, 0.8, 3.3); o.forEach((i, k) => { tOn[i] = clock + 0.18 + dur * Math.pow((k + 0.5) / o.length, 0.9); active.add(i); }); counting = { t0: clock, end: clock + 0.18 + dur, n: o.length }; }
  else for (const i of list) { if (tOn[i] === Infinity) tOn[i] = clock; active.add(i); }
  inside = list;
}
const pushTrace = () => { for (let k = traces.length - 1; k >= 0; k--) if (traces[k].n != null && Math.hypot(traces[k].x - pos.x, traces[k].z - pos.z) < 30) traces.splice(k, 1); if (inside.length > 0) traces.push({ x: pos.x, z: pos.z, n: inside.length, label: place?.station ?? null }); while (traces.length > 5) traces.shift(); };   // 同じ所の跡は 1 つだけ
function startMove(to, label) {
  if (os === 'move') return; if (os === 'rest' && place) pushTrace();
  homeTrace();
  const d = Math.hypot(to.x - pos.x, to.z - pos.z);
  move = { from: { x: pos.x, z: pos.z }, to, t0: clock, shoot: 0.35, lift: 1.15, carry: clamp(d / 420, 1.0, 2.3), lower: 0.95, label, k0: solidK };
  os = 'move'; setInside([], false); poked = []; setPokes([], 0, 0); counting = null; place = null; picked = null; SND.click(6);
  ensureTiles(Wd, to.x, to.z, 520, 18);
}
const homeTrace = () => { if (TG.dome && Wd === city && Math.hypot(pos.x - HOME.x, pos.z - HOME.z) < 1 && !traces.some((t) => t.n == null)) traces.push({ x: HOME.x, z: HOME.z, n: null, label: 'もとの場所' }); };
function setWorld(w) {
  if (w === Wd) return; Wd.mesh.visible = false; Wd.mapG.visible = false; Wd = w; w.mesh.visible = true; w.mapG.visible = !(NOMAP && w !== city);
  selData.fill(0); selTex.needsUpdate = true; active.clear(); tOn.fill(Infinity); cur.fill(0); inside = []; poked = []; pokeSet = []; pickSet = -1; picked = null; traces = w.traces;
}
// 駅へ：今の街の中ならそのまま運ぶ。別の街なら、吊り上げて紙の幕の向こうで街を読み、駅を原点に下ろす
function goStation(st) {
  if (top === 'nazoru' && os === 'rest' && nz?.st === 'draw' && !nz.pts.length) { nz = null; mjHome(); top = 'oku'; wantNazoru = true; }   // なぞる前に駅を替える：着いたら、またなぞるへ
  if (top !== 'oku' || os !== 'rest') return false;
  let tg;
  if (st.lat == null) tg = { w: city, x: st.x, z: st.z, name: st.name };
  else { const q = city.toXZ(st.lat, st.lon); if (Math.abs(q.x) < HALF - 260 && Math.abs(q.z) < HALF - 260) { tg = { w: city, x: q.x, z: q.z, name: st.name }; if (!city.stations.some((o) => Math.hypot(o.x - q.x, o.z - q.z) < 45)) city.stations.push({ name: st.name, x: q.x, z: q.z }); } else tg = { w: towns.get(townKey(st)) ?? null, st, x: 0, z: 0, name: st.name }; }
  if (tg.w === Wd && pickView()) { pos.x = tg.x; pos.z = tg.z; pos.y = 0; panTo = null; picked = null; notice = null; ensureTiles(Wd, tg.x, tg.z, 540, 18); SND.click(6); return true; }   // 地図で選ぶだけの間（12-02）：その場所へ地図を動かすだけ
  if (tg.w === Wd) { startMove(Wd.stations.find((o) => Math.hypot(o.x - tg.x, o.z - tg.z) < 45) ?? { name: tg.name, x: tg.x, z: tg.z }, stn(tg.name) + 'へ'); return true; }
  if (os === 'rest' && place) pushTrace(); if (!pickView()) homeTrace();
  const here = Wd.toLatLon(pos.x, pos.z), there = tg.st ? { lat: tg.st.lat, lon: tg.st.lon } : city.toLatLon(tg.x, tg.z);
  const f = far = { tg, t0: clock, t1: null, from: { x: pos.x, z: pos.z }, km: haversineKm(here, there), loaded: 0, res: tg.w ? { status: 'ok', world: tg.w } : null, cached: !!tg.w && tg.w !== city, k0: solidK, label: stn(tg.name) + 'へ' };
  os = 'far'; setInside([], false); poked = []; setPokes([], 0, 0); counting = null; place = null; picked = null; notice = null; SND.click(6);
  if (!tg.w) {   // 読み込み：30 秒で打ち切り。「やめる」（Esc）でも止まる
    const ac = new AbortController(); f.ac = ac; f.ms0 = performance.now(); const timer = setTimeout(() => ac.abort('timeout'), LOAD_TIMEOUT);
    loadTown(tg.st.lat, tg.st.lon, tg.st.loadR ?? parcelOf(tg.st.name)?.loadR ?? 350, (p) => { if (p.phase === 'fetch') f.loaded = p.loaded; }, { signal: ac.signal }).then((t) => { f.res = t.status === 'ok' && t.buildings.length <= SELN * SELN ? { status: 'ok', world: makeTown(tg.st, t), t } : t.status === 'ok' ? { status: 'error', message: '建物が多すぎる（' + t.buildings.length + ' 棟）' } : t; }).catch((e) => { f.res = { status: 'error', message: String(e?.message || e) }; }).finally(() => clearTimeout(timer));
  }
  return true;
}
// 用途（PLATEAU の bldg:usage）：住宅・共同住宅・そのほか
const usageOf = (i) => { const c = String((Wd === city ? B[i].usage : Wd.recs[i].usageCode) ?? ''), tx = Wd === city ? '' : String(Wd.recs[i].usage ?? ''); return ['411', '413', '415'].includes(c) || /^(住宅|店舗等併用住宅|作業所併用住宅)$/.test(tx) ? 'house' : ['412', '414'].includes(c) || /共同住宅/.test(tx) ? 'apt' : 'other'; };
// 幅を測る：メジャー君がドームの向こう側（カメラから遠い側）の地面へ跳び、東西の端から端へテープを張る（図面の寸法線のように。黄色い建物にかぶらない）
let wm = null;
function startWidth() {
  if (top !== 'oku' || os !== 'rest' || !place || wm || mjs.out || mjs.outK > 0) return false;
  const xs = RING.map((q) => q[0]), zs = RING.map((q) => q[1]), south = Math.cos(rad(orb.az)) < 0, z = pos.z + (south ? Math.min(...zs) - 14 * SO : Math.max(...zs) + 14 * SO);
  let a = { x: pos.x + Math.max(...xs), z }, b = { x: pos.x + Math.min(...xs), z }; if (S3(a.x, 0, a.z).x < S3(b.x, 0, b.z).x) [a, b] = [b, a];   // a＝画面の右の端（メジャー君が立つ）、b＝左の端（爪が掛かる）
  const off = 0.4 * L.mhW * 0.86 * camW / W * Math.sign(a.x - b.x);   // テープの出口（体の左）が、ちょうど端に来る所に立つ
  wm = { t0: clock, a, b }; mjGo({ x: a.x + off, y: 0, z: a.z }, -1); mjs.noStub = true; Wd.widthDone = true; return true;
}
function stepWidth() {
  if (!wm) { if (top === 'oku' && os === 'rest' && place?.done != null && !Wd.widthDone && !atParcel() && !sk && !picked && !counting && clock - place.done > 2.4 && !mjs.one) startWidth(); return; }
  if (top !== 'oku' || os !== 'rest' || !place) { wm = null; mjHome(); return; }
  const t = clock - wm.t0, pt2 = prevClock - wm.t0, e = S3(wm.b.x, 0.6, wm.b.z), k = easeOut(clamp((t - 0.5) / 0.3, 0, 1)) * (1 - easeIn(clamp((t - 3.9) / 0.22, 0, 1)));
  if (pt2 < 0.5 && t >= 0.5) { mjDo('shoot', { from: 0.42, dur: 0.5 }); SND.zip(0.18); } if (pt2 < 0.8 && t >= 0.8) { SND.latch(); kick = 0.6; } if (pt2 < 3.9 && t >= 3.9) SND.zip(0.2);
  if (k > 0.01 && mjs.outK > 0.8) Object.assign(tape, { on: true, ex: lerp(L.tail.x, e.x, k), ey: lerp(L.tail.y, e.y, k), world: new THREE.Vector3(wm.b.x, 0, wm.b.z) });
  if (pt2 < 4.15 && t >= 4.15) mjHome(); if (t >= 4.7) wm = null;
}
function land(wave, quiet = false) {   // quiet＝音と反応なしで置く（場面をまっすぐ移る時）
  panTo = null;
  if (mjs.view === 'q') { mjs.view = null; mjs.vtilt = 0; carryX = null; if (mjs.out && top === 'oku') mjHome(); }   // 乗って来たメジャー君は、帯へ跳んで戻る
  os = 'rest'; pos.y = 0; if (!quiet) { landFlash = 1; kick = 1; SND.thump(1); SND.don(); }
  const list = insideAt(pos.x, pos.z); setInside(list, wave); shown = wave ? 0 : list.length; if (!wave) pulse = 1;
  poked = pokedOf(list, pos.x, pos.z); setPokes(poked, pos.x, pos.z); if (poked.length) setTimeout(() => SND.bofu(), 120);
  place = { station: nearStation(pos.x, pos.z)?.name ?? null, n: list.length, t: clock, done: wave ? null : clock, prevBest: best, houses: 0, apts: 0, tallest: 0 }; best = Math.max(best, list.length);
  for (const i of list) { const u = usageOf(i); if (u === 'house') place.houses++; else if (u === 'apt') place.apts++; } for (const i of poked) place.tallest = Math.max(place.tallest, Wd.bh[i]);
  if (!wave && !quiet) mjReact(place);
}

function step(dt) {
  clock += dt; kick = Math.max(0, kick - dt * 5); pulse = Math.max(0, pulse - dt * 4); countPulse = Math.max(0, countPulse - dt * 4.5); landFlash = Math.max(0, landFlash - dt * 2.2);
  tape.on = false; tape.world = null; tape.label = null;
  if (menu) { lastInput = clock; intro.t0 += dt; if (tm && tm.st === 'home') tm.t0 += dt; if (menu.kind !== 'I' && !chipsOn()) menu = null; }
  if (!chipsSeen && clock > 1.2) chipsSeen = clock;   // 札は、はじめから出す（最初の結果を待たない）
  mapK = clamp(mapK + (atTown() ? dt / 1.1 : -dt / 0.9), 0, 1);
  slabG.visible = !!pile.slab && showing();
  stepSk();

  if (atDome()) {
    if (clock > 1.5) { ensureTiles(city, HOME.x, HOME.z, 560, 18, 4); if (fs === 'result') ensureTiles(city, stations[0].x, stations[0].z, 520, 18, 4); }   // 「置く」に替えた時に地図がぼけないよう、先に読んでおく
    if (fs === 'ret') {   // 本物の場所へ戻る
      const r = ret, k = clamp((clock - r.t0) / (r.far ? 1.05 : 0.35), 0, 1), e = ease(k);
      pos.x = lerp(r.from.x, HOME.x, e); pos.z = lerp(r.from.z, HOME.z, e); pos.y = lerp(r.from.y, 0, e) + (r.far ? Math.sin(Math.PI * k) * 80 * SO : 0); pos.tilt = 0; solidK = lerp(r.k0, 1, ease(clamp((k - 0.35) / 0.6, 0, 1)));
      if (r.far) { const hk = S3(pos.x, pos.y + TOPH() + 3, pos.z); Object.assign(tape, { on: true, ex: hk.x, ey: hk.y }); }
      if (k >= 1) { pos.x = HOME.x; pos.z = HOME.z; pos.y = 0; solidK = 1; if (r.far) { landFlash = 1; SND.thump(0.9); kick = 1; } if (top === 'tsumu') { farVeil = 1; tsumuHome(r.autoAt ?? WAIT); } else if (top === 'menseki') { farVeil = 1; mensekiHome(r.autoAt ?? WAIT); } else homeIntro(true, r.autoAt ?? WAIT); }
    } else if (top === 'tsumu') tsumuStep();
    else if (top === 'menseki') mensekiStep();
    else if (fs === 'home') {
      const c = clock - intro.t0, pc = prevClock - intro.t0;
      if (pull) { const hit = hitDome(pull.x, pull.y), g = hit ? new THREE.Vector3(hit.x, 0, hit.z) : groundAt(pull.x, pull.y), S = groundAt(L.tail.x, L.tail.y), m = Math.hypot(g.x - S.x, g.z - S.z), u = Math.floor(m / 10); if (u !== pull.u) { pull.u = u; SND.click(u); } Object.assign(tape, { on: true, ex: pull.x, ey: pull.y, world: hit ?? g, label: fmt(m) }); pull.over = !!hit; }
      else if (retract) { const k = (clock - retract.t0) / 0.2; if (k >= 1) retract = null; else Object.assign(tape, { on: true, ex: lerp(retract.ex, L.tail.x, easeOut(k)), ey: lerp(retract.ey, L.tail.y, easeOut(k)) }); }
      else if (autoShoot) { const k = (clock - autoShoot.t0) / autoShoot.dur, p = S3(HOME.x, TOPH() * 0.93, HOME.z); if (k >= 0) Object.assign(tape, { on: true, ex: lerp(L.tail.x, p.x, easeOut(k)), ey: lerp(L.tail.y, p.y, easeOut(k)) }); if (k >= 1) startShow(); }
      else if (!measured && c >= intro.m0 && c < intro.m2 + 0.25) { const p = S3(housePos.x, housePos.y + unit.hh, housePos.z), k = c < intro.m1 ? easeOut((c - intro.m0) / (intro.m1 - intro.m0)) : c < intro.m2 ? 1 : 1 - easeOut((c - intro.m2) / 0.25); Object.assign(tape, { on: true, ex: lerp(L.tail.x, p.x, k), ey: lerp(L.tail.y, p.y, k) }); }
      if (!measured && pc < intro.m1 && c >= intro.m1) { measured = true; kick = 1; SND.latch(); }
      if (pc < intro.m0 && c >= intro.m0) SND.click(3);
      if (pc < intro.m2 && c >= intro.m2 && !pull) { measured = true; SND.zip(0.2); }
      if (!pull && !autoShoot && !retract && c >= intro.auto && clock - lastInput >= Math.min(4, intro.auto) && (!intro.first || clock - (mjs.ptrT ?? -1e9) >= 4) && !noShow(unit)) autoShoot = { t0: clock, dur: 0.55 };   // 何もしなければ自分でやる。最初の画面では、マウスが動いている間は始めない（探している人の手元で急に始めない）
    }
    if ((fs === 'show' || fs === 'result') && ov) { const t = ts(); ovStep(t, prevTs); if (fs === 'show' && t >= ov.T.ui + 0.4) fs = 'result'; prevTs = t; }
    else if (fs === 'show' || fs === 'result') {
      const t = ts(), p = prevTs, T = pile.T, ev = (te, fn) => { if (p < te && t >= te) fn(); };
      ev(T.pop, () => { SND.pop(); kick = 1; }); ev(0.8, () => SND.whoosh(0.6, true)); ev(T.sq0, () => { SND.squeeze(); kick = 0.8; }); ev(T.sq1, () => SND.boing()); ev(T.cut, () => { SND.slice(); kick = 1; }); ev(T.slam, () => { SND.don(); kick = 1; mjDo('surprise', { from: 0.25, dur: 1.3 }); }); ev(T.band, () => mjDo('shoot', { from: 0.42, dur: 0.5 })); ev(T.band + 0.7, () => { mjDo('smile', { dur: 2.2 }); mjSay(MJ_LINES.furu(bigNum() + ' ' + unit.ctr + '分')); if (ACT) mjLens(bigNum(), 1.6); });   // ものさしはメジャー君のテープ：撃ち出して、赤い印が立ったら一言 ev(T.fracLand, () => SND.thump(0.8)); ev(T.band, () => SND.zip(0.35));
      const n = Math.min(landedAt(t), NW);
      if (n > landedPrev) { const dn = n - landedPrev;
        if (landedPrev < 100 && n >= 100) { SND.mile(false); countPulse = 1; kick = 0.7; } if (landedPrev < 1000 && n >= 1000) { SND.mile(true); countPulse = 1; kick = 1; }
        if (n > NW - 5 || NW <= 12) { SND.thump(0.75); SND.koto(n, 0.8); countPulse = Math.max(countPulse, 0.6); kick = Math.max(kick, 0.5); } else if (n <= 5 || (dn <= 1 && t < 2.6)) { SND.koto(n); countPulse = Math.max(countPulse, 0.4); } else { rushAcc += dn; if (clock - rushT > 0.05) { SND.rush(rushAcc, n / NW); rushAcc = 0; rushT = clock; } }
        landedPrev = n; }
      poseLid(t); if (pile.slab) slabStep(t, T, ev); else { updateHouses(t); poseFrac(t); if (ACT) rideStep(t, T, n, ev); }
      if (t < T.lidOut - 0.25) { const pS = toScreen(lid.localToWorld(_v2.copy(lidHook))), k = t < 1.0 ? 1 : 1 - easeOut((t - 1.0) / 0.2); Object.assign(tape, { on: k > 0.02, ex: lerp(L.tail.x, clamp(pS.x, -200, W + 200), k), ey: lerp(L.tail.y, clamp(pS.y, -300, H), k) }); }
      else if (!ACT && !pile.slab && pile.push && t >= pile.push.s1 - 0.25 && t < pile.push.tP + 0.15) { const Pp = pile.push, q = pushPose(t), tp = S3(pile.xyz[Pp.i * 3], q.top, pile.xyz[Pp.i * 3 + 2]), k = t < Pp.s1 ? easeOut((t - Pp.s1 + 0.25) / 0.25) : t > Pp.tP ? 1 - (t - Pp.tP) / 0.15 : 1; Object.assign(tape, { on: k > 0.02, ex: lerp(L.tail.x, tp.x, k), ey: lerp(L.tail.y, tp.y, k) }); }   // 今までの動き：テープで押し込む
      else if (!ACT && !pile.slab && t >= T.sq0 - 0.25 && t < T.slam) { const tp = S3(pile.fracPos.x, pile.fracPos.y + unit.hh * fracG.scale.y, pile.fracPos.z), k = t < T.sq0 ? easeOut((t - (T.sq0 - 0.25)) / 0.25) : t < T.cut + 0.05 ? 1 : 1 - easeOut((t - T.cut - 0.05) / 0.15); Object.assign(tape, { on: k > 0.02, ex: lerp(L.tail.x, tp.x, k), ey: lerp(L.tail.y, tp.y, k) }); }
      if (fs === 'show' && t >= T.ui + 0.4) fs = 'result'; prevTs = t;
    }
  } else {
    if (os === 'prep') {   // 山が上へ抜けて消える → ふたが戻る → 線だけの殻になって吊られる
      const t = clock - prepT0, had = clearT0 != null;
      if (had) { const k = clamp(t / 0.6, 0, 1); if (k < 1) updateHouses(ts(), Math.max(k, 1e-4)); else pile.im.visible = false; fracG.visible = false; poseLid(1e9, clamp((t - 0.45) / 0.35, 0, 1) + clamp((t - 0.8) / 0.4, 0, 1)); if (prevClock - prepT0 < 0.8 && t >= 0.8) { SND.pop(); kick = 1; } }
      else poseLid(0);
      hero.visible = t < 0.25;
      if (t >= (had ? 1.25 : 0.5)) { clearT0 = null; pile.im.visible = false; poseLid(0); os = 'rest'; if (lastPlace?.st) goStation(lastPlace.st); else { const s = (lastPlace && stations.find((q) => q.name === lastPlace.name)) || stations[0]; startMove(lastPlace && lastPlace.x != null && !lastPlace.name ? { x: lastPlace.x, z: lastPlace.z } : s, lastPlace && lastPlace.x != null && !lastPlace.name ? 'さっきの場所へ' : stn(s.name) + 'へ'); } }
    }
    if (os === 'move') {
      const m = move, t = clock - m.t0, a = m.shoot, b = a + m.lift, c = b + m.carry, d = c + m.lower, HL = 92 * SO;
      if (prevClock - m.t0 < a && t >= a) { SND.latch(); SND.reel(m.lift * 0.8, true); kick = 0.8; }
      if (prevClock - m.t0 < c && t >= c) SND.reel(m.lower * 0.9, false);
      solidK = TG.dome ? lerp(m.k0, 0, ease(clamp((t - a * 0.5) / (m.lift * 0.8), 0, 1))) : t < c ? lerp(m.k0, 1, clamp(t / a, 0, 1)) : 1 - ease(clamp((t - c) / m.lower, 0, 1));   /* 12-02：東京ドームでない物は、運ぶ間は中の詰まった形のまま（吊っている物が見えるように）。下ろす時に殻へ */
      if (t < a) { pos.y = 0; pos.tilt = 0; }
      else if (t < b) { pos.y = HL * outBack((t - a) / m.lift, 1.25); pos.tilt = 0; }
      else if (t < c) { const k = ease((t - b) / m.carry); pos.x = lerp(m.from.x, m.to.x, k); pos.z = lerp(m.from.z, m.to.z, k); pos.y = HL + Math.sin((t - b) * 3.1) * 2.5; pos.tilt = -Math.sin(Math.PI * clamp((t - b) / m.carry, 0, 1) * 2) * rad(5.5); }
      else if (t < d) { pos.x = m.to.x; pos.z = m.to.z; pos.y = HL * (1 - easeIn((t - c) / m.lower)); pos.tilt = 0; }
      else { pos.x = m.to.x; pos.z = m.to.z; move = null; solidK = 0; land(true); if (!firstDone) firstDone = clock; }
      if (os === 'move' && ACT && mjv) carryRide(); else if (os === 'move') { const hk = S3(pos.x, pos.y + TOPH() + 3, pos.z), k = easeOut(t / m.shoot); Object.assign(tape, { on: true, ex: lerp(L.tail.x, hk.x, k), ey: lerp(L.tail.y, hk.y, k) }); }
    }
    if (os === 'far') {   // 別の街の駅へ：吊り上げる → 紙の幕 → （街を読む）→ 幕が開いて下ろす
      const f = far, t = clock - f.t0, a = 0.35, lift = 1.15, HL = 92 * SO;
      if (prevClock - f.t0 < a && t >= a) { SND.latch(); SND.reel(lift * 0.8, true); kick = 0.8; }
      if (f.t1 == null) {
        solidK = TG.dome ? lerp(f.k0, 0, ease(clamp((t - a * 0.5) / (lift * 0.8), 0, 1))) : lerp(f.k0, 1, clamp(t / a, 0, 1)); pos.y = t < a ? 0 : HL * outBack((t - a) / lift, 1.25) + (t > a + lift ? Math.sin((t - a - lift) * 3.1) * 2.5 : 0);
        if (t > a + lift * 0.7) farVeil = Math.min(1, farVeil + dt / 0.4);
        if (t >= a + lift + 0.7 && f.res) {
          f.t1 = clock;
          if (f.res.status === 'ok') { setWorld(f.res.world); pos.x = f.tg.x; pos.z = f.tg.z; pos.y = HL; camT.set(pos.x, 0, pos.z); ensureTiles(Wd, pos.x, pos.z, 700, 16); ensureTiles(Wd, pos.x, pos.z, 540, 18); }
          else { if (f.res.status === 'nodata' && f.tg.st) { const st0 = f.tg.st; findNearby(st0).then((sg) => { if (sg && notice?.st === st0) { notice.sug = sg; notice.t0 = clock; } }).catch(() => {}); }
            notice = { st: f.tg.st, t0: clock, text: f.res.status === 'nodata' ? 'この町は、まだ国の 3D 地図に載っていません' : f.res.status === 'aborted' ? (f.res.message === 'timeout' ? '時間がかかりすぎたので、やめました（回線が混んでいるかもしれません）' : 'やめました') : '読めませんでした（' + String(f.res.message || '').slice(0, 40) + '）' }; toast = { t0: clock, text: notice.text }; pos.x = f.from.x; pos.z = f.from.z; }
        }
      } else {
        const td = clock - f.t1; solidK = TG.dome ? 0 : 1 - ease(clamp((td - 0.5) / 0.95, 0, 1)); if (td > 0.3) farVeil = Math.max(0, farVeil - dt / 0.5);
        if (prevClock - f.t1 < 0.5 && td >= 0.5) SND.reel(0.85, false);
        pos.y = HL * (1 - easeIn((td - 0.5) / 0.95));
        if (td >= 1.45) { far = null; if (pickView()) { os = 'rest'; pos.y = 0; pos.tilt = 0; unplace(); mjHome(); if (Wd.kind === 'town') lastPlace = { st: Wd.st }; } else { land(true); if (!firstDone) firstDone = clock; } }   // 地図で選ぶだけの間は、着いても置かない・数えない
      }
      if (os === 'far' && ACT && mjv) carryRide(); else if (os === 'far' && !pickView()) { const hk = S3(pos.x, pos.y + TOPH() + 3, pos.z), k = easeOut(t / a); Object.assign(tape, { on: true, ex: lerp(L.tail.x, clamp(hk.x, -100, W + 100), k), ey: lerp(L.tail.y, clamp(hk.y, -200, H), k) }); }
    } else farVeil = Math.max(0, farVeil - dt / 0.5);
    if (os === 'drag') { pos.y = lerp(pos.y, 16, 1 - Math.exp(-dt * 14)); const list = insideAt(pos.x, pos.z); if (list.length !== inside.length) { SND.click(list.length % 40); pulse = Math.max(pulse, 0.35); } setInside(list, false); shown = list.length; }
    if (os === 'drop') { dropT += dt; pos.y = 16 * (1 - easeIn(dropT / 0.2)); if (dropT >= 0.2) land(false); }
    if ((os === 'drag' || os === 'drop') && ACT && mjv) carryRide(); else if (os === 'drag' || os === 'drop') { const hk = S3(pos.x, pos.y + TOPH() + 3, pos.z); Object.assign(tape, { on: true, ex: hk.x, ey: hk.y }); }
    if (os !== 'rest' || top !== 'oku') panTo = null;   // ドームが動く・場面が替わる時は、ドームの所を見るのに戻す
    if (os !== 'drag' && os !== 'drop') { const k = 1 - Math.exp(-dt * (panTo ? 14 : os === 'move' ? 4.2 : 2.2)), wrap = top === 'nazoru' && nz && (nz.st === 'wrap' || nz.st === 'result'), g = top === 'nazoru' && (nz?.st === 'draw' || nz?.st === 'len' || treeSt()) && nz.cam ? nz.cam : wrap ? { x: pos.x + Math.sin(rad(orb.az)) * 36 * SO, z: pos.z - Math.cos(rad(orb.az)) * 36 * SO } : panTo ?? pos; camT.x = lerp(camT.x, g.x, k); camT.z = lerp(camT.z, g.z, k); }   // なぞっている間は、最後に打った点の方へ寄る
    camW = lerp(camW, (camWOver ?? (treeSt() ? nz.w / (pickView() ? 1 : SO) : os === 'move' || os === 'prep' || (os === 'far' && far.t1 == null) ? 640 : top === 'nazoru' && nz && (nz.st === 'wrap' || nz.st === 'result') ? 580 : 500) * (pickView() ? 1 : SO)) * orb.zoom, 1 - Math.exp(-dt * (clock - zoomT < 0.8 ? 10 : 1.8)));   // 輪で寄る時は、すぐ効かせる。地図で選ぶだけの間は、測りたい物の大きさによらず街の広さで
    if (orb.to) { const k = 1 - Math.exp(-dt * 7); orb.az = lerp(orb.az, 180, k); orb.el = lerp(orb.el, 50, k); orb.zoom = lerp(orb.zoom, 1, k); if (!orbMoved()) { orb.az = 180; orb.el = 50; orb.zoom = 1; orb.to = null; } }
    ensureTiles(Wd, camT.x, camT.z, 540, 18, 12); if (camW > 900) ensureTiles(Wd, camT.x, camT.z, camW * 0.75, 16, 6);   // 広く引いた時（長い道・スカイツリーを並べる絵）は、粗い地図で外まで埋める
    { const pi = os === 'rest' && picked ? picked.i : -1; if (pi !== pickSet) setPick(pi); }
  }
  // 黄色の広がりと、数え上げ（置く）
  let n = 0, changed = false;
  for (const i of active) { const on = tOn[i] <= clock ? 1 : 0; if (on) n++; const v = cur[i] + clamp(on - cur[i], -dt * 7, dt * 7); if (v !== cur[i]) { cur[i] = v; selData[i * 4] = Math.round(v * 255); changed = true; } if (!on && v <= 0 && tOn[i] === Infinity) active.delete(i); }
  if (changed) selTex.needsUpdate = true;
  pointStep();
  if (counting) { if (n > shown) { if (n - shown <= 2) SND.koto(n, 0.6); else SND.rush(n - shown, n / Math.max(counting.n, 1)); pulse = Math.max(pulse, 0.3); } shown = n; if (ACT && !counting.foc && clock >= counting.end) { counting.foc = 1; mjDo('focus', { dur: 0.5 }); }
    if (clock >= counting.end + (ACT ? 0.55 : 0.12)) { if (ACT) { mjLens(fmt(inside.length), 1.4); if (inside.length >= 100) mjs.pant = clock + 1.8; } counting = null; shown = inside.length; pulse = 1; kick = 1; SND.don(); if (place) { place.done = clock; mjReact(place); } } }
  else if (top === 'oku' && os === 'rest') shown = inside.length;
  if (atDome()) { farVeil = Math.max(0, farVeil - dt / 0.6); if (pickSet >= 0) setPick(-1); }
  stepWidth(); nzStep(); nzRunStep(); nzK = clamp(nzK + (top === 'nazoru' && nz && (nz.st === 'draw' || nz.st === 'len') ? 1 : -1) * dt / 0.5, 0, 1); treeK = clamp(treeK + (treeSt() ? 1 : -1) * dt / 1.3, 0, 1);
  city.mesh.visible = Wd === city && (atTown() || (TG.dome && !(top === 'tsumu' && fs === 'tsumu') && !(top === 'menseki' && fs === 'menseki') && !(top === 'furu' && fs === 'home' && stillOf(unit)?.why === 'tall') && !(top === 'furu' && (fs === 'home' || fs === 'show' || fs === 'result') && (overOf(unit) || bigRuler())))); domeStatic.visible = !TG.dome && Wd === city && atTown();   // 12-05：ものさしの方が大きい時（押し込む見せ場）・ものさしが大きい時（街の建物に埋もれる）は、紙の上で
  if (wantNazoru && top === 'oku' && os === 'rest' && place?.done != null && clock - place.done > 0.6) enterNazoru();
  applySolid();
  mjStep(dt);
  prevClock = clock;
}

let shadowKey = '';
// 霧の始まりの下限（12-05）：カメラから、見ている点まで＋見ている物の広がり。東京ドームの前の場面だけ（駅の街は今まで通り、遠くの街を霧でぼかす）
function fogFloor() {
  if (!atDome()) return 0;
  const d = lastPose.pos.distanceTo(lastPose.tgt), hu = Math.max(unit.d, unit.w) / 2, sep = Math.hypot(housePos.x - HOME.x, housePos.z - HOME.z);
  let ext = Math.max(RMAX, sep + hu + (top === 'tsumu' ? 34 * SR : 0), TOPH(), unit.h, unit.hh);
  if (top === 'furu' && pile?.slab) { const S = pile.slab; for (const q of S.line) ext = Math.max(ext, Math.hypot(q.x - HOME.x, q.z - HOME.z) + Math.max(unit.d, unit.w)); }   // 板にする時に待っている棟のかたまり
  if (top === 'furu' && ov) ext = Math.max(ext, ov.up + ov.TH);
  return (d + ext) * 1.08;
}
function render() {
  updateCamera();
  cBg.copy(cPaper).lerp(cSky, mapK); scene.fog.color.copy(cBg); const FS = (TG.ward ? RMAX / 120 : Math.max(1, SR, DH / 200, atDome() ? Math.max(unit.h, unit.hh) / 200 : 0, atDome() ? Math.max(unit.d, unit.w) / (2 * RM0) : 0)) * lerp(1, 1.8, ease(treeK)); scene.fog.near = lerp(620, 900, mapK) * FS * fogK; scene.fog.far = lerp(1700, 2600, mapK) * FS * fogK;
  { const fd = fogFloor(); if (fd > scene.fog.near) { scene.fog.near = fd; scene.fog.far = Math.max(scene.fog.far, fd * 1.9); } }   // 12-05：見ている物（測りたい物・ものさし・積んだ山）は、どんなに引いても霧に入れない
  { const cf = TG.ward ? 60000 : Math.max(8000, scene.fog.far * 1.15), cn = TG.ward ? 400 : Math.max(5, cf / 1600); if (camera.far !== cf || camera.near !== cn) { camera.far = cf; camera.near = cn; camera.updateProjectionMatrix(); } }   // 遠くまで写す時は、手前の限りも遠くへ（深さの細かさを保つ。紙の床と地図が 8 cm しか離れていない）
  veil.visible = mapK < 0.995; veil.material.opacity = 1 - ease(mapK);
  // 影は、ドーム・ふた・光の的が動いた時だけ描き直す（建物は動かないので）
  const sk = [pos.x, pos.y, pos.z, pos.tilt, landFlash, lid.position.x, lid.position.y, lid.quaternion.w, lid.scale.y, sun.target.position.x, sun.target.position.z].map((v) => v.toFixed(2)).join() + (lid.visible ? 'L' : '') + (solidK > 0.5 ? 'S' : '') + hero.visible + unit.key + Wd.key + TG.key + shapeKey + city.mesh.visible + domeStatic.visible + (top === 'tsumu' || top === 'menseki' ? clock : '') + (pile?.slab && top === 'furu' && fs !== 'home' ? Math.min(ts(), pile.T.res1 + 1).toFixed(2) : '') + (treeSt() && nz.st === 'tree' ? clock : '');   // スカイツリーが倒れる間も、影を作り直す   // 板の見せ場は、箱が動く・消えるたびに影を作り直す（前は、消えた箱の影が結果の絵に残っていた）
  if (sk !== shadowKey || clock < 1.2) { shadowKey = sk; renderer.shadowMap.needsUpdate = true; }
  renderer.setRenderTarget(rtColor); renderer.setClearColor(cBg, 1); renderer.clear(); renderer.render(scene, camera);
  const fog = scene.fog; scene.fog = null; scene.overrideMaterial = gMat;
  const vis = [shellRoof, shellWall, ghostRoof, ghostWall, ...solid, ...treeGhosts, ...ovGlass].map((m) => [m, m.visible]); for (const m of ovGlass) m.visible = false; for (const m of treeGhosts) m.visible = false; shellRoof.visible = shellWall.visible = ghostRoof.visible = ghostWall.visible = false; for (const m of solid) m.visible = solidK > 0.5 && m.visible;
  gMat.uniforms.uPxPerM.value = (glc.height / 2) / Math.tan(rad(camera.fov) / 2);
  renderer.setRenderTarget(rtG); renderer.setClearColor(new THREE.Color(0.5, 0.5, 0), 1); renderer.clear(); renderer.render(scene, camera);
  scene.overrideMaterial = null; scene.fog = fog; for (const [m, v] of vis) m.visible = v;
  const u = compMat.uniforms;
  u.tColor.value = rtColor.texture; u.tG.value = rtG.texture; u.tDepth.value = rtG.depthTexture; u.uTexel.value.set(1 / glc.width, 1 / glc.height); u.uR.value = PR * 0.72; u.uEdge.value = OUTLINE ? 1 : 0;
  u.uFade.value.set(Math.max(lerp(520, 700, mapK) * FS * fogK, scene.fog.near * 0.84), Math.max(lerp(1350, 1900, mapK) * FS * fogK, scene.fog.far * 0.8));   // 線の消え始めも、霧と一緒に遠くへ（撮影用の fogK。前は、引いた絵で建物の線が消えていた）
  u.uNear.value = camera.near; u.uFar.value = camera.far; u.uVeil.value = Math.max(1 - ease(clamp((clock - 0.15) / 1.0, 0, 1)), ease(farVeil));
  renderer.setRenderTarget(null); renderer.render(quadScene, quadCam);
  drawUI();
  // 本物の入力欄を、描いた欄の上に重ねる（置くの時だけ）
  const showQ = (top === 'oku' || top === 'nazoru') && L.q; qEl.style.display = showQ ? 'block' : 'none';
  if (showQ) { const r = uic.getBoundingClientRect(), k = r.width / W; Object.assign(qEl.style, { left: r.left + (L.q.x + 2) * k + 'px', top: r.top + (L.q.y + 2) * k + 'px', width: (L.q.w - 4) * k + 'px', height: (L.q.h - 4) * k + 'px', fontSize: 13 * k + 'px' }); }
}

// ====== 9. 入力 ======
const pt = (e) => { const r = uic.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
const inMascot = (p) => { const G = mjGeom(); return p.x > G.mcx - G.mw / 2 - 12 && p.x < G.mcx + G.mw / 2 + 12 && p.y > G.fy - G.mh - 10 && p.y < Math.min(L.by, G.fy) + 4; };
let down = null, orbit = null, wantNazoru = false;
// 指 2 本（スマホ）：つまむ＝寄る・引く、ひねる＝回す、2 本そろえて上下＝傾ける、2 本で引く＝地図を動かす（置く）。PC の輪・右ボタンと同じ所が、同じ場面で動く
const TOUCH = LITE, TAPK = TOUCH ? 1.6 : 1;   // 指はマウスより揺れるので、押した・引いたの見分けをゆるめる
const ptrs = new Map();   // 今ふれている指（pointerId → 画面の点）
let prim = null, pinch = null, pinchAfter = false;   // prim＝1 本目の指。pinchAfter＝2 本指の後、残った指は離すまで何もしない（地図が跳ばないように）
const pinchPts = () => { const p = ptrs.get(pinch.ids[0]), q = ptrs.get(pinch.ids[1]); return { p, q, d: Math.max(Math.hypot(q.x - p.x, q.y - p.y), 1), a: Math.atan2(q.y - p.y, q.x - p.x), m: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 } }; };
function pinchBase() { const T = pinchPts(); Object.assign(pinch, { d0: T.d, a0: T.a, m0: T.m, p0: { ...T.p }, q0: { ...T.q }, zoom0: orb.zoom, az0: orb.az, el0: orb.el, g0: groundAt(T.m.x, T.m.y), aOff: 0 }); }
function pinchStart() {
  if (pull) { retract = { t0: clock, ex: pull.x, ey: pull.y }; pull = null; }   // 1 本目の指で始めていた事（テープを引く・地図を引く）はやめる
  drag = null; orbit = null; down = null; pinchAfter = false;
  pinch = { ids: [...ptrs.keys()].slice(0, 2), mode: null }; pinchBase(); orb.to = null; lastInput = clock;
}
function pinchMove() {
  const T = pinchPts(); lastInput = clock;
  if (!atTown()) return;   // 東京ドームの前の場面は、PC と同じく見る向きが決まっている
  if (!pinch.mode) {   // 動き出しで決める：2 本そろえて上下なら傾ける。ほかは、つまむ・ひねる・引く
    const dp = { x: T.p.x - pinch.p0.x, y: T.p.y - pinch.p0.y }, dq = { x: T.q.x - pinch.q0.x, y: T.q.y - pinch.q0.y }, mv = Math.max(Math.hypot(dp.x, dp.y), Math.hypot(dq.x, dq.y));
    if (mv < 10) return;
    const vert = (v) => Math.abs(v.y) > Math.abs(v.x) * 1.4;
    pinch.mode = os === 'rest' && dp.y * dq.y > 0 && vert(dp) && vert(dq) && Math.abs(T.d - pinch.d0) < mv * 0.5 ? 'tilt' : 'map';
    pinchBase(); return;   // 決めた所から測り直す（動き出しの 10 px で跳ばない）
  }
  if (pinch.mode === 'tilt') { orb.el = clamp(pinch.el0 + (T.m.y - pinch.m0.y) * 0.2, 28, 84); return; }   // 上へ＝寝かせる、下へ＝真上から（PC の右ボタンで引くのと同じ向き）
  const z = clamp(pinch.zoom0 * pinch.d0 / T.d, 0.3, 2.4); camW *= z / orb.zoom; orb.zoom = z; zoomT = clock;   // 広げる＝寄る。すぐ効かせる
  if (os === 'rest') {
    let da = T.a - pinch.a0; da = Math.atan2(Math.sin(da), Math.cos(da));
    if (!pinch.aOff && Math.abs(da) > rad(14)) pinch.aOff = Math.sign(da) * rad(14);   // 少しひねっただけでは回さない（つまむ間に向きが揺れないように）
    if (pinch.aOff) orb.az = pinch.az0 - (da - pinch.aOff) * 180 / Math.PI;   // 指を時計回りにひねると、街も時計回り
  }
  updateCamera();
  if (top === 'oku' && os === 'rest') panBy(pinch.g0, T.m);   // 2 本の指の間にあった地面が、指についてくる
}
// 指を離した・取り消された時：2 本指の分と、2 本目の指の分はここで済ませる（true＝ほかは何もしない）
function ptrEnd(id) {
  const had = ptrs.delete(id);
  if (pinch) { if (pinch.ids.includes(id)) { pinch = null; pinchAfter = ptrs.size > 0; } return true; }
  if (pinchAfter) { if (!ptrs.size) pinchAfter = false; return true; }
  return had && id !== prim;   // 2 本目の指（ドームを引いている間に置いた指など）
}
function act(h) {
  if (h.id === 'skStart') { startSk(); return; }   // 敷地に東京ドームを敷く（4e）
  if (h.id === 'actT') { ACT = !ACT; if (mjs.out && top !== 'nazoru') mjHome(); mjs.view = null; toast = { t0: clock, text: 'メジャー君の動き：' + (ACT ? '新しい動き' : '今までの動き') }; return; }
  if (h.id === 'chip') { menu = { kind: h.data, t0: clock }; return; } if (h.id === 'info') { menu = { kind: 'I', t0: clock }; return; }
  if (h.id === 'mT') return applyT(h.data); if (h.id === 'mU') return applyU(h.data); if (h.id === 'mTower') return void chooseTower(h.data); if (h.id === 'mWard') return void chooseWard(); if (h.id === 'mReset') return resetAll(); if (h.id === 'mPick') return goPick(h.data);
  if (h.id.startsWith('tab_')) { const r = pickRole; pickRole = null;
    if (r?.from) { if (h.id === 'tab_' + r.from) { r.role = null; pickBack(r); return; }   // 地図で選ぶだけの間に、来たタブを押した：やめると同じ
      if (h.id === 'tab_oku' || h.id === 'tab_nazoru') { land(false, true); if (!firstDone) firstDone = clock; } else pickHome(); } }   // ほかのタブ：置く・なぞるは見ている所にドームを置いてから、東京ドームの前へは飛ばずに
  if (h.id === 'pickCancel') { const r = pickRole; pickRole = null; picked = null; if (r) r.role = null; pickBack(r); return; }   // やめる：来た場面へ、前の物のまま戻る
  if (h.id === 'pickU') { if (top !== 'oku' || os !== 'rest') return; const r = pickRole, u = picked?.u ?? unitFromBuilding(h.data); pickRole = null; if (!(r?.from ? pickBack(r, u) : enterFuru(u, WAIT))) pickRole = r; return; } if (h.id === 'mPreset') return void runPreset(h.data);
  if (TG.only === 'tsumu' && (h.id === 'toOku' || (h.id.startsWith('tab_') && h.id !== 'tab_tsumu'))) { if (fs === 'ret') return; setTarget(TG.prev ?? DOME_T); toast = { t0: clock, text: 'LOD2 の建物は高さで比べます。測りたい物を' + tShort() + 'に戻した' }; }
  if (TG.only === 'menseki' && (h.id === 'toOku' || (h.id.startsWith('tab_') && h.id !== 'tab_menseki'))) { if (fs === 'ret') return; setTarget(TG.prev ?? DOME_T); toast = { t0: clock, text: '区まるごとは面積で比べます。測りたい物を' + tShort() + 'に戻した' }; }
  if (unit.only === 'tsumu' && (h.id === 'toOku' || (h.id.startsWith('tab_') && h.id !== 'tab_tsumu' && !(h.id === 'tab_menseki' && unit === DOME_U)))) { if (fs === 'ret') return; setUnit(SAMPLE, 'furu'); }   // LOD2・東京ドームのものさしは、対象タブ以外へ移る時に戻す
  // タブを押したときは待機画面で止め、右下の実行ボタン（降らせる ▶ / 敷く ▶ / 積む ▶）で開始する
  if (h.id === 'tab_furu') { if (atTown()) { if (os === 'rest') { nzLeave(); enterFuru(null, WAIT); } } else if (top !== 'furu' && fs !== 'ret') { tsumuClear(); mensekiClear(); top = 'furu'; buildHero('furu'); startBlend(1.0); homeIntro(true, WAIT); } }
  else if (h.id === 'tab_tsumu') { if (atTown()) { if (os === 'rest') { nzLeave(); enterFuru(null, WAIT, 'tsumu'); } } else if (top !== 'tsumu' && fs !== 'ret') { mensekiClear(); farVeil = 1; startBlend(1.0); tsumuHome(WAIT); } }
  else if (h.id === 'tab_menseki') { if (atTown()) { if (os === 'rest') { nzLeave(); enterFuru(null, WAIT, 'menseki'); } } else if (top !== 'menseki' && fs !== 'ret') { tsumuClear(); farVeil = 1; startBlend(1.0); mensekiHome(WAIT); } }
  else if (h.id === 'msGo') { if (top === 'menseki' && ms?.st === 'home') { ms.st = 'show'; ms.t0 = clock; ms.prev = -1e-6; SND.click(8); } }
  else if (h.id === 'tsGo') { if (top === 'tsumu' && tm?.st === 'home') { tm.st = 'show'; tm.t0 = clock; tm.prev = -1e-6; SND.click(8); } }
  else if (h.id === 'msAgain') { mjHome(); mensekiHome(0.45); }
  else if (h.id === 'tab_oku' || h.id === 'toOku') { if (top === 'nazoru') nzLeave(); else if (atDome() && fs !== 'ret') enterOku(!!firstDone); }
  else if (h.id === 'tab_nazoru') { if (top === 'oku') { if (os === 'rest') enterNazoru(); } else if (atDome() && fs !== 'ret') { enterOku(true); enterNazoru(); } }
  else if (h.id === 'tsAgain') { mjHome(); tsumuHome(0.45); }
  else if (h.id === 'toSample') { setUnit(SAMPLE, top); sceneHome(WAIT); }
  else if (h.id === 'stack') enterFuru(picked?.u ?? unitFromBuilding(h.data), GO, 'tsumu');
  else if (h.id === 'shiku') enterFuru(picked?.u ?? unitFromBuilding(h.data), GO, 'menseki');
  else if (h.id === 'trace') enterNazoru({ x: Wd.bx[h.data], z: Wd.bz[h.data] });
  else if (h.id === 'target') {   // この建物を、東京ドームの代わりに測りたい物にする（その場に置いて、数え直す）
    if (top !== 'oku' || os !== 'rest') return; const T = targetFromBuilding(h.data); if (!T) { toast = { t0: clock, text: 'この建物は、小さすぎるか形が読めないので測れません' }; return; }
    const r = pickRole; pickRole = null; if (r?.from) { setTarget(T); picked = null; pickBack(r); return; }   // 東京ドームの前から選びに来た時は、その場面の待機画面へ戻る
    if (setTarget(T)) { pos.x = T.at.x; pos.z = T.at.z; pos.y = 0; pos.tilt = 0; solidK = 0; land(false, true); place.self = true; landFlash = 1; kick = 1; SND.thump(0.8); if (!firstDone) firstDone = clock; mjDo('surprise', { from: 0.25, dur: 1.1 }); mjSay(LINES.target(tShort())); }
  }
  else if (h.id === 'targetBack') { if (atDome() ? fs === 'ret' : os !== 'rest') return; if (top === 'nazoru') nzLeave(); setTarget(DOME_T); if (atTown()) { pos.y = 0; pos.tilt = 0; solidK = 0; land(true); } else sceneHome(WAIT); }
  else if (h.id === 'card') { /* 札の上は押しても何もしない */ }
  else if (h.id === 'orbReset') { orb.az = ((orb.az % 360) + 360) % 360; orb.to = true; panTo = null; }
  else if (h.id.startsWith('nz')) nzAct(h.id);
  else if (h.id === 'copy') copyResult();
  else if (h.id === 'save') saveResult();
  else if (h.id === 'again') { homeIntro(true, 0.9); }
  else if (h.id === 'go') { if (top === 'furu' && fs === 'home' && !autoShoot && !pull && !noShow(unit)) { measured = true; autoShoot = { t0: clock, dur: 0.45 }; SND.click(8); } }
  else if (h.id === 'skip') skipShow();
  else if (h.id === 'st') { if (os === 'rest') goStation(h.data); }
  else if (h.id === 'cand') { pickCand(h.data); }
  else if (h.id === 'rain') enterFuru(picked?.u ?? unitFromBuilding(h.data), GO);
  else if (h.id === 'cancelFar') cancelFar();
  else if (h.id === 'sug') { if (os === 'rest') { notice = null; goStation(h.data); } }
}
uic.addEventListener('pointerdown', (e) => {
  const p = pt(e); lastInput = clock; if (e.isPrimary) ptrs.clear(); ptrs.set(e.pointerId, p);   // 1 本目の指なら、取りこぼした指の印を捨てる
  if (ptrs.size >= 2) { if (!pinch && !drag?.started) pinchStart(); try { uic.setPointerCapture(e.pointerId); } catch { /* 試しの指 */ } return; }   // 2 本目の指：つまむ・ひねる（ドームを引いている間は、何もしない）
  prim = e.pointerId; pinchAfter = false;
  if (document.activeElement === qEl && !hitAt(p)) { qEl.blur(); cands = []; } if (!soundTried) { soundTried = true; SND.setSound(true); }
  if (menu) { const k0 = menu.kind, m = hits.find((q) => q.menu && p.x > q.x && p.x < q.x + q.w && p.y > q.y && p.y < q.y + q.h); menu = null; down = null; if (m) act(m); else { const c = hitAt(p); if (c?.id === 'chip' && c.data !== k0) act(c); } return; }   // 一覧の外を押すと閉じる（ほかの札を押した時は、その一覧を開く）
  const rot = e.button === 2 || e.shiftKey || e.ctrlKey;   // 右ボタン・Shift・Ctrl で引くと、回す
  const h = hitAt(p); if (h && e.button !== 2) { act(h); down = null; return; }
  down = { ...p, t: clock };
  if (rot && atTown() && os === 'rest' && p.y < L.by) { orbit = { rot: true, az: orb.az, el: orb.el, started: false }; orb.to = null; uic.setPointerCapture?.(e.pointerId); return; }
  if (top === 'oku' && os === 'rest' && inMascot(p)) { if (!startWidth()) { if (!wm) mjDo('fidget', { keepTape: true }); } SND.click(3); down = null; return; }   // 押すと、ドームの幅を測りに行く
  if (top === 'nazoru' && nzDown(p, e)) return;
  if (top === 'furu' && fs === 'home' && !autoShoot && inMascot(p)) { pull = { x: p.x, y: p.y, over: false, u: 0 }; retract = null; measured = true; kick = 0.6; uic.setPointerCapture?.(e.pointerId); }
  else if (top === 'oku' && os === 'rest' && !pickView() && p.y < L.by && hitDome(p.x, p.y)) { const g = groundAt(p.x, p.y); drag = { ox: pos.x - g.x, oz: pos.z - g.z, started: false }; uic.setPointerCapture?.(e.pointerId); }
  else if (atTown() && os === 'rest' && p.y < L.by) { orbit = { rot: top !== 'oku', az: orb.az, el: orb.el, g0: groundAt(p.x, p.y), started: false }; orb.to = null; uic.setPointerCapture?.(e.pointerId); }   // 何もない所を引くと、地図が動く（なぞるでは、今までどおり回る）
});
uic.addEventListener('contextmenu', (e) => e.preventDefault());   // 右ボタンは、回すのに使う
uic.addEventListener('pointermove', (e) => {
  const p = pt(e);
  if (ptrs.has(e.pointerId)) { ptrs.set(e.pointerId, p); if (pinch) { if (pinch.ids.includes(e.pointerId)) pinchMove(); return; } if (pinchAfter || e.pointerId !== prim) return; }
  mjs.ptr = p; mjs.ptrT = clock;
  if (pull) { pull.x = p.x; pull.y = p.y; lastInput = clock; }
  if (orbit && down) { const dx = p.x - down.x, dy = p.y - down.y; if (!orbit.started && Math.hypot(dx, dy) > 6 * TAPK) orbit.started = true;
    if (orbit.started) { if (orbit.rot) { orb.az = orbit.az - dx * 0.3; orb.el = clamp(orbit.el + dy * 0.15, 28, 84); } else panBy(orbit.g0, p); lastInput = clock; } }
  if (top === 'nazoru') nzMove(p);
  if (drag && down) {
    if (!drag.started && Math.hypot(p.x - down.x, p.y - down.y) > 8 * TAPK) { drag.started = true; if (place) pushTrace(); homeTrace(); os = 'drag'; place = null; picked = null; poked = []; setPokes([], 0, 0); counting = null; kick = 0.7; SND.latch(); }
    if (drag.started) { const g = groundAt(p.x, p.y); let nx = g.x + drag.ox, nz = g.z + drag.oz; if (Wd.kind === 'town') { const d = Math.hypot(nx, nz); const lim = TG.dome ? Wd.lim : Math.max(60, 345 - RMAX); if (d > lim) { nx *= lim / d; nz *= lim / d; } } else { nx = clamp(nx, -Wd.lim, Wd.lim); nz = clamp(nz, -Wd.lim, Wd.lim); } pos.x = nx; pos.z = nz; lastInput = clock; }   // 読んだ街では、読んだ円（半径 350 m）からドームがはみ出さない所まで
  }
  uic.style.cursor = os === 'drag' || (orbit?.started && !orbit.rot) ? 'grabbing' : hitAt(p) ? 'pointer' : (top === 'furu' && fs === 'home' && inMascot(p)) || (top === 'oku' && os === 'rest' && p.y < L.by) ? 'grab' : 'default';
});
const release = (e) => {
  if (ptrEnd(e.pointerId)) return;
  const p = pt(e); lastInput = clock;
  if (pull) { if (hitDome(p.x, p.y)) startShow(); else { retract = { t0: clock, ex: p.x, ey: p.y }; SND.zip(0.2); } pull = null; down = null; return; }
  if (drag?.started) { os = 'drop'; dropT = 0; drag = null; down = null; return; }
  if (orbit?.started) { orbit = null; down = null; return; }
  drag = null; orbit = null;
  if (down && Math.hypot(p.x - down.x, p.y - down.y) < 10 * TAPK && p.y < L.by) {
    if (top === 'furu' && fs === 'home' && !autoShoot && !noShow(unit) && hitDome(p.x, p.y)) { measured = true; autoShoot = { t0: clock, dur: 0.32 }; SND.click(8); }
    else if (top === 'oku' && os === 'rest') { const i = hitBuilding(p.x, p.y); picked = i >= 0 ? { i, t0: clock } : null; if (i >= 0) { SND.click(4); if (wm) { wm = null; mjHome(); } } }
    else if (top === 'nazoru') nzClick(p);
  }
  down = null;
};
uic.addEventListener('pointerup', release); uic.addEventListener('pointercancel', (e) => { if (ptrEnd(e.pointerId)) return; if (pull) { retract = { t0: clock, ex: pull.x, ey: pull.y }; pull = null; } if (drag?.started) { os = 'drop'; dropT = 0; } drag = null; orbit = null; down = null; });
uic.addEventListener('wheel', (e) => {   // 輪を回すと、寄る・引く（置くでは、指している所へ向かって寄る）
  if (!atTown()) return; e.preventDefault(); orb.to = null; const z0 = orb.zoom; orb.zoom = clamp(orb.zoom * Math.exp(e.deltaY * 0.0013), 0.3, 2.4); zoomT = clock; lastInput = clock;
  if (top === 'oku' && os === 'rest' && orb.zoom !== z0) { const p = pt(e), g = groundAt(p.x, p.y), b = panTo ?? { x: camT.x, z: camT.z }, f = orb.zoom / z0, [x, z] = clampMap(g.x + (b.x - g.x) * f, g.z + (b.z - g.z) * f); panTo = { x, z }; }
}, { passive: false });
const cancelFar = () => { if (os === 'far' && far?.ac && !far.res) far.ac.abort('cancel'); };
addEventListener('keydown', (e) => { if (e.target !== qEl && (e.key === 'o' || e.key === 'O')) OUTLINE = !OUTLINE; if (e.target !== qEl && (e.key === 'm' || e.key === 'M')) act({ id: 'actT' }); if (e.key === 'Escape') cancelFar(); });
// 駅の名前で探す：国土数値情報の駅の一覧（data/stations.json）を端末の中で探すだけ。打った文字は外へ送らない
const qEl = document.getElementById('q'); let cands = [], stAll = null, stP = null;
const getStations = () => (stP ??= Promise.all([fetch('./data/stations.json').then((r) => r.json()), parcelsP]).then(([j]) => (stAll = j.stations.concat(PARCELS.map((p) => [p.short, p.entry.lat, p.entry.lon, p.sub ?? '敷地（土地利用）'])))));   // 駅のほかに、敷地の入口（4e）
// 表記の揺れをそろえる（ヶ・ケ・が、ノ・の、鰺・鯵 など）。打った側と一覧の側の両方に掛ける
const VAR = { 'ヶ': 'ケ', 'ヵ': 'ケ', 'が': 'ケ', 'ガ': 'ケ', 'の': 'ノ', '之': 'ノ', '鯵': '鰺', '桧': '檜', '竜': '龍', '澤': '沢', '濱': '浜', '嶋': '島', '﨑': '崎', '嵜': '崎', '邊': '辺', '邉': '辺', '髙': '高', '舘': '館', '冨': '富', '藪': '薮', '籠': '篭', '曽': '曾', '瀨': '瀬', '塚': '塚' };
const norm = (s) => s.normalize('NFKC').replace(/[\s　・･]/g, '').replace(/[ヶヵがガの之鯵桧竜澤濱嶋﨑嵜邊邉髙舘冨藪籠曽瀨]/g, (c) => VAR[c] ?? c);
let stNorm = null;
function search(q) {
  q = norm(q.trim().replace(/駅$/, '')); if (!q || !stAll) return [];
  stNorm ??= stAll.map((s) => norm(s[0]));
  const a = [], b = []; stAll.forEach((s, k) => { const n = stNorm[k]; if (n.startsWith(q)) a.push(s); else if (b.length < 8 && n.includes(q)) b.push(s); });
  a.sort((x, y) => x[0].length - y[0].length || y[3].length - x[3].length); return a.concat(b).slice(0, 8);
}
// PLATEAU の無い町：近くの「載っている」駅を探す。対応表の範囲（bbox）で候補を絞り、近い順に国土地理院の逆引きで確かめる（最大 8 回）
async function findNearby(st) {
  await getStations(); const idx = await getIndex(), here = { lat: st.lat, lon: st.lon }, boxes = Object.entries(idx).filter(([, v]) => v.bbox);
  const inBox = (la, lo) => boxes.some(([, v]) => lo >= v.bbox[0] && lo <= v.bbox[2] && la >= v.bbox[1] && la <= v.bbox[3]);
  const c = []; for (const s of stAll) { const d = haversineKm(here, { lat: s[1], lon: s[2] }); if (d > 0.3 && d < 80 && inBox(s[1], s[2])) c.push([d, s]); }
  c.sort((a, b) => a[0] - b[0]); const seen = new Set(); let tries = 0;
  for (const [d, s] of c) { if (tries >= 8) break; if (seen.has(s[0])) continue; seen.add(s[0]); tries++; const m = await muniAt(s[1], s[2]).catch(() => null); if (m && coveredCodes(m.code, idx).length) return { name: s[0], lat: s[1], lon: s[2], lines: s[3], km: d }; }
  return null;
}
function pickCand(c) { qEl.value = ''; cands = []; addrQ = ''; qEl.blur(); if (c[4] === 'addr') PLACES.add(c[0]); return goStation({ name: c[0], lat: c[1], lon: c[2], lines: c[3] }); }
// 住所・地名（12-01、「Google マップのように」）：国土地理院の住所検索（鍵なし・CORS 可）。打った字は、そのまま国土地理院へ送る
let addrQ = '', addrTimer = null; const addrCache = new Map();
function addrSearch(q) {
  q = q.trim(); clearTimeout(addrTimer); if (q.length < 2) { addrQ = ''; return; }
  addrTimer = setTimeout(async () => {
    let r = addrCache.get(q);
    if (!r) { try { const j = await fetch('https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + encodeURIComponent(q)).then((x) => x.json()); r = (Array.isArray(j) ? j : []).filter((f) => f?.geometry?.coordinates && f?.properties?.title).map((f) => [f.properties.title, +f.geometry.coordinates[1], +f.geometry.coordinates[0], '住所・地名', 'addr']); const key = q.normalize('NFKC').replace(/[0-9\-−‐ 　]+/g, ''); r = r.filter((c) => c[0].normalize('NFKC').includes(key)).slice(0, 6); addrCache.set(q, r); } /* 入れた字（番地の数字を除く）を含む候補だけ。施設名は苦手で、無関係な地名が並ぶため */ catch { r = []; } }
    if (qEl.value.trim() !== q) return;
    const st = search(q).slice(0, r.length ? 4 : 8), seen = new Set(st.map((c) => c[0])); cands = st.concat(r.filter((c) => !seen.has(c[0]))).slice(0, 8); addrQ = q;
  }, 350);
}
qEl.addEventListener('focus', () => { getStations().then(() => { cands = search(qEl.value); addrSearch(qEl.value); }); });
qEl.addEventListener('input', () => { getStations().then(() => { cands = search(qEl.value); addrSearch(qEl.value); }); });
qEl.addEventListener('keydown', (e) => { if (e.isComposing) return; if (e.key === 'Enter' && cands.length) pickCand(cands[0]); if (e.key === 'Escape') { qEl.value = ''; cands = []; qEl.blur(); } });
addEventListener('resize', () => { if (!forced) resize(); });

// >>> NAZORU
// ====== 9b. なぞる（まわり）：いつもの道をなぞって、東京ドーム 1 周が「いつもの道 何本分」かを数える（設計図 3.5） ======
// メジャー君が道を跳んでテープを敷く → そのテープを、駅に置いてある東京ドームの周りに巻く。東京ドームはここでも「それ」（測られる側）
// 覚えるのは長さ（m）だけ。なぞった場所は覚えない
const MICHI_KEY = 'nankobun.michi';
let michi = 0; try { michi = +localStorage.getItem(MICHI_KEY) || 0; } catch { michi = 0; }
const nzDrawing = () => top === 'nazoru' && !!nz && (nz.st === 'draw' || nz.st === 'len');
let nzK = 0;   // なぞる間は、ほぼ真上から見下ろす（0＝ふだんの角度、1＝真上近く）
let nz = null;   // st に 'len'（なぞり終わって、長さを読んだ所）を足した。 { st: 'draw'（なぞっている）|'wrap'（巻いている）|'result', pts: [{ x, z, name? }], len, hover, cam, t0, ... }
const nzLen = (pts) => { let d = 0; for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return d; };
const ringPt = (m) => { const q = ringAt(1.035, F0 + m / PERIM); return { x: pos.x + q.x, z: pos.z + q.z }; };   // 巻き始めから m メートル進んだ所（壁の少し外）
function enterNazoru(start = null) {
  if (top !== 'oku' || os !== 'rest') return false; if (wm) { wm = null; mjHome(); }
  top = 'nazoru'; picked = null; wantNazoru = false; treeClear(); nz = { st: 'draw', pts: [], len: 0, hover: null, cam: null, t0: clock };
  if (start) nzAdd(start);   // 覚えた道があっても、勝手に巻かない（帯の「前の道で巻く」から）
  return true;
}
function nzLeave() { if (top !== 'nazoru') return; nz = null; treeClear(); mjHome(); top = 'oku'; }
function nzAdd(g) {
  let q = { x: g.x, z: g.z }; const sp = S3(g.x, 0.5, g.z);
  for (const st of Wd.stations) { const o = S3(st.x, 0.5, st.z); if (Math.hypot(o.x - sp.x, o.y - sp.y) < 16) q = { x: st.x, z: st.z, name: st.name }; }   // 駅の印の近くは、駅に吸い付く
  const prev = nz.pts[nz.pts.length - 1]; if (prev && Math.hypot(prev.x - q.x, prev.z - q.z) < 1.5) return;
  nz.pts.push(q); nz.len = nzLen(nz.pts);
  const here = S3(q.x, 0, q.z); if (here.x < W * 0.16 || here.x > W * 0.84 || here.y < H * 0.24 || here.y > L.by - H * 0.14) nz.cam = { x: q.x, z: q.z };
  if (ACT && mjv && prev && mjs.out) nz.run = { a: prev, b: q, t0: clock, dur: clamp(Math.hypot(q.x - prev.x, q.z - prev.z) / 260, 0.25, 0.9) }; else mjGo({ x: q.x, y: 0, z: q.z }, prev ? (S3(prev.x, 0, prev.z).x <= here.x ? -1 : 1) : -1);
  mjs.noStub = true;   // テープは押した瞬間に敷く。メジャー君は最後の点へ跳んで追いつく
  if (nz.pts.length === 1) mjSay(LINES.nazoruStart());
}
function nzWrap(len) {   // 敷いたテープ（長さ len）を、東京ドームの周りに巻く
  const ratio = PERIM / len, dur = clamp(1.3 + Math.min(ratio, 6) * 0.45, 1.5, 3.6);
  Object.assign(nz, { st: 'wrap', t0: clock, L: len, ratio, prev: -1, n: 0, T: { go: 0.5, end: 0.5 + dur, slam: 0.5 + dur + 0.35, res0: 0.5 + dur + 1.45, ui: 0.5 + dur + 2.0 } });
  mjGo({ ...ringPt(0), y: 0 }, -1); mjs.noStub = true; nz.cam = null;
}
// >>> NAZORU-TREE
// ====== 9b-2. いつもの道を、東京スカイツリーで測る（12-02）：道をまっすぐに伸ばし、スカイツリーを 1 本ずつ立てて、道の上へ倒して並べる ======
// 測りたい物＝いつもの道（長さ）、ものさし＝東京スカイツリー（PLATEAU の形のてっぺん 634.9 m。積むと同じ数）。数＝道の長さ ÷ スカイツリーの高さ
let treeK = 0, skyP = null;   // treeK：横から低く見る構図へ（0＝ふだん、1＝スカイツリーを並べる絵）
const treeG = new THREE.Group(); scene.add(treeG); const treeGhosts = [];
function treeSt() { return top === 'nazoru' && !!nz && (nz.st === 'tree' || nz.st === 'tres'); }
// スカイツリーの形：塔の三角形（PLATEAU の形は地上 23 m から上）＋根元（いちばん下の輪郭の凸包を、地面まで下ろした柱）。塔の芯を原点に、根元が y＝0
const getSky = () => (skyP ??= getTowers().then((d) => {
  const s = d.skytree, t = s.tower; let y0 = 1e9; for (let i = 1; i < t.length; i += 3) y0 = Math.min(y0, t[i]);
  const top = [], low = []; for (let i = 0; i < t.length; i += 3) { if (t[i + 1] > s.h - 60) top.push([t[i], t[i + 2]]); if (t[i + 1] < y0 + 8) low.push([t[i], t[i + 2]]); }
  const cx = top.reduce((a, q) => a + q[0], 0) / top.length, cz = top.reduce((a, q) => a + q[1], 0) / top.length;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), P = low.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of P.reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const hb = lo.slice(0, -1).concat(up.slice(0, -1)), yb = y0 + 1, base = [];
  for (let j = 0; j < hb.length; j++) { const a = hb[j], b = hb[(j + 1) % hb.length]; base.push(a[0], 0, a[1], b[0], 0, b[1], b[0], yb, b[1], a[0], 0, a[1], b[0], yb, b[1], a[0], yb, a[1]); }
  const all = new Float32Array(t.length + base.length); all.set(t); all.set(base, t.length); for (let i = 0; i < all.length; i += 3) { all[i] -= cx; all[i + 2] -= cz; }
  return { tri: all, h: s.h, name: s.name };
}));
function splitY(a, c) {   // 三角形の列を、高さ c の面で下と上に分ける（またぐ三角形は切る）
  const lo = [], hi = [], cut = (p, q) => { const k = (c - p[1]) / (q[1] - p[1]); return [p[0] + (q[0] - p[0]) * k, c, p[2] + (q[2] - p[2]) * k]; };
  for (let i = 0; i < a.length; i += 9) { const v = [[a[i], a[i + 1], a[i + 2]], [a[i + 3], a[i + 4], a[i + 5]], [a[i + 6], a[i + 7], a[i + 8]]];
    for (const [out, below] of [[lo, true], [hi, false]]) { const inn = (p) => (below ? p[1] <= c : p[1] >= c), poly = [];
      for (let j = 0; j < 3; j++) { const p = v[j], q = v[(j + 1) % 3], pi = inn(p), qi = inn(q); if (pi) poly.push(p); if (pi !== qi) poly.push(cut(p, q)); }
      for (let j = 1; j + 1 < poly.length; j++) out.push(...poly[0], ...poly[j], ...poly[j + 1]); } }
  return [new Float32Array(lo), new Float32Array(hi)];
}
function treeClear() { for (const o of [...treeG.children]) { treeG.remove(o); o.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); }); } treeGhosts.length = 0; }
// 曲がった道を、真ん中を止めたまま、まっすぐに伸ばす（k＝0：なぞった形、1：まっすぐ）。区間ごとの長さはそのまま、向きだけを回す
function nzBendPts(k) {
  const P = nz.pts, C = nz.cum, h = nz.L / 2, a0 = Math.atan2(nz.dir.z, nz.dir.x); let j = 0; while (j < P.length - 2 && C[j + 1] < h) j++;
  const f = (h - C[j]) / ((C[j + 1] - C[j]) || 1), M = { x: lerp(P[j].x, P[j + 1].x, f), z: lerp(P[j].z, P[j + 1].z, f) };
  const chain = (idx, to) => { const out = []; let q = M, prev = M, dPrev = null;
    for (const i of idx) { const dx = P[i].x - prev.x, dz = P[i].z - prev.z, l = Math.hypot(dx, dz); prev = P[i]; if (l < 1e-6) continue; const a = Math.atan2(dz, dx); let d = to - a;
      d -= 2 * Math.PI * Math.round((d - (dPrev ?? 0)) / (2 * Math.PI)); if (dPrev == null) { while (d > Math.PI) d -= 2 * Math.PI; while (d <= -Math.PI) d += 2 * Math.PI; } dPrev = d;   // 隣の区間と同じ向きに回す（折れ返さない）
      const b = a + d * k; q = { x: q.x + Math.cos(b) * l, z: q.z + Math.sin(b) * l }; out.push(q); }
    return out; };
  const fw = chain([...Array(P.length - j - 1).keys()].map((i) => j + 1 + i), a0), bw = chain([...Array(j + 1).keys()].map((i) => j - i), a0 + Math.PI);
  return bw.reverse().concat([M], fw);
}
function nzTree() {   // 「スカイツリーで測る」（なぞり終わって、長さを読んだ所から）
  if (!nz || nz.st !== 'len' || nz.pts.length < 2) return;
  const P = nz.pts, cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  const L = cum[cum.length - 1], az = rad(orb.az), dir = { x: -Math.cos(az), z: -Math.sin(az) };   // まっすぐにする向き＝画面の右（左から右へ数える）
  Object.assign(nz, { st: 'tree', t0: clock, L, cum, dir, H: 0, ratio: 0, n: 0, landed: 0, prev: -1, trees: null, drawPts: P.map((q) => ({ ...q })),
    T: { go: 0.15, bend0: 0.25, bend1: 1.75, tree0: 2.0, gap: 0.95, hold: 0.32, fall: 0.55 } });
  const M = nzBendPts(1)[0], E = nzBendPts(1).at(-1); nz.A = M; nz.B = E;   // まっすぐにした時の、始まり（左）と終わり（右）
  const cx = (M.x + E.x) / 2, cz = (M.z + E.z) / 2; nz.cam = { x: cx - Math.sin(az) * L * 0.3, z: cz + Math.cos(az) * L * 0.3 }; nz.w = L * 1.55;   // 線を画面の下寄りに（上にスカイツリーが立つ）。両端に、メジャー君と端数の分の余白
  SND.zip(0.4); kick = 0.8; mjHome();
  getSky().then((sky) => { if (!nz || nz.st !== 'tree') return; treeClear(); const H = sky.h, ratio = L / H, n = Math.ceil(ratio - 1e-9), frac = ratio - (n - 1);
    const geo = (arr, id) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(arr, 3)); g.computeVertexNormals(); idAttr(g, id / 255); return g; };
    const parts = frac < 0.999 ? splitY(sky.tri, H * frac) : null; nz.trees = [];
    for (let i = 0; i < n; i++) { const o = new THREE.Group(), last = i === n - 1 && parts;
      const m = new THREE.Mesh(geo(last ? parts[0] : sky.tri, 247 - i * 4), new THREE.MeshLambertMaterial({ color: '#FFFFFF', side: DS })); m.castShadow = m.receiveShadow = true; o.add(m);
      if (last) { const gm = new THREE.Mesh(geo(parts[1], 233), new THREE.MeshBasicMaterial({ color: WHITE, transparent: true, opacity: 0.5, depthWrite: false, side: DS })); gm.renderOrder = 5; o.add(gm); treeGhosts.push(gm); }   // 道の終わりより先は、薄く
      o.visible = false; treeG.add(o); nz.trees.push(o); }
    Object.assign(nz, { H, ratio, n }); });
}
const nzS = (s) => ({ x: nz.A.x + nz.dir.x * s, z: nz.A.z + nz.dir.z * s });   // まっすぐにした道の、始まりから s m の所
function treeStep(t) {
  const T = nz.T, kb = ease(clamp((t - T.bend0) / (T.bend1 - T.bend0), 0, 1)); nz.drawPts = kb > 0 ? nzBendPts(kb) : nz.pts;
  if (nz.prev < T.go && t >= T.go && nz.A) { const o = clamp(nz.L * 0.037, 15, 60); mjGo({ x: nz.A.x - nz.dir.x * o, y: 0, z: nz.A.z - nz.dir.z * o }, -1); mjs.noStub = true; }   // 道の左の端の手前に立つ（短い道では近くに）
  if (nz.prev < T.bend0 && t >= T.bend0) SND.reel(T.bend1 - T.bend0, true);
  if (!nz.trees) { nz.prev = t; return; }
  const axis = new THREE.Vector3(0, 1, 0).cross(new THREE.Vector3(nz.dir.x, 0, nz.dir.z)).normalize(), H = nz.H;
  nz.trees.forEach((o, i) => { const k = t - (T.tree0 + i * T.gap); if (k <= 0) { o.visible = false; return; } o.visible = true;
    const grow = outBack(clamp(k / 0.3, 0, 1), 1.5), kf = clamp((k - T.hold) / T.fall, 0, 1), ld = k - T.hold - T.fall;
    let th = Math.PI / 2 * kf * kf; if (ld > 0) th = Math.PI / 2 - rad(4) * Math.sin(Math.PI * clamp(ld / 0.32, 0, 1));   // 倒れる：だんだん速く。着いたら小さく弾む
    o.scale.set(1, Math.max(0.01, grow), 1); o.quaternion.setFromAxisAngle(axis, th); const b = nzS(i * H); o.position.set(b.x, 27 * Math.sin(th), b.z);
    if (nz.prev < T.tree0 + i * T.gap && t >= T.tree0 + i * T.gap) SND.pop();
    if (ld >= 0 && nz.landed < i + 1) { nz.landed = i + 1; SND.thump(1); SND.koto(i + 1, 0.9); kick = 1; countPulse = 1; } });
  const tl = T.tree0 + (nz.n - 1) * T.gap + T.hold + T.fall; T.slam = tl + 0.45; T.res0 = T.slam + 1.3; T.ui = T.slam + 1.9;
  const ev = (te, fn) => { if (nz.prev < te && t >= te) fn(); };
  ev(T.slam, () => { SND.don(); kick = 1; }); ev(T.res0, () => { mjDo('smile', { dur: 2.2 }); mjSay(LINES.nazoruTree(tsNum(nz.ratio) + ' 個')); });
  if (t >= T.ui) nz.st = 'tres'; nz.prev = t;
}
// <<< NAZORU-TREE
function nzStep() {
  if (treeSt()) { if (nz.st === 'tree') treeStep(clock - nz.t0); return; }
  if (!nz || top !== 'nazoru' || nz.st === 'draw' || nz.st === 'len') return;
  const t = clock - nz.t0, T = nz.T, p = nz.prev, ev = (te, fn) => { if (p < te && t >= te) fn(); };
  const prog = clamp((t - T.go) / (T.end - T.go), 0, 1), m = PERIM * ease(prog); nz.m = m;
  if (t >= T.go && t < T.end + 0.3 && mjs.out) { const h = ringPt(m); mjs.wFrom = null; mjs.wTo = { x: h.x, y: 0, z: h.z }; const a = S3(h.x, 0, h.z), bq = S3(ringPt(m + 4).x, 0, ringPt(m + 4).z); mjs.facing = bq.x >= a.x ? -1 : 1; if (ACT && mjv) { mjs.view = 'side'; mjs.walk = clock * 22; mjs.vflip = bq.x >= a.x ? 1 : -1; } }   // テープの先に乗って、1 周する
  const n = Math.floor(m / nz.L + 1e-9); if (n > nz.n) { nz.n = n; SND.koto(n, 0.9); countPulse = 1; kick = Math.max(kick, 0.5); }
  ev(T.go, () => SND.reel(T.end - T.go, true)); ev(T.end, () => { SND.latch(); kick = 0.8; }); ev(T.slam, () => { SND.don(); kick = 1; mjHome(); });
  ev(T.res0, () => { const txt = tsNum(nz.ratio) + ' 本'; if (nz.ratio < 1) { mjDo('meh'); mjSay(LINES.nazoruShort(txt)); } else { mjDo('smile', { dur: 2.2 }); mjSay(LINES.nazoru(txt)); } });
  if (t >= T.ui) nz.st = 'result'; nz.prev = t;
}
function nzAct(id) {
  if (!nz) return; nz.run = null;
  if (id === 'nzUndo' && nz.st === 'draw' && nz.pts.length) { nz.pts.pop(); nz.len = nzLen(nz.pts); const q = nz.pts[nz.pts.length - 1]; if (q) mjGo({ x: q.x, y: 0, z: q.z }); else mjHome(); SND.zip(0.12); }
  else if (id === 'nzDone') nzDone();
  else if (id === 'nzPrev' && nz.st === 'draw' && michi > 0) nzWrap(michi);
  else if (id === 'nzGo' && nz.st === 'len') nzWrap(nz.L);
  else if (id === 'nzTree' && nz.st === 'len') nzTree();
  else if (id === 'nzCancel') { if (nz.st === 'draw' && nz.pts.length) { nz.pts = []; nz.len = 0; mjHome(); } else nzLeave(); }
  else if (id === 'nzRedo') { mjHome(); treeClear(); nz = { st: 'draw', pts: [], len: 0, hover: null, cam: null, t0: clock }; }
}
function nzDone() { if (!nz || nz.st !== 'draw' || nz.pts.length < 2 || nz.len < 20) { toast = { t0: clock, text: 'もう少し長くなぞってください（20 m 以上）' }; return; } michi = Math.round(nz.len); try { localStorage.setItem(MICHI_KEY, String(michi)); } catch { /* 覚えられなくても続ける */ }
  Object.assign(nz, { st: 'len', t0: clock, L: nz.len }); mjDo('reel', { from: 0.3, dur: 0.6 }); SND.zip(0.3); SND.latch(); kick = 1; }   // 巻き取って読む：「いつもの道は、186 m。」で止まる（巻くのは押してから）
function nzDown(p) { if (nz?.st === 'draw' && nz.pts.length >= 2 && inMascot(p)) { nzDone(); down = null; return true; } return false; }   // メジャー君を押すと「ここまで」
function nzMove(p) { if (nz?.st === 'draw') nz.hover = p.y < L.by ? groundAt(p.x, p.y) : null; }
function nzClick(p) {
  if (nz?.st !== 'draw' || os !== 'rest') return; const g = groundAt(p.x, p.y), last = nz.pts[nz.pts.length - 1];
  if (last && nz.pts.length >= 2) { const o = S3(last.x, 0.5, last.z); if (Math.hypot(o.x - p.x, o.y - p.y) < 13 * TAPK) { nzDone(); return; } }   // 最後の点をもう 1 回押すと「ここまで」
  nzAdd(g); SND.latch();
}
// テープの線（墨の縁＋黄）。P＝画面の点の列
function tapeStroke(P, w = 7.5) { if (P.length < 2) return; ui.lineJoin = 'round'; ui.lineCap = 'butt'; ui.beginPath(); P.forEach((q, i) => (i ? ui.lineTo(q.x, q.y) : ui.moveTo(q.x, q.y))); ui.strokeStyle = INK; ui.lineWidth = w + 4; ui.stroke(); ui.strokeStyle = TAPE; ui.lineWidth = w; ui.stroke(); }
// 街の中の折れ線に沿って、step メートルごとの点（画面の点と、線に直角な向き）
function alongPath(pts, step, fn) {
  let acc = 0, next = step; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.z - a.z); if (d < 1e-6) continue;
    while (next <= acc + d) { const f = (next - acc) / d, q = S3(lerp(a.x, b.x, f), 0.6, lerp(a.z, b.z, f)), q2 = S3(lerp(a.x, b.x, f) + (b.x - a.x) / d, 0.6, lerp(a.z, b.z, f) + (b.z - a.z) / d), l = Math.hypot(q2.x - q.x, q2.y - q.y) || 1; fn(q, -(q2.y - q.y) / l, (q2.x - q.x) / l, next); next += step; } acc += d; }
}
function inkTag(x, y, parts, align = 'center') { let w = 0; for (const q of parts) { ui.font = q.font; w += ui.measureText(q.t).width; }
  if (L.cmp && parts.length === 1 && w + 20 > W - 16) {   // 狭い画面：長い 1 行は折り返して、札を縦に伸ばす
    const q = parts[0], ls = wrapText(q.t, q.font, W - 44), lh = parseFloat(q.font.match(/([\d.]+)px/)[1]) * 1.45, ws = ls.map((s) => { ui.font = q.font; return ui.measureText(s).width; }), bw = Math.max(...ws), x0 = clamp(align === 'center' ? x - bw / 2 - 10 : x, 8, W - bw - 28);
    roundRect(x0, y, bw + 20, 28 + (ls.length - 1) * lh, 4); ui.fillStyle = INK; ui.fill(); ls.forEach((s, i) => rich([{ ...q, t: s }], x0 + 10, y + 20 + i * lh, 'left', null)); return bw + 20; }
  const x0 = align === 'center' ? x - w / 2 - 10 : x; roundRect(x0, y, w + 20, 28, 4); ui.fillStyle = INK; ui.fill(); rich(parts, x0 + 10, y + 20, 'left', null); return w + 20; }
function drawNazoru() {
  if (!nz) return;
  const tr = nz.st === 'tree' || nz.st === 'tres', pts = tr ? nz.drawPts : nz.pts, fadePath = shotMode && !FILM && !tr ? 0 : nz.st === 'draw' || nz.st === 'len' || tr ? 1 : 0.35;   // 保存する絵には、なぞった地図を載せない（スカイツリーで測った絵は、まっすぐにした道なので載せる）
  if (pts.length && fadePath > 0) {
    ui.save(); ui.globalAlpha = fadePath; const P = pts.map((q) => S3(q.x, 0.6, q.z)); if (nz.run && nz.runK != null) P[P.length - 1] = S3(lerp(nz.run.a.x, nz.run.b.x, nz.runK), 0.6, lerp(nz.run.a.z, nz.run.b.z, nz.runK)); tapeStroke(P);
    const pxm = W / camW, step = pxm * 10 >= 5 ? 10 : 50; ui.strokeStyle = INK; ui.lineWidth = 1.2; ui.beginPath(); alongPath(pts, step, (q, nx, ny, m) => { const k = m % 50 === 0 ? 3.7 : 2; ui.moveTo(q.x - nx * 3.7, q.y - ny * 3.7); ui.lineTo(q.x - nx * 3.7 + nx * k * 2, q.y - ny * 3.7 + ny * k * 2); }); ui.stroke();
    { const q = P[0]; ui.beginPath(); ui.arc(q.x, q.y, 6.5, 0, 7); ui.fillStyle = '#E9DFA0'; ui.fill(); ui.lineWidth = 2; ui.strokeStyle = INK; ui.stroke(); }   // 爪を掛けた所
    ui.restore();
  }
  if (nz.st === 'len') return;
  if (tr) {   // スカイツリーで測る：倒れて着いた所に赤い印と、何本目か（最後は端数）
    if (!nz.trees || !nz.A) return; const H = nz.H, up = (s, h) => { const q = nzS(s); return S3(q.x, h, q.z); };
    for (let i = 0; i < nz.landed; i++) { const s1 = Math.min((i + 1) * H, nz.L), last = (i + 1) * H >= nz.L - 0.5, a = up(s1, 0.6), b = up(s1, 110);
      ui.strokeStyle = RED; ui.lineWidth = 4.5; ui.setLineDash(last && (i + 1) * H > nz.L + 0.5 ? [7, 5] : []); ui.beginPath(); ui.moveTo(a.x, a.y + 10); ui.lineTo(b.x, b.y); ui.stroke(); ui.setLineDash([]);
      const c = up((i * H + s1) / 2, 150), txt = last ? tsNum(nz.ratio - i) : String(i + 1); rich(last ? [{ t: txt, font: num(30), fill: RED }, { t: ' 個', font: jp(15, 900), fill: RED }] : [{ t: txt, font: num(34), fill: RED }, { t: ' 個目', font: jp(15, 900), fill: RED }], c.x, c.y, 'center', '#FFFFFF', 0.45); }
    return;
  }
  if (nz.st === 'draw') {
    const last = pts[pts.length - 1];
    if (last && nz.hover && !shotMode) { const a = S3(last.x, 0.6, last.z), b = S3(nz.hover.x, 0.6, nz.hover.z), d = Math.hypot(nz.hover.x - last.x, nz.hover.z - last.z); ui.setLineDash([6, 6]); ui.strokeStyle = INK; ui.lineWidth = 2; ui.beginPath(); ui.moveTo(a.x, a.y); ui.lineTo(b.x, b.y); ui.stroke(); ui.setLineDash([]);
      if (d > 3) rich([{ t: '＋' + fmt(d), font: num(15) }, { t: ' m', font: num(11, 600) }], b.x + 14, b.y - 10, 'left', '#FFFFFF', 0.4); }
    return;
  }
  // 巻く：東京ドームの外形に沿って、テープが 1 周する。いつもの道 1 本ごとに赤い印と番号
  const m = nz.m ?? 0; if (m <= 0.5) return;
  const P = []; for (let d = 0; d <= m; d += 4) { const q = ringPt(d); P.push(S3(q.x, 0.6, q.z)); } { const q = ringPt(m); P.push(S3(q.x, 0.6, q.z)); } tapeStroke(P, 8.5);
  const cen = S3(pos.x, 0.6, pos.z), outAt = (d) => { const a = ringPt(d), q = S3(a.x, 0.6, a.z), l = Math.hypot(q.x - cen.x, q.y - cen.y) || 1; return { q, ox: (q.x - cen.x) / l, oy: (q.y - cen.y) / l }; };
  const mark = (d, red) => { const { q, ox, oy } = outAt(d); ui.strokeStyle = red ? RED : INK; ui.lineWidth = red ? 4.5 : 3; ui.beginPath(); ui.moveTo(q.x - ox * 10, q.y - oy * 10); ui.lineTo(q.x + ox * 13, q.y + oy * 13); ui.stroke();
    if (ACT && red) { const fx = q.x + ox * 13, fy2 = q.y + oy * 13; ui.strokeStyle = INK; ui.lineWidth = 2.5; ui.beginPath(); ui.moveTo(fx, fy2); ui.lineTo(fx, fy2 - 28); ui.stroke(); ui.beginPath(); ui.moveTo(fx, fy2 - 28); ui.lineTo(fx + 17, fy2 - 22); ui.lineTo(fx, fy2 - 16); ui.closePath(); ui.fillStyle = RED; ui.fill(); ui.lineWidth = 1.8; ui.stroke(); } };   // 1 本ごとに旗
  const label = (d, parts) => { const { q, ox, oy } = outAt(d); let w = 0; for (const o of parts) { ui.font = o.font; w += ui.measureText(o.t).width; } rich(parts, q.x + ox * (20 + w * 0.5 * Math.abs(ox)), q.y + oy * 22 + 6, 'center', '#FFFFFF', 0.45); };
  mark(0, false); for (let k = 1; k * nz.L <= m + 1e-6 && k * nz.L < PERIM - 0.5; k++) mark(k * nz.L, true); if (m >= PERIM - 0.5) mark(PERIM, true);
  if (nz.ratio <= 8) for (let k = 0; k * nz.L < PERIM - 0.5; k++) { const s0 = k * nz.L, s1 = Math.min(s0 + nz.L, PERIM); if (m < (s0 + s1) / 2) break;
    label((s0 + s1) / 2, s1 - s0 >= nz.L - 0.5 ? [{ t: String(k + 1), font: num(20), fill: RED }, { t: ' 本目', font: jp(12, 900), fill: RED }] : [{ t: tsNum((s1 - s0) / nz.L), font: num(20), fill: RED }, { t: ' 本', font: jp(12, 900), fill: RED }]); }
}
function drawNazoruHead(hp, by) {
  if (!nz) return; const halo = '#FFFFFF';
  if (nz.st === 'len') { const k = outBack(clamp((clock - nz.t0) / 0.32, 0, 1), 2.2);
    rich([{ t: 'いつもの道は、', font: jp(hp) }, { t: fmt(nz.L), font: num(hp * 2 * (0.7 + 0.3 * k)), fill: RED, dy: 3 }, { t: ' m。', font: jp(hp) }], W / 2, L.headY + 6, 'center', halo);
    if (!shotMode) inkTag(W / 2, L.headY + hp * 0.72, [{ t: 'メジャー君が、打った点を結んで測った（地面は平らとして）', font: jp(clamp(hp * 0.56, 11.5, 15), 700), fill: TAPE }]); return; }
  if (nz.st === 'draw') {
    if (!nz.pts.length) { rich([{ t: 'いつもの道を、なぞる。', font: jp(hp) }], W / 2, L.headY, 'center', halo); if (!shotMode) inkTag(W / 2, L.headY + hp * 0.62, [{ t: '地図を押すと、メジャー君がそこから測る（うちから駅まで、など）', font: jp(clamp(hp * 0.56, 11.5, 15), 700), fill: TAPE }]); }
    else { rich([{ t: 'いつもの道　', font: jp(hp) }, { t: fmt(nzShown()), font: num(hp * 1.6), fill: RED, dy: 2 }, { t: ' m', font: num(hp * 0.9, 600) }], W / 2, L.headY + 4, 'center', halo);
      if (L.cmp && !shotMode) inkTag(W / 2, L.headY + hp * 0.85, [{ t: '道に沿って押していく。最後の点かメジャー君を押しても「ここまで」', font: jp(12, 700), fill: TAPE }]); }   // 狭い画面：帯に入らない使い方の一言
    return;
  }
  const t = clock - nz.t0, T = nz.T, txt = tsNum(nz.ratio);
  if (nz.st === 'tree' || nz.st === 'tres') {   // スカイツリーで測る
    const q = 'いつもの道の長さは、東京スカイツリー ';
    if (!nz.trees || T.slam == null || t < T.slam) rich([{ t: q, font: jp(hp) }, { t: nz.landed ? (nz.landed >= nz.n ? txt : nz.landed) + ' 個…' : '何個分？', font: jp(hp), fill: RED }], W / 2, L.headY, 'center', halo);
    else if (t < T.res0 + 0.5) { const k = outBack(clamp((t - T.slam) / 0.32, 0, 1), 2.6), out = ease(clamp((t - T.slam - 0.55) / 0.6, 0, 1));
      ui.font = num(100); const base = ui.measureText(txt).width + 100 * 0.62 * 2.1, big = (W * (L.portrait ? 0.9 : 0.74)) / base * 100, small = hp * 2.5, px = lerp(big * (0.55 + 0.45 * k), small, out), y = lerp(H * 0.42 + px * 0.3, L.headY + hp, out);
      ui.globalAlpha = 1 - clamp((t - T.res0) / 0.45, 0, 1); rich([{ t: txt, font: num(px) }, { t: ' 個分', font: jp(px * 0.5), dy: -px * 0.05 }], W / 2, y, 'center', halo, 0.22); if (out < 0.05) { const w = base / 100 * px * 0.9; ui.fillStyle = RED; ui.fillRect(W / 2 - w / 2, y + px * 0.14, w * clamp((t - T.slam - 0.1) / 0.25, 0, 1), Math.max(4, px * 0.045)); } ui.globalAlpha = 1; }
    if (nz.trees && T.res0 != null && t >= T.res0 + 0.35) { ui.globalAlpha = clamp((t - T.res0 - 0.35) / 0.5, 0, 1);
      rich([{ t: q, font: jp(hp) }, { t: txt, font: num(hp * 1.6), fill: RED, dy: 2 }, { t: ' 個分。', font: jp(hp) }], W / 2, L.headY + 4, 'center', halo);
      inkTag(W / 2, L.headY + hp * 0.62, [{ t: '道 ' + fmt(nz.L) + ' m ÷ スカイツリーの高さ ' + nz.H.toFixed(1) + ' m（PLATEAU の形のてっぺん）。道は、まっすぐに伸ばして比べた', font: jp(clamp(hp * 0.56, 11.5, 15), 700), fill: TAPE }]); ui.globalAlpha = 1; }
    return;
  }
  if (t < T.slam) { rich([{ t: tName() + ' 1 周は、いつもの道 ', font: jp(hp) }, { t: t < T.go + 0.2 ? '何本分？' : nz.n + ' 本…', font: jp(hp), fill: RED }], W / 2, L.headY, 'center', halo); }
  else if (t < T.res0 + 0.5) { const k = outBack(clamp((t - T.slam) / 0.32, 0, 1), 2.6), out = ease(clamp((t - T.slam - 0.55) / 0.6, 0, 1));
    ui.font = num(100); const base = ui.measureText(txt).width + 100 * 0.62 * 2.1, big = (W * (L.portrait ? 0.9 : 0.74)) / base * 100, small = hp * 2.5, px = lerp(big * (0.55 + 0.45 * k), small, out), y = lerp(H * 0.42 + px * 0.3, L.headY + hp, out);
    ui.globalAlpha = 1 - clamp((t - T.res0) / 0.45, 0, 1); rich([{ t: txt, font: num(px) }, { t: ' 本分', font: jp(px * 0.5), dy: -px * 0.05 }], W / 2, y, 'center', halo, 0.22); if (out < 0.05) { const w = base / 100 * px * 0.9; ui.fillStyle = RED; ui.fillRect(W / 2 - w / 2, y + px * 0.14, w * clamp((t - T.slam - 0.1) / 0.25, 0, 1), Math.max(4, px * 0.045)); } ui.globalAlpha = 1; }
  if (t >= T.res0 + 0.35) { ui.globalAlpha = clamp((t - T.res0 - 0.35) / 0.5, 0, 1);
    rich([{ t: tName() + ' 1 周は、いつもの道 ', font: jp(hp) }, { t: txt, font: num(hp * 1.6), fill: RED, dy: 2 }, { t: ' 本分。', font: jp(hp) }], W / 2, L.headY + 4, 'center', halo);
    inkTag(W / 2, L.headY + hp * 0.62, [{ t: '1 周 ' + fmt(PERIM) + ' m ÷ いつもの道 ' + fmt(nz.L) + ' m（1 周＝PLATEAU の' + tShort() + 'の外形の周りの長さ）', font: jp(clamp(hp * 0.56, 11.5, 15), 700), fill: TAPE }]); ui.globalAlpha = 1; }
}
function drawNazoruBand(gx0, by) {
  let x = gx0;
  if (nz?.st === 'draw' && !nz.pts.length) {   // なぞる前：前の道で巻く／駅を替える
    if (michi > 0) x += button('nzPrev', '前の道（' + fmt(michi) + ' m）で巻く', x, by + 9, 30, false, null, 13, 12) + 14;
    drawStationRow(x, by);
  } else if (nz?.st === 'draw') {
    x += button('nzDone', 'ここまで', x, by + 9, 30, nz.pts.length >= 2, null, 13, 14) + 6; x += button('nzUndo', '1 つ戻す', x, by + 9, 30, false, null, 13, 12) + 6; x += button('nzCancel', 'やめる', x, by + 9, 30, false, null, 13, 12) + 14;
    if (!L.cmp) rich([{ t: '道に沿って押していく。最後の点かメジャー君を押しても「ここまで」', font: jp(12, 700), fill: SUB }], x, by + 29, 'left', null);   // 狭い画面では見出しの下に出す
  } else if (nz?.st === 'len') {
    x += button('nzTree', 'スカイツリーで測る', x, by + 9, 30, true, null, 13, 14) + 6; x += button('nzGo', tShort() + 'に巻く', x, by + 9, 30, false, null, 13, 12) + 6; x += button('nzRedo', 'なぞり直す', x, by + 9, 30, false, null, 13, 12) + 14;
    if (!L.cmp) rich([{ t: '長さだけを、この端末に覚えた（場所は覚えない）', font: jp(12, 700), fill: SUB }], x, by + 29, 'left', null);
  } else if (nz) { if (nz.st === 'result' || nz.st === 'tres') x += button('nzRedo', 'なぞり直す', x, by + 9, 30, false, null, 13, 14) + 14; rich([{ t: 'いつもの道 ', font: jp(12, 700), fill: SUB }, { t: fmt(nz.L), font: num(20) }, { t: ' m', font: num(13, 600) }], x, by + 31, 'left', null); }
}
// ====== 9c. 結果を持ち帰る：文をコピー・絵を保存（設計図 3.6） ======
function resultText() {
  if (sk?.st === 'result') return sk.P.p.name + 'の敷地は、' + tName() + ' ' + sk.n.toFixed(2) + ' 個分。（PLATEAU の土地利用モデルの敷地 ' + fmt(Math.round(sk.P.area)) + ' m² ÷ PLATEAU の' + tName() + 'の足元 ' + fmt(Math.round(DOME_T.area)) + ' m²）';
  const note = TG.tower3d ? '（高さ ' + DH.toFixed(1) + ' m は、PLATEAU の LOD2 の形のてっぺん）' : '（' + tName() + 'は PLATEAU の形：高さ ' + DH.toFixed(1) + ' m・足元 ' + fmt(AREA) + ' m²）';
  if (top === 'furu' && fs === 'result' && ov) return tName() + 'の体積は、' + stillParts(ov).join('') + note;
  if (top === 'furu' && fs === 'result') return tName() + 'の体積は、' + uName() + ' ' + bigNum() + ' ' + unit.ctr + '分。' + note;
  if (top === 'furu' && fs === 'home') { const s = stillOf(unit); if (s) return tName() + 'の体積は、' + stillParts(s).join('') + note; }
  if (top === 'tsumu' && tm?.st === 'result') return tName() + 'の高さは、' + uName() + ' ' + tsNum(tm.n) + ' ' + unit.ctr + '分。' + note;
  if (top === 'menseki' && ms?.st === 'result') return tName() + 'の面積は、' + msParts().join('') + '（' + (TG.ward ? '区の境の中の広さと、PLATEAU の建物の足元：' : 'PLATEAU の建物の足元：') + tName() + ' ' + m2txt(AREA) + ' m²、' + uName() + ' ' + m2txt(unit.area) + ' m²）';
  if (top === 'oku' && os === 'rest' && place?.done != null && !counting && !place.self) return (place.station ? stn(place.station) : 'ここ') + 'に' + tName() + ' 1 個を置くと、建物が ' + fmt(place.n) + ' 棟入った。' + (poked.length ? '（' + poked.length + ' 棟は屋根を突き抜けた）' : '') + note;
  if (top === 'nazoru' && nz?.st === 'len') return 'いつもの道は、' + fmt(nz.L) + ' m。';
  if (top === 'nazoru' && nz?.st === 'result') return tName() + ' 1 周は、いつもの道 ' + tsNum(nz.ratio) + ' 本分。' + note;
  if (top === 'nazoru' && nz?.st === 'tres') return 'いつもの道の長さは、東京スカイツリー ' + tsNum(nz.ratio) + ' 個分。（道 ' + fmt(nz.L) + ' m ÷ PLATEAU の東京スカイツリーの形のてっぺん ' + nz.H.toFixed(1) + ' m）';
  return null;
}
const PAGE_URL = 'https://yuu737.github.io/nankobun/';
function copyResult() { const txt = resultText(); if (!txt) return; const done = (ok) => { toast = { t0: clock, text: ok ? '文をコピーしました' : 'コピーできませんでした' }; }; try { navigator.clipboard.writeText(txt + '\n' + PAGE_URL).then(() => done(true), () => done(false)); } catch { done(false); } }
// 絵：今の画面から、押す物を抜いた 1 枚。自分で選んだ建物の形と、なぞった地図は載せない
function shotCanvas() {
  const hv = hero.visible, sm0 = shotMode; if (unit !== SAMPLE) hero.visible = false; shotMode = true; render();
  const c = document.createElement('canvas'); c.width = glc.width; c.height = glc.height; const g = c.getContext('2d'); g.drawImage(glc, 0, 0); g.drawImage(uic, 0, 0, c.width, c.height);
  shotMode = sm0; hero.visible = hv; render(); return c;
}
function saveResult() { if (!resultText() || !TG.label) return; shotCanvas().toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'nankobun_' + top + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast = { t0: clock, text: '絵を保存しました' }; }, 'image/png'); }
// <<< NAZORU

// ====== 10. 回す ======
setUnit(SAMPLE); resize(); poseLid(0); applySolid();
let last = performance.now();
function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!paused) step(dt); render(); requestAnimationFrame(loop); }
requestAnimationFrame(loop);

// 確かめ用の入口（内蔵ブラウザは裏に回ると描画が止まるので、時間を外から進める）
function P_diag() { return window.__proto._d0(); }
window.__proto = {
  advance(sec, fps = 60) { const n = Math.max(1, Math.round(sec * fps)); for (let i = 0; i < n; i++) { step(1 / fps); updateCamera(); } render(); return { clock: +clock.toFixed(2), top, fs, os, ts: +ts().toFixed(2), shown, inside: inside.length, pending }; },
  pause(on = true) { paused = on; },
  async tilesReady(ms = 9000) { const t0 = performance.now(); while (pending > 0 && performance.now() - t0 < ms) await new Promise((r) => setTimeout(r, 120)); render(); return { pending, tiles: Wd.tiles.size }; },
  async capture(name, q = 0.9, maxW = 1600) {
    render(); const k = Math.min(1, maxW / glc.width), c = document.createElement('canvas'); c.width = Math.round(glc.width * k); c.height = Math.round(glc.height * k);
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(glc, 0, 0, c.width, c.height); g.drawImage(uic, 0, 0, c.width, c.height);
    const r = await fetch('/__capture?name=' + encodeURIComponent(name), { method: 'POST', body: c.toDataURL('image/jpeg', q) }); return await r.text();
  },
  setSize(w, h, pr = 1.5) { forced = w ? { w, h, pr } : null; resize(); render(); return { W, H, PR }; },
  outline(on) { OUTLINE = on; render(); },
  scan: () => { const c = {}, ex = {}; for (let i = 0; i < B.length; i++) { const u = unitFromBuilding(i); if (!u || !(u.vol > 0)) continue; const w = stillOf(u); const k = w ? (w.why === 'big' && w.r < 1 ? 'over' : w.why) : 'ok'; c[k] = (c[k] || 0) + 1; if (k !== 'ok' && k !== 'over' && !ex[k]) ex[k] = [B[i].name, i, +w.r.toFixed(1), +u.hh.toFixed(1), +u.area.toFixed(0)]; } fitMemo = { k: '', v: null }; return { c, ex }; },   // 確かめ用：今の測りたい物に、街の建物を全部ものさしにした時の内訳
  useU(i) { setUnit(unitFromBuilding(i), top); sceneHome(1e9); return P_diag(); },   // 確かめ用：番号で選んだ建物をものさしに
  preset: (c) => runPreset(c), diag: () => P_diag(), _d0: () => ({ top, fs, T: TG.key, U: unit.key, still: stillOf(unit), over: !!overOf(unit), NW, RATIO: +RATIO.toPrecision(4), slab: !!pile.slab, tm: tm && { n: +tm.n.toPrecision(4), total: tm.total, st: tm.st }, ms: ms && { mode: ms.mode, n: +ms.n.toPrecision(4), st: ms.st }, uh: unit.h, uhh: unit.hh, ua: unit.area, uv: unit.vol, DH, AREA, DVOL, HLOD }), small: (n = 8) => B.map((b, i) => [b.name, b.vol, i]).filter((q) => q[0]).sort((a, b) => a[1] - b[1]).slice(0, n), ovInfo: () => (ov ? { r: ov.r, fit: ov.fit, rim: ov.rim, up: ov.up, TH: ov.TH, T: ov.T } : null),   // 確かめ用（12-05）
  show(t) { if (top !== 'furu') return false; homeIntro(true, 99); measured = true; startShow(); this.advance(Math.max(t, 0.001)); return pile.T; },   // 見せ場の t 秒目へ
  ms: () => (ms ? { n: +ms.n.toFixed(4), mode: ms.mode, st: ms.st, t: +(clock - ms.t0).toFixed(2), T: ms.T, cells: ms.cells.length, full: ms.cells.filter((c) => c.full).length, sum: +ms.sum.toFixed(4), shown: +ms.shown.toFixed(3), cd: +ms.cd.toFixed(2), cw: +ms.cw.toFixed(2) } : null),   // 面積（確かめ用）
  toOku() { enterOku(); }, toFuru(i) { return enterFuru(i == null ? null : unitFromBuilding(i), 1.2); }, toTsumu(i) { if (atTown()) return enterFuru(i == null ? null : unitFromBuilding(i), 1, 'tsumu'); if (i != null) setUnit(unitFromBuilding(i), 'tsumu'); farVeil = 1; tsumuHome(1); return true; },
  act(id, data = null) { act({ id, data }); }, nzAdd(x, z) { if (nz?.st === 'draw') nzAdd({ x, z }); return nz && { n: nz.pts.length, len: nz.len }; }, toNazoru(p = null) { return enterNazoru(p); }, setMichi(v) { michi = v; }, resultText: () => resultText(), get PERIM() { return PERIM; }, target: () => ({ ...TG, ring: TG.ring.length, tower: TG.tower ? TG.tower.length : null, SR, SV, SO, RM, RMAX, WIDTH, PERIM, WALLH }), setTarget(i) { act({ id: 'target', data: i }); return TG.name; }, targetBack() { act({ id: 'targetBack' }); return TG.name; }, setTower: (id) => chooseTower(id), setAct(v) { ACT = !!v; if (mjs.out && top !== 'nazoru') mjHome(); mjs.view = null; return ACT; }, mjView: () => ({ view: mjs.view, out: mjs.out, wp: { ...mjs.wp }, act: ACT, hasViews: !!mjv }), chips(on = true) { chipsSeen = on ? clock - 1 : 0; }, openMenu(k) { menu = k ? { kind: k, t0: clock } : null; }, menuRows: () => (menu ? menuRows().map((r) => r.t + (r.s ? '｜' + r.s : '') + (r.cur ? ' ●' : '')) : null), preset: (i) => runPreset(i), fit: () => fitMsg(unit),
  async shot(name) { const c = shotCanvas(); const r = await fetch('/__capture?name=' + encodeURIComponent(name), { method: 'POST', body: c.toDataURL('image/jpeg', 0.9) }); return await r.text(); }, orbit(az, zoom = 1) { orb.az = az; orb.zoom = zoom; }, width: () => startWidth(), tm: () => (tm ? { n: tm.n, total: tm.total, st: tm.st, t: clock - tm.t0, T: tm.T, landed: tm.landed, hU: tm.hU } : null), mj: () => ({ out: mjs.out, outK: mjs.outK, sp: mjs.sp, wp: mjs.wp, G: mjGeom(), view: mjs.view, walk: mjs.walk, wFrom: !!mjs.wFrom, vflip: mjs.vflip, run: ms && { on: ms.runOn, x: ms.runX, t: clock - ms.t0, st: ms.st } }), place: () => place, nz: () => nz,
  // 動画の書き出し：外から時間を進めて 1 コマずつ captures/rec_名前_0000.jpg に保存（つなぐのは ffmpeg：-framerate 30 -i rec_名前_%04d.jpg）
  async record(name, sec, fps = 30, maxW = 1280) { const was = paused; paused = true; const n = Math.round(sec * fps); for (let i = 0; i < n; i++) { step(1 / fps); await this.capture('rec_' + name + '_' + String(i).padStart(4, '0'), 0.9, maxW); } paused = was; return n; }, go(name) { const s = stations.find((q) => q.name === name); return s ? goStation(s) : false; },
  async type(q) { await getStations(); qEl.value = q; cands = search(q); render(); return cands.map((c) => c[0] + '｜' + c[3]); },
  async typeAddr(q) { await getStations(); qEl.value = q; cands = search(q); addrSearch(q); await new Promise((r) => setTimeout(r, 1500)); render(); return cands.map((c) => c[0] + '｜' + c[3] + '｜' + c[1] + ',' + c[2]); },
  goPlace(name, lat, lon, loadR = null) { PLACES.add(name); return goStation({ name, lat, lon, lines: '', ...(loadR ? { loadR } : {}) }); },   /* loadR＝読む広さ（m）。長い道をなぞる時に広げる */
  count: () => (top === 'tsumu' && tm ? { n: tm.landed, st: tm.st, t: clock - tm.t0, T: tm.T, ans: tm.n } : top === 'menseki' && ms ? { n: ms.shown, st: ms.st, t: clock - ms.t0, T: ms.T, ans: ms.n } : top === 'furu' ? { n: showing() ? Math.min(landedAt(ts()), NW) : 0, st: fs, t: ts(), T: pile.T, ans: RATIO } : null),
  fog(k = 1) { fogK = k; },
  nzTree() { nzTree(); return nz && { st: nz.st, L: nz.L, T: nz.T }; }, tree: () => (nz && nz.A ? { st: nz.st, L: nz.L, H: nz.H, ratio: nz.ratio, n: nz.n, landed: nz.landed, T: nz.T, t: clock - nz.t0, A: nz.A, B: nz.B, dir: nz.dir, cam: nz.cam, w: nz.w, ready: !!nz.trees } : null), treeK: () => treeK,   /* 確かめ・撮影用：スカイツリーで測る（12-02） */
  cam2(pos, tgt) { camOv = pos ? { pos, tgt } : null; updateCamera(); render(); }, geom: () => ({ home: HOME, house: { x: housePos.x, y: housePos.y, z: housePos.z }, unit: { d: unit.d, w: unit.w, hh: unit.hh }, DH, RM, camPos: camera.position.toArray(), heroVisible: hero.visible, bxz: (i) => ({ x: Wd.bx[i], z: Wd.bz[i], h: Wd.bh[i] }) }),
  toXZ: (lat, lon) => Wd.toXZ(lat, lon), toLatLon: (x, z) => Wd.toLatLon(x, z), nzDone: () => nzDone(),
  foot(rad = 80) { if (Wd.kind !== 'town') return []; const o = Wd.toLatLon(0, 0); return { origin: o, b: Wd.recs.filter((r) => Math.hypot(r.x, r.z) < rad).map((r) => ({ i: r.i, usage: r.usage, h: r.h, area: r.area, ring: (footprintOfTown(r.i) || []).map(([x, z]) => { const q = Wd.toLatLon(x, z); return [+q.lat.toFixed(7), +q.lon.toFixed(7)]; }) })) }; },   /* 確かめ用：まわりの建物の足元（緯度経度） */
  view(el, x, z, w) { orb.el = el; panTo = { x, z }; camT.set(x, 0, z); camWOver = camW = w; updateCamera(); render(); },   /* 確かめ・撮影用：見下ろす角度・見る所・幅 */ pickCand: (k = 0) => (cands[k] ? pickCand(cands[k]) : false),
  async goName(name, k = 0) { await getStations(); const c = search(name).filter((s) => s[0] === name)[k]; return c ? goStation({ name: c[0], lat: c[1], lon: c[2], lines: c[3] }) : false; },
  far: () => (far ? { loaded: far.loaded, res: far.res ? far.res.status : null, t1: far.t1, km: far.km } : null), world: () => ({ key: Wd.key, kind: Wd.kind, n: Wd.n, label: Wd.label, stats: Wd.stats ?? null, traces: traces.length, towns: towns.size }), notice: () => notice,
  pick(i) { picked = { i, t0: clock - 1 }; }, cancel(reason = 'cancel') { if (os === 'far' && far?.ac && !far.res) { far.ac.abort(reason); return true; } return false; }, zoom(w) { camWOver = w; if (w) camW = w; },
  table: () => (Wd !== city ? [] : stations).map((s) => { const l = insideAt(s.x, s.z); return { name: s.name, n: l.length, poke: pokedOf(l, s.x, s.z).length, over: l.filter((i) => bh[i] > DH).length }; }),
  cam: () => ({ p: camera.position.toArray().map((v) => +v.toFixed(1)), near: camera.near, far: camera.far, wide: pile.slab?.wide, grid: pile.slab && [pile.slab.rows, pile.slab.cols, pile.slab.side], line: pile.slab?.line }),   // 確かめ用
  slab: () => { const S = pile.slab; return S && { k0: S.k0, ts: +S.ts.toFixed(3), f: +S.f.toFixed(3), n: pile.n, T: Object.fromEntries(Object.entries(pile.T).map(([k, v]) => [k, Number.isFinite(v) ? +v.toFixed(2) : v])), nat: S.nat.map((N) => ({ k: N.k, enter: +N.enter0.toFixed(2), hop: +N.hop.toFixed(2), st: +N.st.toFixed(2), end: +N.end.toFixed(2) })), rest0: S.rest0, rest: S.rest.map((R) => +R.land.toFixed(2)), nLine: S.nLine, cut: S.cut }; },   // 板にして積む時の中身（確かめ用）
  info: () => ({ W, H, PR, top, fs, os, clock, ts: ts(), unit: { ...unit, ring: unit.ring ? unit.ring.length : null }, RATIO, NW, FRAC, pile: { n: pile.n, q: +pile.q.toFixed(3), c: +pile.c.toFixed(3), cols: pile.cols, want: +pile.want.toFixed(1), layers: pile.layers, topY: +pile.topY.toFixed(1), T: pile.T }, ROOF_P, WALLH, DH, RM: +RM.toFixed(1), PERIM: +PERIM.toFixed(1), shown, inside: inside.length, poked: poked.length, best, traces: traces.length, pending, tiles: Wd.tiles.size, mapK, solidK, pos: { ...pos }, layout: L }),
  S3, get bx() { return Wd.bx; }, get bz() { return Wd.bz; }, get bh() { return Wd.bh; }, get recs() { return Wd.recs; }, B, hits, get camera() { return camera; },
  orb: () => ({ az: +orb.az.toFixed(2), el: +orb.el.toFixed(2), zoom: +orb.zoom.toFixed(3), camW: +camW.toFixed(1), panTo, pinch: pinch ? pinch.mode ?? 'wait' : null, pinchAfter, ptrs: ptrs.size }),   // 確かめ用：指 2 本で動いた所
};
