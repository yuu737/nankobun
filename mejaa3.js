// メジャー君（3 枚目の絵）を、部品を重ねて描く。ポチ（D:/syuukatu/portfolio の site/src/pochi/sprite.ts）と同じ考え方：
// 正面の絵 1 枚が元。動く所だけ別の絵（tools/cut_mejaa3.py で切った assets/v3/*.png）にして、回す・ずらす・伸び縮みさせる。
// レンズの中身（目・光・絞り・まぶた）はコードで描く。表情はまぶたの代わりに「絞り」と「金属のシャッター」で出す（道具らしく）。
//
//   const mj = await loadMejaa('./assets/v3/');
//   mj.draw(ctx, x, y, h, pose)     … 足元の真ん中を (x, y) に、高さ h px（金具の上から足の先まで）で描く
//   mj.tail(x, y, h, pose)          … テープの出口が画面のどこか（テープをアプリ側で描く時に使う）
//
// pose（省いた物はふつうの値）
//   facing    1＝絵のまま（テープは右から出る）、-1＝左右反転
//   look      [x, y] 目の向き（-1..1）            pupil   瞳の大きさ（1＝ふつう、0.5＝驚いて小さい）
//   blink     0..1 絞りが閉じる（まばたき）        ring    目盛りの輪の回り（ラジアン。ピント合わせ）
//   upper     0..1 上のシャッターが下りる          upperBend  ＋＝V（怒り・踏ん張り）、−＝弓（困り）
//   lower     0..1 下のシャッターが上がる（弓なりの縁＝にっこり）
//   glow      0..1 レンズが光る                    squash  ＋＝つぶれる、−＝伸びる（体の下の線が支点）
//   tilt      傾き（ラジアン。足元が支点）          hop     浮き上がり（絵の px）    shake   震え（絵の px）
//   legL/legR { a: 振り（ラジアン）, lift: 持ち上げ（絵の px）}
//   padL/padR 0..1 左右の当てが羽のように開く      clip    上の金具の揺れ（ラジアン）
//   tape      { len: 長さ（絵の px）, angle: 向き（0＝横、−＝上）, sag: たるみ, wave: 波打ち, hook: 爪を描くか }
//   fx        [{ k: 'bang'|'zzz'|'sweat'|'puff'|'spark'|'lines', t: 0..1, ... }] 上に描く小物

const INK = '#16181B', TAPE = '#F1C232';
// まぶた（シャッター）の色。metal＝暗い金属、silver＝目盛りの輪と同じ銀、yellow＝体と同じ黄色
export const LIDS = { metal: ['#2B3236', '#3E464C', '#7C8790'], silver: ['#8D9499', '#D5D9DC', '#FFFFFF'], yellow: ['#E3A40B', '#FFDB0A', '#FFF3A6'] };

export async function loadMejaa(base = './assets/v3/') {
  const meta = await (await fetch(base + 'parts.json')).json();
  const names = ['body', 'legL', 'legR', 'clip', 'padL', 'padR'];
  const imgs = {};
  await Promise.all(names.map((n) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(); im.onerror = rej; im.src = base + n + '.png'; imgs[n] = im; })));
  return new Mejaa(imgs, meta);
}

export const NEUTRAL = Object.freeze({ facing: 1, look: [0, 0], pupil: 1, blink: 0, ring: 0, upper: 0, upperBend: 0, lower: 0, glow: 0, squash: 0, tilt: 0, hop: 0, shake: 0, legL: { a: 0, lift: 0 }, legR: { a: 0, lift: 0 }, padL: 0, padR: 0, clip: 0, tape: null, fx: [] });

export class Mejaa {
  constructor(imgs, meta) {
    this.im = imgs; this.m = meta; this.lid = 'silver';
    const L = meta.lens;
    this.foot = { x: (meta.legL.pivot[0] + meta.legR.pivot[0]) / 2, y: meta.footY };
    this.top = meta.clip.y + 4;
    this.H = this.foot.y - this.top;                     // 金具の上から足の先まで（絵の px）
    // 目盛りの輪だけを抜き出した絵（回せるように）。内は目の縁の黒い線の手前、外は外の黒い線の内側まで
    const c = Math.ceil(L.rOut + 4), cv = document.createElement('canvas'); cv.width = cv.height = c * 2;
    const g = cv.getContext('2d'), b = meta.body;
    g.drawImage(imgs.body, b.x - L.x + c, b.y - L.y + c);
    g.globalCompositeOperation = 'destination-in'; g.beginPath(); g.arc(c, c, L.rOut - 1.2, 0, Math.PI * 2); g.arc(c, c, L.rIn - 0.6, 0, Math.PI * 2, true); g.fill();
    this.ring = cv; this.ringC = c;
  }

