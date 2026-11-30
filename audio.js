// 効果音はその場で合成する（音のファイルは使わない）。最初に触った時から鳴らす。
// 元は web/src/audio.js。試作用に、テープ・ふた・着地の音を足した。
let ctx = null, master = null;
export let soundOn = false;

export function setSound(on) {
  soundOn = on;
  try {
    if (on && !ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    }
    if (ctx) (on ? ctx.resume() : ctx.suspend());
  } catch { soundOn = false; }
}
const ok = () => soundOn && ctx && ctx.state !== 'closed';

let nb = null;
function noise(sec) {
  if (!nb) { nb = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate); const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const n = ctx.createBufferSource(); n.buffer = nb; n.loop = true; n.loopStart = Math.random() * 0.4;
  return { n, stop: (t) => n.stop(t + sec) };
}
function tone(type, f0, f1, dur, vol, t = ctx.currentTime) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function burst(f0, f1, dur, vol, q = 1.5, type = 'bandpass', t = ctx.currentTime) {
  const { n } = noise(dur);
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + dur + 0.02);
}

// テープのカチカチ（1 目盛りごと。i が大きいほど少し高く）
export function click(i = 0) { if (!ok()) return; tone('square', 1500 + Math.min(i, 60) * 9, 900, 0.025, 0.05); burst(4200, 2500, 0.02, 0.06, 3); }
// 爪のカチッ
export function latch() { if (!ok()) return; tone('triangle', 2100, 1300, 0.05, 0.16); burst(5200, 2600, 0.04, 0.2, 2); }
// ふたのポン
export function pop() { if (!ok()) return; tone('sine', 190, 620, 0.09, 0.5); burst(900, 2600, 0.07, 0.22, 1.2); }
// ひゅー（飛んでいく・落ちてくる）
export function whoosh(sec = 0.8, up = false) {
  if (!ok()) return;
  const t = ctx.currentTime; const { n } = noise(sec);
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 3;
  f.frequency.setValueAtTime(up ? 400 : 1800, t); f.frequency.exponentialRampToValueAtTime(up ? 2400 : 300, t + sec);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.22, t + sec * 0.6); g.gain.linearRampToValueAtTime(0.0, t + sec);
  n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + sec + 0.02);
}
// 着地のコト（1 軒ずつ聞こえる間）。i で少しずつ高く
export function koto(i = 0, power = 1) {
  if (!ok()) return;
  tone('sine', 150 + (i % 7) * 12, 70, 0.11, 0.42 * power);
  burst(1700 + (i % 5) * 160, 700, 0.045, 0.2 * power, 2.5);
}
// 着地の粒の流れ（数が多い間。n＝この 1 回ぶんにまとめた軒数）
export function rush(n = 10, prog = 0) {
  if (!ok()) return;
  const v = Math.min(0.3, 0.07 + Math.log10(1 + n) * 0.08);
  burst(900 + prog * 1500, 500 + prog * 600, 0.07, v, 0.9);
  tone('sine', 110 + prog * 60, 60, 0.07, v * 0.8);
}
// 100・1,000 の区切り
export function mile(big = false) {
  if (!ok()) return;
  const t = ctx.currentTime;
  tone('sine', big ? 70 : 92, 34, big ? 0.7 : 0.45, big ? 0.9 : 0.7, t);
  tone('triangle', big ? 660 : 880, big ? 660 : 880, 0.35, 0.12, t);
  tone('triangle', big ? 990 : 1320, big ? 990 : 1320, 0.3, 0.08, t + 0.07);
}
// どすん（最後の 5 軒）
export function thump(power = 1) {
  if (!ok()) return;
  tone('sine', 96, 34, 0.5, 0.8 * power);
  burst(500, 180, 0.3, 0.3 * power, 0.8, 'lowpass');
}
// ギュッ
export function squeeze() {
  if (!ok()) return;
  const t = ctx.currentTime; const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(900, t + 0.35);
  f.type = 'lowpass'; f.frequency.value = 1400;
  g.gain.setValueAtTime(0.0, t); g.gain.linearRampToValueAtTime(0.18, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  o.connect(f).connect(g).connect(master); o.start(t); o.stop(t + 0.5);
}
// びよん（戻される）
export function boing() {
  if (!ok()) return;
  const t = ctx.currentTime; const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(190, t + 0.4);
  l.frequency.value = 26; lg.gain.value = 70; l.connect(lg).connect(o.frequency);
  g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  o.connect(g).connect(master); o.start(t); l.start(t); o.stop(t + 0.5); l.stop(t + 0.5);
}
// スパッ（切る）
export function slice() { if (!ok()) return; burst(5200, 1600, 0.2, 0.34, 1.2); tone('triangle', 1900, 1200, 0.13, 0.07); }
// 決まりのドン
export function don() {
  if (!ok()) return;
  const t = ctx.currentTime;
  tone('sine', 120, 30, 0.9, 1.0, t); burst(700, 120, 0.5, 0.45, 0.7, 'lowpass', t);
  tone('triangle', 523, 523, 0.5, 0.1, t + 0.02); tone('triangle', 784, 784, 0.5, 0.08, t + 0.02);
}
// 巻き上げ（吊り上げる）・繰り出し（下ろす）：細かいカチカチが速くなる／遅くなる
export function reel(sec = 0.9, up = true) {
  if (!ok()) return;
  const t = ctx.currentTime, n = Math.round(sec * 22);
  for (let i = 0; i < n; i++) { const k = i / n, at = t + sec * (up ? 1 - Math.pow(1 - k, 1.6) : Math.pow(k, 1.6)); tone('square', up ? 900 + k * 700 : 1600 - k * 600, 700, 0.02, 0.035, at); }
}
// 突き抜けのボフッ
export function bofu() { if (!ok()) return; burst(320, 90, 0.22, 0.45, 0.7, 'lowpass'); tone('sine', 140, 60, 0.18, 0.3); }
// テープが戻るシャーッ・パチン
export function zip(sec = 0.22) {
  if (!ok()) return;
  const t = ctx.currentTime; burst(2600, 6000, sec, 0.16, 2.2, 'bandpass', t);
  tone('square', 1800, 900, 0.03, 0.12, t + sec); burst(3000, 1500, 0.04, 0.25, 2, 'bandpass', t + sec);
}
