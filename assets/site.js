const $ = id => document.getElementById(id);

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
const cv = $('iz'), g = cv.getContext('2d'), hero = document.querySelector('.hero');
const kok = document.documentElement, adimlar = [...document.querySelectorAll('.adim')];
const EN = 140, BOY = 200, NX = 140, NY = 200, S = NX + 1;   // çizim alanı ve ızgara
const alan = new Float32Array(S * (NY + 1));
// Hareket azaltma açıksa veya ekran çok kısaysa hikâye düz metin olarak görünür
const azalt = matchMedia('(prefers-reduced-motion: reduce), (max-height: 479px)');
const ESIK = .3, ARA = .1, SEVIYE = 11;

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

let W, H, olcek, ox, oy, px = 0, py = 0, guc = 0, hedef = 0, gorunur = true, kare = 0, konum = 0, sahneNo = -1;

function boyut() {
  const d = Math.min(devicePixelRatio || 1, 2);
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * d; cv.height = H * d;
  g.setTransform(d, 0, 0, d, 0, 0);
  olcek = Math.min(W / EN, H / BOY);
  ox = (W - EN * olcek) / 2; oy = (H - BOY * olcek) / 2;
}

function ciz(t) {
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

  const yol = Array.from({ length: SEVIYE }, () => new Path2D());
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const k = j * S + i, a = alan[k], b = alan[k + 1], c = alan[k + S + 1], d = alan[k + S];
    const ust = Math.max(a, b, c, d);
    if (ust <= ESIK) continue;
    const alt = Math.min(a, b, c, d);
    const son = Math.min(SEVIYE - 1, Math.floor((ust - ESIK) / ARA));
    for (let s = Math.max(0, Math.floor((alt - ESIK) / ARA)); s <= son; s++) {
      const L = ESIK + s * ARA, p = yol[s];
      let ilk = true;
      const nokta = (x, y) => {
        x = ox + x * olcek; y = oy + y * olcek;
        ilk ? p.moveTo(x, y) : p.lineTo(x, y); ilk = !ilk;
      };
      if (a > L !== b > L) nokta(i + (a - L) / (a - b), j);
      if (b > L !== c > L) nokta(i + 1, j + (b - L) / (b - c));
      if (c > L !== d > L) nokta(i + (d - L) / (d - c), j + 1);
      if (d > L !== a > L) nokta(i, j + (a - L) / (a - d));
    }
  }
  g.clearRect(0, 0, W, H);
  g.strokeStyle = getComputedStyle(cv).color;
  g.lineCap = 'round';
  yol.forEach((p, s) => { g.lineWidth = (s ? .38 : .95) * Math.max(olcek, 2); g.stroke(p); });
}

function kaydir() {
  if (azalt.matches) return;
  const r = hero.getBoundingClientRect(), yolu = r.height - innerHeight;
  const cubuk = document.querySelector('.bar').offsetHeight;
  // son sahne biraz daha uzun kalsın
  konum = Math.min(3, Math.max(0, (cubuk - r.top) / yolu * 3.3));
  const n = Math.round(konum);
  if (n === sahneNo) return;
  sahneNo = n;
  adimlar.forEach((a, i) => { a.classList.toggle('acik', i === n); a.classList.toggle('gecti', i < n); });
  kok.dataset.sahne = n;
}
function dongu(t) {
  kare = 0;
  if (!gorunur || azalt.matches) return;
  guc += (hedef - guc) * .08;
  ciz(t);
  kare = requestAnimationFrame(dongu);
}
function basla() {
  hero.classList.toggle('canli', !azalt.matches);
  if (azalt.matches) { konum = 0; sahneNo = -1; delete kok.dataset.sahne; ciz(0); return; }
  kaydir();
  if (!kare) kare = requestAnimationFrame(dongu);
}
addEventListener('scroll', kaydir, { passive: true });
hero.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  const r = cv.getBoundingClientRect();
  px = (e.clientX - r.left - ox) / olcek; py = (e.clientY - r.top - oy) / olcek; hedef = .6;
});
hero.addEventListener('pointerleave', () => { hedef = 0; });
new ResizeObserver(() => {
  kok.style.setProperty('--bar', document.querySelector('.bar').offsetHeight + 'px');
  boyut(); kaydir(); ciz(performance.now());
}).observe(cv);
new IntersectionObserver(([e]) => { gorunur = e.isIntersecting; if (gorunur) basla(); }).observe(cv);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => ciz(performance.now()));
azalt.addEventListener('change', basla);
boyut(); basla();