  // 絵の座標 → 画面の座標の変換を ctx に積む（足元が (x, y)、高さ h）
  _base(ctx, x, y, h, p) {
    const s = h / this.H;
    ctx.translate(x, y); ctx.scale(s * (p.facing ?? 1), s); ctx.translate(-this.foot.x, -this.foot.y);
    return s;
  }

  tail(x, y, h, pose = {}) {
    const p = { ...NEUTRAL, ...pose }, m = new DOMMatrix(), s = h / this.H, f = p.facing ?? 1;
    m.translateSelf(x, y); m.scaleSelf(s * f, s); m.translateSelf(-this.foot.x, -this.foot.y);
    this._bodyMatrix(m, p);
    const q = m.transformPoint(new DOMPoint(this.m.tape.x - 6, this.m.tape.y));
    return { x: q.x, y: q.y, w: 26 * s };
  }

  // 体についた物（体・金具・当て・レンズ・テープの出口）の変換：浮く → 震え → 傾き（足元） → つぶれ（体の下の線）
  _bodyMatrix(m, p) {
    const F = this.foot, bb = this.m.bodyBottom, q = p.squash || 0;
    m.translateSelf((p.shake ? (Math.sin(p.shakeT ?? performance.now() / 23) * p.shake) : 0), -(p.hop || 0));
    m.translateSelf(F.x, F.y); m.rotateSelf(0, 0, (p.tilt || 0) * 180 / Math.PI); m.translateSelf(-F.x, -F.y);
    m.translateSelf(F.x, bb); m.scaleSelf(1 + q * 0.55, 1 - q); m.translateSelf(-F.x, -bb);
    return m;
  }

