(() => {
const $ = id => document.getElementById(id), cv = $('cv'), govde = document.body;
const azalt = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sinir = (a, b, x) => Math.min(b, Math.max(a, x)), kar = (a, b, t) => a + (b - a) * t, { sk } = Kil;
const top3 = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], fark = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], nok = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], boyu = a => Math.hypot(a[0], a[1], a[2]), birim = a => { const l = boyu(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, capraz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const aciFark = d => { while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/* ---------- durum ---------- */
let iz, L = [], tel, tuy, sac, kirpL, kirpT, canli, kirpik, uclar = [], aletler, mus = Kil.MUSTERI[0], sekil = Kil.SEKIL.dogal, hal = 'yukle', alet = 'cimbiz';
let cizgiT, golgeKirli = true, tahrisKirli = true, tahrisZ = 0, izler = [], kilavuzAcik = true;
let rahat = 100, rahatTop = 0, rahatSure = 0, enDusuk = 100, say = { cek: 0, kop: 0, deri: 0, kes: 0 }, ilkDis = 1, ilkIc = 1;
const w = new Float32Array(5), sonW = new Float32Array(5).fill(9), tc = new Float32Array(12).fill(1), tv = new Float32Array(9);
let kirpma = 0, kirpZ = 2, irkil = 0, irkilH = 0, kapali = 0, kasKalk = 0, sonIs = -9, bakis = [0, 0], bakisH = [0, 0], bakisZ = 0, bebek = 2, yas = 0, gulus = 0, gulusH = 0;

/* ---------- kamera ---------- */
const FOV = 20 * Math.PI / 180, TA = Math.tan(FOV / 2);
const kam = { h: [0, 5, 18], d: 400, yaw: 0, pit: 0, ox: 0, oy: 0 }, kamH = { h: [0, 5, 18], d: 400, yaw: 0, pit: 0, ox: 0, oy: 0 };
let G = { R: [1, 0, 0], U: [0, 1, 0], B: [0, 0, 1], e: [0, 0, 0], VP: new Float32Array(16), px: 1 }, gorunum = 'iki', EN = 1, BOY = 1, oran = 1, kalite = 1;
function kamHesap(k, W, H) {
  const cy = Math.cos(k.yaw), sy = Math.sin(k.yaw), cp = Math.cos(k.pit), sp = Math.sin(k.pit), B = [sy * cp, sp, cy * cp], R = [cy, 0, -sy], U = capraz(B, R), e = top3(k.h, B, k.d), a = W / H, n = Math.max(6, k.d - 260), F = k.d + 900, g = 1 / TA;
  const V = [R[0], U[0], B[0], 0, R[1], U[1], B[1], 0, R[2], U[2], B[2], 0, -nok(R, e), -nok(U, e), -nok(B, e), 1], P = [g / a, 0, 0, 0, 0, g, 0, 0, -k.ox, -k.oy, (F + n) / (n - F), -1, 0, 0, 2 * F * n / (n - F), 0], VP = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let q = 0; q < 4; q++) s += P[q * 4 + j] * V[i * 4 + q]; VP[i * 4 + j] = s; }
  return { R, U, B, e, VP, px: H / 2 / TA, a, ox: k.ox, oy: k.oy };
}
/** arayüzün örtmediği alana sığdır */
function yerlestir(ad = gorunum, hemen) {
  gorunum = ad; let l = 0, r = 0, t = 64, b = 0; const dar = EN <= 760;
  if (hal === 'oyun') b = $('dok').offsetHeight + 16; else if (dar) b = $('giris').offsetHeight - 60; else l = $('giris').getBoundingClientRect().right + 20;
  const [mw, mh, yan] = ad === 'iki' ? [hal === 'oyun' ? 152 : dar ? 150 : 168, hal === 'oyun' ? 62 : 90, 0] : [74, 44, ad === 'sag' ? 1 : -1], eW = EN - l - r, eH = BOY - t - b;
  const p = yan ? iz.yer(yan * 32, 14) : [0, hal === 'oyun' ? 12 : 2, 18];
  Object.assign(kamH, { h: p.slice(), d: Math.max(mw / eW, mh / eH) * BOY / (2 * TA), yaw: yan * .27, pit: yan ? .04 : 0, ox: (l - r) / EN, oy: (b - t) / BOY });
  if (hemen) Object.assign(kam, kamH, { h: kamH.h.slice() });
  document.querySelectorAll('[data-gor]').forEach(d => d.setAttribute('aria-pressed', d.dataset.gor === ad));
}
const isin = (x, y, g = G) => { const nx = x / EN * 2 - 1 - g.ox, ny = 1 - y / BOY * 2 - g.oy; return birim([0, 1, 2].map(i => -g.B[i] + g.R[i] * nx * TA * g.a + g.U[i] * ny * TA)); };
const duzlem = (x, y, p) => { const d = isin(x, y), t = nok(fark(p, G.e), G.B) / nok(d, G.B); return top3(G.e, d, t); };
/** ışının yüze değdiği yer */
function degme(x, y) { const d = isin(x, y); let t0 = Math.max(5, kam.d - 90), on = 0; for (let t = t0; t < kam.d + 170; t += 1.2) { const p = top3(G.e, d, t); if (p[2] < -60) break; const [s, yy] = Cizim.silindir(...p), r = iz.yari(s, yy); if (r > 0 && Math.hypot(p[0], p[2] + 70) <= r) { let a = on || t - 1.2, b = t; for (let i = 0; i < 8; i++) { const m = (a + b) / 2, q = top3(G.e, d, m), [ss, y2] = Cizim.silindir(...q), f = iz.yer(ss, y2); Math.hypot(q[0], q[2] + 70) <= Math.hypot(f[0], f[2] + 70) ? b = m : a = m; } const q = top3(G.e, d, b), [ss, y2] = Cizim.silindir(...q); return { p: q, s: ss, y: y2, n: iz.nor(ss, y2) }; } on = t; } return null; }

/* ---------- teller ---------- */
const yazTel = i => { const k = L[i]; if (k.hal === 1) { k.nk = null; tel.sil(i); golgeKirli = true; return; } k.nk = Kil.noktalar(iz, k); if (k.tutuk) tel.sil(i); else tel.yaz(i, k.nk, Kil.kalinlik(k), k.rast, k.isikli ? 1 : 0); golgeKirli = true; };
function musteriKur() {
  L = Kil.uret(mus); if (!tel || tel.a < L.length) tel = new Cizim.Teller(1500, Kil.NOKTA, true); for (let i = 0; i < tel.a; i++) if (i < L.length) yazTel(i); else tel.sil(i);
  uclar = []; for (let i = 0; i < kirpT.a; i++) kirpT.sil(i); izler = []; tahrisKirli = true; rahat = 100; enDusuk = 100; rahatTop = rahatSure = 0; say = { cek: 0, kop: 0, deri: 0, kes: 0 }; yas = 0; birak(); peceteTemizle();
}
/** yakındaki teller: uzaklık, dibe yakınlık ağırlıklı */
function bul(s, y, yari, enCok = 3) { const o = []; for (let i = 0; i < L.length; i++) { const k = L[i], n = k.nk; if (!n || Math.abs(k.s - s) > 13 || Math.abs(k.y - y) > 13) continue; let en = 1e9, ej = 0; for (let j = 1; j < n.length; j++) { const d = Math.hypot(n[j][3] - s, n[j][4] - y) + .035 * j; if (d < en) { en = d; ej = j; } } if (en < yari) o.push({ i, k, d: en, j: ej, tg: ej / (n.length - 1) }); } return o.sort((a, b) => a.d - b.d).slice(0, enCok); }
let isikli = -1; const isikla = i => { if (i === isikli) return; if (isikli >= 0 && L[isikli]) { L[isikli].isikli = 0; yazTel(isikli); } isikli = i; if (i >= 0) { L[i].isikli = 1; yazTel(i); } };

/* ---------- müşteri tepkisi ---------- */
const SOZ = { hafif: ['Hissettim onu.', 'Gözüm sulandı biraz.', 'Tamam, dayanıyorum.'], sert: ['Ay!', 'Ah, o acıdı!', 'Yavaş, lütfen.'], ters: ['Uf, ters mi çektin?', 'Ay, o yön acıtıyor.'], az: ['Biraz ara versek mi?', 'Cildim yanıyor, jel var mı?'], jel: ['Oh, iyi geldi.', 'Serin serin, güzel.'], deri: ['O kıl değildi, derimdi!', 'Deriyi sıkıştırdın.'] };
let sozZ = -9, sozS, ipS, zaman = 0; const sec = a => a[Math.random() * a.length | 0];
function soyle(tur, zorla) { if (!zorla && zaman - sozZ < 4) return; sozZ = zaman; const e = $('soz'); e.textContent = sec(SOZ[tur]); e.classList.add('goster'); clearTimeout(sozS); sozS = setTimeout(() => e.classList.remove('goster'), 2200); }
function ipucu(m, sure = 6500) { const e = $('ipucu'); e.textContent = m; e.classList.add('goster'); clearTimeout(ipS); ipS = setTimeout(() => e.classList.remove('goster'), sure); }
function acit(a, ters) { rahat = Math.max(0, rahat - a); enDusuk = Math.min(enDusuk, rahat); irkilH = Math.max(irkilH, sinir(0, 1, (a - .5) / 2.6)); yas = Math.min(1, yas + a * .02); if (a > 1.5 && Math.random() < .5) Ses.nefes(sinir(0, 1, a / 4)); if (a > 2.3) { soyle(ters ? 'ters' : 'sert'); navigator.vibrate?.(30); } else if (rahat < 35) soyle('az'); else if (a > 1.3 && Math.random() < .12) soyle('hafif'); }
const tahrisEt = (s, y, g, nokta = 1, kan = 0) => { izler.push({ s, y, t: zaman, g, n: nokta, k: kan }); if (izler.length > 900) izler.shift(); tahrisKirli = true; };

/* ---------- çekme ---------- */
let el = { x: -1, y: -1, bas: false, dok: false, hedef: null }, uc = null, ucN = [0, 0, 1], tut = null, elde = null, acik = 1.5;
const deriKay = (s, y) => top3(iz.yer(s, y), iz.kay(s, y, w));
function yakala(h) {
  const b = bul(h.s, h.y, el.dok ? 1.35 : .95, 3); if (b.length > 1) { const d0 = b[0].d; b.splice(0, b.length, ...b.filter(q => q.d < d0 + .28)); }
  Ses.kapan(); acik = 0; isikla(-1);
  if (!b.length) { if (kasta(h)) { say.deri++; acit(1.1); tahrisEt(h.s, h.y, .35, 0); if (say.deri % 3 === 1) soyle('deri'); } tut = { bos: 1, s: h.s, y: h.y, g0: h.p, F: 0 }; return; }
  const o = b[0], g0 = o.k.nk[o.j].slice(0, 3); for (const q of b) { q.k.tutuk = 1; yazTel(q.i); } tut = { l: b, g0, g: g0, pw: duzlem(el.x, el.y, g0), F: 0, sure: 0, es: Math.max(...b.map(q => q.k.kok * (q.k.hal === 2 ? .8 : 1))) * (1 + .3 * (b.length - 1)) };
}
const kasta = h => Math.abs(h.s) < 70 && h.y > 6 && h.y < 32;
function cekis(dt) {
  if (!tut) { for (let i = 0; i < 3; i++) tv[i] *= Math.exp(-dt * 16); return; }
  if (tut.bos) { const pw = duzlem(el.x, el.y, tut.g0), d = fark(pw, tut.g0), l = boyu(d), e = 1.3 * (1 - Math.exp(-l * .25)); tc.set([...iz.yer(tut.s, tut.y), 3.2]); tv.set((l ? birim(d) : d).map(v => v * e)); return; }
  const a = tut.l[0], k = a.k, kok = deriKay(k.s, k.y), D = fark(duzlem(el.x, el.y, tut.g0), tut.pw), hedef = top3(top3(tut.g0, D), G.B, Math.min(5, boyu(D) * .4)), Lf = Math.max(.4, a.tg * k.boy * k.kes), v = fark(hedef, kok), u = boyu(v), asim = u - Lf, yn = birim(v);
  if (asim > 0) { tut.F = asim * G.px / kam.d / oran / (el.dok ? 78 : 92); tut.sure += dt; const e = 2.6 * (1 - Math.exp(-tut.F * 1.1)); tut.g = top3(kok, yn, Lf + e); tc.set([...iz.yer(k.s, k.y), 2.9 + .5 * tut.l.length]); tv.set(yn.map(q => q * e * .8)); tut.yn = yn;
    if (a.tg > .86 && tut.F > .3 && Math.random() < dt * 5) { ipucu('Kaydı. Kılı dibine yakın tut.', 2600); birak(); return; }
    if (tut.F > tut.es) kopar(yn); }
  else { tut.F = 0; tut.g = hedef; for (let i = 0; i < 3; i++) tv[i] *= Math.exp(-dt * 20); }
}
function kopar(yn) {
  const l = tut.l, g = tut.g; let top = 0, ters = false; elde = { l: [], g, yn, t: 0 };
  for (const q of l) { const k = q.k, n = k.nk, N = iz.nor(k.s, k.y), kp = Math.cos(k.s / 82), sp = Math.sin(k.s / 82), cs = yn[0] * kp - yn[2] * sp, cy = yn[1], a0 = Math.atan2(n[Math.min(2, n.length - 1)][4] - n[0][4], n[Math.min(2, n.length - 1)][3] - n[0][3]), dik = Math.max(0, nok(yn, N)), c = Math.cos(aciFark(Math.atan2(cy, cs) - a0)) * (1 - dik * .5) + dik * .35;
    const jel = izler.some(z => z.jel && Math.hypot(z.s - k.s, z.y - k.y) < 4 && zaman - z.t < 60) ? .68 : 1, bolge = Math.abs(k.s) < 9 ? 1.25 : k.y < sekil.a(sinir(sekil.s0, sekil.s1, Math.abs(k.s))) ? 1.15 : 1;
    const aci = (.42 + k.kal * 7.5) * (1.45 - .75 * c) * bolge * jel * (1 + Math.min(1.2, tut.sure * .35)); top += aci; if (c < -.1) ters = true;
    const kirik = Math.random() < (c < -.2 ? .42 : c < .35 ? .14 : .02) * (q.tg > .6 ? 1.5 : 1); k.tutuk = 0; const boy = k.boy * k.kes;
    if (kirik && k.hal !== 2) { const kal = .10 + .16 * Math.random(); elde.l.push({ k: { ...k }, boy: boy * (1 - kal), tg: Math.max(.05, q.tg - kal), kok: 0 }); k.kes *= kal; k.hal = 2; say.kop++; Ses.kop(); tahrisEt(k.s, k.y, .30, .3); if (say.kop % 3 === 1) ipucu('Kıl koptu, kökü içeride kaldı. Çıktığı yöne doğru çek.', 3600); }
    else { elde.l.push({ k: { ...k }, boy, tg: q.tg, kok: 1 }); k.hal = 1; say.cek++; tahrisEt(k.s, k.y, .40 + .5 * Math.random() + k.kal * 3, 1, k.kal > .095 && k.kok > .9 && Math.random() < .2 ? 1 : 0); }
    yazTel(q.i); }
  Ses.cek(sinir(.5, 1.2, top)); navigator.vibrate?.(12); acit(top, ters); tut = null; sonIs = zaman;
}
function birak() { if (tut?.l) for (const q of tut.l) { q.k.tutuk = 0; yazTel(q.i); } tut = null; acik = 1.5; if (elde) { for (const q of elde.l) peceteEkle(q); elde = null; } if (canli) for (let i = 0; i < canli.a; i++) canli.sil(i); }

/** cımbızdaki ve ipteki telleri her karede yeniden çiz */
function canliYaz() {
  for (let i = 0; i < 9; i++) canli.sil(i);
  if (tut?.l) tut.l.forEach((q, no) => { const k = q.k, n = k.nk.length, r0 = k.nk[0], kok = top3(top3(deriKay(k.s, k.y), tv), k.nk[0], 0), g = tut.g, sark = Math.max(0, 1 - tut.F * 5), P = [], yon = birim(fark(g, kok)), tg = Math.max(1, q.j), kay = k.nk[tg];
    for (let j = 0; j < 12; j++) { const t = j / 11 * (n - 1); if (t <= tg) { const f = t / tg, a = Math.min(n - 2, t | 0), b = t - a, asil = [0, 1, 2].map(c => k.nk[a][c] * (1 - b) + k.nk[a + 1][c] * b - r0[c] - (kay[c] - r0[c]) * f); P.push([0, 1, 2].map(c => kok[c] + (g[c] - kok[c]) * f + asil[c] * sark)); } else { const a = Math.min(n - 2, t | 0), b = t - a, o = [0, 1, 2].map(c => k.nk[a][c] * (1 - b) + k.nk[a + 1][c] * b - kay[c]), l = boyu(o), y2 = birim(top3(o.map(v => v / (l || 1)), yon, .9 * (1 - sark))); P.push(top3(g, y2, l)); } }
    canli.yaz(no, P, Kil.kalinlik(k), k.rast, 9); });
  if (elde && uc) { elde.t += 1; elde.l.forEach((q, no) => { const g = top3(uc, G.B, .15), asa = birim(top3(top3(elde.yn.map(v => -v), G.U, -.55), G.R, (no - 1) * .25)), yk = birim(top3(elde.yn, G.U, -.25 + no * .2)), P = []; for (let j = 0; j < 12; j++) { const t = j / 11, d = (t - q.tg) * q.boy, e = Math.abs(d) / 9; const p = d < 0 ? top3(top3(g, asa, -d), G.U, -e * e * 1.6) : top3(top3(g, yk, d), G.U, -e * e * 1.4); P.push(p); }
    canli.yaz(no, P, t => q.k.kal * (.85 + .15 * Math.min(1, t * 6)) * Math.pow(Math.max(.05, 1 - t ** 2.4), .7), q.k.rast, 9);
    if (q.kok) { const a = P[0], b = birim(fark(P[0], P[1])); canli.yaz(3 + no, Array.from({ length: 12 }, (_, j) => top3(a, b, -.6 + .95 * j / 11)), t => .09 + .20 * Math.sqrt(Math.max(0, 1 - ((t - .66) / (t > .66 ? .35 : .7)) ** 2)), .5, 11); } }); }
}

/* ---------- ip ---------- */
let ipYon = [1, 0], ipDon = 0, ipSon = null;
function ipCek(h, dt) {
  if (ipSon) { const ds = h.s - ipSon.s, dy = h.y - ipSon.y, l = Math.hypot(ds, dy); if (l > .02) { const q = [-dy / l, ds / l], f = Math.min(1, l * .22); let x = ipYon; if (x[0] * q[0] + x[1] * q[1] < 0) q[0] *= -1, q[1] *= -1; x = [kar(x[0], q[0], f), kar(x[1], q[1], f)]; const m = Math.hypot(...x) || 1; ipYon = [x[0] / m, x[1] / m]; }
    if (el.bas) { ipDon += l * 1.5; Ses.surekli('ip', 2100, 1.6, Math.min(.10, l / dt * .0016)); if (l > .01) { let adet = 0; for (let i = 0; i < L.length; i++) { const k = L[i]; if (!k.nk) continue; const a = k.s - h.s, b = k.y - h.y, boyunca = a * ipYon[0] + b * ipYon[1], dik = a * -ipYon[1] + b * ipYon[0]; if (Math.abs(boyunca) > 3 || Math.abs(dik) > 1.1) continue; if (Math.random() > 1 - Math.exp(-l * 1.5)) continue; if (adet++ > 5) break;
        const N = iz.nor(k.s, k.y); if (Math.random() < .07 && k.hal !== 2) { k.kes *= .2; k.hal = 2; say.kop++; } else { peceteEkle({ k: { ...k }, boy: k.boy * k.kes, kok: 1 }); k.hal = 1; say.cek++; } tahrisEt(k.s, k.y, .55 + .4 * Math.random(), .8, 0); yazTel(i); Ses.ip(); acit(.18 + k.kal * 3); tc.set([...iz.yer(k.s, k.y), 3]); tv.set(N.map(v => v * .9)); sonIs = zaman; } if (adet) navigator.vibrate?.(8); } } }
  ipSon = h;
}
function ipYaz(h) { const p = h.p, n = h.n, T = teget(h, ipYon), P = []; for (let y = 0; y < 2; y++) { P[y] = []; for (let j = 0; j < 40; j++) { const x = (j / 39 - .5) * 96, ax = Math.abs(x), kiv = ax < 6.5 ? 1 : 0, r = kiv ? .20 : .20 + (ax - 6.5) * .115 * (x > 0 ? 1 : .55), f = x * 2.6 + ipDon * 4 + y * Math.PI, A = top3(p, n, .35 + Math.max(0, ax - 5) * .30), yan = capraz(T, n), q = kiv ? top3(top3(A, yan, Math.cos(f) * r), n, Math.sin(f) * r) : top3(A, yan, (y ? -1 : 1) * r); P[y].push(top3(q, T, x)); } ipT.yaz(y, P[y], () => .36, .3 + y * .1, 12); } }
let ipT; const teget = (h, d) => { const a = iz.yer(h.s - d[0] * 2, h.y - d[1] * 2), b = iz.yer(h.s + d[0] * 2, h.y + d[1] * 2); return birim(fark(b, a)); };

/* ---------- makas, fırça, jel ---------- */
let kesT = -9, makasYon = [1, 0];
function kes(h) { kesT = zaman; Ses.makas(); sonIs = zaman; let n = 0; const [a, b] = [[h.s, h.y], [h.s + makasYon[0] * 9, h.y + makasYon[1] * 9]], d = [b[0] - a[0], b[1] - a[1]];
  setTimeout(() => { for (let i = 0; i < L.length; i++) { const k = L[i], p = k.nk; if (!p || Math.abs(k.s - h.s) > 22) continue; for (let j = 1; j < p.length; j++) { const q = p[j - 1], e = [p[j][3] - q[3], p[j][4] - q[4]], D = d[0] * e[1] - d[1] * e[0]; if (Math.abs(D) < 1e-6) continue; const u = ((q[3] - a[0]) * e[1] - (q[4] - a[1]) * e[0]) / D, v = ((q[3] - a[0]) * d[1] - (q[4] - a[1]) * d[0]) / D; if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        const t = (j - 1 + v) / (p.length - 1), kal = k.kes * t, giden = k.boy * (k.kes - kal); if (giden < .25) break; k.kes = Math.max(.06, kal); k.kisa = 1; yazTel(i); n++; const pj = p[j]; if (uclar.length < kirpT.a) uclar.push({ t: 0, k: { s: pj[3], y: pj[4], aci: Math.atan2(e[1], e[0]), kv: k.kv, boy: giden, kal: k.kal * .8, H: .5, eg: .3, rast: k.rast, kes: 1, tara: 0, kalk: 0 }, y0: pj[4], don: (Math.random() - .5) * 2.4, dus: 1.5 + Math.random() * 6 }); break; } }
    say.kes += n; uclarYaz(0); }, 90); }
function uclarYaz(dt) { for (let i = 0; i < kirpT.a; i++) { const u = uclar[i]; if (!u) { kirpT.sil(i); continue; } if (u.t < .7) { const o = u.t; u.t += dt; const f = 1 - (1 - Math.min(1, u.t / .7)) ** 2, g = 1 - (1 - Math.min(1, o / .7)) ** 2; u.k.y -= (f - g) * u.dus; u.k.aci += (f - g) * u.don; } kirpT.yaz(i, Kil.noktalar(iz, u.k, 5), t => u.k.kal * (1 - t * .5), u.k.rast); } golgeKirli = true; }
const uclarSil = (s, y, r) => { const n = uclar.length; uclar = uclar.filter(u => Math.hypot(u.k.s - s, u.k.y - y) > r); if (n !== uclar.length) uclarYaz(0); };
const oynak = new Set(); let fircaSon = null, fircaYon = [0, 1];
function tara(h, dt) { if (fircaSon) { const ds = h.s - fircaSon.s, dy = h.y - fircaSon.y, l = Math.hypot(ds, dy); if (l > .02) { const a = Math.atan2(dy, ds); fircaYon = [ds / l, dy / l]; for (let i = 0; i < L.length; i++) { const k = L[i]; if (!k.nk || k.hal === 2) continue; let en = 1e9; for (const p of k.nk) en = Math.min(en, Math.hypot(p[3] - h.s, p[4] - h.y)); if (en > 5.2) continue; const g = 1 - en / 5.2, f = aciFark(a - (k.aci + k.tara)); if (Math.abs(f) > 2.5) continue; k.tara = sinir(-1.15, 1.15, k.tara + f * Math.min(.5, l * .17) * g); k.kalk = Math.min(.9, k.kalk + l * .09 * g); oynak.add(i); } uclarSil(h.s, h.y, 4); Ses.surekli('firca', 3300, .9, Math.min(.16, l / dt * .0011)); sonIs = zaman; } } fircaSon = h; }
function yayil(dt) { for (const i of oynak) { const k = L[i]; if (!k) { oynak.delete(i); continue; } k.kalk *= Math.exp(-dt * 2.4); k.tara *= Math.exp(-dt * .035); yazTel(i); if (k.kalk < .02) { k.kalk = 0; oynak.delete(i); } } }
let jelSon = null;
function jelSur(h, dt) { const l = jelSon ? Math.hypot(h.s - jelSon.s, h.y - jelSon.y) : 9; if (l > .7) { jelSon = h; izler.push({ jel: 1, s: h.s, y: h.y, t: zaman }); let iyi = 0; for (const z of izler) if (!z.jel && Math.hypot(z.s - h.s, z.y - h.y) < 4.5) { iyi += z.g; z.g *= .86; z.n *= .95; z.k = 0; } izler = izler.filter((z, i) => !z.jel || izler.length - i < 420); uclarSil(h.s, h.y, 4); rahat = Math.min(100, rahat + Math.min(1.2, .12 + iyi * .22)); tahrisKirli = true; if (iyi > 1.2) soyle('jel'); Ses.surekli('jel', 900, .8, .05); sonIs = zaman; } }

/* ---------- peçete ---------- */
const pc = $('pecete').querySelector('canvas'), pg = pc.getContext('2d'); let pn = 0;
function peceteTemizle() { pn = 0; const W = pc.width, H = pc.height; pg.clearRect(0, 0, W, H); pg.fillStyle = '#efeee8'; pg.beginPath(); pg.roundRect(6, 6, W - 12, H - 12, 6); pg.fill(); pg.save(); pg.clip(); for (let y = 12; y < H; y += 9) for (let x = 12 + (y / 9 % 2) * 4.5; x < W; x += 9) { pg.fillStyle = '#dcdad2'; pg.fillRect(x, y, 2.2, 2.2); pg.fillStyle = '#fbfaf6'; pg.fillRect(x + 1, y + 2, 2.4, 1.2); } const g = pg.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#ffffff55'); g.addColorStop(.5, '#0000'); g.addColorStop(1, '#5a584a33'); pg.fillStyle = g; pg.fillRect(0, 0, W, H); pg.strokeStyle = '#c9c7bd'; pg.lineWidth = 1.5; for (const v of [W / 2]) { pg.beginPath(); pg.moveTo(v, 0); pg.lineTo(v + 3, H); pg.stroke(); } pg.restore(); $('pecete').querySelector('figcaption').textContent = '0 kıl'; }
function peceteEkle(q) { const O = 11, W = pc.width, H = pc.height, a = Math.random() * 6.28, b = q.boy * O, x = 40 + Math.random() * (W - 80), y = 40 + Math.random() * (H - 80), kv = (Math.random() - .5) * .9, c = mus.renk.map(v => Math.round(255 * Math.pow(Math.min(1, v * 1.5), 1 / 2.2))); let A = a, X = x - Math.cos(a) * b / 2, Y = y - Math.sin(a) * b / 2; pg.lineCap = 'round'; const N = 14, yol = []; for (let i = 0; i <= N; i++) { yol.push([X, Y]); X += Math.cos(A) * b / N; Y += Math.sin(A) * b / N; A += kv / N; }
  for (let i = 0; i < N; i++) { const g = q.k.kal * O * 1.35 * Math.pow(Math.max(.1, 1 - (i / N) ** 2.2), .8); pg.strokeStyle = '#5a584a30'; pg.lineWidth = g + 1; pg.beginPath(); pg.moveTo(yol[i][0] + 1.6, yol[i][1] + 2.2); pg.lineTo(yol[i + 1][0] + 1.6, yol[i + 1][1] + 2.2); pg.stroke(); }
  for (let i = 0; i < N; i++) { pg.strokeStyle = `rgb(${c})`; pg.lineWidth = Math.max(.7, q.k.kal * O * 1.35 * Math.pow(Math.max(.1, 1 - (i / N) ** 2.2), .8)); pg.beginPath(); pg.moveTo(...yol[i]); pg.lineTo(...yol[i + 1]); pg.stroke(); }
  if (q.kok) { pg.fillStyle = '#b9a893'; pg.beginPath(); pg.ellipse(yol[0][0], yol[0][1], 2.6, 1.7, a, 0, 7); pg.fill(); } pn++; $('pecete').querySelector('figcaption').textContent = pn + ' kıl'; }

/* ---------- kalem kılavuzu ---------- */
function kalemCiz() { const q = sekil, n = 60; [1, -1].forEach((yan, no) => { const P = [], ek = (s, y) => { const p = iz.yer(s * yan, y), N = iz.nor(s * yan, y); P.push([...top3(p, N, 1.2), s * yan, y, 1.2]); };
  for (let i = 0; i < n; i++) ek(kar(q.s0, q.s1, i / (n - 1)), q.u(kar(q.s0, q.s1, i / (n - 1)))); for (let i = n - 1; i >= 0; i--) ek(kar(q.s0, q.s1, i / (n - 1)), q.a(kar(q.s0, q.s1, i / (n - 1)))); for (let i = 1; i < 6; i++) ek(q.s0, kar(q.a(q.s0), q.u(q.s0), i / 5)); cizgiT.yaz(no, P, () => .42, .5, 14); }); cizgiT.gonder(); }

/* ---------- puan ---------- */
const kaplama = yan => { const h = new Map(); for (const k of L) { if (!k.nk || k.hal === 2 || Math.sign(k.s) !== yan) continue; for (const p of k.nk) { const a = Math.floor(Math.abs(p[3]) / 2), b = Math.floor(p[4] / 2); h.set(a * 100 + b, (h.get(a * 100 + b) || 0) + 1); } } return h; };
function simetri() { const a = kaplama(1), b = kaplama(-1); let mi = 0, ma = 0; const yum = (h, q) => { let t = 0; for (const [d, c] of [[0, 2], [1, 1], [-1, 1], [100, 1], [-100, 1]]) t += (h.get(q + d) || 0) * c; return t / 6; }; for (const q of new Set([...a.keys(), ...b.keys()])) { const x = yum(a, q), y = yum(b, q); mi += Math.min(x, y); ma += Math.max(x, y); } return ma ? mi / ma : 0; }
function sayim() { let dis = 0, ic = 0; for (const k of L) { if (k.hal) continue; const a = k.boy * k.kal; if (sekil.icinde(k.s, k.y)) ic += a * (k.kes < .4 ? .4 : 1); else dis += a; } return { dis, ic }; }
function puanla() { const c = sayim(), kalan = c.dis / ilkDis, bosluk = 1 - c.ic / ilkIc, sek = 100 * (1 - sinir(0, 1, kalan * 1.05)) * (1 - sinir(0, .9, (bosluk - .04) * 1.9)), sim = 100 * sinir(0, 1, (simetri() - .5) / .3) * (c.ic / ilkIc > .1 ? 1 : 0); let kiz = 0; for (const z of izler) if (!z.jel) kiz += z.g * Math.exp(-(zaman - z.t) / 150);
  const cilt = 100 - Math.min(45, kiz * .42) - Math.min(35, say.kop * 1.6) - Math.min(20, say.deri * 1.5), ort = rahatSure ? rahatTop / rahatSure : 100; return { sek, sim, cilt: sinir(0, 100, cilt), rah: sinir(0, 100, ort * .75 + enDusuk * .25), kalan, bosluk }; }
function poz(hedef) { const o = document.createElement('canvas'), W = 1400, H = Math.round(W / 1.6); const e = [cv.width, cv.height], k0 = { h: [0, 9, 18], d: 158 / W * H / (2 * TA), yaw: 0, pit: 0, ox: 0, oy: 0 }; cv.width = W; cv.height = H; const w0 = w.slice(); w.fill(0); w[4] = hedef === $('sonra') ? .5 : 0; kirpikGuncelle(true); if (golgeKirli) { tel.gonder(); kirpT.gonder(); Cizim.telGolge([tel, kirpT]); golgeKirli = false; } tahrisYaz();
  sahne(kamHesap(k0, W, H), W, H, true); hedef.width = W; hedef.height = H; hedef.getContext('2d').drawImage(cv, 0, 0); cv.width = e[0]; cv.height = e[1]; w.set(w0); kirpikGuncelle(true); }
function sonucGoster() { birak(); isikla(-1); poz($('sonra')); hal = 'sonuc'; govde.dataset.hal = hal; const p = puanla(), sirala = [['Şekil', p.sek], ['Simetri', p.sim], ['Cilt', p.cilt], ['Rahatlık', p.rah]]; $('puan').innerHTML = sirala.map(([a, v]) => `<div style="--v:${Math.round(v)}"><dt>${a}</dt><dd>%${Math.round(v)}</dd></div>`).join('');
  const y = []; if (say.cek + say.kes === 0) y.push('Kaşlara hiç dokunmadın. Müşteri aynaya bakıp seni bekliyor.'); else { y.push(p.sek > 85 ? `${mus.ad} tam istediği kaşla kalkıyor.` : p.bosluk > .18 ? 'Şeklin içinden fazla kıl aldın, kaşta boşluklar var.' : p.kalan > .16 ? 'Şeklin dışında daha alınacak kıl var.' : 'Şekil oturmuş, birkaç tel kalmış.'); if (p.sim < 60) y.push('İki kaş birbirini tutmuyor.'); if (say.kop > 5) y.push(`${say.kop} kıl kökünden çıkmadı, birkaç güne batık yapabilir.`); if (p.cilt < 60) y.push('Cilt epey kızardı, jel iyi gelir.'); if (p.rah < 50) y.push('Müşterinin canı yandı.'); else if (p.rah > 88 && say.cek > 40) y.push('Müşteri neredeyse uyuyakaldı.'); } $('yorum').textContent = y.join(' '); $('sonuc').hidden = false; $('yeni').focus({ preventScroll: true }); }

/* ---------- alet duruşu ---------- */
const matris = (X, Y, Z, t) => new Float32Array([...X, 0, ...Y, 0, ...Z, 0, ...t, 1]);
let durus = null; const kapA = new Float32Array(6), kapB = new Float32Array(6), kapR = new Float32Array([.1, .1]);
function aletKur(h, dt) {
  kapA.set([0, 0, 900, 0, 0, 900]); kapB.set([0, 1, 900, 0, 1, 900]); if (!h || hal !== 'oyun') { durus = null; return []; }
  const c = v => [0, 1, 2].map(i => G.R[i] * v[0] + G.U[i] * v[1] + G.B[i] * v[2]); let Z, X, t = h.p, ac = [0, 0], ag, boya = [.05, .05, .055], T2 = null;
  const yuk = el.bas ? 0 : 1; acikS = kar(acikS, acik, 1 - Math.exp(-dt * 26));
  if (alet === 'cimbiz') { Z = birim(c([.56, -.62, .55])); let kY = G.U; if (tut?.l) kY = tut.F > .02 ? tut.yn : fark(tut.l[0].k.nk.at(-1), tut.l[0].k.nk[0]); else if (isikli >= 0 && L[isikli]?.nk) kY = fark(L[isikli].nk.at(-1), L[isikli].nk[0]); X = capraz(birim(kY), Z); if (boyu(X) < .1) X = G.R; X = birim(X); if (nok(X, G.R) < 0) X = X.map(v => -v); t = tut?.g ? tut.g : top3(h.p, h.n, tut?.bos ? .15 : yuk ? 1.8 : 1.2); if (tut?.bos) t = top3(top3(tut.g0, tv), h.n, .1); if (elde) { const y = fark(G.e, h.p); t = top3(h.p, birim(y), Math.min(16, boyu(y) * .2)); } ac = [acikS, 0]; ag = aletler.cimbiz; boya = [.012, .055, .026]; }
  else if (alet === 'makas') { const sg = h.s >= 0 ? 1 : -1, s = sinir(9, 56, Math.abs(h.s)), eg = Math.atan2(sekil.u(Math.min(56, s + 2)) - sekil.u(Math.max(9, s - 2)), 4); makasYon = [Math.cos(eg) * sg, Math.sin(eg)]; const T = teget(h, makasYon); Z = birim(top3(T, h.n, .20)); X = birim(capraz(h.n, Z)); t = top3(h.p, h.n, 1.1); const q = (zaman - kesT) / .26; ac = [-.21 * (q < 1 ? Math.abs(Math.cos(q * Math.PI)) : 1), 1]; ag = aletler.makas; }
  else if (alet === 'firca') { Z = birim(c([.62, -.46, .60])); X = birim(capraz(G.U, Z)); t = top3(top3(h.p, h.n, yuk ? 4.5 : 2.6), Z, -9); ag = aletler.firca.ag; T2 = aletler.firca.t; }
  else if (alet === 'jel') { Z = birim(c([.52, -.52, .66])); X = birim(capraz(G.U, Z)); t = top3(h.p, h.n, yuk ? 3.4 : 2.1); ag = aletler.cubuk.ag; T2 = aletler.cubuk.t; boya = [.72, .71, .67]; }
  else { ipYaz(h); kapR.set([.5, .1]); return []; }
  if (durus && durus.a === alet) { const f = 1 - Math.exp(-dt * 18); X = birim([0, 1, 2].map(i => kar(durus.X[i], X[i], f))); Z = birim([0, 1, 2].map(i => kar(durus.Z[i], Z[i], f))); }
  X = birim(top3(X, Z, -nok(X, Z))); const Y = capraz(Z, X); durus = { a: alet, X, Z }; const M = matris(X, Y, Z, t); if (alet === 'cimbiz') uc = t;
  const u = top3(t, Z, 75); if (alet === 'cimbiz') { const m = top3(t, Z, 34); kapA.set([...t, ...top3(m, X, 2.4)]); kapB.set([...m, ...u]); kapR.set([.9 + acikS * .4, 3.4]); } else if (alet === 'makas') { const m = top3(t, Z, 34); kapA.set([...t, ...m]); kapB.set([...m, ...top3(m, Z, 40)]); kapR.set([1.6, 7]); } else { const m = top3(t, Z, alet === 'firca' ? 22 : 12); kapA.set([...t, ...m]); kapB.set([...m, ...u]); kapR.set([alet === 'firca' ? 3 : 2.4, alet === 'firca' ? 1.8 : 1]); }
  return [{ ag, M, ac: new Float32Array(ac), boya, T2 }];
}
let acikS = 1.5;

/* ---------- mimik ---------- */
function mimik(dt) { const oy = hal === 'oyun'; kirpZ -= dt; if (kirpZ < 0) { kirpma = 1; kirpZ = 2 + Math.random() * 4.5; } kirpma = Math.max(0, kirpma - dt / .24); const kp = kirpma > 0 ? Math.sin(Math.PI * Math.min(1, (1 - kirpma) * 1.15)) : 0; const kh = oy && zaman - sonIs < 3.2 ? 1 : 0; kapali = kar(kapali, kh, 1 - Math.exp(-dt * (kh ? 4.5 : 3))); irkilH = Math.max(0, irkilH - dt * 1.5); irkil = kar(irkil, irkilH, 1 - Math.exp(-dt * 22)); gulus = kar(gulus, gulusH, 1 - Math.exp(-dt * 3));
  const kap = Math.max(kp, kapali * .985, sk(.15, .7, irkil) * .96); w[0] = kar(w[0], kap, azalt ? 1 : Math.min(1, dt * 45)); w[1] = w[0]; w[2] = irkil * (azalt ? .5 : .95); w[3] = kasKalk; w[4] = gulus; bakisZ -= dt; if (bakisZ < 0) { bakisZ = .8 + Math.random() * 2.6; bakisH = oy ? [(Math.random() - .5) * .16, .05 + Math.random() * .12] : [(Math.random() - .5) * .08 + (EN > 760 ? -.05 : 0), (Math.random() - .5) * .05]; } bakis = bakis.map((v, i) => kar(v, bakisH[i], 1 - Math.exp(-dt * 28))); bebek = kar(bebek, 1.75 + .35 * irkil + .08 * Math.sin(zaman * .7), 1 - Math.exp(-dt * 3)); yas = Math.max(0, yas - dt * .012); if (oy) { rahatTop += rahat * dt; rahatSure += dt; if (zaman - sonIs > .9) rahat = Math.min(100, rahat + dt * 2.1); else rahat = Math.min(100, rahat + dt * .45); const e = $('rahat'); e.firstElementChild.style.transform = `scaleX(${rahat / 100})`; e.ariaValueNow = Math.round(rahat); e.parentElement.classList.toggle('dusuk', rahat < 40); } }
function kirpikGuncelle(zorla) { let f = zorla; for (let i = 0; i < 5; i++) if (Math.abs(w[i] - sonW[i]) > .002) f = true; if (!f) return; sonW.set(w); Kil.kirpikYaz(kirpik, kirpL, w); kirpik.gonder(); }
function tahrisYaz() { tahrisKirli = false; tahrisZ = zaman; const D = []; for (const z of izler) { const t = zaman - z.t; if (z.jel) { const a = Math.max(0, 1 - t / 70); if (a) D.push([z.s, z.y, 3.6, 0, 0, a * .55, 0]); continue; } const art = 1 - Math.exp(-(t + .5) / 5), sol = Math.exp(-t / 170); D.push([z.s, z.y, 2.5 + 1.2 * art, z.g * .30 * art * sol, 0, 0, 0]); if (z.n) D.push([z.s, z.y, .42, .12, z.n * .46 * Math.exp(-t / 300), 0, 0]); if (z.k) D.push([z.s, z.y, .30 + .35 * Math.min(1, t / 6), 0, 0, 0, .95]); } Cizim.tahris(D); }

/* ---------- çizim ---------- */
const K3 = c => c.map(v => v * .6);
function sahne(g, W, H, temiz) {
  const gz = [0, 1].map(i => { const [ust, alt] = Kil.kapakEgrisi(i, w), a = bakis[0], b = -bakis[1], ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return { m: [i ? -28.72 : 28.72, 0, 0], ust, alt, R: new Float32Array([ca, 0, -sa, sa * sb, cb, ca * sb, sa * cb, -sb, ca * cb]) }; });
  const A = temiz ? [] : sahneAlet, m = mus, enaz = .5 * Math.max(1, oran * .8), teller = [{ t: sac, renk: m.renk, uc: m.uc, enaz }, { t: tuy, renk: m.tuy, sap: 1, parla: .5, enaz }, { t: kirpik, renk: K3(m.renk), uc: m.renk, sap: .8, enaz }, { t: kirpT, renk: m.renk, uc: m.uc, enaz }, { t: tel, renk: m.renk, uc: m.uc, enaz }]; if (!temiz) { if (hal === 'oyun' && kilavuzAcik) teller.push({ t: cizgiT, renk: [.9, .9, .86], sap: 1, enaz }); teller.push({ t: canli, renk: m.renk, uc: m.uc, sap: .9, enaz }); if (alet === 'ip' && uc && hal === 'oyun') teller.push({ t: ipT, renk: [.9, .88, .84], sap: 1, enaz }); for (const a of A) if (a.T2) teller.push({ t: a.T2, M: a.M, renk: [.1, .1, .1], sap: 1, enaz }); }
  if (temiz) { kapA.set([0, 0, 900, 0, 0, 900]); kapB.set([0, 1, 900, 0, 1, 900]); kapR.set([.1, .1]); }
  const mmH = 2 * TA * (temiz ? 220 : kam.d); Cizim.ciz({ VP: g.VP, cam: g.e, px: g.px, w, tc, tv, ten: m.ten, ben: m.ben, kapA, kapB, kapR, iris: m.iris, bebek, kizar: sinir(0, 1, yas * 1.1), yas, gozler: gz, havlu: m.havlu, aletler: A, teller, fon: { kay: [kam.h[0] * .5 + kam.yaw * 120, kam.h[1] * .5], boy: [mmH * W / H * 1.4, mmH * 1.4] } }, W, H);
}
let sahneAlet = [], onceki = 0, kareOrt = 16, kareN = 0;
function kare(t) {
  requestAnimationFrame(kare); const gec = t - onceki; if (hal === 'sonuc' || document.hidden) { onceki = t; return; } const dt = Math.min(.05, gec / 1000 || .016); onceki = t; zaman += dt;
  if (gec < 2500) { kareOrt = kareOrt * .9 + gec * .1; if (++kareN > (kareOrt > 120 ? 6 : 60) && kareOrt > 34 && kalite > .5) { kalite *= .8; kareN = 0; boyutla(); } }
  const f = 1 - Math.exp(-dt * 6.5); for (let i = 0; i < 3; i++) kam.h[i] = kar(kam.h[i], kamH.h[i], f); for (const q of ['d', 'yaw', 'pit', 'ox', 'oy']) kam[q] = kar(kam[q], kamH[q], f); G = kamHesap(kam, cv.width, cv.height);
  mimik(dt); let h = null; if (hal === 'oyun' && el.x >= 0 && !jest) { h = degme(el.x, el.y) || el.hedef; el.hedef = h; }
  if (h) { if (alet === 'cimbiz') { if (!tut && !elde && !el.bas && !el.dok) { const b = bul(h.s, h.y, .95, 1); isikla(b.length ? b[0].i : -1); } } else if (alet === 'ip') { uc = h.p; ipCek(h, dt); } else if (alet === 'firca' && el.bas) tara(h, dt); else if (alet === 'jel' && el.bas) jelSur(h, dt); } if (!el.bas) for (const a of ['ip', 'firca', 'jel']) Ses.surekli(a, a === 'jel' ? 900 : 3000, 1, 0);
  if (tut) sonIs = zaman; cekis(dt); yayil(dt); if (uclar.some(u => u.t < .7)) uclarYaz(dt); sahneAlet = aletKur(h, dt); canliYaz(); kirpikGuncelle();
  tel.gonder(); kirpT.gonder(); canli.gonder(); ipT.gonder(); if (golgeKirli) { Cizim.telGolge([tel, kirpT]); golgeKirli = false; } if (tahrisKirli && zaman - tahrisZ > .05 || izler.length && zaman - tahrisZ > .6) tahrisYaz();
  sahne(G, cv.width, cv.height);
}
function boyutla() { EN = innerWidth; BOY = innerHeight; oran = Math.min(devicePixelRatio || 1, 2) * kalite; cv.width = Math.round(EN * oran); cv.height = Math.round(BOY * oran); govde.style.setProperty('--dok', $('dok').offsetHeight + 'px'); if (iz) yerlestir(gorunum); }

/* ---------- girdi ---------- */
const parmak = new Map(); let jest = null;
const konum = e => { el.dok = e.pointerType !== 'mouse'; el.x = e.clientX; el.y = e.clientY - (e.pointerType === 'touch' ? 58 : 0); };
const kaydir = (dx, dy) => { const k = kamH.d * 2 * TA / BOY; kamH.h = [0, 1, 2].map(i => sinir([-62, -32, -30][i], [62, 48, 30][i], kamH.h[i] - G.R[i] * dx * k + G.U[i] * dy * k)); };
function yaklas(x, y, c) { const d = sinir(62, 480, kamH.d * c), nx = x / EN * 2 - 1 - G.ox, ny = 1 - y / BOY * 2 - G.oy, f = kamH.d - d; kamH.h = [0, 1, 2].map(i => sinir([-62, -32, -30][i], [62, 48, 30][i], kamH.h[i] + (G.R[i] * nx * TA * G.a + G.U[i] * ny * TA) * f)); kamH.d = d; }
const don = (dx, dy) => { kamH.yaw = sinir(-.75, .75, kamH.yaw - dx * .004); kamH.pit = sinir(-.35, .45, kamH.pit + dy * .004); };
cv.addEventListener('pointerdown', e => { if (hal !== 'oyun') return; e.preventDefault(); Ses.kur(); try { cv.setPointerCapture(e.pointerId); } catch { } parmak.set(e.pointerId, [e.clientX, e.clientY]);
  if (e.pointerType === 'touch' && parmak.size === 2) { el.bas = false; birak(); const [a, b] = [...parmak.values()]; jest = { u: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; return; }
  if (e.button === 1 || e.button === 2 || e.shiftKey) { jest = { fare: e.button === 1 || e.shiftKey ? 'kay' : 'don', x: e.clientX, y: e.clientY }; cv.classList.add('tasi'); return; } if (jest) return;
  konum(e); el.bas = true; ipSon = fircaSon = jelSon = null; const h = degme(el.x, el.y); if (!h) return; el.hedef = h; if (alet === 'cimbiz') { if (elde) birak(); yakala(h); } else if (alet === 'makas') kes(h); });
cv.addEventListener('pointermove', e => { if (parmak.has(e.pointerId)) parmak.set(e.pointerId, [e.clientX, e.clientY]);
  if (jest) { if (jest.fare) { const dx = e.clientX - jest.x, dy = e.clientY - jest.y; jest.fare === 'don' ? don(dx, dy) : kaydir(dx, dy); jest.x = e.clientX; jest.y = e.clientY; } else if (parmak.size === 2) { const [a, b] = [...parmak.values()], u = Math.hypot(a[0] - b[0], a[1] - b[1]), x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; yaklas(x, y, jest.u / u); kaydir(x - jest.x, y - jest.y); jest.u = u; jest.x = x; jest.y = y; } return; }
  konum(e); });
const kalk = e => { parmak.delete(e.pointerId); if (jest) { if (jest.fare || parmak.size === 0) { jest = null; cv.classList.remove('tasi'); el.x = -1; if (e.pointerType === 'mouse') konum(e); } return; } el.bas = false; ipSon = fircaSon = jelSon = null; if (alet === 'cimbiz') birak(); if (e.pointerType === 'touch') el.x = -1, el.hedef = null; };
cv.addEventListener('pointerup', kalk); cv.addEventListener('pointercancel', kalk); cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !el.bas) { el.x = -1; el.hedef = null; isikla(-1); } }); cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { if (hal !== 'oyun') return; e.preventDefault(); if (tut) return; yaklas(e.clientX, e.clientY, Math.exp(sinir(-120, 120, e.deltaY) * .0016)); }, { passive: false });

