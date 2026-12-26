// Tedarikçi formu. Bağlantının # işaretinden sonraki bölümü sunucuya gitmez: formun şifresi yalnızca bu sayfada açılır, cevap yalnızca burada şifrelenir.
const T = {
  tr: { open: 'Form açılıyor…', title: co => `${co} karbon ayak izi bilginizi istiyor`, intro: (p, y) => `${p} olarak ${y} yılında sattığınız malzemeler için doldurun. Her malzemede bildiğiniz kadarını yazmanız yeterli.`, until: d => `Son gün: ${d}`, safe: co => `Cevabınız bu sayfada şifrelenir, yalnızca ${co} okuyabilir.`,
    how: 'Bu malzemenin karbon ayak izini biliyor musunuz?', value: ['Evet, değeri yazacağım', 'EPD, ISO 14067 raporu ya da kendi hesabınız varsa'], prod: ['Hayır, üretim verimi yazacağım', 'Yakıt, elektrik ve hammadde miktarından biz hesaplarız'], skip: ['Bu malzeme için veri veremiyorum', 'Sektör ortalaması kullanılır'],
    vHelp: 'EPD belgeniz varsa A1, A2 ve A3 toplamını yazın. Beşikten kapıya değer hammaddeyi, hammaddenin taşınmasını ve üretiminizi kapsar.', pHelp: 'Miktarları yalnızca bu malzemenin üretimi için, bir yılın toplamı olarak yazın. Kullanmadığınız yakıtları boş bırakın.', cbam: 'CBAM bilgileri (demir çelik, alüminyum, çimento, gübre, hidrojen)', unit: u => `Birim: ${u}`, choose: 'Seçin',
    hint: { grid: 'Bilmiyorsanız boş bırakın', process: 'Yakıt dışında kimyasal tepkimeden çıkan CO₂, örneğin kalsinasyon', output: u => `${u} olarak, bir yıllık`, raw1: 'Örneğin hurda çelik' }, by: 'Dolduran kişi (isteğe bağlı)', send: 'Cevabı gönder', sending: 'Gönderiliyor…', once: 'Gönderdikten sonra değiştiremezsiniz.',
    must: 'gerekli', need: 'Bu alan gerekli', pick: 'Bir seçenek işaretleyin', bad: 'Sayı olarak yazın, örneğin 2.861,58', neg: 'Sıfırdan büyük olmalı', pair: 'Hammaddenin hem adını hem miktarını yazın', input: 'En az bir yakıt, elektrik ya da hammadde miktarı yazın', fix: n => `${n} yerde eksik ya da hatalı bilgi var.`, which: 'Hangisini yazdınız?',
    done: 'Cevabınız ulaştı', doneText: co => `Teşekkürler. ${co} değerleri inceleyecek. Bu sayfayı kapatabilirsiniz.`, already: 'Bu form daha önce gönderildi', alreadyText: 'Düzeltmek istediğiniz bir yer varsa size formu gönderen kişiden yeni bağlantı isteyin.', gone: 'Bu bağlantı açılmıyor', goneText: 'Süresi dolmuş ya da form kaldırılmış olabilir. Size formu gönderen kişiden yeni bağlantı isteyin.', broken: 'Bağlantı eksik kopyalanmış', brokenText: 'E-postadaki bağlantının tamamını kopyalayıp yeniden açın.', net: 'Bağlantı kurulamadı', netText: 'İnternetinizi denetleyip yeniden deneyin. Yazdıklarınız bu tarayıcıda duruyor.', retry: 'Yeniden dene', netOpen: 'İnternetinizi denetleyip yeniden deneyin.' },
  en: { open: 'Opening the form…', title: co => `${co} is requesting your carbon footprint data`, intro: (p, y) => `Please fill this in for the materials ${p} sold in ${y}. Enter as much as you know for each material.`, until: d => `Due by ${d}`, safe: co => `Your answer is encrypted on this page. Only ${co} can read it.`,
    how: 'Do you know the carbon footprint of this material?', value: ['Yes, I will enter the value', 'If you have an EPD, an ISO 14067 report or your own calculation'], prod: ['No, I will enter our production data', 'We calculate it from your fuel, electricity and raw material use'], skip: ['I cannot provide data for this material', 'An industry average will be used'],
    vHelp: 'If you have an EPD, enter the sum of modules A1, A2 and A3. A cradle-to-gate value covers raw materials, their transport and your production.', pHelp: 'Enter quantities used only for this material, as the total of one year. Leave fuels you do not use blank.', cbam: 'CBAM data (iron and steel, aluminium, cement, fertiliser, hydrogen)', unit: u => `Unit: ${u}`, choose: 'Select',
    hint: { grid: 'Leave blank if you do not know it', process: 'CO₂ from chemical reactions other than fuel use, such as calcination', output: u => `In ${u}, for one year`, raw1: 'For example steel scrap' }, by: 'Completed by (optional)', send: 'Send answer', sending: 'Sending…', once: 'You cannot change it after sending.',
    must: 'required', need: 'This field is required', pick: 'Choose an option', bad: 'Enter a number, for example 2,861.58', neg: 'Must be greater than zero', pair: 'Enter both the name and the quantity of the raw material', input: 'Enter at least one fuel, electricity or raw material quantity', fix: n => `${n} ${n === 1 ? 'entry is' : 'entries are'} missing or incorrect.`, which: 'Which one did you mean?',
    done: 'Your answer has been received', doneText: co => `Thank you. ${co} will review the values. You can close this page.`, already: 'This form has already been sent', alreadyText: 'If something needs correcting, ask the person who sent you the form for a new link.', gone: 'This link cannot be opened', goneText: 'It may have expired or been withdrawn. Ask the person who sent you the form for a new link.', broken: 'The link is incomplete', brokenText: 'Copy the whole link from the email and open it again.', net: 'Could not connect', netText: 'Check your internet connection and try again. What you entered is kept in this browser.', retry: 'Try again', netOpen: 'Check your internet connection and try again.' },
}
let L = T[/^tr/i.test(navigator.language) ? 'tr' : 'en'], lang = L === T.tr ? 'tr' : 'en'
const root = document.getElementById('sayfa')
/** Metin her zaman metin olarak yazılır; formdan gelen hiçbir şey HTML sayılmaz. */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) if (v != null && v !== false) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : e.setAttribute(k, v === true ? '' : v)
  e.append(...kids.flat().filter(x => x != null && x !== false)); return e
}
const show = (...x) => { root.replaceChildren(...x); document.documentElement.lang = lang; window.scrollTo(0, 0) }
const message = (title, text, button) => { show(h('div', { class: 'card', role: 'status' }, h('h1', {}, title), h('p', {}, text), button)); document.title = title }

