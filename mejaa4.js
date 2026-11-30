// メジャー君の、正面でない向き（斜め q・横 side・後ろ back）。4 面図（assets/v4/source.jpg）を tools/cut_mejaa4.py で切った部品を描く。
// 正面は今までどおり mejaa3.js（レンズの中身をコードで描ける）。こちらは「体の絵 1 枚＋足」で、走る・登る・運ばれる時に使う。
//   v.draw(ctx, 向き, x, y, h, pose) … 足元の真ん中を (x, y) に、高さ h px（金具の上から足の先まで）
//      pose：facing（1＝絵のまま、-1＝左右を返す。横の絵は右向き）／squash（つぶれ）／tilt（傾き）／walk（足を振る位相。null で止まる）
//   v.tail(向き, x, y, h, pose)     … テープの出口
export async function loadViews(base = './assets/v4/') {
  const meta = (await (await fetch(base + 'views.json')).json()).views;
  const img = (n) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = base + n + '.png'; });
  const V = {};
  for (const k of ['q', 'side', 'back']) V[k] = { m: meta[k], body: await img(k + '_body'), legs: await Promise.all(meta[k].legs.map((_, j) => img(k + '_leg' + j))) };
  const leg = (ctx, v, j, a) => { const L = v.m.legs[j]; ctx.save(); ctx.translate(L.pivot[0], L.pivot[1]); ctx.rotate(a); ctx.drawImage(v.legs[j], L.x - L.pivot[0], L.y - L.pivot[1], L.w, L.h); ctx.restore(); };
  return {
    has: (k) => !!V[k],
    draw(ctx, k, x, y, h, p = {}) {
      const v = V[k], s = h / v.m.h, q = p.squash || 0, w = p.walk, bob = w != null ? Math.abs(Math.sin(w)) * v.m.h * 0.035 : 0;
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.tilt || 0); ctx.scale((p.facing ?? 1) * s * (1 + q * 0.6), s * (1 - q));
      if (k === 'side') { leg(ctx, v, 0, w != null ? Math.sin(w + Math.PI) * 0.75 : 0); ctx.translate(0, -bob); ctx.save(); ctx.translate(0, bob); leg(ctx, v, 0, w != null ? Math.sin(w) * 0.75 : 0); ctx.restore(); }   // 足は 1 枚の絵を 2 回（奥・手前）
      else { v.m.legs.forEach((_, j) => leg(ctx, v, j, w != null ? Math.sin(w + j * Math.PI) * 0.42 : 0)); ctx.translate(0, -bob); }
      ctx.drawImage(v.body, v.m.body.x, v.m.body.y, v.m.body.w, v.m.body.h); ctx.restore();
    },
    tail(k, x, y, h, p = {}) { const v = V[k], s = h / v.m.h; return { x: x + v.m.tape.x * s * (p.facing ?? 1), y: y + v.m.tape.y * s, w: h * 0.07 }; },
  };
}
