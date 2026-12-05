// 緯度経度 → その周りの建物（PLATEAU 建築物 LOD1 の 3D Tiles を、ブラウザだけで読む）
//   const t = await loadTown(35.7072, 139.7604, 350);
//   t.buildings[k] … 1 棟。t.geometry … 白い立体（属性 bid ＝ buildings の番号）
// 座標：原点＝渡した点。x＝東（m）、y＝上（m）、z＝南が正（three.js で北が −z）。
// 地面：既定は「建物ごとに足元を y=0 にそろえる」（ground:'flat'）。'terrain' で標高どおり（原点の近くの地面を 0）。
// 道筋：国土地理院の逆引き（市区町村コード）→ data/bldg_index.json → 入口の tileset → 実体の tileset
//       → 円にかかる末端（葉）の b3dm → バッチ表（属性）＋ glTF（Draco）を開く。
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export const CFG = {
  indexUrl: new URL('./data/bldg_index.json', import.meta.url).href,
  dracoPath: new URL('./vendor/jsm/libs/draco/gltf/', import.meta.url).href,   // 同梱（three r170 の物）
  geocoder: 'https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress',
};
export function configure(o) { Object.assign(CFG, o); }

// ---------- 座標（WGS84 → 地心座標 ECEF → 原点の東・北・上） ----------
const A = 6378137, FL = 1 / 298.257223563, E2 = FL * (2 - FL), D2R = Math.PI / 180;
function ecef(latR, lonR, h) {
  const s = Math.sin(latR), c = Math.cos(latR), N = A / Math.sqrt(1 - E2 * s * s);
  return [(N + h) * c * Math.cos(lonR), (N + h) * c * Math.sin(lonR), (N * (1 - E2) + h) * s];
}
// 原点（緯度経度）の局所座標系。toLocal は three.js の向き（x 東・y 上・z 南）で返す
export function localFrame(lat, lon) {
  const p = lat * D2R, l = lon * D2R, sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l);
  const O = ecef(p, l, 0);
  const E = [-sl, cl, 0], N = [-sp * cl, -sp * sl, cp], U = [cp * cl, cp * sl, sp];
  const W = 1 - E2 * sp * sp, RN = A / Math.sqrt(W), RM = A * (1 - E2) / (W * Math.sqrt(W));
  const toLocal = (la, lo, h = 0) => {
    const q = ecef(la * D2R, lo * D2R, h), dx = q[0] - O[0], dy = q[1] - O[1], dz = q[2] - O[2];
    return { x: E[0] * dx + E[1] * dy, y: U[0] * dx + U[1] * dy + U[2] * dz, z: -(N[0] * dx + N[1] * dy + N[2] * dz) };
  };
  // 逆向き（近い所だけ。地図のタイル合わせ用）
  const toLatLon = (x, z) => ({ lat: lat + (-z / RM) / D2R, lon: lon + (x / (RN * cp)) / D2R });
  return { lat, lon, latR: p, lonR: l, O, E, N, U, mPerRadLat: RM, mPerRadLon: RN * cp, toLocal, toLatLon };
}

