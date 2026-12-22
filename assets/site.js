const $ = id => document.getElementById(id);
const kok = document.documentElement;
const kis = x => Math.min(1, Math.max(0, x));
const stil = (e, ad) => getComputedStyle(e).getPropertyValue(ad).trim();

// Hareket: başlangıçta cihazın ayarına uyar, üst menüdeki düğme bunu değiştirir ve hatırlanır.
const sistem = matchMedia('(prefers-reduced-motion: reduce)');
const kayit = { oku() { try { return localStorage.getItem('hareket'); } catch { return null; } },
  yaz(v) { try { localStorage.setItem('hareket', v); } catch { /* depolama kapalı */ } } };
let hareketli = kayit.oku() ? kayit.oku() === 'acik' : !sistem.matches;
kok.classList.toggle('hareket', hareketli);

// Ürün: sistem sınırı
const METIN = {
  kapi: 'Hammaddeden fabrika çıkışına kadar olan emisyonlar sayılır. İşletmeler arası satışta sık kullanılır.',
  mezar: 'Dağıtım, kullanım ve ömür sonu da sayılır. Son tüketici ürünlerinde bütün resmi gösterir.'
};
function sinir() {
  const s = document.querySelector('[name=sinir]:checked').value;
  document.querySelector('.stages').dataset.sinir = s;
  $('sinir-metin').textContent = METIN[s];
}
document.querySelector('.switch').addEventListener('change', sinir);
sinir();

// Açılış hikâyesi: eşyükselti çizgileri kaydırdıkça
// ayak izi -> fabrika -> yük gemisi -> yaprak olur.
const cv = $('iz'), hero = document.querySelector('.hero');
const adimlar = [...document.querySelectorAll('.adim')];
const EN = 140, BOY = 200, NX = 140, NY = 200, S = NX + 1;   // çizim alanı ve ızgara
const alan = new Float32Array(S * (NY + 1));
// Hareket kapalıysa veya ekran çok kısaysa hikâye düz metin olarak görünür
const kisa = matchMedia('(max-height: 479px)');
const duz = () => !hareketli || kisa.matches;
const ESIK = .3, ARA = .1, SEVIYE = 11;

// Yükseklik ızgarasından eşyükselti çizgileri (yürüyen kareler)
function kontur(alan, nx, ny) {
  const yol = Array.from({ length: SEVIYE }, () => new Path2D()), S = nx + 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * S + i, a = alan[k], b = alan[k + 1], c = alan[k + S + 1], d = alan[k + S];
    const ust = Math.max(a, b, c, d);
    if (ust <= ESIK) continue;
    const alt = Math.min(a, b, c, d);
    const son = Math.min(SEVIYE - 1, Math.floor((ust - ESIK) / ARA));
    for (let s = Math.max(0, Math.floor((alt - ESIK) / ARA)); s <= son; s++) {
      const L = ESIK + s * ARA, p = yol[s];
      let ilk = true;
      const nokta = (x, y) => { ilk ? p.moveTo(x, y) : p.lineTo(x, y); ilk = !ilk; };
      if (a > L !== b > L) nokta(i + (a - L) / (a - b), j);
      if (b > L !== c > L) nokta(i + 1, j + (b - L) / (b - c));
      if (c > L !== d > L) nokta(i + (d - L) / (d - c), j + 1);
      if (d > L !== a > L) nokta(i, j + (a - L) / (a - d));
    }
  }
  return yol;
}
// Tuvali ekran çözünürlüğüne göre boyutlar, en x boy birimlik alanı ortalar
function tuval(cv, en, boy) {
  const g = cv.getContext('2d'), T = { g, W: 0, H: 0, k: 1, ox: 0, oy: 0 };
  T.boyut = () => {
    const d = Math.min(devicePixelRatio || 1, 2);
    T.W = cv.clientWidth; T.H = cv.clientHeight;
    cv.width = T.W * d; cv.height = T.H * d;
    T.k = Math.min(T.W / en, T.H / boy);
    T.ox = (T.W - en * T.k) / 2; T.oy = (T.H - boy * T.k) / 2;
    T.d = d;
  };
  T.sil = () => { g.setTransform(T.d, 0, 0, T.d, 0, 0); g.clearRect(0, 0, T.W, T.H); };
  T.cizgiler = yol => {
    T.sil();
    g.translate(T.ox, T.oy); g.scale(T.k, T.k);
    g.strokeStyle = getComputedStyle(cv).color; g.lineCap = 'round';
    yol.forEach((p, s) => { g.lineWidth = (s ? .38 : .95) * Math.max(1, 2 / T.k); g.stroke(p); });
  };
  T.boyut();
  return T;
}
// Yalnızca ekranda olan görselleri çizer
const canli = [];
function canlandir(cv, T, ciz) {
  const o = { ciz, gorunur: false };
  canli.push(o);
  new IntersectionObserver(([e]) => { o.gorunur = e.isIntersecting; if (o.gorunur) { ciz(performance.now()); uyandir(); } }).observe(cv);
  new ResizeObserver(() => { T.boyut(); ciz(performance.now()); }).observe(cv);
}
let kare = 0;
function dongu(t) {
  kare = 0;
  if (!hareketli) return;
  let calisan = false;
  for (const o of canli) if (o.gorunur) { calisan = true; o.ciz(t); }
  if (calisan) kare = requestAnimationFrame(dongu);
}
const uyandir = () => { if (hareketli && !kare) kare = requestAnimationFrame(dongu); };


