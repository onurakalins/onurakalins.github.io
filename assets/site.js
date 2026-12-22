const $ = id => document.getElementById(id);
const num = (n, d = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: d });

// Kurumsal hesap (kg -> ton)
const fk = $('f-kurumsal');
function kurumsal() {
  const v = n => Math.max(0, fk.elements[n].valueAsNumber || 0);
  const k1 = (v('gaz') * v('ef_gaz') + v('motorin') * v('ef_motorin')) / 1000;
  const k2 = v('elektrik') * v('ef_elektrik') / 1000;
  $('k-toplam').textContent = num(k1 + k2, 1);
  $('v1').textContent = num(k1, 1) + ' ton';
  $('v2').textContent = num(k2, 1) + ' ton';
  const t = k1 + k2 || 1;
  $('s1').style.flexGrow = k1 / t;
  $('s2').style.flexGrow = k2 / t;
}
fk.addEventListener('input', kurumsal);

// CBAM faktörü: 2003/87/AT sayılı Direktif, madde 10a(1a)
const FAKTOR = { 2026: .975, 2027: .95, 2028: .9, 2029: .775, 2030: .515, 2031: .39, 2032: .265, 2033: .14, 2034: 0 };
const fc = $('f-cbam');
const satirlar = Object.entries(FAKTOR).map(([yil, f]) => {
  const tr = $('c-satir').insertRow();
  const th = document.createElement('th');
  th.scope = 'row'; th.textContent = yil;
  const kutu = document.createElement('div'), cubuk = document.createElement('i'), yazi = document.createElement('span');
  kutu.append(cubuk, yazi);
  tr.append(th); tr.insertCell().append(kutu);
  return { f, cubuk, yazi };
});
function cbam() {
  const v = n => Math.max(0, fc.elements[n].valueAsNumber || 0);
  const m = satirlar.map(s => v('ton') * Math.max(0, v('gomulu') - v('kiyas') * s.f) * v('fiyat'));
  const max = Math.max(...m) || 1;
  satirlar.forEach((s, i) => {
    s.cubuk.style.width = m[i] / max * 68 + '%';
    s.yazi.textContent = num(m[i]);
  });
}
fc.addEventListener('input', cbam);
for (const f of [fk, fc]) f.addEventListener('submit', e => e.preventDefault());
kurumsal(); cbam();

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

// Açılış: eşyükselti çizgileriyle ayak izi. İmleç yaklaşınca çizgiler kabarır.
const cv = $('iz'), g = cv.getContext('2d');
// x, y, yarıçap x, yarıçap y, yükseklik (100 x 200 birimlik alan)
const TEPE = [[52, 160, 17, 22, 1.15], [60, 118, 13, 26, .85], [48, 80, 25, 20, 1.2],
  [27, 34, 9, 11, 1.25], [46, 27, 6, 7.5, 1.05], [60, 31, 5.5, 7, 1], [72, 38, 5, 6.5, .95], [82, 48, 4.5, 6, .9]];
const NX = 100, NY = 170, alan = new Float32Array((NX + 1) * (NY + 1));
const azalt = matchMedia('(prefers-reduced-motion: reduce)');
let W, H, olcek, ox, oy, renk, px = 0, py = 0, guc = 0, hedef = 0, gorunur = true, kare = 0;

function boyut() {
  const d = Math.min(devicePixelRatio || 1, 2);
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * d; cv.height = H * d;
  g.setTransform(d, 0, 0, d, 0, 0);
  olcek = Math.min(W / 100, H / 200);
  ox = (W - 100 * olcek) / 2; oy = (H - 200 * olcek) / 2;
  renk = getComputedStyle(cv).color;
}
function ciz(t) {
  g.clearRect(0, 0, W, H);
  g.strokeStyle = renk; g.lineJoin = 'round';
  const dx = 100 / NX, dy = 200 / NY;
  for (let j = 0, k = 0; j <= NY; j++) for (let i = 0; i <= NX; i++, k++) {
    const x = i * dx, y = j * dy;
    let h = 0;
    for (let n = 0; n < TEPE.length; n++) {
      const p = TEPE[n], a = (x - p[0]) / p[2], b = (y - p[1]) / p[3], r = a * a + b * b;
      if (r < 9) h += p[4] * (1 + .07 * Math.sin(t / 900 + n * 1.3)) * Math.exp(-r * .8);
    }
    if (guc > .01) h *= 1 + guc * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / 350);
    alan[k] = h;
  }
  for (let s = 0; s < 11; s++) {
    const L = .3 + s * .1;
    g.lineWidth = s ? 1.4 : 3.5;
    g.beginPath();
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * (NX + 1) + i;
      const a = alan[k] - L, b = alan[k + 1] - L, c = alan[k + NX + 2] - L, d = alan[k + NX + 1] - L;
      if (a > 0 === b > 0 && b > 0 === c > 0 && c > 0 === d > 0) continue;
      let ilk = true;
      const nokta = (x, y) => {
        x = ox + x * dx * olcek; y = oy + y * dy * olcek;
        ilk ? g.moveTo(x, y) : g.lineTo(x, y); ilk = !ilk;
      };
      if (a > 0 !== b > 0) nokta(i + a / (a - b), j);
      if (b > 0 !== c > 0) nokta(i + 1, j + b / (b - c));
      if (c > 0 !== d > 0) nokta(i + d / (d - c), j + 1);
      if (d > 0 !== a > 0) nokta(i, j + a / (a - d));
    }
    g.stroke();
  }
}
function dongu(t) {
  kare = 0;
  if (!gorunur || azalt.matches) return;
  guc += (hedef - guc) * .08;
  ciz(t);
  kare = requestAnimationFrame(dongu);
}
const basla = () => { if (azalt.matches) ciz(0); else if (!kare) kare = requestAnimationFrame(dongu); };
const hero = document.querySelector('.hero');
hero.addEventListener('pointermove', e => {
  const r = cv.getBoundingClientRect();
  px = (e.clientX - r.left - ox) / olcek; py = (e.clientY - r.top - oy) / olcek; hedef = .7;
});
hero.addEventListener('pointerleave', () => { hedef = 0; });
new ResizeObserver(() => { boyut(); ciz(0); }).observe(cv);
new IntersectionObserver(([e]) => { gorunur = e.isIntersecting; if (gorunur) basla(); }).observe(cv);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { boyut(); basla(); });
azalt.addEventListener('change', basla);