// ---------- 小物 ----------
// 市区町村コードの読み替え：PLATEAU のデータの年度より後に区が組み替わった市。国土地理院の逆引きは新しいコードを返す
//   浜松市（2024-01-01）：中央区 22138 ← 旧 中・東・西・南・北区、浜名区 22139 ← 旧 北・浜北区、天竜区 22140 ← 旧 天竜区
export const CODE_ALIAS = { '22138': ['22131', '22132', '22133', '22134', '22135'], '22139': ['22135', '22136'], '22140': ['22137'] };
// そのコードの建物を持つ、対応表のコード（読み替えを含む）。near＝{F, r} を渡すと、範囲（bbox）が円にかかる物だけ
export function coveredCodes(code, idx, near = null) {
  const list = idx[code] ? [code] : (CODE_ALIAS[code] || []).filter((c) => idx[c]);
  if (!near) return list;
  const { F, r } = near, D = 180 / Math.PI;
  return list.filter((c) => { const b = idx[c].bbox; if (!b) return true; return regionHits({ region: [b[0] / D, b[1] / D, b[2] / D, b[3] / D] }, F, r + 50); });
}
let indexP = null;
export function getIndex() { return (indexP ??= fetch(CFG.indexUrl).then((r) => { if (!r.ok) throw new Error('bldg_index.json ' + r.status); return r.json(); })); }
let draco = null;
function getDraco() {
  if (!draco) { draco = new DRACOLoader(); draco.setDecoderPath(CFG.dracoPath); draco.setWorkerLimit(4); draco.preload(); }
  return draco;
}
const jsonCache = new Map();
function getJson(url, signal) {
  if (!jsonCache.has(url)) jsonCache.set(url, fetch(url, { signal }).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }).catch((e) => { jsonCache.delete(url); throw e; }));
  return jsonCache.get(url);
}
async function fetchBytes(url, opts, onBytes) {
  const r = await fetch(url, { signal: opts.signal, ...(opts.noCache ? { cache: 'no-store' } : {}) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  if (!r.body || !onBytes) return r.arrayBuffer();
  const len = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onBytes(value.length, len); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out.buffer;
}
export async function muniAt(lat, lon, signal = null) {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 8000), off = () => ac.abort(); signal?.addEventListener('abort', off);
  try {
    const r = await fetch(`${CFG.geocoder}?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`, { signal: ac.signal });
    const j = await r.json(); const c = j?.results?.muniCd;
    return c ? { code: String(c).padStart(5, '0'), town: j.results.lv01Nm || '' } : null;
  } finally { clearTimeout(to); signal?.removeEventListener('abort', off); }
}
const now = () => performance.now();
const median = (a) => { if (!a.length) return null; const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };

// ---------- b3dm ----------
const td = new TextDecoder();
const jsonAt = (buf, off, len) => (len ? JSON.parse(td.decode(new Uint8Array(buf, off, len)).replace(/[\0\s]+$/, '')) : {});
const CT = { BYTE: [1, 'getInt8'], UNSIGNED_BYTE: [1, 'getUint8'], SHORT: [2, 'getInt16'], UNSIGNED_SHORT: [2, 'getUint16'], INT: [4, 'getInt32'], UNSIGNED_INT: [4, 'getUint32'], FLOAT: [4, 'getFloat32'], DOUBLE: [8, 'getFloat64'] };
export function parseB3dm(buf) {
  const dv = new DataView(buf);
  const magic = td.decode(new Uint8Array(buf, 0, 4));
  if (magic !== 'b3dm') throw new Error('b3dm ではない（' + magic + '）');
  const ftJ = dv.getUint32(12, true), ftB = dv.getUint32(16, true), btJ = dv.getUint32(20, true), btB = dv.getUint32(24, true);
  if (btJ >= 0x22000000) throw new Error('古い形の b3dm ヘッダー');
  let off = 28;
  const ft = jsonAt(buf, off, ftJ); off += ftJ; const ftBin = off; off += ftB;
  const bt = jsonAt(buf, off, btJ); off += btJ; const btBin = off; off += btB;
  const glbOff = off;
  let n = ft.BATCH_LENGTH;
  if (n && typeof n === 'object') n = dv.getUint32(ftBin + (n.byteOffset || 0), true);
  // バッチ表のバイナリ側（_x など）。並びが 8 の倍数にそろっていない事があるので DataView で読む
  const binProp = (def) => {
    const [sz, fn] = CT[def.componentType] || []; if (!sz || (def.type && def.type !== 'SCALAR')) return null;
    const out = new Float64Array(n), base = btBin + (def.byteOffset || 0);
    for (let i = 0; i < n; i++) out[i] = dv[fn](base + i * sz, true);
    return out;
  };
  const props = {};
  for (const [k, v] of Object.entries(bt)) props[k] = Array.isArray(v) ? v : (v && typeof v === 'object' && 'byteOffset' in v ? binProp(v) : v);
  let rtc = ft.RTC_CENTER;
  if (rtc && !Array.isArray(rtc)) rtc = [0, 1, 2].map((i) => dv.getFloat32(ftBin + rtc.byteOffset + i * 4, true));
  const g = parseGlb(buf, glbOff);
  return { n: n || 0, ft, props, rtc, ...g, buf, sizes: { header: 28, ftJ, ftB, btJ, btB, glb: g.glen, total: buf.byteLength } };
}
function parseGlb(buf, glbOff) {
  const gdv = new DataView(buf, glbOff);
  if (td.decode(new Uint8Array(buf, glbOff, 4)) !== 'glTF') throw new Error('glb が無い');
  const gver = gdv.getUint32(4, true); if (gver !== 2) throw new Error('glTF ' + gver + ' は読めない');
  const glen = gdv.getUint32(8, true);
  let o = 12, gltf = null, binOff = -1, binLen = 0;
  while (o < glen) {
    const cl = gdv.getUint32(o, true), ct = gdv.getUint32(o + 4, true);
    if (ct === 0x4E4F534A) gltf = jsonAt(buf, glbOff + o + 8, cl); else if (ct === 0x004E4942) { binOff = glbOff + o + 8; binLen = cl; }
    o += 8 + cl;
  }
  return { gltf, binOff, binLen, glen };
}
// 3D Tiles 1.1（葉が .glb）：属性は EXT_structural_metadata の表。2025 年度の 7 市区町村（台東区・池田市など）がこの形
const MD_T = { INT8: Int8Array, UINT8: Uint8Array, INT16: Int16Array, UINT16: Uint16Array, INT32: Int32Array, UINT32: Uint32Array, FLOAT32: Float32Array, FLOAT64: Float64Array, INT64: BigInt64Array, UINT64: BigUint64Array };
function parseGlbTile(buf) {
  const g = parseGlb(buf, 0), j = g.gltf, sm = j.extensions?.EXT_structural_metadata, props = {};
  const table = sm?.propertyTables?.[0], cls = table && sm.schema?.classes?.[table.class];
  const n = table?.count ?? 0;
  const view = (bi) => { const bv = j.bufferViews[bi]; return { off: g.binOff + (bv.byteOffset || 0), len: bv.byteLength }; };
  const typed = (bi, C, count) => { const v = view(bi), b = buf.slice(v.off, v.off + Math.min(v.len, count * C.BYTES_PER_ELEMENT)); return new C(b); };
  if (table && cls) for (const [name, tp] of Object.entries(table.properties || {})) {
    const def = cls.properties?.[name]; if (!def || def.array) continue;
    try {
      if (def.type === 'STRING') {
        const OC = MD_T[tp.stringOffsetType || 'UINT32'] || Uint32Array, offs = typed(tp.stringOffsets, OC, n + 1), v = view(tp.values), bytes = new Uint8Array(buf, v.off, v.len), out = new Array(n);
        for (let i = 0; i < n; i++) { const s = td.decode(bytes.subarray(Number(offs[i]), Number(offs[i + 1]))); out[i] = s === def.noData || s === '￿' ? null : s; }
        props[name] = out;
      } else if (def.type === 'SCALAR' && MD_T[def.componentType]) {
        const a = typed(tp.values, MD_T[def.componentType], n), out = new Array(n);
        for (let i = 0; i < n; i++) { const x = Number(a[i]); out[i] = def.noData != null && (x === def.noData || (Math.abs(x) > 1e300)) ? null : x; }
        props[name] = out;
      } else if (def.type === 'ENUM') {
        const en = sm.schema.enums?.[def.enumType], a = typed(tp.values, MD_T[en?.valueType || 'UINT16'], n), map = new Map((en?.values || []).map((e) => [e.value, e.name]));
        props[name] = Array.from(a, (x) => map.get(Number(x)) ?? null);
      }
    } catch { /* 読めない属性は飛ばす */ }
  }
  return { n, ft: {}, props, rtc: null, ...g, buf, sizes: { header: 0, ftJ: 0, ftB: 0, btJ: 0, btB: 0, glb: g.glen, total: buf.byteLength } };
}
const parseTile = (buf) => (td.decode(new Uint8Array(buf, 0, 4)) === 'glTF' ? parseGlbTile(buf) : parseB3dm(buf));
// 軽い読み方（opts.lite）：範囲指定で、先頭（ヘッダーと feature table）と glb だけを取る。バッチ表（属性の JSON、全体の 6〜7 割）は取らない。
// 建物の中心・箱の高さ・足元は形（_BATCHID ごとの頂点の範囲）から出す。高さ（measuredHeight）・用途・名前・gml_id は来ない。
async function fetchLite(url, opts, onBytes) {
  const init = (r) => ({ headers: { Range: r }, signal: opts.signal, ...(opts.noCache ? { cache: 'no-store' } : {}) });
  const r1 = await fetch(url, init('bytes=0-1023'));
  if (r1.status !== 206) throw new Error('範囲指定が効かない（' + r1.status + '）');
  const head = await r1.arrayBuffer(); onBytes?.(head.byteLength);
  const dv = new DataView(head), total = dv.getUint32(8, true), ftJ = dv.getUint32(12, true), ftB = dv.getUint32(16, true), btJ = dv.getUint32(20, true), btB = dv.getUint32(24, true);
  const ft = jsonAt(head, 28, Math.min(ftJ, head.byteLength - 28));
  const glbOff = 28 + ftJ + ftB + btJ + btB;
  const r2 = await fetch(url, init(`bytes=${glbOff}-${total - 1}`));
  if (r2.status !== 206) throw new Error('範囲指定が効かない（' + r2.status + '）');
  const glb = await r2.arrayBuffer(); onBytes?.(glb.byteLength);
  const g = parseGlb(glb, 0);
  return { lite: true, n: typeof ft.BATCH_LENGTH === 'number' ? ft.BATCH_LENGTH : 0, ft, props: {}, rtc: Array.isArray(ft.RTC_CENTER) ? ft.RTC_CENTER : null, ...g, buf: glb, bytes: head.byteLength + glb.byteLength, sizes: { header: 28, ftJ, ftB, btJ, btB, glb: g.glen, total, fetched: head.byteLength + glb.byteLength } };
}

const GL_TYPES = { 5120: 'Int8Array', 5121: 'Uint8Array', 5122: 'Int16Array', 5123: 'Uint16Array', 5125: 'Uint32Array', 5126: 'Float32Array' };
const GL_CTOR = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BATCH_NAMES = ['_BATCHID', 'BATCHID', '_FEATURE_ID_0'];
function readAccessor(t, ai) {
  const g = t.gltf, a = g.accessors[ai], bv = g.bufferViews[a.bufferView], C = GL_CTOR[a.componentType], nc = NCOMP[a.type];
  const start = t.binOff + (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || 0, es = C.BYTES_PER_ELEMENT;
  const out = new C(a.count * nc);
  if (!stride || stride === es * nc) { const src = new Uint8Array(t.buf, start, a.count * nc * es); new Uint8Array(out.buffer).set(src); return out; }
  const dv = new DataView(t.buf), fn = 'get' + C.name.replace('Array', '');
  for (let i = 0; i < a.count; i++) for (let c = 0; c < nc; c++) out[i * nc + c] = dv[fn](start + i * stride + c * es, true);
  return out;
}
// glTF の中のメッシュを全部、{ pos, nor, bid, idx, mat } で返す（Draco は worker で開く）
async function decodePrims(t) {
  const g = t.gltf, out = [];
  const nodeMats = [];
  const visit = (ni, parent) => {
    const nd = g.nodes[ni], m = new THREE.Matrix4();
    if (nd.matrix) m.fromArray(nd.matrix); else m.compose(new THREE.Vector3(...(nd.translation || [0, 0, 0])), new THREE.Quaternion(...(nd.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(nd.scale || [1, 1, 1])));
    const w = parent ? parent.clone().multiply(m) : m;
    if (nd.mesh != null) nodeMats.push([nd.mesh, w]);
    for (const c of nd.children || []) visit(c, w);
  };
  const sc = g.scenes?.[g.scene ?? 0];
  if (sc) for (const ni of sc.nodes) visit(ni, null); else g.meshes.forEach((_, i) => nodeMats.push([i, new THREE.Matrix4()]));
  const jobs = [];
  for (const [mi, mat] of nodeMats) for (const p of g.meshes[mi].primitives) {
    if (p.mode != null && p.mode !== 4) continue;
    const bname = BATCH_NAMES.find((k) => p.attributes[k] != null);
    const ext = p.extensions?.KHR_draco_mesh_compression;
    if (ext) {
      const bv = g.bufferViews[ext.bufferView], s = t.binOff + (bv.byteOffset || 0);
      const bytes = t.buf.slice(s, s + bv.byteLength);
      const ids = { position: ext.attributes.POSITION }, types = { position: 'Float32Array' };
      if (ext.attributes.NORMAL != null) { ids.normal = ext.attributes.NORMAL; types.normal = 'Float32Array'; }
      if (bname && ext.attributes[bname] != null) { ids.bid = ext.attributes[bname]; types.bid = GL_TYPES[g.accessors[p.attributes[bname]].componentType] || 'Float32Array'; }
      jobs.push(new Promise((res, rej) => getDraco().decodeDracoFile(bytes, res, ids, types, THREE.LinearSRGBColorSpace, rej)).then((geo) => {
        out.push({ pos: geo.attributes.position.array, nor: geo.attributes.normal?.array ?? null, bid: geo.attributes.bid?.array ?? null, idx: geo.index?.array ?? null, mat });
      }));
    } else {
      out.push({ pos: readAccessor(t, p.attributes.POSITION), nor: p.attributes.NORMAL != null ? readAccessor(t, p.attributes.NORMAL) : null, bid: bname ? readAccessor(t, p.attributes[bname]) : null, idx: p.indices != null ? readAccessor(t, p.indices) : null, mat });
    }
  }
  await Promise.all(jobs);
  return out;
}

// ---------- tileset：円にかかる葉を集める ----------
function regionHits(bv, F, r) {
  const rg = bv?.region; if (!rg) return true;         // box・sphere は来ない想定。来たら読む側に倒す
  const x0 = (rg[0] - F.lonR) * F.mPerRadLon, x1 = (rg[2] - F.lonR) * F.mPerRadLon, y0 = (rg[1] - F.latR) * F.mPerRadLat, y1 = (rg[3] - F.latR) * F.mPerRadLat;
  const cx = Math.min(Math.max(0, x0), x1), cy = Math.min(Math.max(0, y0), y1);
  return Math.hypot(cx, cy) <= r;
}
async function collectLeaves(url, F, r, out, info, depth = 0, signal = null) {
  if (depth > 4) throw new Error('tileset の入れ子が深すぎる');
  const ts = await getJson(url, signal);
  info.tilesets.push(url);
  const walk = async (node) => {
    if (!regionHits(node.boundingVolume, F, r)) return;
    if (node.transform) info.warn.add('tile.transform あり（無視した）');
    const kids = node.children || [];
    if (kids.length) { await Promise.all(kids.map(walk)); return; }
    const uri = node.content?.uri ?? node.content?.url; if (!uri) return;
    const abs = new URL(uri, url).href;
    if (/\.json(\?|#|$)/i.test(abs)) await collectLeaves(abs, F, r, out, info, depth + 1, signal);
    else out.push({ url: abs, ge: node.geometricError, region: node.boundingVolume.region, tileset: url });
  };
  await walk(ts.root);
}

// ---------- 1 枚の葉 → 局所座標の頂点と建物 ----------
function attrGetter(t) {
  const P = t.props, at = Array.isArray(P.attributes) ? P.attributes : null;
  const parsed = new Map();
  const rec = (i) => { if (!at) return null; let a = at[i]; if (typeof a === 'string') { if (!parsed.has(i)) { try { parsed.set(i, JSON.parse(a)); } catch { parsed.set(i, null); } } a = parsed.get(i); } return a; };
  return (i, ...names) => {
    for (const k of names) { const v = P[k]; if (v && v.length > i && v[i] != null) return v[i]; }
    const a = rec(i); if (!a) return null;
    for (const k of names) { if (a[k] != null) return a[k]; const m = k.match(/^uro:(\w+?)_uro:(\w+)$/); if (m && Array.isArray(a['uro:' + m[1]]) && a['uro:' + m[1]][0]?.['uro:' + m[2]] != null) return a['uro:' + m[1]][0]['uro:' + m[2]]; }
    return null;
  };
}
function processTile(t, prims, F, r) {
  const n = t.n, C = t.rtc ? t.rtc : (t.gltf.extensions?.CESIUM_RTC?.center ?? [0, 0, 0]);
  const dX = C[0] - F.O[0], dY = C[1] - F.O[1], dZ = C[2] - F.O[2], E = F.E, N = F.N, U = F.U;
  // 建物ごとの頂点の範囲（足元の高さ＝最も低い頂点）
  const mnY = new Float64Array(n).fill(Infinity), mxY = new Float64Array(n).fill(-Infinity), mnX = new Float64Array(n).fill(Infinity), mxX = new Float64Array(n).fill(-Infinity), mnZ = new Float64Array(n).fill(Infinity), mxZ = new Float64Array(n).fill(-Infinity);
  const v = new THREE.Vector3();
  const loc = prims.map((p) => {
    const nv = p.pos.length / 3, pos = new Float32Array(nv * 3), nor = p.nor ? new Float32Array(nv * 3) : null, bid = new Int32Array(nv);
    const nm = new THREE.Matrix3().getNormalMatrix(p.mat), ident = p.mat.equals(new THREE.Matrix4());
    for (let k = 0; k < nv; k++) {
      let gx = p.pos[k * 3], gy = p.pos[k * 3 + 1], gz = p.pos[k * 3 + 2];
      if (!ident) { v.set(gx, gy, gz).applyMatrix4(p.mat); gx = v.x; gy = v.y; gz = v.z; }
      // glTF は Y が上 → 3D Tiles は Z が上：(x, y, z) → (x, −z, y)。それに CESIUM_RTC の中心を足すと ECEF
      const X = dX + gx, Y = dY - gz, Z = dZ + gy;
      const e = E[0] * X + E[1] * Y, nn = N[0] * X + N[1] * Y + N[2] * Z, u = U[0] * X + U[1] * Y + U[2] * Z;
      pos[k * 3] = e; pos[k * 3 + 1] = u; pos[k * 3 + 2] = -nn;
      const b = p.bid ? Math.round(p.bid[k]) : -1; bid[k] = b;
      if (b >= 0 && b < n) {
        if (u < mnY[b]) mnY[b] = u; if (u > mxY[b]) mxY[b] = u;
        if (e < mnX[b]) mnX[b] = e; if (e > mxX[b]) mxX[b] = e;
        if (-nn < mnZ[b]) mnZ[b] = -nn; if (-nn > mxZ[b]) mxZ[b] = -nn;
      }
      if (nor) {
        let a = p.nor[k * 3], c = p.nor[k * 3 + 1], d = p.nor[k * 3 + 2];
        if (!ident) { v.set(a, c, d).applyMatrix3(nm).normalize(); a = v.x; c = v.y; d = v.z; }
        const X2 = a, Y2 = -d, Z2 = c;
        nor[k * 3] = E[0] * X2 + E[1] * Y2; nor[k * 3 + 1] = U[0] * X2 + U[1] * Y2 + U[2] * Z2; nor[k * 3 + 2] = -(N[0] * X2 + N[1] * Y2 + N[2] * Z2);
      }
    }
    return { pos, nor, bid, idx: p.idx ?? Uint32Array.from({ length: nv }, (_, k) => k) };
  });
  // 屋根の面積（上を向いた三角形の水平の広さ）＝ LOD1 なら足元の広さ。属性に無い市のための控え
  const roofA = new Float64Array(n);
  for (const L of loc) {
    const p = L.pos, I = L.idx;
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3, bi = L.bid[I[k]]; if (bi < 0 || bi >= n) continue;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
      const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx, len = Math.hypot(cx, cy, cz);
      if (len > 0 && Math.abs(cy) > 0.98 * len && p[a + 1] > mnY[bi] + 0.5) roofA[bi] += Math.abs(cy) / 2;
    }
  }
  const P = t.props, get = attrGetter(t);
  const hasXY = P._x && P._y && P._x.length === n;
  const recs = [];
  for (let b = 0; b < n; b++) {
    let x, z;
    if (hasXY) { const q = F.toLocal(P._y[b], P._x[b]); x = q.x; z = q.z; }
    else if (mnX[b] <= mxX[b]) { x = (mnX[b] + mxX[b]) / 2; z = (mnZ[b] + mxZ[b]) / 2; }
    else continue;
    const hasMesh = mnY[b] <= mxY[b];
    const zmin = P._zmin?.[b], zmax = P._zmax?.[b];
    const hm = get(b, 'bldg:measuredHeight', 'bldg:measuredheight');
    const aAttr = +get(b, 'uro:BuildingDetailAttribute_uro:buildingFootprintArea');   // −9999 は「不明」の印（札幌 2020 など）
    const st = get(b, 'bldg:storeysAboveGround');
    const hBox = zmin != null && zmax != null && zmax > zmin ? zmax - zmin : (hasMesh ? mxY[b] - mnY[b] : null);
    recs.push({
      b, x, z, inside: Math.hypot(x, z) <= r, hasMesh,
      base: hasMesh ? mnY[b] : null, top: hasMesh ? mxY[b] : null, meshH: hasMesh ? mxY[b] - mnY[b] : null,
      bx: hasMesh ? (mnX[b] + mxX[b]) / 2 : null, bz: hasMesh ? (mnZ[b] + mxZ[b]) / 2 : null,
      id: get(b, 'gml_id', 'gml:id', 'id'), h: hm == null || hm === '' || +hm <= -9999 ? null : +hm, hBox, elev: zmin ?? null,
      area: aAttr > 0 ? aAttr : (roofA[b] > 0 ? +roofA[b].toFixed(1) : null), areaMesh: roofA[b] > 0 ? +roofA[b].toFixed(1) : null,
      usage: get(b, 'bldg:usage'), usageCode: get(b, 'bldg:usage_code'), storeys: st == null || +st < 0 || +st >= 9999 ? null : +st,
      name: get(b, 'gml:name', 'name'), heightType: get(b, 'uro:lod1HeightType'),
    });
  }
  return { loc, recs };
}

// ---------- 本体 ----------
/**
 * 緯度経度の周り radiusM メートルの建物を読む。
 * opts: { ground: 'flat'|'terrain', multiCity: true（円の縁の 8 点も逆引きし、隣の区の建物も読む）, noCache: false, geometry: true,
 *         lite: false（true で範囲指定を使い、属性の JSON を取らない。約 3 割の重さ。h・用途・名前・id は null）,
 *         signal: AbortSignal（止めると status:'aborted'、message＝止めた理由）}
 */
export async function loadTown(lat, lon, radiusM = 350, onProgress = null, opts = {}) {
  const o = { ground: 'flat', multiCity: true, noCache: false, geometry: true, ...opts };
  const t0 = now(), F = localFrame(lat, lon), prog = (p) => { try { onProgress?.(p); } catch { /* */ } };
  const res = { status: 'error', message: '', cityCode: null, cityName: null, dataYear: null, origin: { lat, lon }, buildings: [], geometry: null, stats: { tiles: 0, bytes: 0, msFetch: 0, msParse: 0, nBuildingsInTiles: 0, nullHeights: 0 } };
  try {
    prog({ phase: 'geocode' });
    const [idx, center, ...ring] = await Promise.all([
      getIndex(), muniAt(lat, lon, o.signal),
      ...(o.multiCity ? Array.from({ length: 8 }, (_, k) => { const a = k * Math.PI / 4, q = F.toLatLon(Math.cos(a) * radiusM, -Math.sin(a) * radiusM); return muniAt(q.lat, q.lon, o.signal).catch(() => null); }) : []),
    ]);
    const msGeocode = now() - t0;
    if (!center) { res.status = 'nodata'; res.message = '国土地理院の逆引きで市区町村が分からない（海の上か、国外）'; return res; }
    res.cityCode = center.code; res.town = center.town;
    const codes = [...new Set([center.code, ...ring.filter(Boolean).map((q) => q.code)])];
    const near = { F, r: radiusM }, centerHave = coveredCodes(center.code, idx, near);
    const have = [...new Set(codes.flatMap((c) => coveredCodes(c, idx, near)))];
    res.codes = codes; res.codesLoaded = have;
    if (centerHave.length) res.cityName = idx[centerHave[0]].pref + idx[centerHave[0]].name;
    if (!have.length) { res.status = 'nodata'; res.message = `この市区町村（${center.code} ${center.town}）には PLATEAU の建築物モデル（LOD1）が無い`; res.stats.msGeocode = Math.round(msGeocode); return res; }
    if (!centerHave.length) res.message = `真ん中の市区町村（${center.code}）には無く、隣（${have.join('・')}）の建物だけ`;

    prog({ phase: 'tileset', codes: have });
    const leaves = [], info = { tilesets: [], warn: new Set() };
    const yearOf = {};
    await Promise.all(have.map(async (c) => {
      const L = [], inf = { tilesets: [], warn: info.warn };
      try { await collectLeaves(idx[c].url, F, radiusM, L, inf, 0, o.signal); }
      catch (e) { if (!idx[c].direct || o.signal?.aborted) throw e; info.warn.add(`入口が読めず実体を直接（${c}: ${e.message}）`); L.length = 0; inf.tilesets.length = 0; await collectLeaves(idx[c].direct, F, radiusM, L, inf, 0, o.signal); }
      // 入口が中身の無い仮の物（浜松市の 7 区）：葉が 1 枚も無ければ実体を直接たどる（ふつうの市は入口の子が実体なので、読み直しはキャッシュから）
      if (!L.length && idx[c].direct && !inf.tilesets.includes(idx[c].direct)) { info.warn.add(`入口に中身が無く実体を直接（${c}）`); await collectLeaves(idx[c].direct, F, radiusM, L, inf, 0, o.signal); }
      const real = inf.tilesets.find((u) => /_\d{4}_citygml/.test(u)) || inf.tilesets[0];
      const m = real?.match(/_(\d{4})_citygml/); yearOf[c] = m ? +m[1] : idx[c].year;
      for (const lf of L) leaves.push({ ...lf, code: c });
      info.tilesets.push(...inf.tilesets);
    }));
    res.dataYear = yearOf[centerHave[0]] ?? yearOf[have[0]] ?? null;
    res.years = yearOf;
    res.names = Object.fromEntries(have.map((c) => [c, idx[c].pref + idx[c].name]));
    const msTileset = now() - t0 - msGeocode;
    if (!leaves.length) { res.status = 'nodata'; res.message = (res.message ? res.message + '／' : '') + 'この円にかかる建物のタイルが無い'; return res; }

    // 葉を全部、並べて取る
    let got = 0; const total = { n: leaves.length };
    prog({ phase: 'fetch', loaded: 0, tiles: leaves.length });
    const onB = (d) => { got += d; prog({ phase: 'fetch', loaded: got, tiles: total.n }); };
    const got1 = await Promise.all(leaves.map((lf) => (o.lite && /\.b3dm(\?|$)/i.test(lf.url) ? fetchLite(lf.url, o, onB) : fetchBytes(lf.url, o, onB))));
    const tFetched = now();
    res.stats.msFetch = Math.round(tFetched - t0);
    res.stats.bytes = got1.reduce((s, b) => s + (b.lite ? b.bytes : b.byteLength), 0);
    res.stats.tiles = leaves.length;
    res.lite = !!o.lite;

    // 開く（Draco は worker で並列）
    o.signal?.throwIfAborted();
    prog({ phase: 'parse' });
    const parsed = await Promise.all(got1.map(async (buf, k) => {
      const t = buf.lite ? buf : parseTile(buf); const prims = await decodePrims(t);
      if (!t.n) for (const p of prims) if (p.bid) for (const v of p.bid) t.n = Math.max(t.n, Math.round(v) + 1);
      return { t, prims, leaf: leaves[k] };
    }));
    // 局所座標へ・建物を集める（同じ gml_id は 1 つに）
    const seen = new Set(), B = [], parts = []; let nIn = 0; const geoid = [];
    for (const { t, prims, leaf } of parsed) {
      const { loc, recs } = processTile(t, prims, F, radiusM);
      nIn += t.n;
      const keep = new Int32Array(t.n).fill(-1), base = new Float64Array(t.n);
      for (const r of recs) {
        if (r.elev != null && r.base != null) geoid.push(r.base - r.elev);
        if (!r.inside) continue;
        if (r.id && seen.has(r.id)) continue;
        if (r.id) seen.add(r.id);
        const i = B.length; keep[r.b] = i; base[r.b] = r.base ?? 0;
        B.push({ i, id: r.id, x: r.x, z: r.z, h: r.h, hBox: r.hBox, area: r.area, areaMesh: r.areaMesh, usage: r.usage, usageCode: r.usageCode, storeys: r.storeys, name: r.name, heightType: r.heightType, base: r.base, elev: r.elev, meshH: r.meshH, bx: r.bx, bz: r.bz, code: leaf.code, tile: leaf.url.split('/').pop() });
      }
      parts.push({ loc, keep, base });
      leaf.sizes = t.sizes; leaf.n = t.n;
    }
    res.stats.nBuildingsInTiles = nIn;
    res.stats.nullHeights = o.lite ? null : B.filter((b) => b.h == null).length;
    res.stats.geoid = geoid.length ? +median(geoid).toFixed(2) : null;   // 頂点の足元（楕円体高）− _zmin。_z が標高ならジオイド高
    res.stats.leaves = leaves.map((l) => ({ url: l.url, file: l.url.split('/').pop(), code: l.code, bytes: l.sizes?.total, n: l.n, btJsonBytes: l.sizes?.btJ, glbBytes: l.sizes?.glb }));
    res.stats.tilesets = info.tilesets.length;
    res.stats.warn = [...info.warn];
    res.stats.msGeocode = Math.round(msGeocode); res.stats.msTileset = Math.round(msTileset);

    // 地面の合わせ方
    let ref = 0;
    if (o.ground === 'terrain') {
      const near = B.filter((b) => b.base != null).sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z)).slice(0, 30).map((b) => b.base);
      ref = near.length ? median(near) : 0;
    }
    res.groundRef = ref; res.ground = o.ground;

    if (o.geometry) {
      // 円の中の建物の頂点だけを 1 つの形にまとめる
      let nv = 0, ni = 0;
      for (const { loc, keep } of parts) for (const L of loc) {
        for (let k = 0; k < L.bid.length; k++) if (L.bid[k] >= 0 && keep[L.bid[k]] >= 0) nv++;
        if (L.idx) for (let k = 0; k < L.idx.length; k += 3) { const b = L.bid[L.idx[k]]; if (b >= 0 && keep[b] >= 0) ni += 3; }
      }
      const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), bid = new Float32Array(nv), index = new Uint32Array(ni);
      let vo = 0, io = 0;
      for (const { loc, keep, base } of parts) for (const L of loc) {
        const remap = new Int32Array(L.bid.length).fill(-1);
        for (let k = 0; k < L.bid.length; k++) {
          const b = L.bid[k]; if (b < 0 || keep[b] < 0) continue;
          remap[k] = vo;
          const dy = o.ground === 'flat' ? base[b] : ref;
          pos[vo * 3] = L.pos[k * 3]; pos[vo * 3 + 1] = L.pos[k * 3 + 1] - dy; pos[vo * 3 + 2] = L.pos[k * 3 + 2];
          if (L.nor) { nor[vo * 3] = L.nor[k * 3]; nor[vo * 3 + 1] = L.nor[k * 3 + 1]; nor[vo * 3 + 2] = L.nor[k * 3 + 2]; }
          bid[vo] = keep[b]; vo++;
        }
        if (L.idx) for (let k = 0; k < L.idx.length; k += 3) { const a = remap[L.idx[k]], b2 = remap[L.idx[k + 1]], c = remap[L.idx[k + 2]]; if (a >= 0 && b2 >= 0 && c >= 0) { index[io++] = a; index[io++] = b2; index[io++] = c; } }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('bid', new THREE.BufferAttribute(bid, 1));
      geo.setIndex(new THREE.BufferAttribute(io === ni ? index : index.subarray(0, io), 1));
      geo.computeBoundingSphere();
      res.geometry = geo;
    }
    // 高さを足元そろえの座標に
    for (const b of B) { b.y0 = o.ground === 'flat' ? 0 : (b.base ?? ref) - ref; }
    res.buildings = B;
    res.stats.msParse = Math.round(now() - tFetched);
    res.stats.msTotal = Math.round(now() - t0);
    res.status = 'ok';
    prog({ phase: 'done' });
    return res;
  } catch (e) {
    res.status = o.signal?.aborted ? 'aborted' : 'error'; res.message = o.signal?.aborted ? String(o.signal.reason ?? 'abort') : String(e?.message || e); res.stats.msTotal = Math.round(now() - t0);
    return res;
  }
}

// ---------- 範囲指定（Range）で、属性の JSON を飛ばして読む試し ----------
// 先頭 28 バイト → バッチ表のバイナリ（_x など）と glb だけを 2 回目で取る。属性（用途・高さ）は来ない。
export async function probeRange(url) {
  const t0 = now();
  const r1 = await fetch(url, { headers: { Range: 'bytes=0-27' }, cache: 'no-store' });
  const h = new DataView(await r1.arrayBuffer());
  const ftJ = h.getUint32(12, true), ftB = h.getUint32(16, true), btJ = h.getUint32(20, true), btB = h.getUint32(24, true), total = h.getUint32(8, true);
  const s = 28 + ftJ + ftB + btJ;
  const r2 = await fetch(url, { headers: { Range: `bytes=${s}-${total - 1}` }, cache: 'no-store' });
  const b2 = await r2.arrayBuffer();
  return { status1: r1.status, status2: r2.status, total, skipped: btJ + ftJ + ftB, got: 28 + b2.byteLength, ms: Math.round(now() - t0), contentRange: r2.headers.get('content-range') };
}