const yukseklik = f => {
  const a = new Float32Array(alan.length);
  for (let y = 0, k = 0; y <= NY; y++) for (let x = 0; x <= NX; x++, k++) a[k] = Math.max(0, f(x, y));
  return a;
};
// Çokgenin kenarına işaretli uzaklık (içeride artı)
const cokgen = n => (x, y) => {
  let d = 1e9, ic = false;
  for (let i = 0, j = n.length - 1; i < n.length; j = i++) {
    const [ax, ay] = n[i], [bx, by] = n[j], ex = bx - ax, ey = by - ay;
    const u = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(x - ax - ex * u, y - ay - ey * u));
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) ic = !ic;
  }
  return ic ? d : -d;
};

// x, y, yarıçap x, yarıçap y, yükseklik
const TEPE = [[72, 160, 17, 22, 1.15], [80, 118, 13, 26, .85], [68, 80, 25, 20, 1.2],
  [47, 34, 9, 11, 1.25], [66, 27, 6, 7.5, 1.05], [80, 31, 5.5, 7, 1], [92, 38, 5, 6.5, .95], [102, 48, 4.5, 6, .9]];
const ayak = yukseklik((x, y) => TEPE.reduce((h, p) =>
  h + p[4] * Math.exp(-.8 * (((x - p[0]) / p[2]) ** 2 + ((y - p[1]) / p[3]) ** 2)), 0));

const fabrikaD = cokgen([[12, 186], [12, 128], [22, 128], [25, 82], [39, 82], [42, 128], [48, 128], [51, 98], [63, 98], [66, 128],
  [66, 142], [86, 122], [86, 142], [106, 122], [106, 142], [128, 122], [128, 186]]);
const fabrika = yukseklik((x, y) => ESIK + fabrikaD(x, y) * .05);

const gemiD = cokgen([[6, 128], [28, 128], [28, 98], [50, 98], [50, 84], [72, 84], [72, 98], [94, 98], [94, 128], [98, 128],
  [98, 72], [120, 72], [120, 122], [136, 122], [124, 158], [20, 158]]);
const gemi = yukseklik((x, y) => ESIK + gemiD(x, y) * .05);

const YON = .5, cosY = Math.cos(YON), sinY = Math.sin(YON);
const yaprak = yukseklik((x, y) => {
  // yaprak ekseni: v sap ucundan (0) tepeye (1)
  const X = x - 68, Y = y - 98, a = X * cosY + Y * sinY, b = -X * sinY + Y * cosY;
  const v = (82 - b) / 158, u = Math.abs(a);
  const sap = v < .12 && v > -.12 ? ESIK + (2.6 - u) * .06 : 0;
  if (v <= 0 || v >= 1) return sap;
  const w = 48 * Math.sin(Math.PI * v ** .8) ** .85;
  let h = ESIK + (w - u) * .032;
  const damar = Math.abs(((v * 7 - u * .055) % 1 + 1) % 1 - .5);
  h -= Math.max(0, h - ESIK) * (.55 * Math.exp(-(u * u) / 9) + .3 * Math.exp(-(damar * damar) / .012));
  return Math.max(h, sap);
});
const SEKIL = [ayak, fabrika, gemi, yaprak];