/* ---------- Şifre ve sunucu ---------- */
const enc = new TextEncoder(), b64 = b => btoa(Array.from(new Uint8Array(b), x => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), unb64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const sha = t => crypto.subtle.digest('SHA-256', enc.encode(t)), algo = (iv, kind) => ({ name: 'AES-GCM', iv, additionalData: enc.encode(kind) })
async function seal(key, kind, value) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt(algo(iv, kind), key, enc.encode(JSON.stringify(value)))), out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return b64(out) }
async function unseal(key, kind, text) { const b = unb64(text); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(algo(b.subarray(0, 12), kind), key, b.subarray(12)))) }
function readLink() {
  const m = location.hash.slice(1).match(/^([a-z0-9-]{3,40})\.([A-Za-z0-9_-]{43})$/); if (!m) return null
  const local = m[1].match(/^yerel-(\d{2,5})$/)
  if (local) return location.hostname === '127.0.0.1' ? { base: `http://127.0.0.1:${local[1]}`, secret: m[2] } : null
  return { base: `https://${m[1]}.supabase.co`, secret: m[2] }
}
async function post(base, body) {
  const r = await fetch(`${base}/functions/v1/yaprak-form`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit', signal: AbortSignal.timeout(45000) }), x = await r.json()
  if (!r.ok || !x.deger) throw new Error(x.hata ?? 'HTTP ' + r.status)
  return x.deger
}

/* ---------- Sayılar ---------- */
/** "2.100" ve "2,100" iki türlü okunur; tahmin etmek değeri bin kat değiştirebilir, bu yüzden sorulur. */
function readNumber(text) {
  const t = text.replace(/[\s\u00a0']/g, ''); if (!t) return { v: null }
  if (!/^\d+([.,]\d+)*$/.test(t)) return { bad: true }
  const seps = t.match(/[.,]/g) ?? [], kinds = new Set(seps), last = seps.at(-1), tail = t.length - 1 - t.lastIndexOf(last ?? '')
  if (!seps.length) return { v: +t }
  const groups = s => new RegExp(`^\\d{1,3}(\\${s}\\d{3})+$`).test(t)
  if (kinds.size === 2) {
    const [a, b] = t.split(last); if (t.split(last).length !== 2) return { bad: true }
    const o = last === ',' ? '.' : ','; return new RegExp(`^\\d{1,3}(\\${o}\\d{3})+$`).test(a) ? { v: +(a.split(o).join('') + '.' + b) } : { bad: true }
  }
  if (seps.length > 1) return groups(last) ? { v: +t.split(last).join('') } : { bad: true }
  if (tail === 3 && groups(last) && !t.startsWith('0')) return { either: [+t.replace(last, ''), +t.replace(last, '.')] }
  return { v: +t.replace(last, '.') }
}
const fmt = n => n.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-GB', { maximumFractionDigits: 8 })

/* ---------- Form ---------- */
const CBAM = new Set(['cn', 'seeDirect', 'seeIndirect']), NEED = { value: ['value', 'per', 'boundary'], prod: ['output', 'country'] }
let serial = 0
/** @returns {{ el, read(): {v, error?}, get text(), set(t), mark(error) }} */
function field(f, m, init, changed, need) {
  const id = `a${++serial}`, tip = L.hint[f.key], hint = typeof tip === 'function' ? tip(m.unit) : tip, err = h('div', { class: 'err', id: `${id}e`, hidden: true }), ask = h('div', { class: 'ask', role: 'group', 'aria-label': L.which, hidden: true })
  let exact = null
  const list = f.key === 'per' ? m.per : f.list
  const input = f.type === 'list' ? h('select', { id }, h('option', { value: '' }, L.choose), list.map(x => h('option', { value: x }, x.replace('CO2', 'CO₂')))) : h('input', { id, type: f.type === 'date' ? 'month' : 'text', inputmode: f.type === 'num' ? 'decimal' : null, maxlength: 200, autocomplete: 'off', placeholder: f.type === 'date' ? 'YYYY-MM' : null })
  input.setAttribute('aria-describedby', `${id}e`)
  const mark = text => { err.textContent = text ?? ''; err.hidden = !text; text ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid') }
  const settle = () => {
    if (f.type !== 'num') return
    const r = readNumber(input.value); ask.hidden = !r.either || exact != null
    if (r.either && exact == null) ask.replaceChildren(h('span', {}, L.which), ...r.either.map(n => h('button', { type: 'button', class: 'small', onclick: () => { exact = n; input.value = fmt(n); ask.hidden = true; mark(); changed(); input.focus() } }, fmt(n))))
    else if (r.v != null) { exact = r.v; input.value = fmt(r.v) }
  }
  input.addEventListener('input', () => { exact = null; ask.hidden = true; mark(); changed() }); input.addEventListener('change', () => { settle(); changed() })
  if (init != null) { if (typeof init === 'number') { exact = init; input.value = fmt(init) } else input.value = init }
  return {
    key: f.key, input, mark,
    el: h('div', { class: 'f' }, h('label', { for: id }, f.label.replace('CO2', 'CO₂'), need && h('span', { class: 'need' }, L.must)), input, ask, hint && h('small', {}, hint), err),
    read() {
      const t = input.value.trim(); if (!t) return { v: null }
      if (f.type === 'date') return /^\d{4}-(0[1-9]|1[0-2])$/.test(t) ? { v: t } : { v: null, error: 'YYYY-MM' }
      if (f.type !== 'num') return { v: t }
      if (exact != null) return { v: exact }
      const r = readNumber(t); if (r.either) { settle(); return { v: null, error: L.which } }
      return r.bad ? { v: null, error: L.bad } : { v: r.v }
    },
    // Taslakta karar verilmiş sayı, sayı olarak saklanır
    draft: () => f.type === 'num' && exact != null ? exact : input.value,
  }
}
function material(m, i, form, init, changed) {
  let mode = init?.mode ?? '', kinds = {}
  const body = h('div', { class: 'card inner', hidden: true }), err = h('div', { class: 'err', hidden: true })
  const build = kind => {
    if (kinds[kind]) return kinds[kind]
    const start = init?.mode === kind ? init.f : {}, fresh = kind === 'value' ? { per: m.per[0], country: m.country } : { country: m.country }
    const fields = form.fields[kind].map(f => field(f, m, start[f.key] ?? (init?.mode === kind ? null : fresh[f.key]), changed, NEED[kind].includes(f.key))), by = Object.fromEntries(fields.map(f => [f.key, f])), plain = fields.filter(f => !CBAM.has(f.key) && !/^raw\d/.test(f.key)), cbam = fields.filter(f => CBAM.has(f.key))
    const raws = kind === 'prod' ? [1, 2, 3, 4].filter(n => by[`raw${n}`]).map(n => h('div', { class: 'raw' }, by[`raw${n}`].el, by[`raw${n}q`].el)) : []
    const el = h('div', { class: 'part' }, h('p', { class: 'soft' }, kind === 'value' ? L.vHelp : L.pHelp), h('div', { class: 'grid' }, plain.map(f => f.el), raws), cbam.length ? h('details', { open: cbam.some(f => f.input.value) }, h('summary', {}, L.cbam), h('div', { class: 'grid' }, cbam.map(f => f.el))) : null)
    return kinds[kind] = { fields, by, el }
  }
  const apply = () => { const on = mode === 'value' || mode === 'prod'; body.hidden = !on; body.replaceChildren(...(on ? [build(mode).el] : [])) }
  const radios = ['value', 'prod', 'skip'].map(k => h('label', {}, h('input', { type: 'radio', name: `m${i}`, value: k, checked: mode === k, onchange: () => { mode = k; err.hidden = true; apply(); changed() } }), h('span', {}, h('b', {}, L[k][0]), h('small', {}, L[k][1]))))
  apply(); body.className = ''
  const el = h('section', { class: 'card' }, h('div', {}, h('h2', {}, m.name), h('small', {}, `${m.code} · ${L.unit(m.unit)}`)), h('fieldset', {}, h('legend', {}, L.how), h('div', { class: 'pick' }, radios)), err, body)
  const tell = text => { err.textContent = text; err.hidden = !text }
  return {
    el, draft: () => ({ mode, f: mode && mode !== 'skip' ? Object.fromEntries(build(mode).fields.map(f => [f.key, f.draft()]).filter(([, v]) => v !== '')) : {} }),
    /** @returns {{ item?, bad: Element[] }} */
    read() {
      tell('')
      if (!mode) { tell(L.pick); return { bad: [radios[0].querySelector('input')] } }
      if (mode === 'skip') return { item: { mode, f: {} }, bad: [] }
      const { fields, by } = build(mode), f = {}, bad = []
      for (const x of fields) {
        const r = x.read(), wrong = r.error ?? (r.v == null && NEED[mode].includes(x.key) ? L.need : ['value', 'output'].includes(x.key) && r.v <= 0 ? L.neg : '')
        x.mark(wrong); if (wrong) bad.push(x.input); else if (r.v != null) f[x.key] = r.v
      }
      if (mode === 'prod') {
        for (const n of [1, 2, 3, 4]) { const a = by[`raw${n}`], q = by[`raw${n}q`]; if (a && !bad.includes(q.input) && !!f[a.key] !== !!f[q.key]) { const x = f[a.key] ? q : a; x.mark(L.pair); bad.push(x.input) } }
        const uses = Object.keys(f).some(k => !['output', 'country', 'grid'].includes(k) && f[k])
        if (!uses && !bad.length) { tell(L.input); bad.push(fields.find(x => x.key !== 'output').input) }
      }
      if (bad.some(e => e.closest('details'))) bad.find(e => e.closest('details')).closest('details').open = true
      return { item: { mode, f }, bad }
    },
  }
}

/* ---------- Akış ---------- */
async function start() {
  const at = readLink()
  if (!at) return message(L.broken, L.brokenText)
  let kimlik, key, r
  try {
    kimlik = b64(await sha(`yaprak-form-kimlik:${at.secret}`)); key = await crypto.subtle.importKey('raw', await sha(`yaprak-form-anahtar:${at.secret}`), 'AES-GCM', false, ['encrypt', 'decrypt'])
    r = await post(at.base, { op: 'ac', kimlik })
  } catch { return message(L.net, L.netOpen, h('button', { onclick: () => { show(h('p', { role: 'status' }, L.open)); void start() } }, L.retry)) }
  if (r.durum === 'yanitlandi') return message(L.already, L.alreadyText)
  if (r.durum !== 'acik') return message(L.gone, L.goneText)
  let form; try { form = await unseal(key, 'form', r.icerik) } catch { return message(L.broken, L.brokenText) }
  lang = form.lang === 'en' ? 'en' : 'tr'; L = T[lang]
  render(form, r.bitis, { base: at.base, kimlik, key })
}
function render(form, until, link) {
  const slot = `yaprak-form:${link.kimlik}`, co = form.co || (lang === 'tr' ? 'Müşteriniz' : 'Your customer')
  let saved = null; try { saved = JSON.parse(localStorage.getItem(slot)) } catch { /* depolama kapalı olabilir */ }
  const init = saved ?? form.prev ?? null
  let timer; const keep = () => { clearTimeout(timer); timer = setTimeout(() => { try { localStorage.setItem(slot, JSON.stringify({ by: by.value, items: mats.map(m => m.draft()) })) } catch { /* yalnızca kolaylık */ } }, 300) }
  const by = h('input', { id: 'dolduran', maxlength: 200, autocomplete: 'name', oninput: () => keep() }); by.value = init?.by ?? ''
  const mats = form.mats.map((m, i) => material(m, i, form, init?.items?.[i], () => keep()))
  const alert = h('p', { class: 'err', role: 'alert' }), button = h('button', { type: 'submit' }, L.send)
  const submit = async e => {
    e.preventDefault(); alert.textContent = ''
    const all = mats.map(m => m.read()), bad = all.flatMap(x => x.bad)
    if (bad.length) { alert.textContent = L.fix(bad.length); bad[0].scrollIntoView({ block: 'center' }); bad[0].focus({ preventScroll: true }); return }
    button.disabled = true; button.textContent = L.sending
    try {
      const r = await post(link.base, { op: 'yanit', kimlik: link.kimlik, yanit: await seal(link.key, 'yanit', { v: 1, by: by.value.trim(), items: all.map(x => x.item) }) })
      clearTimeout(timer); try { localStorage.removeItem(slot) } catch { /* yok */ }
      if (r.durum === 'tamam') message(L.done, L.doneText(co)); else if (r.durum === 'yanitlandi') message(L.already, L.alreadyText); else message(L.gone, L.goneText)
    } catch { alert.textContent = `${L.net}. ${L.netText}`; button.disabled = false; button.textContent = L.send }
  }
  const title = L.title(co); document.title = title
  show(h('form', { novalidate: true, onsubmit: submit },
    h('header', {}, h('h1', {}, title), h('p', {}, L.intro(form.partner.name, form.year)), h('p', { class: 'soft' }, `${L.until(new Date(until).toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}. ${L.safe(co)}`)),
    form.note ? h('p', { class: 'note' }, form.note) : null, mats.map(m => m.el),
    h('div', { class: 'card end' }, h('div', { class: 'f' }, h('label', { for: 'dolduran' }, L.by), by), alert, button, h('small', {}, L.once))))
}
document.getElementById('durum').textContent = L.open
// Aynı sekmede başka bir formun bağlantısı açılırsa
addEventListener('hashchange', () => location.reload())
void start()