/* ---------- arayüz ---------- */
const ALET = { cimbiz: ['Cımbız', '<path d="M4 20L13.500 4.800M4 20L19.200 10.500M13.500 4.800q3-2.800 5-.8t.7 6.500"/>', 'Kılı dibinden tut, çıktığı yöne doğru çek.'], ip: ['İp', '<path d="M2.500 6c6 0 6 12 12 12M2.500 18c6 0 6-12 12-12M14.500 6c3 0 4 3 7 3M14.500 18c3 0 4-3 7-3"/>', 'İpi kılların üzerinden geçir. Geçtiği yerdeki her teli alır.'], makas: ['Makas', '<circle cx="6" cy="6.500" r="2.700"/><circle cx="6" cy="17.500" r="2.700"/><path d="M8.300 8L21 17M8.300 16L21 7"/>', 'Önce kılları yukarı tara, sonra taşan uçlara tıkla.'], firca: ['Fırça', '<path d="M3 21l8.500-8.500M12 9.500l2.500 2.500M13.500 7.500l3 3M15.500 5.500l3 3M17.500 3.500l3 3M11.500 12.500L20 4"/>', 'Basılı tut ve tara. Kıllar gittiğin yöne yatar.'], jel: ['Jel', '<path d="M12 3.500c3.500 4.500 6 7.300 6 10.500a6 6 0 01-12 0c0-3.200 2.500-6 6-10.500zM9.200 14.500a3 3 0 002.300 2.700"/>', 'Kızaran yere sür. Cildi yatıştırır, dökülen uçları toplar.'] };
document.querySelector('.aletler').innerHTML = Object.entries(ALET).map(([k, [a, s]]) => `<button type="button" data-alet="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${s}</svg>${a}</button>`).join('');
function aletSec(a, sessiz) { birak(); isikla(-1); alet = a; uc = null; for (let i = 0; i < ipT.a; i++) ipT.sil(i); document.querySelectorAll('[data-alet]').forEach(d => d.setAttribute('aria-pressed', d.dataset.alet === a)); if (!sessiz) { Ses.tik(); } ipucu(ALET[a][2]); }
document.querySelector('.aletler').addEventListener('click', e => { const d = e.target.closest('[data-alet]'); if (d) { Ses.kur(); aletSec(d.dataset.alet); } });
document.querySelector('.gorus').addEventListener('click', e => { const d = e.target.closest('button'); if (!d) return; if (d.dataset.gor) yerlestir(d.dataset.gor); else { kilavuzAcik = !kilavuzAcik; d.setAttribute('aria-pressed', kilavuzAcik); } });
$('ses').addEventListener('click', e => { const a = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', a); Ses.kur(); Ses.ac(a); });
$('bitir').addEventListener('click', sonucGoster);
addEventListener('keydown', e => { if (hal !== 'oyun' || e.ctrlKey || e.metaKey || e.altKey) return; const i = '12345'.indexOf(e.key); if (i >= 0) aletSec(Object.keys(ALET)[i]); });
const cizgi = q => { let d = ''; for (let i = 0; i <= 24; i++) { const s = kar(q.s0, q.s1, i / 24); d += (i ? 'L' : 'M') + (s - 6) + ' ' + (27 - q.u(s)); } for (let i = 24; i >= 0; i--) { const s = kar(q.s0, q.s1, i / 24); d += 'L' + (s - 6) + ' ' + (27 - q.a(s)); } return `<svg viewBox="0 0 54 19" aria-hidden="true"><path d="${d}Z"/></svg>`; };
$('mus').insertAdjacentHTML('beforeend', Kil.MUSTERI.map((m, i) => `<label><input type="radio" name="mus" value="${i}"${i ? '' : ' checked'}><span>${m.ad}<small>${m.not}</small></span></label>`).join(''));
$('sek').insertAdjacentHTML('beforeend', Object.entries(Kil.SEKIL).map(([k, q], i) => `<label><input type="radio" name="sek" value="${k}"${i ? '' : ' checked'}><span>${cizgi(q)}${q.ad}</span></label>`).join(''));
$('mus').addEventListener('change', e => { mus = Kil.MUSTERI[e.target.value]; musteriKur(); });
$('sek').addEventListener('change', e => { sekil = Kil.SEKIL[e.target.value]; });
document.forms[0].addEventListener('submit', e => { e.preventDefault(); basla(); });
function basla() { Ses.kur(); hal = 'oyun'; govde.dataset.hal = hal; document.activeElement?.blur(); sonIs = -9; gulusH = 0; gulus = 0; kalemCiz(); const c = sayim(); ilkDis = c.dis || 1; ilkIc = c.ic || 1; poz($('once')); boyutla(); yerlestir(EN > 760 ? 'iki' : 'sag'); aletSec('cimbiz', true); }
$('yeni').addEventListener('click', () => { $('sonuc').hidden = true; hal = 'giris'; govde.dataset.hal = hal; const r = document.querySelectorAll('[name=mus]'), i = (Kil.MUSTERI.indexOf(mus) + 1) % r.length; r[i].checked = true; mus = Kil.MUSTERI[i]; musteriKur(); yerlestir('iki'); });
$('devam').addEventListener('click', () => { $('sonuc').hidden = true; hal = 'oyun'; govde.dataset.hal = hal; onceki = performance.now(); });
document.querySelector('.karsi input').addEventListener('input', e => e.target.parentElement.style.setProperty('--x', e.target.value + '%'));
addEventListener('resize', boyutla);

/* ---------- başlat ---------- */
const nefes = () => new Promise(r => setTimeout(r, 0));
(async () => {
  try { boyutla(); iz = await Cizim.kur(cv, async f => { $('durum').textContent = `Müşteri hazırlanıyor… %${Math.round(f * 100)}`; await nefes(); });
    kirpL = Kil.kirpikUret(); kirpik = new Cizim.Teller(kirpL.length, 8, true); tuy = new Cizim.Teller(5200, 4); Kil.tuyYaz(tuy, iz, 5200); tuy.gonder(); sac = new Cizim.Teller(700, 9); Kil.sacYaz(sac, iz, 700); sac.gonder(); canli = new Cizim.Teller(9, 12, true); ipT = new Cizim.Teller(2, 40, true); cizgiT = new Cizim.Teller(2, 125, true); kirpT = new Cizim.Teller(90, 5, true);
    aletler = { cimbiz: Alet.cimbiz(), makas: Alet.makas(), firca: Alet.firca(), cubuk: Alet.cubuk() }; musteriKur(); hal = 'giris'; govde.dataset.hal = hal; $('durum').textContent = 'Müşterini ve istediği kaşı seç, sonra aletini eline al.'; boyutla(); yerlestir('iki', true); requestAnimationFrame(t => { onceki = t; kare(t); }); }
  catch (h) { console.error(h); $('durum').textContent = h.message === 'webgl2' ? 'Bu tarayıcı oyunun ihtiyaç duyduğu 3B grafiği (WebGL2) açamıyor. Güncel bir tarayıcıyla dene.' : 'Oyun açılamadı. Sayfayı yenile; olmazsa başka bir tarayıcıyla dene.'; }
})();
})();