const izT = tuval(cv, EN, BOY);
let px = 0, py = 0, guc = 0, hedef = 0, konum = 0, sahneNo = -1;

function ciz(t) {
  guc += (hedef - guc) * .08;
  const i0 = Math.min(SEKIL.length - 1, Math.floor(konum)), i1 = Math.min(SEKIL.length - 1, i0 + 1);
  let m = Math.min(1, Math.max(0, (konum - i0 - .2) / .6));
  m = m * m * (3 - 2 * m);
  const A = SEKIL[i0], B = SEKIL[i1];
  const pay = n => (i0 === n ? 1 - m : 0) + (i1 === n && i1 !== i0 ? m : 0);
  const duman = pay(1), deniz = pay(2);

  const bulut = [];
  if (duman > .01) for (const [bx, by, faz] of [[32, 76, 0], [57, 92, .13]]) for (let n = 0; n < 4; n++) {
    const y = (t / 7000 + n / 4 + faz) % 1;
    bulut.push([bx + y * 48 + 5 * Math.sin(y * 7 + n), by - y * (by - 12), (6 + y * 15) ** 2, 1.05 * Math.min(1, y * 7) * Math.min(1, (1 - y) * 3) * duman]);
  }
  for (let y = 0, k = 0; y <= NY; y++) for (let x = 0; x <= NX; x++, k++) {
    let h = A[k] + (B[k] - A[k]) * m;
    h *= 1 + .035 * Math.sin(t / 900 + x * .07 + y * .05);
    if (y < 112) for (const c of bulut) {
      const r = ((x - c[0]) ** 2 + (y - c[1]) ** 2) / c[2];
      if (r < 5) h += c[3] * Math.exp(-r);
    }
    if (deniz > .01 && y > 158) for (const [dy, hiz] of [[170, 700], [185, -900]]) {
      const kenar = Math.min(1, x / 12, (NX - x) / 12);
      h = Math.max(h, deniz * (ESIK + (5 * kenar - Math.abs(y - dy - 3 * Math.sin(x * .16 + t / hiz))) * .07));
    }
    if (guc > .01) h *= 1 + guc * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / 350);
    alan[k] = h;
  }

  izT.cizgiler(kontur(alan, NX, NY));
}

function kaydir() {
  if (duz()) return;
  const r = hero.getBoundingClientRect(), yolu = r.height - innerHeight;
  const cubuk = document.querySelector('.bar').offsetHeight;
  // son sahne biraz daha uzun kalsın
  konum = Math.min(3, Math.max(0, (cubuk - r.top) / yolu * 3.5));
  const n = Math.round(konum);
  if (n === sahneNo) return;
  sahneNo = n;
  adimlar.forEach((a, i) => { a.classList.toggle('acik', i === n); a.classList.toggle('gecti', i < n); });
  kok.dataset.sahne = n;
}
function hikaye() {
  hero.classList.toggle('canli', !duz());
  if (duz()) { konum = 0; sahneNo = -1; delete kok.dataset.sahne; }
  else kaydir();
  ciz(0);
}
hero.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  const b = cv.getBoundingClientRect();
  px = (e.clientX - b.left - izT.ox) / izT.k; py = (e.clientY - b.top - izT.oy) / izT.k; hedef = .6;
});
hero.addEventListener('pointerleave', () => { hedef = 0; });
kisa.addEventListener('change', hikaye);
const cubukOlc = () => kok.style.setProperty('--bar', document.querySelector('.bar').offsetHeight + 'px');
cubukOlc(); addEventListener('resize', cubukOlc);
hikaye();
canlandir(cv, izT, ciz);