  draw(ctx, x, y, h, pose = {}) {
    const p = { ...NEUTRAL, ...pose }, m = this.m, im = this.im, F = this.foot;
    ctx.save();
    this._base(ctx, x, y, h, p);
    // 影（浮くと小さく薄く）
    const k = Math.max(0.35, 1 - (p.hop || 0) / 160);
    if (!p.noShadow) { ctx.save(); ctx.globalAlpha = 0.22 * k; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(F.x, F.y - 2, 205 * k, 26 * k, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }

    // 足（体より奥）：付け根を中心に振る・持ち上げる。浮く・傾くは体と一緒
    const bodyM = this._bodyMatrix(new DOMMatrix(), p);
    const legM = new DOMMatrix(); legM.translateSelf(0, -(p.hop || 0)); legM.translateSelf(F.x, F.y); legM.rotateSelf(0, 0, (p.tilt || 0) * 180 / Math.PI); legM.translateSelf(-F.x, -F.y);
    for (const side of ['L', 'R']) {
      const L = m['leg' + side], st = p['leg' + side] || {}, piv = L.pivot;
      ctx.save(); ctx.transform(legM.a, legM.b, legM.c, legM.d, legM.e, legM.f);
      ctx.translate(piv[0], piv[1] - (st.lift || 0)); ctx.rotate(st.a || 0); ctx.translate(-piv[0], -piv[1]);
      ctx.drawImage(im['leg' + side], L.x, L.y); ctx.restore();
    }
    ctx.save(); ctx.transform(bodyM.a, bodyM.b, bodyM.c, bodyM.d, bodyM.e, bodyM.f);
    // テープ（体より奥から出る）
    if (p.tape && p.tape.len > 1) this._tape(ctx, p.tape);
    // 金具（体より奥。下の端は体に隠れる）
    { const C = m.clip; ctx.save(); ctx.translate(C.pivot[0], C.pivot[1]); ctx.rotate(p.clip || 0); ctx.translate(-C.pivot[0], -C.pivot[1]); ctx.drawImage(im.clip, C.x, C.y); ctx.restore(); }
    ctx.drawImage(im.body, m.body.x, m.body.y);
    this._lens(ctx, p);
    // 左右の当て：体の真ん中の側の縁を中心に、羽のように開く
    for (const [side, sg] of [['L', -1], ['R', 1]]) {
      const P = m['pad' + side], a = (p['pad' + side] || 0) * 1.15 * sg;
      ctx.save(); ctx.translate(P.pivot[0], P.pivot[1]); ctx.rotate(a); ctx.translate(-P.pivot[0], -P.pivot[1]); ctx.drawImage(im['pad' + side], P.x, P.y); ctx.restore();
    }
    ctx.restore();
    // 小物（体の変換の外。絵の座標で）
    for (const f of p.fx || []) this._fx(ctx, f, p);
    ctx.restore();
  }

  _lens(ctx, p) {
    const L = this.m.lens, r = L.rIn, cx = L.x, cy = L.y;
    const lx = Math.max(-1, Math.min(1, p.look?.[0] || 0)), ly = Math.max(-1, Math.min(1, p.look?.[1] || 0));
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r + 1.5, 0, Math.PI * 2); ctx.clip();
    // 目：茶色。暗い真ん中（瞳）が見る方へ寄る
    const px = cx + lx * r * 0.3, py = cy + ly * r * 0.3, pr = r * 0.62 * (p.pupil ?? 1);
    let g = ctx.createRadialGradient(px, py, 0, cx, cy, r * 1.05);
    g.addColorStop(0, '#7A2C03'); g.addColorStop(Math.min(0.95, 0.36 * (p.pupil ?? 1)), '#9A3D05'); g.addColorStop(Math.min(0.97, 0.36 * (p.pupil ?? 1) + 0.32), '#C25A0B'); g.addColorStop(1, '#DF7A1C');
    ctx.fillStyle = g; ctx.fillRect(cx - r - 2, cy - r - 2, 2 * r + 4, 2 * r + 4);
    // 瞳の芯（少し暗く）
    g = ctx.createRadialGradient(px, py, 0, px, py, pr); g.addColorStop(0, 'rgba(70,20,0,0.55)'); g.addColorStop(1, 'rgba(70,20,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, pr, 0, Math.PI * 2); ctx.fill();
    // 縁の内側：左上は少し明るい弧、右下は濃い縁
    ctx.lineWidth = r * 0.16; ctx.strokeStyle = 'rgba(255,170,90,0.22)'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.9, Math.PI * 0.95, Math.PI * 1.6); ctx.stroke();
    ctx.lineWidth = r * 0.12; ctx.strokeStyle = 'rgba(90,25,0,0.35)'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.97, 0, Math.PI * 2); ctx.stroke();
    // 光る（ピントが合った時など）
    if (p.glow > 0) { g = ctx.createRadialGradient(px, py, 0, cx, cy, r); g.addColorStop(0, `rgba(255,248,210,${0.95 * p.glow})`); g.addColorStop(0.5, `rgba(255,200,90,${0.6 * p.glow})`); g.addColorStop(1, `rgba(255,150,40,${0.2 * p.glow})`); ctx.fillStyle = g; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r); }
    // 白い光（見る向きと少し逆へ）
    const hx = cx - lx * r * 0.07, hy = cy - ly * r * 0.07;
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(hx + r * 0.34, hy - r * 0.43, r * 0.22, r * 0.16, -0.35, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + r * 0.58, hy - r * 0.12, r * 0.075, 0, Math.PI * 2); ctx.fill();
    // 絞り（まばたき）：7 枚の羽根が回りながら閉じる
    if (p.blink > 0.01) this._iris(ctx, cx, cy, r, Math.min(1, p.blink));
    // シャッター（まぶたの代わり）：上は下りる（縁は V か弓）、下は上がる（縁は弓なり＝にっこり）
    if (p.upper > 0.01) this._shutter(ctx, cx, cy, r, -1, p.upper, p.upperBend || 0, (p.upperBend || 0) > 0.05 ? 'v' : 'bow');
    if (p.lower > 0.01) this._shutter(ctx, cx, cy, r, 1, p.lower, 1.25 * Math.min(1, p.lower * 2.2), 'bow');
    ctx.restore();
    // 目盛りの輪（回す）
    const c = this.ringC; ctx.save(); ctx.translate(cx, cy); ctx.rotate(p.ring || 0); ctx.drawImage(this.ring, -c, -c); ctx.restore();
  }

  _iris(ctx, cx, cy, r, k) {
    const N = 7, ro = r * (1 - k) * 1.02, rot = k * 0.9;
    ctx.save();
    ctx.fillStyle = '#2E3438'; ctx.beginPath(); ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    if (ro > 0.5) { for (let i = N; i >= 0; i--) { const t = rot + i * 2 * Math.PI / N; const x = cx + Math.cos(t) * ro, y = cy + Math.sin(t) * ro; if (i === N) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.closePath(); }
    ctx.fill('evenodd');
    // 羽根の重なりの線（開口の角から、回りながら外へ）
    ctx.strokeStyle = '#59626A'; ctx.lineWidth = 2.2;
    for (let i = 0; i < N; i++) { const t = rot + i * 2 * Math.PI / N; ctx.beginPath(); ctx.moveTo(cx + Math.cos(t) * ro, cy + Math.sin(t) * ro); ctx.quadraticCurveTo(cx + Math.cos(t + 0.9) * (ro + r) * 0.55, cy + Math.sin(t + 0.9) * (ro + r) * 0.55, cx + Math.cos(t + 1.5) * (r + 2), cy + Math.sin(t + 1.5) * (r + 2)); ctx.stroke(); }
    if (ro > 0.5) { ctx.strokeStyle = INK; ctx.lineWidth = 3.2; ctx.beginPath(); for (let i = 0; i <= N; i++) { const t = rot + i * 2 * Math.PI / N; const x = cx + Math.cos(t) * ro, y = cy + Math.sin(t) * ro; if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); } ctx.stroke(); }
    ctx.restore();
  }

  // dir −1＝上から下りる、+1＝下から上がる。k＝どこまで（0..1、1 で真ん中を越える）。
  // bend：縁の曲がり。＋は真ん中がシャッターの進む向きへ出る（上なら V＝怒り・踏ん張り、下なら ∩＝にっこり）。shape：'v' 折れ線／'bow' 弓
  _shutter(ctx, cx, cy, r, dir, k, bend, shape) {
    const e = cy + dir * r * (1 - 2 * k * 0.98);         // 縁の真ん中の高さ
    const dy = bend * r * 0.32 * -dir;                     // 縁の両端との差
    const far = cy + dir * (r + 4);
    // 縁：左端 → 真ん中 → 右端。V は折れ線、弓は 2 次曲線
    ctx.save();
    ctx.beginPath(); ctx.moveTo(cx - r - 4, far);
    const yl = e - dy, ym = e + dy;
    if (shape === 'v') { ctx.lineTo(cx - r - 4, yl); ctx.lineTo(cx, ym); ctx.lineTo(cx + r + 4, yl); }
    else { ctx.lineTo(cx - r - 4, yl); ctx.quadraticCurveTo(cx, ym + (ym - yl), cx + r + 4, yl); }
    ctx.lineTo(cx + r + 4, far); ctx.closePath();
    const C = LIDS[this.lid] || LIDS.silver, g = ctx.createLinearGradient(0, far, 0, e); g.addColorStop(0, C[0]); g.addColorStop(1, C[1]); ctx.fillStyle = g; ctx.fill();
    // 縁の光と黒い線
    ctx.beginPath(); ctx.moveTo(cx - r - 4, yl);
    if (shape === 'v') { ctx.lineTo(cx, ym); ctx.lineTo(cx + r + 4, yl); } else ctx.quadraticCurveTo(cx, ym + (ym - yl), cx + r + 4, yl);
    ctx.lineWidth = 7; ctx.strokeStyle = INK; ctx.stroke();
    ctx.translate(0, -dir * 6); ctx.lineWidth = 2.5; ctx.strokeStyle = C[2]; ctx.stroke();
    ctx.restore();
  }

  _tape(ctx, t) {
    const T = this.m.tape, x0 = T.x - 14, y0 = T.y, len = t.len, ang = t.angle || 0, w = 26;
    const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, sag = t.sag || 0, wave = t.wave || 0, ph = t.phase || 0;
    const N = Math.max(8, Math.ceil(len / 12)), pts = [];
    for (let i = 0; i <= N; i++) { const f = i / N, s = f * len, off = sag * 4 * f * (1 - f) + wave * Math.sin(f * 9 - ph) * f * 14; pts.push([x0 + dx * s + nx * off, y0 + dy * s + ny * off]); }
    const side = (sg) => pts.map(([px, py], i) => { const a = pts[Math.min(i + 1, N)], b = pts[Math.max(i - 1, 0)], tx = a[0] - b[0], ty = a[1] - b[1], l = Math.hypot(tx, ty) || 1; return [px - ty / l * sg * w / 2, py + tx / l * sg * w / 2]; });
    const A = side(1), B = side(-1);
    ctx.save(); ctx.lineJoin = 'round';
    ctx.beginPath(); A.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))); for (let i = N; i >= 0; i--) ctx.lineTo(B[i][0], B[i][1]); ctx.closePath();
    ctx.fillStyle = TAPE; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke();
    // 目盛り（10 本ごとに長く）
    ctx.lineWidth = 3; ctx.beginPath();
    for (let s = 16, i = 0; s < len - 8; s += 13, i++) { const f = s / len, j = Math.round(f * N), a = A[j], b = B[j], kk = i % 5 === 0 ? 0.6 : 0.32; ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0] + (b[0] - a[0]) * kk, a[1] + (b[1] - a[1]) * kk); }
    ctx.stroke();
    // 先の爪：テープに直角の板
    if (t.hook !== false) {
      const [ex, ey] = pts[N], a = A[N], b = B[N], ux = (pts[N][0] - pts[N - 1][0]), uy = (pts[N][1] - pts[N - 1][1]), ul = Math.hypot(ux, uy) || 1, hx = ux / ul * 9, hy = uy / ul * 9;
      const a2 = [a[0] + (a[0] - ex) * 0.35, a[1] + (a[1] - ey) * 0.35], b2 = [b[0] + (b[0] - ex) * 1.9, b[1] + (b[1] - ey) * 1.9];
      ctx.beginPath(); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(a2[0] + hx, a2[1] + hy); ctx.lineTo(b2[0] + hx, b2[1] + hy); ctx.lineTo(b2[0], b2[1]); ctx.closePath();
      ctx.fillStyle = '#E9DFA0'; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = INK; ctx.stroke();
    }
    ctx.restore();
  }

  _fx(ctx, f, p) {
    const F = this.foot, top = this.top - (p.hop || 0), t = f.t ?? 1, a = Math.min(1, t * 4) * (f.fade != null ? f.fade : 1);
    ctx.save(); ctx.globalAlpha = a; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const L = this.m.lens;
    switch (f.k) {
      case 'bang': {   // 「！」
        const x = (f.x ?? L.x + 230), y = (f.y ?? top + 40) - 20 * Math.min(1, t * 3), s = 1 + 0.4 * Math.max(0, 1 - t * 5);
        ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(0.12);
        ctx.fillStyle = '#C8372B'; ctx.strokeStyle = INK; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.moveTo(-14, -70); ctx.lineTo(14, -70); ctx.lineTo(7, 4); ctx.lineTo(-7, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 28, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); break;
      }
      case 'zzz': {
        ctx.fillStyle = INK; ctx.font = '700 46px Oswald, sans-serif';
        for (let i = 0; i < 3; i++) { const q = ((t + i / 3) % 1); ctx.globalAlpha = a * Math.sin(Math.PI * q); ctx.font = `700 ${28 + 18 * q}px Oswald, sans-serif`; ctx.fillText('z', L.x + 170 + q * 70, top + 30 - q * 120); }
        break;
      }
      case 'sweat': {
        const x = L.x + 175, y = top + 70 + t * 40;
        ctx.fillStyle = '#8FC7F0'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(x, y - 34); ctx.quadraticCurveTo(x + 22, y, x, y + 14); ctx.quadraticCurveTo(x - 22, y, x, y - 34); ctx.fill(); ctx.stroke(); break;
      }
      case 'puff': {   // ボフッ：煙の輪
        ctx.strokeStyle = INK; ctx.fillStyle = '#FFFFFF'; ctx.lineWidth = 5;
        for (let i = 0; i < 6; i++) { const ang = -Math.PI / 2 + (i - 2.5) * 0.45, d = 150 + t * 120, x = L.x + Math.cos(ang) * d, y = top + 60 + Math.sin(ang) * d * 0.5 - t * 30, rr = 22 * (1 - t * 0.6); ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
        break;
      }
      case 'spark': {   // キラッ
        const x = f.x ?? L.x + 200, y = f.y ?? top + 20, s = 30 * Math.sin(Math.PI * Math.min(1, t));
        ctx.fillStyle = '#FFF6C8'; ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.beginPath();
        for (let i = 0; i < 8; i++) { const ang = i * Math.PI / 4, rr = i % 2 ? s * 0.32 : s; ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr); }
        ctx.closePath(); ctx.fill(); ctx.stroke(); break;
      }
      case 'lines': {   // 動きの線（横へ動いた・引っぱった）
        ctx.strokeStyle = INK; ctx.lineWidth = 5; const sg = f.dir ?? -1;
        for (let i = 0; i < 4; i++) { const y = top + 120 + i * 90, x = F.x + sg * (290 + (i % 2) * 30); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sg * (70 - i * 8) * (1 - t * 0.5), y); ctx.stroke(); }
        break;
      }
    }
    ctx.restore();
  }
}
