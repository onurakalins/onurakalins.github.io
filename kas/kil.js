// Kıllar: kaş tellerinin üretimi, biçimi, kirpikler ve ayva tüyleri.
const Kil = (() => {
const S = Cizim.silindir, NOKTA = 11;
let tohum = 1;
const r = () => { tohum = tohum + 0x6D2B79F5 | 0; let t = Math.imul(tohum ^ tohum >>> 15, 1 | tohum); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ara = (a, b) => a + (b - a) * r(), gauss = () => (r() + r() + r() - 1.5) / 1.5;
const sk = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
/** kontrol noktalarından geçen yumuşak eğri */
const egri = n => x => { let i = 0; while (i < n.length - 2 && x > n[i + 1][0]) i++; const a = n[Math.max(0, i - 1)], b = n[i], c = n[i + 1], d = n[Math.min(n.length - 1, i + 2)], h = c[0] - b[0], t = Math.min(1, Math.max(0, (x - b[0]) / h)), m1 = (c[1] - a[1]) / (c[0] - a[0]) * h, m2 = (d[1] - b[1]) / (d[0] - b[0]) * h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * c[1] + (t3 - t2) * m2; };

const SEKIL = {
  dogal: { ad: 'Doğal', alt: [[9, 12.4], [16, 13.6], [26, 16.2], [36, 18], [46, 15.9], [56.5, 10.6]], ust: [[9, 18.2], [16, 19.9], [26, 21.8], [36, 22.8], [46, 18.9], [56.5, 11.1]] },
  kavis: { ad: 'Yüksek kavis', alt: [[9.5, 12.8], [17, 14.6], [27, 18], [36.5, 20.4], [46, 17.2], [57, 10.4]], ust: [[9.5, 17.6], [17, 19.7], [27, 22.6], [36.5, 24.2], [46, 19.8], [57, 10.9]] },
  duz: { ad: 'Düz', alt: [[9, 13.2], [18, 14.4], [28, 15.5], [38, 15.9], [46, 14.7], [54.5, 11.9]], ust: [[9, 18.8], [18, 20], [28, 20.7], [38, 20.3], [46, 17.9], [54.5, 12.4]] },
  ince: { ad: 'İnce', alt: [[10, 14.6], [18, 16.6], [28, 19.4], [37, 21], [46, 17.9], [57, 10.5]], ust: [[10, 17.3], [18, 19.4], [28, 22], [37, 23.2], [46, 19.5], [57, 10.9]] }
};
for (const k in SEKIL) { const q = SEKIL[k]; q.s0 = q.alt[0][0]; q.s1 = q.alt.at(-1)[0]; q.a = egri(q.alt); q.u = egri(q.ust); q.icinde = (s, y, p = .4) => { s = Math.abs(s); return s > q.s0 - p && s < q.s1 + p && y > q.a(s) - p && y < q.u(s) + p; }; }

// ten: melanin, hemoglobin, çil · iris ve kıl renkleri doğrusal renk uzayında
const MUSTERI = [
  { ad: 'Defne', not: 'gür, ortası birleşik', ten: [.19, .20, .06, 0], iris: [.20, .115, .045], renk: [.030, .019, .013], uc: [.085, .050, .030], tuy: [.20, .13, .09], gur: 1, orta: 1, dagin: 1, havlu: [.74, .80, .70], ben: [47, -14, .95], t: 11 },
  { ad: 'Zeynep', not: 'kızıl, dağınık', ten: [.085, .21, .55, 0], iris: [.13, .21, .15], renk: [.125, .050, .021], uc: [.26, .125, .055], tuy: [.42, .28, .17], gur: .86, orta: .3, dagin: 1.35, havlu: [.62, .66, .74], ben: [0, 0, 0], t: 23 },
  { ad: 'Elif', not: 'siyah, çok gür', ten: [.36, .20, 0, 0], iris: [.085, .045, .022], renk: [.013, .011, .010], uc: [.040, .030, .025], tuy: [.09, .065, .05], gur: 1.22, orta: .7, dagin: 1.15, havlu: [.80, .74, .70], ben: [-20, 34, .8], t: 37 },
  { ad: 'Ada', not: 'koyu ten, kısa ve sık', ten: [.98, .26, 0, 0], iris: [.060, .030, .016], renk: [.010, .008, .008], uc: [.028, .020, .017], tuy: [.05, .035, .028], gur: 1.05, orta: .35, dagin: 1, havlu: [.82, .80, .74], ben: [0, 0, 0], t: 53 }
];

/** İki kaşın bütün tellerini üretir. Yön: 0 = şakağa doğru, 90° = yukarı */
function uret(m) {
  tohum = m.t * 7919; const L = [], D = Math.PI / 180, q = SEKIL.dogal;
  const ekle = (yan, s, y, aci, boy, kal, tip) => { const kok = ara(.42, .95) * (.55 + kal * 6.5) * (r() < .25 ? .6 : 1);
    L.push({ yan, s: s * yan, y, aci: yan > 0 ? aci : Math.PI - aci, kv: 0, boy, kal, H: ara(.35, 1.25), eg: ara(24, 46) * D, rast: r(), kok, kes: 1, hal: 0, tara: 0, kalk: 0, kalin: 0, tip, kisa: 1 }); return L.at(-1); };
  for (const yan of [1, -1]) {
    const say = Math.round(470 * m.gur), yk = yan < 0 ? .7 : 0, nok = []; let den = 0, n = 0;
    while (n < say && den++ < 60000) {
      const s = ara(5.5, 62), y = ara(6, 29), A = q.a(Math.max(9, s)) + yk, U = q.u(Math.max(9, s)) + yk; let p = 1;
      if (y < A) p = .72 * Math.exp(-(A - y) / (1.35 * m.dagin)); else if (y > U) p = .5 * Math.exp(-(y - U) / (.85 * m.dagin));
      p *= .34 + .66 * sk(6.5, 12.5, s); if (s > 54) p *= Math.exp(-(s - 54) / 2.6); if (s < 8.5) p *= .6;
      if (r() > p) continue; const mes = .46; if (nok.some(k => Math.abs(k[0] - s) < mes && Math.abs(k[1] - y) < mes && Math.hypot(k[0] - s, k[1] - y) < mes)) continue;
      nok.push([s, y]); n++;
      const u = (s - 8.5) / 48, v = Math.max(-1.3, Math.min(1.3, (y - (A + U) / 2) / Math.max(1, (U - A) / 2))), e = .6, teg = Math.atan2((q.a(Math.min(56, s + e)) + q.u(Math.min(56, s + e)) - q.a(Math.max(9, s - e)) - q.u(Math.max(9, s - e))) / 2, 2 * e);
      let d = 80 * Math.exp(-Math.pow(Math.max(0, u) / .16, 1.25)) + 31 * (1 - sk(.25, .95, u)); const us = Math.max(0, v), al = Math.max(0, -v);
      d = d * (1 + .28 * al) - us * sk(.1, .5, u) * 44 * (1 - .55 * sk(.7, 1, u));
      const aci = teg + (d + gauss() * 11 * m.dagin + 5 * Math.sin(s * .9 + yan)) * D, ic = y > A - .3 && y < U + .3;
      const boy = (u < .12 ? ara(5.6, 7.8) : u > .82 ? ara(4.6, 6.6) : ara(7, 9.8)) * (ic ? 1 : ara(.55, .9)) * (m.t === 53 ? .84 : 1), kal = (ic ? ara(.080, .128) * (.80 + .20 * sk(.02, .22, u)) : ara(.052, .100)) * (u > .85 ? .85 : 1);
      ekle(yan, s, y, aci, boy, kal, ic ? 'ic' : 'dis').kv = (-d * .00115 + gauss() * .014) * (yan > 0 ? 1 : -1);
    }
    for (let i = 0; i < 26 * m.dagin; i++) { const s = ara(12, 60), a = q.a(Math.max(9, Math.min(56, s))), y = r() < .72 ? ara(Math.max(8.6, a - 7), a - 1.5) : q.u(Math.min(56, s)) + ara(1.2, 4.5); if (y > 27) continue; ekle(yan, s, y, (y < a ? ara(12, 48) : ara(-28, 12)) * D, ara(3.2, 6), ara(.046, .080), 'dis').kv = gauss() * .03; }
  }
  for (let i = 0; i < 52 * m.orta; i++) { const s = gauss() * 8.2, y = 14.6 + gauss() * 5.2; const yan = s >= 0 ? 1 : -1; ekle(yan, Math.abs(s), y, ara(50, 118) * D, ara(4, 7), ara(.052, .096) * (1 - Math.abs(s) * .01), 'dis').kv = gauss() * .03; }
  return L;
}

/** Telin deri üstündeki noktaları: [x,y,z,s,y,yükseklik] */
function noktalar(iz, k, n = NOKTA) {
  const o = [], boy = k.boy, ad = boy / (n - 1), p = [0, 0, 0], q = [0, 0, 0]; let s = k.s, y = k.y, a = k.aci + k.tara * .35; const H = k.H + k.kalk, tg = Math.tan(k.eg) * (1 + k.kalk * .4);
  for (let i = 0; i < n; i++) { const l = i * ad; if (l > boy * k.kes + ad * .5) break; let h = H * (1 - Math.exp(-l * tg / H)) - .05 + .012 * l * k.rast; iz.yer(s, y, p); iz.nor(s, y, q); o.push([p[0] + q[0] * h, p[1] + q[1] * h, p[2] + q[2] * h, s, y, Math.max(0, h)]);
    const e = 1 + k.kalk * .0; s += Math.cos(a) * ad * e; y += Math.sin(a) * ad * e; a += k.kv * ad + k.tara * .65 / (n - 1); }
  return o;
}
const kalinlik = k => t => { const u = t * k.kes; return k.kal * (.80 + .20 * Math.min(1, u * 6)) * Math.pow(Math.max(.04, 1 - Math.pow(u, 2.4)), .72); };

/* ---------- kirpikler: göz kapağı hareketini izler ---------- */
function kirpikUret() { tohum = 77; const L = []; YUZ.bas.lash.forEach((g, i) => { const ust = i % 2 === 0, n = ust ? 122 : 54; for (let j = 0; j < n; j++) { const u = ust ? .06 + .94 * (j + r()) / n : .22 + .76 * (j + r()) / n, orta = Math.sin(Math.min(1, u * 1.02) * Math.PI * .82); L.push({ i, ust, u, sira: r(), boy: ust ? (4.3 + 3.3 * orta) * ara(.62, 1.12) : (2.1 + 1.6 * orta) * ara(.55, 1.15), kiv: ara(.35, .82), yan: gauss() * .26 + .20 * (u - .42), kal: ust ? ara(.075, .120) : ara(.045, .066), rast: r() }); } }); return L; }
const kilavuz = (g, u, w) => { const n = g[0].length - 1, f = Math.min(n - .001, u * n), i = f | 0, t = f - i, o = [0, 0, 0]; for (let c = 0; c < 3; c++) { let v = g[0][i][c] * (1 - t) + g[0][i + 1][c] * t; for (let e = 0; e < 5; e++) if (w[e]) v += w[e] * (g[e + 1][i][c] * (1 - t) + g[e + 1][i + 1][c] * t); o[c] = v; }
  const e = o[0] > 0 ? 0 : 1, q = Math.min(1, w[e]); if (q > .001 && q < .999) { const m = [e ? -28.72 : 28.72, 0, 0], a = [0, 1, 2].map(c => g[0][i][c] * (1 - t) + g[0][i + 1][c] * t - m[c]), d = [0, 1, 2].map(c => g[e + 1][i][c] * (1 - t) + g[e + 1][i + 1][c] * t), L = f => Math.hypot(a[0] + d[0] * f, a[1] + d[1] * f, a[2] + d[2] * f), k = L(0) * (1 - q) + L(1) * q - L(q), l = Math.hypot(o[0] - m[0], o[1], o[2]); for (let c = 0; c < 3; c++) o[c] += (o[c] - m[c]) / l * k; }
  return o; };
function kirpikYaz(tel, L, w) {
  L.forEach((k, no) => { const G = YUZ.bas.lash[k.i], a = kilavuz(G[0], k.u, w), b = kilavuz(G[1], k.u, w), ec = [a[0] > 0 ? 28.72 : -28.72, 0, 0]; let f = [a[0] - ec[0], a[1], a[2]], l = Math.hypot(...f); f = f.map(v => v / l); let g = b.map((v, c) => v - a[c]); const gl = Math.hypot(...g) || 1; g = g.map(v => v / gl); const d = g[0] * f[0] + g[1] * f[1] + g[2] * f[2]; let u = g.map((v, c) => v - f[c] * d); const ul = Math.hypot(...u) || 1; u = u.map(v => v / ul);
    const sg = a[0] > 0 ? 1 : -1, N = 8, o = [], kok = k.sira * .55; for (let j = 0; j < N; j++) { const t = j / (N - 1), il = t * .92 - .10 * t * t, yk = (k.ust ? -.10 : -.02) * t + k.kiv * (k.ust ? .72 : .42) * t * t; o.push([a[0] + f[0] * (k.boy * il - kok) + u[0] * k.boy * yk + sg * k.yan * k.boy * t * t, a[1] + f[1] * (k.boy * il - kok) + u[1] * k.boy * yk, a[2] + f[2] * (k.boy * il - kok) + u[2] * k.boy * yk, 0, 0, 0]); }
    tel.yaz(no, o, t => k.kal * Math.pow(Math.max(.05, 1 - t * t), .8) * (k.ust ? 1 : 1 - sk(.35, .7, w[k.i < 2 ? 0 : 1])), k.rast, 9); });
}
/** Göz açıklığının üst ve alt kenarı, göz merkezine göre (gölge ve yaş çizgisi için) */
function kapakEgrisi(goz, w) { const cik = [0, 1].map(j => { const g = YUZ.bas.lash[(goz ? 2 : 0) + j][0], n = g[0].length, p = []; for (let i = 0; i < n; i++) { const a = kilavuz(g, i / (n - 1), w); p.push([a[0] - (goz ? -28.72 : 28.72), a[1]]); } p.sort((a, b) => a[0] - b[0]); const o = new Float32Array(9); for (let i = 0; i < 9; i++) { const x = -14 + i * 3.5; let k = 0; while (k < n - 2 && p[k + 1][0] < x) k++; const t = Math.min(1, Math.max(0, (x - p[k][0]) / (p[k + 1][0] - p[k][0]))); o[i] = p[k][1] * (1 - t) + p[k + 1][1] * t; } return o; }); return cik; }

/* ---------- ayva tüyü ve saç çizgisi ---------- */
function tuyYaz(tel, iz, n) { tohum = 5; const p = [0, 0, 0], q = [0, 0, 0]; for (let i = 0, d = 0; i < n && d < n * 9; d++) { const s = ara(-88, 88), y = ara(-82, 62); if (iz.yari(s, y) < 0) continue; iz.yer(s, y, p); iz.nor(s, y, q); const ax = Math.abs(p[0]); if (Math.hypot((ax - 29) / 17, (y + .5) / 7.5) < 1 || Math.hypot(p[0] / 25, (y + 63) / 12) < 1 || p[2] < -40 || (ax < 14 && y < -28 && y > -46) || q[2] < .05) continue;
    const yan = Math.sign(s) || 1; let a = y > 22 ? ara(40, 75) : y > -6 ? ara(-25, 25) : ara(-75, -40); a *= Math.PI / 180; const k = { s, y, aci: yan > 0 ? a : Math.PI - a, kv: gauss() * .1, boy: ara(1, 2.4), kal: ara(.013, .024), H: ara(.4, .9), eg: .6, rast: r(), kes: 1, tara: 0, kalk: 0 }; tel.yaz(i++, noktalar(iz, k, 4), t => k.kal * (1 - t * .8), k.rast); } }
function sacYaz(tel, iz, n) { tohum = 9; const p = [0, 0, 0]; for (let i = 0; i < n; i++) { const s = ara(-98, 98), as = Math.abs(s); let y = 60; for (let j = 0; j < 6; j++) { iz.yer(s, y, p); y = Math.min(66, 22.5 + (p[2] + 50) * .62); } y -= Math.pow(r(), 2.2) * (as > 50 ? 10 : 6) - 1.5; const yan = Math.sign(s) || 1, a = (as > 55 ? ara(20, 65) : ara(60, 100)) * Math.PI / 180, k = { s, y, aci: yan > 0 ? a : Math.PI - a, kv: gauss() * .02, boy: ara(9, 20), kal: ara(.035, .06), H: ara(1, 2.4), eg: .5, rast: r(), kes: 1, tara: 0, kalk: 0 }; tel.yaz(i, noktalar(iz, k, 9), t => k.kal * (1 - t * .5), k.rast); } }
return { SEKIL, MUSTERI, NOKTA, uret, noktalar, kalinlik, kirpikUret, kirpikYaz, kapakEgrisi, tuyYaz, sacYaz, sk, rast: () => Math.random() };
})();