// Nedir: üç ayrı tepe kaydırdıkça tek bir tepede birleşir
{
  const c = $('tepeler'), kutu = c.parentElement, X = 160, Y = 130, T = tuval(c, X, Y), a = new Float32Array((X + 1) * (Y + 1));
  const adlar = [...kutu.querySelectorAll('span')], orta = kutu.querySelector('b');
  const ciz = t => {
    const r = kutu.getBoundingClientRect();
    const u = hareketli ? kis((innerHeight * .78 - r.top) / (innerHeight * .55)) : .45, m = u * u * (3 - 2 * u);
    const uzak = 47 - 25 * m, n = [-90, 30, 150].map((d, i) => {
      const w = (d + 14 * Math.sin(t / 2600) * (1 - m)) * Math.PI / 180;
      return [80 + uzak * 1.12 * Math.cos(w), 70 + uzak * Math.sin(w), 1.15 + .1 * Math.sin(t / 800 + i * 2)];
    });
    for (let y = 0, k = 0; y <= Y; y++) for (let x = 0; x <= X; x++, k++) {
      let h = 0;
      for (const p of n) { const q = ((x - p[0]) ** 2 + (y - p[1]) ** 2) / 420; if (q < 6) h += p[2] * Math.exp(-q); }
      a[k] = h;
    }
    T.cizgiler(kontur(a, X, Y));
    n.forEach((p, i) => {
      const w = Math.atan2(p[1] - 70, p[0] - 80), d = 24 * m;   // birleşince adlar dışa açılır
      adlar[i].style.left = (p[0] + Math.cos(w) * d * 1.3) / X * 100 + '%';
      adlar[i].style.top = (p[1] + Math.sin(w) * d) / Y * 100 + '%';
    });
    orta.style.opacity = hareketli ? kis((m - .7) * 4) : 0;
  };
  canlandir(c, T, ciz);
}

// Isınma şeritleri
{
  const kap = $('seritler'), oku = $('serit-oku'), { ilk, deger } = SICAKLIK, son = ilk + deger.length - 1;
  const uc = [[8, 48, 107], [33, 113, 181], [158, 202, 225], [236, 234, 230], [252, 146, 114], [203, 24, 29], [103, 0, 13]];
  const renk = v => {
    const x = kis((v + 1.3) / 2.6) * (uc.length - 1), i = Math.min(uc.length - 2, Math.floor(x));
    return `rgb(${uc[i].map((c, k) => Math.round(c + (uc[i + 1][k] - c) * (x - i)))})`;
  };
  const cizgi = deger.map((v, i) => {
    const e = document.createElement('i');
    e.style.background = renk(v); e.style.setProperty('--n', i);
    kap.append(e);
    return e;
  });
  let secili = -1;
  const sec = i => {
    if (i === secili) return;
    cizgi[secili]?.classList.remove('secili'); cizgi[secili = i].classList.add('secili');
    const v = deger[i];
    oku.textContent = `${ilk + i}: ${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2).replace('.', ',')} °C`;
  };
  sec(2024 - ilk);
  const gez = e => { const r = kap.getBoundingClientRect(); sec(Math.min(son - ilk, Math.max(0, Math.floor((e.clientX - r.left) / r.width * deger.length)))); };
  kap.addEventListener('pointermove', gez); kap.addEventListener('pointerdown', gez);
}

