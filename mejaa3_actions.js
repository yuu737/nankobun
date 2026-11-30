// メジャー君の動きの一覧。どれも「t 秒目の姿勢」を返す関数（mejaa3.js の pose）。見本は mejaa.html。
// 動かし方の決まり（設計書 4.7・design_research/iconicllc.md の 1）：溜め → 一気に → 行き過ぎ → 戻る。止めの長さに幅を持たせる。
// 腕は無い。物を動かすのはテープ（と左右の当て）。口も無い。表情はレンズ（絞り・シャッター・瞳）だけ。

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeIn = (t) => Math.pow(clamp(t), 2.4);
const outBack = (t, s = 1.8) => { t = clamp(t) - 1; return t * t * ((s + 1) * t + s) + 1; };
const ring = (t, f = 18, d = 7) => (t < 0 ? 0 : Math.exp(-t * d) * Math.sin(t * f));   // 打った後の揺れ（0 から始まる）
const bump = (t, a, b) => (t < a || t > b ? 0 : Math.sin(Math.PI * (t - a) / (b - a)));     // a〜b の山
// 区間でつなぐ：keys＝[[秒, 値], …]。値は数でも配列でも
function track(keys, t, e = ease) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
    if (t <= t1) { const k = e((t - t0) / Math.max(1e-6, t1 - t0)); return Array.isArray(v0) ? v0.map((x, j) => lerp(x, v1[j], k)) : lerp(v0, v1, k); }
  }
  return keys[keys.length - 1][1];
}
// まばたき（絞り）：at 秒に 1 回。0.07 秒で閉じ、0.04 秒止め、0.12 秒で開く
const blinkAt = (t, at) => { const d = t - at; return d < 0 || d > 0.23 ? 0 : d < 0.07 ? easeIn(d / 0.07) : d < 0.11 ? 1 : 1 - easeOut((d - 0.11) / 0.12); };
const breathe = (t, per = 2.4, a = 0.014) => a * Math.sin(2 * Math.PI * t / per);
const jitter = (t, f = 31) => Math.sin(t * f) * 0.6 + Math.sin(t * f * 1.73 + 1.3) * 0.4;

