// Demo turu: her adımda ekran anlatılan yere yaklaşır, sonra sıradaki ekrana geçer.
const kok = document.documentElement, SURE = 7000, BEKLE = 1100;
const azalt = matchMedia('(prefers-reduced-motion: reduce)');
kok.classList.add('js');
kok.style.setProperty('--sure', SURE + 'ms');
let durdu = azalt.matches;
const IKON = { dur: '<path d="M5 3h3v12H5zM10 3h3v12h-3z"/>', oyna: '<path d="M5 2.5v13l10-6.5z"/>' };

const turlar = [...document.querySelectorAll('.tur')].map(bolum => {
  const ekran = bolum.querySelector('.ekran'), katlar = [...ekran.querySelectorAll('.kat')], dugmeler = [...bolum.querySelectorAll('.durak button')];
  const t = { bolum, ekran, no: -1, gorunur: false, yakin: false, zaman: 0, kamera: 0 };

  // data-odak: görüntünün yüzdesi olarak x y genişlik yükseklik
  t.cek = () => {
    const kat = katlar[t.no], o = kat?.dataset.odak?.split(' ').map(Number);
    if (!o) return;
    const G = ekran.clientWidth, Y = ekran.clientHeight, y1 = G * 1216 / 1920;
    if (!t.yakin) { kat.style.transform = 'none'; return; }
    const [x, y, w, h] = o, s = Math.max(1, Math.min(100 / w, Y / (y1 * h / 100), 2.6));
    const sinir = (v, boy, tam) => Math.min(0, Math.max(boy - tam, v));
    kat.style.transform = `translate(${sinir(G / 2 - s * G * (x + w / 2) / 100, G, G * s)}px, ${sinir(Y / 2 - s * y1 * (y + h / 2) / 100, Y, y1 * s)}px) scale(${s})`;
  };
  t.sec = no => {
    clearTimeout(t.zaman); clearTimeout(t.kamera);
    t.no = no;
    katlar.forEach((k, i) => k.classList.toggle('acik', i === no));
    dugmeler.forEach((d, i) => d.setAttribute('aria-pressed', i === no));
    t.yakin = false; t.cek();
    t.kamera = setTimeout(() => { t.yakin = true; t.cek(); }, azalt.matches ? 0 : BEKLE);
    t.isle();
  };
  t.isle = () => {
    const oynar = t.gorunur && !durdu;
    clearTimeout(t.zaman);
    bolum.classList.toggle('oynar', oynar);
    if (oynar) t.zaman = setTimeout(() => t.sec((t.no + 1) % katlar.length), SURE);
  };
  dugmeler.forEach((d, i) => d.addEventListener('click', () => { durum(true); t.sec(i); }));

  t.dugme = document.createElement('button');
  t.dugme.type = 'button'; t.dugme.className = 'durdur';
  t.dugme.addEventListener('click', () => durum(!durdu));
  ekran.append(t.dugme);
  new ResizeObserver(t.cek).observe(ekran);
  t.sec(0);
  return t;
});

function durum(dur) {
  durdu = dur;
  for (const t of turlar) {
    t.dugme.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">${dur ? IKON.oyna : IKON.dur}</svg>`;
    t.dugme.setAttribute('aria-label', dur ? 'Otomatik geçişi başlat' : 'Otomatik geçişi durdur');
    t.isle();
  }
}
durum(durdu);

const gozcu = new IntersectionObserver(l => l.forEach(e => {
  const t = turlar.find(t => t.ekran === e.target), once = t.gorunur;
  t.gorunur = e.isIntersecting;
  if (t.gorunur) t.ekran.classList.add('gor');
  if (t.gorunur && !once && !durdu) t.sec(t.no); else t.isle();
}), { threshold: .45 });
turlar.forEach(t => gozcu.observe(t.ekran));

// Üst çubuk bulunulan adımın rengini alır
const baglar = [...document.querySelectorAll('.bar nav a')];
let bekliyor = false;
function kaydir() {
  bekliyor = false;
  const cizgi = document.querySelector('.bar').offsetHeight + 40;
  const t = turlar.find(t => { const r = t.bolum.getBoundingClientRect(); return r.top <= cizgi && r.bottom > cizgi; });
  kok.dataset.adim = t ? t.bolum.id : '';
  baglar.forEach(a => t && a.hash === '#' + t.bolum.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  kok.style.setProperty('--okuma', Math.min(1, scrollY / Math.max(1, kok.scrollHeight - innerHeight)));
}
addEventListener('scroll', () => { if (!bekliyor) { bekliyor = true; requestAnimationFrame(kaydir); } }, { passive: true });
kaydir();

// Görüntüye basınca büyür
const pencere = document.getElementById('buyuk');
document.querySelectorAll('.kat img, .pencere').forEach(img => img.addEventListener('click', () => {
  const k = img.cloneNode(); k.className = ''; k.loading = 'eager';
  pencere.lastElementChild.replaceChildren(k); durum(true); pencere.showModal();
}));
pencere.addEventListener('click', e => { if (e.target.tagName !== 'IMG') pencere.close(); });
