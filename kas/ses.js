// Bütün sesler tarayıcıda üretilir, ses dosyası yok.
const Ses = (() => {
let c, ana, gur, acik = true, sur = {};
const kur = () => { if (c) { if (c.state === 'suspended') c.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; c = new A(); ana = c.createGain(); ana.gain.value = acik ? .8 : 0; ana.connect(c.destination); gur = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = gur.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; };
const zarf = (g, t, a, tepe, s) => { g.gain.setValueAtTime(1e-4, t); g.gain.exponentialRampToValueAtTime(tepe, t + a); g.gain.exponentialRampToValueAtTime(1e-4, t + a + s); };
function hisir(f, q, tepe, s, a = .002, tip = 'bandpass', son, gec = 0) { if (!c || !acik) return; const t = c.currentTime + gec, n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = gur; n.loop = true; b.type = tip; b.frequency.setValueAtTime(f, t); if (son) b.frequency.exponentialRampToValueAtTime(son, t + a + s); b.Q.value = q; zarf(g, t, a, tepe, s); n.connect(b).connect(g).connect(ana); n.start(t, Math.random()); n.stop(t + a + s + .05); }
function ton(f, son, tepe, s, tip = 'sine', gec = 0) { if (!c || !acik) return; const t = c.currentTime + gec, o = c.createOscillator(), g = c.createGain(); o.type = tip; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(son, t + s); zarf(g, t, .001, tepe, s); o.connect(g).connect(ana); o.start(t); o.stop(t + s + .05); }
/** sürekli ses: fırça, ip, jel */
function surekli(ad, f, q, v) { if (!c || !acik) return; let k = sur[ad]; if (!k) { const n = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); n.buffer = gur; n.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; n.connect(b).connect(g).connect(ana); n.start(); k = sur[ad] = { g, b }; } k.g.gain.setTargetAtTime(v, c.currentTime, .04); k.b.frequency.setTargetAtTime(f * (1 + v * 2), c.currentTime, .05); }
return { kur, surekli, ac: v => { acik = v; if (ana) ana.gain.value = v ? .8 : 0; },
  kapan: () => { ton(3900, 2600, .035, .03, 'triangle'); hisir(5200, 5, .05, .02); },
  cek: k => { hisir(1500 + 500 * Math.random(), 1.4, .30 * k, .028); ton(420 + 160 * Math.random(), 95, .30 * k, .05); hisir(6500, .8, .06, .03); },
  kop: () => { hisir(3800, 3, .22, .018); ton(1500, 700, .10, .025, 'triangle'); },
  makas: () => { hisir(6200, 7, .16, .09, .03, 'bandpass', 8600); ton(5200, 4700, .03, .16, 'sine', .09); hisir(3600, 4, .28, .03, .002, 'bandpass', 0, .10); },
  ip: () => { hisir(2400 + Math.random() * 900, 2.4, .14, .022); ton(300 + Math.random() * 120, 120, .08, .03); },
  nefes: g => hisir(5200, 1.1, .05 + .07 * g, .30 + .15 * g, .10, 'bandpass', 3600),
  tik: () => ton(900, 700, .04, .03, 'triangle') };
})();