export const ACTIONS = [
  // ---------------- 待機 ----------------
  { id: 'idle', group: '待機', label: 'ふだん（息・まばたき・ちら見）', dur: 4.4, f: (t) => ({
    squash: breathe(t), clip: 0.03 * Math.sin(t * 2.6),
    blink: Math.max(blinkAt(t, 1.1), blinkAt(t, 3.6)),
    look: track([[0, [0, 0]], [2.0, [0, 0]], [2.12, [-0.75, 0.1]], [2.9, [-0.75, 0.1]], [3.02, [0, 0]]], t, easeOut),
  }) },
  { id: 'blink', group: '待機', label: 'まばたき（絞りが閉じる）', dur: 1.8, f: (t) => ({ squash: breathe(t), blink: Math.max(blinkAt(t, 0.4), blinkAt(t, 0.75)) }) },
  { id: 'look', group: '待機', label: 'きょろきょろ', dur: 3.4, f: (t) => {
    const look = track([[0, [0, 0]], [0.3, [0, 0]], [0.42, [-0.9, 0.05]], [1.1, [-0.9, 0.05]], [1.22, [0.9, -0.1]], [1.95, [0.9, -0.1]], [2.07, [0.2, -0.75]], [2.6, [0.2, -0.75]], [2.72, [0, 0]]], t, easeOut);
    return { look, tilt: -look[0] * 0.05, squash: breathe(t) + 0.04 * (ring(t - 0.42) + ring(t - 1.22) + ring(t - 2.07)) * 0.5, ring: 0.05 * look[0], blink: blinkAt(t, 2.95) };
  } },
  { id: 'focus', group: '待機', label: 'ピント合わせ（輪を回す）', dur: 2.6, f: (t) => {
    const clicks = [0.3, 0.5, 0.7, 0.9, 1.25, 1.45];
    let r = 0, sq = 0; for (const c of clicks) { r += 0.09 * easeOut((t - c) / 0.06) * (t > c ? 1 : 0); sq += 0.025 * ring(t - c, 30, 14); }
    if (t > 1.7) r -= 0.54 * easeOut((t - 1.7) / 0.5);
    const pupil = track([[0, 1], [0.3, 1], [1.45, 0.55], [1.6, 1.25], [1.9, 1]], t, ease);
    return { ring: r, squash: breathe(t) + sq, pupil, glow: 0.8 * bump(t, 1.5, 1.9), look: [0, 0] };
  } },
  { id: 'step', group: '待機', label: '足ぶみ', dur: 1.6, f: (t) => {
    const ph = (t / 0.8) % 1, side = Math.floor(t / 0.4) % 2, up = Math.sin(Math.PI * ((t % 0.4) / 0.4));
    return { legL: { lift: side ? 0 : 16 * up, a: side ? 0 : -0.06 * up }, legR: { lift: side ? 16 * up : 0, a: side ? 0.06 * up : 0 }, tilt: (side ? -1 : 1) * 0.035 * up, hop: 4 * up, squash: -0.015 * up, clip: 0.05 * Math.sin(ph * Math.PI * 2) };
  } },
  { id: 'stretch', group: '待機', label: 'のび', dur: 3.0, f: (t) => {
    const k = track([[0, 0], [0.25, -0.25], [0.45, -0.25], [1.2, 1], [1.9, 1], [2.1, 0]], t, ease);   // −＝ちぢむ溜め
    return { squash: -0.13 * Math.max(0, k) + 0.06 * Math.max(0, -k) + 0.05 * ring(t - 2.1), padL: 0.75 * Math.max(0, k), padR: 0.75 * Math.max(0, k), upper: 0.85 * bump(t, 0.9, 2.1) ** 0.5, lower: 0.35 * bump(t, 0.9, 2.1) ** 0.5, hop: 6 * Math.max(0, k), clip: 0.15 * ring(t - 2.1) };
  } },
  { id: 'doze', group: '待機', label: 'うとうと → はっ', dur: 4.6, f: (t) => {
    const sag = track([[0, 0.25], [1.0, 0.62], [1.3, 0.5], [2.4, 0.86], [3.1, 0.92], [3.2, 0]], t, ease), wake = t > 3.2;
    const nod = wake ? 0 : 0.04 * Math.sin(t * 1.4) + 0.03 * clamp((t - 2.2) / 0.8);
    return { upper: sag, upperBend: -0.2, squash: wake ? 0.05 * ring(t - 3.2) - 0.06 * bump(t, 3.2, 3.5) : 0.03 + breathe(t, 3, 0.02), tilt: nod, hop: wake ? 18 * bump(t, 3.2, 3.55) : 0, pupil: wake ? lerp(0.55, 1, clamp((t - 3.6) / 0.6)) : 1, look: wake ? [0, -0.2] : [0, 0.25], fx: wake ? [{ k: 'bang', t: (t - 3.2) / 0.6, fade: clamp((4.4 - t) / 0.3) }] : [{ k: 'zzz', t: (t * 0.45) % 1 }] };
  } },
  { id: 'fidget', group: '待機', label: 'テープ遊び（出して戻す）', dur: 3.2, f: (t) => {
    const len = track([[0, 0], [0.4, 0], [1.1, 70], [1.6, 70], [1.75, 0]], t, (x) => x) + 4 * Math.sin(t * 7) * bump(t, 1.0, 1.6);
    const snap = t - 1.75;
    return { tape: { len, angle: 0.05, sag: 4, hook: true }, look: [0.8, 0.35], squash: breathe(t) + 0.06 * ring(snap, 26, 9), tilt: -0.04 * ring(snap, 22, 7), hop: 8 * bump(snap, 0, 0.18), blink: blinkAt(t, 2.4) };
  } },

  // ---------------- 役（設計書 3 章 D） ----------------
  { id: 'shoot', group: '役', label: '撃つ（テープを掛ける）', dur: 2.8, f: (t) => {
    const ant = bump(t, 0, 0.5), go = t - 0.5;
    const len = go < 0 ? 0 : go < 0.16 ? lerp(0, 520, easeOut(go / 0.16)) : t < 1.9 ? 520 : lerp(520, 0, easeIn((t - 1.9) / 0.3));
    return {
      tape: { len, angle: -0.42, sag: go < 0.16 ? 0 : 14 * ring(go - 0.16, 9, 4), wave: t > 1.9 ? 0.6 : 0, phase: t * 30 },
      squash: 0.1 * ant - 0.09 * bump(go, 0, 0.25) + 0.05 * ring(go - 0.25, 20, 8), tilt: -0.08 * ant + 0.09 * bump(go, 0, 0.35) + 0.03 * ring(go - 0.35, 14, 6),
      hop: 10 * bump(go, 0, 0.3), upper: 0.35 * ant, upperBend: 0.8, pupil: lerp(1, 0.7, ant), look: [0.7, -0.5],
      padL: 0.5 * bump(go, 0, 0.4), padR: 0.5 * bump(go, 0, 0.4), clip: 0.25 * ring(go, 20, 6) + 0.2 * ring(t - 2.2, 20, 6),
      legL: { a: -0.12 * bump(go, 0, 0.4), lift: 0 }, legR: { a: 0.12 * bump(go, 0, 0.4), lift: 0 },
      fx: go > 0 && go < 0.5 ? [{ k: 'lines', t: go / 0.5, dir: -1 }] : [],
    };
  } },
  { id: 'pull', group: '役', label: '踏ん張る（吊る・引っぱる）', dur: 2.4, f: (t) => {
    const tr = jitter(t * 1.4), k = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 / 1.2);
    return {
      tape: { len: 470, angle: -0.55, sag: -2, hook: true },
      tilt: -0.11 - 0.025 * k, squash: 0.05 + 0.03 * k, shake: 1.6, shakeT: t * 60,
      legL: { a: -0.22 - 0.03 * k, lift: 0 }, legR: { a: -0.05, lift: 2 * Math.max(0, tr) },
      upper: 0.38, upperBend: 0.9, pupil: 0.8, look: [0.65, -0.55], padL: 0.18 + 0.06 * k, padR: 0.1, clip: -0.06,
      fx: [{ k: 'sweat', t: (t / 2.4) % 1, fade: bump((t / 2.4) % 1, 0, 1) }],
    };
  } },
  { id: 'reel', group: '役', label: '巻き戻し（シュルシュル → カチッ）', dur: 2.0, f: (t) => {
    const len = t < 0.15 ? 470 : lerp(470, 0, easeIn((t - 0.15) / 0.55)), done = t - 0.72;
    return {
      tape: { len, angle: -0.5 + 0.35 * clamp((t - 0.15) / 0.55), wave: 1.2 * bump(t, 0.1, 0.72), phase: t * 40, sag: 10 * bump(t, 0.1, 0.72) },
      ring: -12 * easeOut((t - 0.15) / 0.65), shake: done < 0 && t > 0.15 ? 2.2 : 0, shakeT: t * 70,
      squash: done > 0 ? 0.12 * ring(done, 24, 7) : 0.02, hop: done > 0 ? 12 * bump(done, 0, 0.22) : 0, clip: 0.3 * ring(done, 22, 6),
      upper: done < 0 ? 0.3 : 0, blink: done > 0 ? blinkAt(done, 0.05) : 0, look: [0.4, -0.2],
    };
  } },
  { id: 'hold', group: '役', label: 'テープを持って見せる（ものさし）', dur: 2.4, f: (t) => ({
    tilt: -0.045 + 0.012 * Math.sin(t * 2.6), squash: 0.02 + breathe(t), legL: { a: -0.08, lift: 0 }, legR: { a: 0.02, lift: 0 }, padL: 0.12, clip: 0.03 * Math.sin(t * 3),
    tape: { len: 150, angle: 0.25, sag: 10, hook: true },
  }) },
  { id: 'count', group: '役', label: '数える（輪がカチカチ・目が追う）', dur: 3.2, f: (t) => {
    const n = Math.floor(clamp((t - 0.2) / 0.22, 0, 10)), u = ((t - 0.2) % 0.22) / 0.22, counting = t > 0.2 && t < 2.4;
    const fin = t - 2.4;
    return {
      ring: n * 0.105 + (counting ? 0.105 * easeOut(u / 0.3) : 0), squash: counting ? 0.035 * ring(u * 0.22, 30, 16) : fin > 0 ? 0.1 * ring(fin, 20, 7) : 0,
      look: counting ? [Math.sin(n * 2.1) * 0.6, 0.35 + Math.cos(n * 1.3) * 0.15] : [0, 0], pupil: counting ? 0.85 : 1,
      hop: fin > 0 ? 12 * bump(fin, 0, 0.22) : 0, glow: fin > 0 ? 0.7 * bump(fin, 0, 0.5) : 0, clip: 0.2 * ring(fin, 20, 6),
    };
  } },

  // ---------------- 反応 ----------------
  { id: 'surprise', group: '反応', label: '驚く', dur: 2.2, f: (t) => {
    const go = t - 0.25;
    return {
      pupil: go < 0 ? 1 : lerp(0.42, 1, clamp((go - 1.1) / 0.5)), hop: 46 * bump(go, 0, 0.42), squash: -0.12 * bump(go, 0, 0.3) + 0.12 * ring(go - 0.42, 18, 6),
      padL: go < 0 ? 0 : 0.9 * (1 - clamp((go - 0.8) / 0.5)), padR: go < 0 ? 0 : 0.9 * (1 - clamp((go - 0.8) / 0.5)), clip: 0.35 * ring(go, 20, 5),
      legL: { a: -0.2 * bump(go, 0, 0.42), lift: 0 }, legR: { a: 0.2 * bump(go, 0, 0.42), lift: 0 }, shake: go > 0.42 && go < 0.9 ? 1.5 : 0, shakeT: t * 80,
      fx: go > 0 ? [{ k: 'bang', t: go / 0.5, fade: clamp((1.6 - go) / 0.3) }] : [],
    };
  } },
  { id: 'smile', group: '反応', label: 'にっこり', dur: 2.6, f: (t) => {
    const k = track([[0, 0], [0.3, 0], [0.55, 1], [2.0, 1], [2.3, 0]], t, ease);
    return { lower: 0.5 * k, upper: 0.3 * k, upperBend: -1.1, pupil: 1.1, look: [0, -0.2 * k],   // 上も下も「∩」の弓：オレンジの弓形の帯が残る＝笑い目
      hop: 14 * (bump(t, 0.55, 0.8) + 0.6 * bump(t, 0.85, 1.05)), squash: 0.06 * ring(t - 0.8, 20, 7) + 0.04 * ring(t - 1.05, 20, 7), padL: 0.35 * bump(t, 0.5, 1.4), padR: 0.35 * bump(t, 0.6, 1.5), tilt: 0.04 * Math.sin(t * 5) * k, fx: [{ k: 'spark', t: clamp((t - 0.6) / 0.6), x: 930, y: 130 }] };
  } },
  { id: 'meh', group: '反応', label: 'あきれる', dur: 2.8, f: (t) => {
    const k = track([[0, 0], [0.3, 0], [0.6, 1], [2.3, 1], [2.6, 0]], t, ease);
    return { upper: 0.52 * k, upperBend: 0, look: [-0.7 * k, 0.15 * k], squash: 0.07 * bump(t, 0.9, 1.8), tilt: 0.05 * k, padL: -0.05, fx: t > 1.0 && t < 2.3 ? [{ k: 'sweat', t: (t - 1) / 1.3 }] : [] };
  } },
  { id: 'poke', group: '反応', label: '突き抜けた！（ボフッ）', dur: 2.0, f: (t) => {
    const go = t - 0.2;
    return { hop: 30 * bump(go, 0, 0.3), squash: -0.1 * bump(go, 0, 0.2) + 0.1 * ring(go - 0.3, 22, 7), pupil: go > 0 ? lerp(0.5, 1, clamp((go - 0.9) / 0.5)) : 1, upper: 0, shake: go > 0 && go < 0.8 ? 2.4 : 0, shakeT: t * 90, padL: 0.7 * bump(go, 0, 0.6), padR: 0.7 * bump(go, 0, 0.6), look: [0, -0.8], fx: go > 0 ? [{ k: 'puff', t: clamp(go / 0.8), fade: clamp((1.2 - go) / 0.4) }] : [] };
  } },
];

export const byId = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));
// 12/5 の発表までに要る動き（設計書の発表の流れで使う所）
export const NEEDED_FOR_DEMO = ['shoot', 'pull', 'count', 'surprise', 'smile'];