// Dünya: kaydırdıkça kararın alındığı şehre döner
const yillar = [...document.querySelectorAll('.zaman li')];
let durak = 0;
const kureSec = i => {
  if (i === durak) return;
  durak = i;
  $('kure-yil').textContent = yillar[i].querySelector('b').textContent;
  $('kure-yer').textContent = yillar[i].dataset.yer;
};
{
  const c = $('kure'), T = tuval(c, 230, 230), g = T.g, R = Math.PI / 180;
  const sehir = yillar.map(l => [+l.dataset.e * R, +l.dataset.b * R]);
  const vek = ([e, b]) => [Math.cos(e) * Math.sin(b), Math.sin(e), Math.cos(e) * Math.cos(b)];
  const kara = [];
  for (const [e, ...ar] of KARA) for (let i = 0; i < ar.length; i += 2) {
    const n = Math.max(1, Math.ceil((ar[i + 1] - ar[i]) / 3)), dizi = [];
    for (let k = 0; k <= n; k++) dizi.push(vek([e * R, (ar[i] + (ar[i + 1] - ar[i]) * k / n) * R]));
    kara.push(dizi);
  }
  let e0 = sehir[0][0] * .6, b0 = sehir[0][1], cek = 0, tut = null, oncekiDurak = 0, yolBas = -1e9, yol = null, sonT = 0;
  const ciz = t => {
    const dt = Math.min(60, t - sonT); sonT = t;
    if (durak !== oncekiDurak) { yol = [sehir[oncekiDurak], sehir[durak]]; oncekiDurak = durak; yolBas = t; }
    const [he, hb] = sehir[durak], hiz = hareketli ? 1 - Math.exp(-dt / 420) : 1;
    let db = (hb - b0) % (2 * Math.PI);
    if (db > Math.PI) db -= 2 * Math.PI; if (db < -Math.PI) db += 2 * Math.PI;
    b0 += db * hiz; e0 += (he * .6 - e0) * hiz;
    if (tut === null) cek *= Math.exp(-dt / 1500);
    const b = b0 + cek + (hareketli ? .06 * Math.sin(t / 2400) : 0), cb = Math.cos(b), sb = Math.sin(b), ce = Math.cos(e0), se = Math.sin(e0);
    const yansit = ([x, y, z], r = 100) => {
      const x1 = x * cb - z * sb, z1 = x * sb + z * cb;
      return [x1 * r, -(y * ce - z1 * se) * r, y * se + z1 * ce];
    };
    T.sil();
    g.translate(T.W / 2, T.H / 2); g.scale(T.k, T.k);
    const ana = stil(c, '--link'), sol = stil(c, '--line');
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.arc(0, 0, 100, 0, 7); g.fillStyle = sol; g.globalAlpha = .35; g.fill(); g.globalAlpha = 1;
    g.strokeStyle = ana; g.lineWidth = .9; g.stroke();
    // kenara doğru incelen kara çizgileri
    const kat = [new Path2D(), new Path2D(), new Path2D()];
    for (const d of kara) {
      let o = null;
      for (const v of d) {
        const p = yansit(v);
        if (p[2] > 0.02 && o && o[2] > 0.02) { const k = kat[p[2] < .3 ? 0 : p[2] < .65 ? 1 : 2]; k.moveTo(o[0], o[1]); k.lineTo(p[0], p[1]); }
        o = p;
      }
    }
    kat.forEach((k, i) => { g.lineWidth = [.7, 1.2, 1.7][i]; g.globalAlpha = [.45, .75, 1][i]; g.stroke(k); });
    g.globalAlpha = 1;
    // önceki şehirden yeni şehre uçuş yayı
    const sicak = '#ff9a5c';
    if (yol) {
      const u = hareketli ? kis((t - yolBas) / 1300) : 1, A = vek(yol[0]), B = vek(yol[1]);
      const w = Math.acos(Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])) || 1e-6;
      g.beginPath(); let cizili = false;
      for (let i = 0; i <= 48 * u; i++) {
        const s = i / 48, p = Math.sin((1 - s) * w) / Math.sin(w), q = Math.sin(s * w) / Math.sin(w);
        const v = yansit([0, 1, 2].map(k => A[k] * p + B[k] * q), 100 * (1 + Math.min(.28, w * .22) * Math.sin(Math.PI * s)));
        if (v[2] > -.05) { cizili ? g.lineTo(v[0], v[1]) : g.moveTo(v[0], v[1]); cizili = true; } else cizili = false;
      }
      g.strokeStyle = sicak; g.lineWidth = 1.8; g.stroke();
    }
    g.fillStyle = sicak;
    for (let i = 0; i <= durak; i++) {
      const p = yansit(vek(sehir[i]));
      if (p[2] <= 0) continue;
      g.beginPath(); g.arc(p[0], p[1], i === durak ? 3.6 : 2, 0, 7); g.fill();
      if (i === durak) for (const f of [0, .5]) {
        const u = hareketli ? (t / 1800 + f) % 1 : .4;
        g.beginPath(); g.arc(p[0], p[1], 4 + u * 16, 0, 7); g.globalAlpha = 1 - u; g.strokeStyle = sicak; g.lineWidth = 1.4; g.stroke(); g.globalAlpha = 1;
      }
    }
  };
  c.addEventListener('pointerdown', e => { tut = e.clientX; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', e => { if (tut !== null) { cek -= (e.clientX - tut) / (T.k * 100); tut = e.clientX; if (!hareketli) ciz(0); } });
  for (const ad of ['pointerup', 'pointercancel']) c.addEventListener(ad, () => { tut = null; });
  canlandir(c, T, ciz);
  addEventListener('scroll', () => { if (!hareketli && durak !== oncekiDurak) ciz(performance.now()); }, { passive: true });
}

// Program: ayak izi ve yaprak arasında gidip gelen çizgiler
{
  const c = $('program-iz'), T = tuval(c, EN, BOY), a = new Float32Array(alan.length);
  canlandir(c, T, t => {
    const m = hareketli ? kis(.5 - 1.1 * Math.cos(t / 3000)) : 0, n = m * m * (3 - 2 * m);
    for (let k = 0; k < a.length; k++) a[k] = ayak[k] + (yaprak[k] - ayak[k]) * n;
    T.cizgiler(kontur(a, NX, NY));
  });
}

// Kurumsal: kapsam seçilince kamera sahnede o kısma yaklaşır
{
  const svg = $('fabrika'), kart = [...document.querySelectorAll('[data-kapsam]')];
  const kadraj = { 0: [0, 0, 1200, 400], 1: [440, 40, 430, 330], 2: [20, 40, 480, 330], 3: [830, 40, 380, 330] };
  const dar = matchMedia('(max-width: 44rem)');
  let simdi = null, sabit = 0, is = 0;
  const git = k => {
    const h = kadraj[k];
    svg.dataset.secili = k;
    kart.forEach(e => e.classList.toggle('secili', e.dataset.kapsam == k));
    cancelAnimationFrame(is);
    if (!simdi || !hareketli) { simdi = [...h]; svg.setAttribute('viewBox', h.join(' ')); return; }
    const o = [...simdi], t0 = performance.now();
    is = requestAnimationFrame(function adim(t) {
      const u = kis((t - t0) / 900), m = 1 - (1 - u) ** 3;
      simdi = o.map((v, i) => v + (h[i] - v) * m);
      svg.setAttribute('viewBox', simdi.map(v => v.toFixed(1)).join(' '));
      if (u < 1) is = requestAnimationFrame(adim);
    });
  };
  const bas = k => {
    sabit = sabit === k && !dar.matches ? 0 : k;
    kart.forEach(e => e.querySelector('button').setAttribute('aria-pressed', e.dataset.kapsam == sabit));
    git(sabit);
  };
  for (const e of kart) {
    e.addEventListener('click', () => bas(+e.dataset.kapsam));
    e.addEventListener('pointerenter', p => { if (p.pointerType === 'mouse') git(+e.dataset.kapsam); });
    e.addEventListener('pointerleave', p => { if (p.pointerType === 'mouse') git(sabit); });
  }
  const basla = () => { sabit = 0; if (dar.matches) bas(1); else { kart.forEach(e => e.querySelector('button').setAttribute('aria-pressed', false)); git(0); } };
  dar.addEventListener('change', basla); basla();
}
// Ekranda olmayan SVG sahneleri bekler
for (const e of document.querySelectorAll('.sahne-svg, .stages')) {
  new IntersectionObserver(([g]) => e.classList.toggle('duraklat', !g.isIntersecting)).observe(e);
}

// Kaydırdıkça beliren bölümler. Gizleme kuralları yalnızca html.hareket altında geçerlidir.
const zaman = document.querySelector('.zaman'), gecis = $('gecis'), gemiSvg = $('gemi');
const gruplar = ['.scopes', '.facts', '.two', '.amaclar', '.stages', '.chips', '.dates', '.yasa', '.faq'];
const belirenler = [...document.querySelectorAll('main .wrap h2, main .wrap > h3, .intro, .source, .kisa, .ornek, .switch, #sinir-metin, .ara + p, .download, figcaption > *')];
for (const e of document.querySelectorAll(gruplar.join())) [...e.children].forEach((c, i) => {
  if (c.querySelector('.yasa, .dates, .chips')) return;   // içindekiler ayrıca belirir
  c.style.setProperty('--sira', i);
  belirenler.push(c);
});
belirenler.forEach(e => e.classList.add('belir'));
const merdiven = [...document.querySelectorAll('.merdiven li')];
merdiven.forEach((e, i) => e.style.setProperty('--sira', i));

function say(dd) {
  const son = dd.textContent, m = son.match(/^([\d,]+)(.*)$/);
  if (!m) return;
  const ondalik = (m[1].split(',')[1] || '').length, deger = parseFloat(m[1].replace(',', '.'));
  const t0 = performance.now();
  requestAnimationFrame(function adim(t) {
    const u = kis((t - t0) / 1400), k = 1 - (1 - u) ** 4;
    dd.textContent = u < 1 ? (deger * k).toFixed(ondalik).replace('.', ',') + m[2] : son;
    if (u < 1) requestAnimationFrame(adim);
  });
}
const gozcu = new IntersectionObserver(liste => liste.forEach(({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  gozcu.unobserve(target);
  target.classList.add('gor');
  const dd = target.querySelector(':scope > dd');
  if (dd && hareketli && target.closest('#nedir')) say(dd);
}), { rootMargin: '0px 0px -12% 0px' });
[...belirenler, ...merdiven, $('seritler')].forEach(e => gozcu.observe(e));

// Kaydırmaya bağlı her şey tek yerde
const cubuk = document.querySelector('.bar'), katlar = [...document.querySelectorAll('.kat')];
const baglar = [...document.querySelectorAll('.bar nav a')], darEkran = matchMedia('(max-width: 44rem)');
let bekliyor = false;
function ilerle() {
  bekliyor = false;
  const vh = innerHeight, cb = cubuk.offsetHeight;
  kaydir();
  kok.style.setProperty('--okuma', kis(scrollY / (kok.scrollHeight - vh)));

  // üst menü bulunduğu bölümün rengini alır
  const ust = katlar.filter(k => k.getBoundingClientRect().top <= cb).pop();
  const s = ust && getComputedStyle(ust);
  cubuk.style.backgroundColor = s ? s.backgroundColor : '';
  cubuk.style.color = s ? s.color : '';
  const okunan = katlar.filter(k => k.getBoundingClientRect().top <= vh * .4).pop()?.dataset.nav;
  for (const a of baglar) a.hash === '#' + okunan ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');

  const esik = vh * (darEkran.matches ? .8 : .58), z = zaman.getBoundingClientRect();
  zaman.style.setProperty('--dolu', kis((esik - z.top) / z.height));
  let son = 0;
  yillar.forEach((li, i) => {
    const yandi = li.getBoundingClientRect().top < esik - 20;
    li.classList.toggle('yandi', yandi);
    if (yandi) son = i;
  });
  kureSec(son);

  // gemi, sahne ekranın ortasındayken AB sınırına varır
  const r = gecis.getBoundingClientRect();
  const x = hareketli ? 250 + (darEkran.matches ? 540 : 720) * kis((vh * .92 - r.top) / (vh * .8)) : 760;
  gemiSvg.setAttribute('transform', `translate(${x.toFixed(1)} 262)`);
  gecis.classList.toggle('taraniyor', Math.abs(x - 600) < 130);
  gecis.classList.toggle('gecti', x > 620);
}
const iste = () => { if (!bekliyor) { bekliyor = true; requestAnimationFrame(ilerle); } };
addEventListener('scroll', iste, { passive: true });
addEventListener('resize', iste);

// Hareket düğmesi
const dugme = $('hareket');
function uygula() {
  kok.classList.toggle('hareket', hareketli);
  dugme.hidden = false;
  dugme.setAttribute('aria-label', hareketli ? 'Hareketi durdur' : 'Hareketi başlat');
  dugme.title = dugme.getAttribute('aria-label');
  dugme.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${hareketli ? 'M3 2h3.500v12H3zM9.500 2H13v12H9.500z' : 'M4 2l10 6-10 6z'}"/></svg>`;
  hikaye(); ilerle();
  canli.forEach(o => { if (o.gorunur) o.ciz(performance.now()); });
  uyandir();
}
dugme.addEventListener('click', () => {
  // açılış hikâyesi sayfa boyunu değiştirdiği için okunan yer korunur
  const e = katlar.filter(k => k.getBoundingClientRect().top <= innerHeight * .5).pop(), once = e?.getBoundingClientRect().top;
  kok.style.overflowAnchor = 'none';   // tarayıcının kendi düzeltmesiyle çakışmasın
  hareketli = !hareketli; kayit.yaz(hareketli ? 'acik' : 'kapali');
  uygula();
  if (e) scrollBy({ top: e.getBoundingClientRect().top - once, behavior: 'instant' });
  requestAnimationFrame(() => requestAnimationFrame(() => { kok.style.overflowAnchor = ''; }));
});
sistem.addEventListener('change', () => { if (!kayit.oku()) { hareketli = !sistem.matches; uygula(); } });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', uygula);
uygula();