// Sayfanın geri kalanı: kaydırdıkça beliren bölümler, dolan zaman çizgisi, sayan rakamlar.
// Gizleme kuralları yalnızca html.hareket altında geçerlidir; betik çalışmazsa her şey görünür.
const sakin = matchMedia('(prefers-reduced-motion: reduce)');
const zaman = document.querySelector('.zaman'), yillar = [...zaman.children], program = $('program');
const gruplar = ['.scopes', '.facts', '.two', '.amaclar', '.stages', '.chips', '.dates', '.yasa', '.faq'];
const belirenler = [...document.querySelectorAll('main .wrap h2, main .wrap > h3, .intro, .source, .kisa, .switch, #sinir-metin, .ara + p, .download')];
for (const g of document.querySelectorAll(gruplar.join())) [...g.children].forEach((e, i) => {
  if (e.querySelector('.yasa, .dates, .chips')) return;   // içindekiler ayrıca belirir
  e.style.setProperty('--sira', i);
  belirenler.push(e);
});
belirenler.forEach(e => e.classList.add('belir'));

function say(dd) {
  const son = dd.textContent, m = son.match(/^([\d,]+)(.*)$/);
  if (!m) return;
  const ondalik = (m[1].split(',')[1] || '').length, deger = parseFloat(m[1].replace(',', '.'));
  const t0 = performance.now();
  requestAnimationFrame(function adim(t) {
    const u = Math.min(1, Math.max(0, (t - t0) / 1400)), k = 1 - (1 - u) ** 4;
    dd.textContent = u < 1 ? (deger * k).toFixed(ondalik).replace('.', ',') + m[2] : son;
    if (u < 1) requestAnimationFrame(adim);
  });
}
const gozcu = new IntersectionObserver(liste => liste.forEach(({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  gozcu.unobserve(target);
  target.classList.add('gor');
  const dd = target.querySelector(':scope > dd');
  if (dd && !sakin.matches && target.closest('#nedir')) say(dd);
}), { rootMargin: '0px 0px -12% 0px' });

let bekliyor = false;
function ilerle() {
  bekliyor = false;
  const vh = innerHeight, sinirla = x => Math.min(1, Math.max(0, x));
  kok.style.setProperty('--okuma', sinirla(scrollY / (kok.scrollHeight - vh)));
  const z = zaman.getBoundingClientRect();
  zaman.style.setProperty('--dolu', sinirla((vh * .65 - z.top) / z.height));
  yillar.forEach(li => li.classList.toggle('yandi', li.getBoundingClientRect().top < vh * .65 - 20));
  program.style.setProperty('--acilma', sinirla((vh - program.getBoundingClientRect().top) / (vh * .55)));
}
const iste = () => { if (!bekliyor) { bekliyor = true; requestAnimationFrame(ilerle); } };
addEventListener('scroll', iste, { passive: true });
addEventListener('resize', iste);
const hareketAyari = () => kok.classList.toggle('hareket', !sakin.matches);
sakin.addEventListener('change', hareketAyari);
hareketAyari(); ilerle();
belirenler.forEach(e => gozcu.observe(e));

// İndirme düğmesi: her zaman son sürüm
fetch('https://api.github.com/repos/onurakalins/onurakalins.github.io/releases/latest').then(r => r.ok ? r.json() : Promise.reject()).then(s => {
  const d = s.assets.find(a => /^Yaprak-Kurulum-[\d.]+\.exe$/.test(a.name));
  if (!d) return;
  $('indir').href = d.browser_download_url;
  $('indir-surum').textContent = `${s.tag_name.replace(/^v/, '')}, ${Math.round(d.size / 1e6)} MB`;
}).catch(() => { /* sayfadaki bağlantı kalır */ });
