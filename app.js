'use strict';
/* Eski sayfa ile yeni kod karışırsa: kayıtlı eski dosyaları temizle, sayfayı yeniden yükle.
   Veriler (localStorage) bu işlemden etkilenmez. */
if (!document.getElementById('reportTab')) {
  (async () => {
    try {
      if (navigator.serviceWorker) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); }
      if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); }
    } catch (e) {}
    const n = Number(sessionStorage.getItem('ek_heal') || 0);
    if (n < 3) { sessionStorage.setItem('ek_heal', String(n + 1)); location.replace(location.pathname + '?yeni=' + Date.now()); }
    else document.body.insertAdjacentHTML('afterbegin', '<div style="background:#7c3037;color:#fff;padding:14px;font:15px sans-serif">Yeni sürüm yüklenemedi. Uygulamayı kapatıp birkaç dakika sonra tekrar açın. Verileriniz güvende.</div>');
  })();
  throw new Error('Eski sayfa algılandı, yenileniyor');
}
/* Ev Kasa & Cari — sürüm 2
   Veriler yalnızca bu cihazda (localStorage) saklanır. Kişi ve firma isimleri
   koda yazılmaz; kullanıcı Ayarlar'dan girer. */
const APP_VERSION = 8;
const KEY = 'ev_kasa_data_v2';
const DRAWERS = ['d1', 'd2'];
/* 1. sürümdeki kayıt anahtarı ve alan adları koda açık yazılmaz; yalnızca geri
   çevrilemeyen özetleri (hash) tutulur. Eski veri ve eski yedekler yine tanınır. */
const nameHash = s => { let x = 0x811c9dc5; for (const c of String(s)) { x ^= c.codePointAt(0); x = Math.imul(x, 0x01000193) >>> 0; } return x.toString(36); };
const LEGACY_STORE = '1ukqbi2', LEGACY = { d1: '1wjshbe', d2: '1ooyad0', cari: '1883tzs' };
const legacyField = (obj, h) => (obj && typeof obj === 'object') ? Object.keys(obj).find(k => nameHash(k) === h) : undefined;
const legacyGet = (obj, h) => { const k = legacyField(obj, h); return k === undefined ? undefined : obj[k]; };
const CASH = ['usd', 'eur', 'try', 'g24'];
const CUR = ['usd', 'eur', 'try'];
const units = { usd: '$', eur: '€', try: '₺', g24: 'gr' };
const unitCur = { '$': 'usd', '€': 'eur', '₺': 'try' };
const names = { usd: 'ABD Doları', eur: 'Euro', try: 'Türk Lirası', g24: '24 Ayar Has Altın' };
const assetLabel = { USD: 'Dolar', EUR: 'Euro', TRY: 'TL', G24: '24 ayar', '22 AYAR': '22 ayar' };
const assetUnit = { USD: '$', EUR: '€', TRY: '₺', G24: 'gr', '22 AYAR': 'gr' };
const DAY = 86400000;

/* ---------- yardımcılar ---------- */
const $ = id => document.getElementById(id);
const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
const positive = x => Number.isFinite(x) && x > 0;
const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const pad = n => String(n).padStart(2, '0');
const fmtDate = ts => { const d = new Date(ts); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const stamp = () => { const ts = Date.now(); return { ts, date: fmtDate(ts) }; };
const fmt = (x, d = 3) => num(x).toLocaleString('tr-TR', { maximumFractionDigits: d });
const tl = x => num(x).toLocaleString('tr-TR', { maximumFractionDigits: 0 }) + ' ₺';
const monthKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const monthName = k => { const [y, m] = k.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleString('tr-TR', { month: 'long', year: 'numeric' }); };
const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const toDateInput = ts => ts ? dayKey(ts) : '';
function fromDateInput(v, keepTs) { // "2026-12-09" → zaman damgası (saat korunur)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); if (!m) return 0;
  const k = keepTs ? new Date(keepTs) : new Date();
  return new Date(+m[1], +m[2] - 1, +m[3], k.getHours(), k.getMinutes()).getTime();
}
const fmtDay = ts => { const d = new Date(ts); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
function parseTr(s) { // "5.12.2026 09:54" → zaman damgası
  const m = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})\D+(\d{1,2}):(\d{2})/.exec(String(s || ''));
  if (!m) return 0; let y = +m[3]; if (y < 100) y += 2000;
  const t = new Date(y, +m[2] - 1, +m[1], +m[4], +m[5]).getTime();
  return Number.isFinite(t) ? t : 0;
}
function txt(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
function button(label, cls, onClick) { const b = txt('button', label, 'btn ' + (cls || '')); b.type = 'button'; b.addEventListener('click', onClick); return b; }

/* ---------- veri yapısı ---------- */
const emptyDrawer = () => ({ usd: 0, eur: 0, try: 0, g24: 0, g22: [], logs: [] });
const defaultSettings = () => ({ drawerNames: { d1: '', d2: '' }, cariName: '', cariPerson: '', debtTitle: '', initials: '', named: false, lastBackup: 0, extraTo: 'd1', musteriName: '', fatherDrawer: 'd2', v6seen: false });
const emptyState = () => ({ version: APP_VERSION, drawer: 'd1', safe: { d1: emptyDrawer(), d2: emptyDrawer() }, cari: { usd: 0, eur: 0, try: 0, logs: [] }, debts: [], rates: { usd: 0, eur: 0, g24: 0, g22: 0, updated: 0, source: '' }, settings: defaultSettings(), rent: { tenants: [] }, history: [], musteri: { logs: [] }, loans: [], bag: { logs: [], lastCount: 0 } });

function fixLog(l) {
  const o = Object.assign({}, l);
  o.id = o.id || uid(); o.amount = num(o.amount); o.after = num(o.after);
  o.ts = num(o.ts) || parseTr(o.date); if (!o.date && o.ts) o.date = fmtDate(o.ts);
  return o;
}
function fixDebt(d) {
  const ts = num(d.ts) || parseTr(d.date);
  return {
    id: d.id || uid(), person: String(d.person || 'Belirtilmedi'), amount: num(d.amount),
    unit: ['$', '€', '₺'].includes(d.unit) ? d.unit : '₺', date: d.date || (ts ? fmtDate(ts) : ''), ts,
    note: String(d.note || ''), closed: !!d.closed, closedTs: num(d.closedTs), due: num(d.due),
    drawer: DRAWERS.includes(d.drawer) ? d.drawer : '', logId: String(d.logId || ''), // kasadan düşüldüyse bağlı kasa kaydı
    payments: Array.isArray(d.payments) ? d.payments.map(p => ({ id: p.id || uid(), ts: num(p.ts) || parseTr(p.date), date: p.date || '', amount: num(p.amount), note: String(p.note || ''), drawer: DRAWERS.includes(p.drawer) ? p.drawer : '', logId: String(p.logId || '') })) : []
  };
}
function looksValid(s) {
  if (!s || typeof s !== 'object' || !s.safe || typeof s.safe !== 'object') return false;
  const a = s.safe.d1 || legacyGet(s.safe, LEGACY.d1), b = s.safe.d2 || legacyGet(s.safe, LEGACY.d2);
  return [a, b].every(d => d && typeof d === 'object' && Array.isArray(d.logs) && Array.isArray(d.g22));
}
// Eski (1. sürüm) ve yeni veriyi aynı biçime çevirir. Hiçbir kaydı silmez.
function migrate(s) {
  if (!looksValid(s)) throw new Error('Kayıt biçimi tanınmadı');
  const out = emptyState();
  const src = { d1: s.safe.d1 || legacyGet(s.safe, LEGACY.d1), d2: s.safe.d2 || legacyGet(s.safe, LEGACY.d2) };
  DRAWERS.forEach(k => {
    const from = src[k], d = out.safe[k];
    CASH.forEach(c => d[c] = num(from[c]));
    d.g22 = from.g22.map(g => ({ id: g.id || uid(), title: String(g.title || 'Altın'), qty: String(g.qty || '1 Adet'), grams: num(g.grams) }));
    d.logs = from.logs.map(fixLog);
  });
  const dh = s.drawer != null ? nameHash(s.drawer) : '';
  const dr = dh === LEGACY.d1 ? 'd1' : dh === LEGACY.d2 ? 'd2' : s.drawer;
  out.drawer = DRAWERS.includes(dr) ? dr : 'd1';
  const cari = s.cari || legacyGet(s, LEGACY.cari) || {};
  CUR.forEach(c => out.cari[c] = num(cari[c]));
  out.cari.logs = Array.isArray(cari.logs) ? cari.logs.map(fixLog) : [];
  out.debts = Array.isArray(s.debts) ? s.debts.map(fixDebt) : [];
  const ten = s.rent && Array.isArray(s.rent.tenants) ? s.rent.tenants : [];
  out.rent.tenants = ten.map(t => ({ id: t.id || uid(), name: String(t.name || 'Kiracı'), prop: String(t.prop || 'Mülk'), unitLabel: String(t.unitLabel || ''), amount: num(t.amount), cur: ['$', '€', '₺'].includes(t.cur) ? t.cur : '₺', day: Math.min(31, Math.max(1, num(t.day) || 1)), start: /^\d{4}-\d{2}$/.test(t.start) ? t.start : monthKey(Date.now()), active: t.active !== false, end: /^\d{4}-\d{2}$/.test(t.end) ? t.end : '', note: String(t.note || ''), pays: (t.pays && typeof t.pays === 'object') ? t.pays : {} }));
  out.history = Array.isArray(s.history) ? s.history.filter(h => h && /^\d{4}-\d{2}-\d{2}$/.test(h.d)).map(h => ({ d: h.d, d1: num(h.d1), d2: num(h.d2), all: num(h.all) })) : [];
  if (s.rates && typeof s.rates === 'object') ['usd', 'eur', 'g24', 'g22', 'updated'].forEach(k => out.rates[k] = num(s.rates[k]));
  if (s.rates && s.rates.source) out.rates.source = String(s.rates.source);
  // 8. sürüm: çanta (eski veride yoksa boş başlar)
  const bg = s.bag && Array.isArray(s.bag.logs) ? s.bag.logs : [];
  out.bag.logs = bg.filter(l => l && CUR.includes(l.cur)).map(l => ({ id: l.id || uid(), cur: l.cur, type: ['in', 'out', 'toSafe', 'fromSafe', 'count'].includes(l.type) ? l.type : 'in', amount: num(l.amount), ts: num(l.ts), date: String(l.date || ''), note: String(l.note || ''), safeLogId: String(l.safeLogId || ''), created: num(l.created) }));
  out.bag.lastCount = s.bag ? num(s.bag.lastCount) : 0;
  // 6. sürüm: müşteri hesabı ve ödünç kayıtları (eski veride yoksa boş başlar)
  const mus = s.musteri && Array.isArray(s.musteri.logs) ? s.musteri.logs : [];
  out.musteri.logs = mus.map(l => ({ id: l.id || uid(), type: l.type === 'borc' ? 'borc' : 'odeme', amount: num(l.amount), ts: num(l.ts) || parseTr(l.date), date: String(l.date || ''), who: String(l.who || ''), note: String(l.note || ''), cariLogId: String(l.cariLogId || ''), created: num(l.created) }));
  out.loans = (Array.isArray(s.loans) ? s.loans : []).map(l => ({ id: l.id || uid(), drawer: DRAWERS.includes(l.drawer) ? l.drawer : 'd2', asset: CASH.includes(l.asset) ? l.asset : 'try', amount: num(l.amount), ts: num(l.ts), date: String(l.date || ''), note: String(l.note || ''), logId: String(l.logId || ''), closed: !!l.closed, closedTs: num(l.closedTs),
    returns: Array.isArray(l.returns) ? l.returns.map(r => ({ id: r.id || uid(), amount: num(r.amount), ts: num(r.ts), date: String(r.date || ''), logId: String(r.logId || '') })) : [] }));
  if (s.settings && typeof s.settings === 'object') {
    const st = s.settings, o = out.settings;
    if (st.drawerNames) DRAWERS.forEach(k => o.drawerNames[k] = String(st.drawerNames[k] || ''));
    ['cariName', 'cariPerson', 'debtTitle', 'initials'].forEach(k => o[k] = String(st[k] || ''));
    o.named = !!st.named; o.lastBackup = num(st.lastBackup); o.extraTo = ['d1', 'd2', 'none'].includes(st.extraTo) ? st.extraTo : 'd1';
    o.musteriName = String(st.musteriName || ''); o.fatherDrawer = ['d1', 'd2', 'none'].includes(st.fatherDrawer) ? st.fatherDrawer : 'd2'; o.v6seen = !!st.v6seen;
  }
  return out;
}

/* ---------- yükleme / kaydetme ---------- */
let state = emptyState();
let loadFailed = false;
(function load() {
  try {
    let raw = localStorage.getItem(KEY), legacy = null;
    if (!raw) for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && nameHash(k) === LEGACY_STORE) { const r = localStorage.getItem(k); if (r) { raw = r; legacy = k; break; } } }
    if (!raw) return;
    state = migrate(JSON.parse(raw));
    if (legacy) {
      localStorage.setItem(KEY, JSON.stringify(state));
      // Eski anahtarı ancak yeni kayıt doğrulandıktan sonra kaldır.
      const check = localStorage.getItem(KEY);
      if (check && looksValid(JSON.parse(check))) localStorage.removeItem(legacy);
    }
  } catch (e) {
    loadFailed = true;
    alert('Kayıtlar okunamadı. Verilerin korunması için kayıt kapatıldı. Yedek bölümünden son yedeğini geri yükleyebilirsin.');
  }
})();
function save() {
  if (loadFailed) { alert('Kayıtlar okunamadığı için değişiklik kaydedilmedi. Önce yedeğini geri yükle.'); return false; }
  try { localStorage.setItem(KEY, JSON.stringify(state)); render(); return true; }
  catch (e) { alert('Kayıt yapılamadı! Depolama alanını kontrol et.'); return false; }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ---------- isimler ---------- */
const S = () => state.settings;
const drawerName = k => S().drawerNames[k] || (k === 'd1' ? '1. Çekmece' : '2. Çekmece');
const cariName = () => S().cariName || 'Cari Hesap';
const cariPerson = () => S().cariPerson || 'Karşı taraf';
const debtTitle = () => S().debtTitle || 'Borç';
const musName = () => S().musteriName || 'Müşteri';
const PURPOSE = { harclik: 'Harçlık', masraf: 'Adına masraf', odunc: 'Ödünç' };
const cariModes = () => ({ tahsilat: 'Müşteriden tahsilat (+Alacak)', odeme: cariPerson() + ' adına ödeme (+Alacak)', teslim: cariPerson() + ' para gönderdi (−Bakiye)' });

/* ---------- hesaplar ---------- */
const g22Sum = d => d.g22.reduce((a, x) => a + num(x.grams), 0);
function drawerValue(d) {
  const r = state.rates;
  return { usd: d.usd * r.usd, eur: d.eur * r.eur, try: num(d.try), g24: d.g24 * r.g24, g22: g22Sum(d) * r.g22 };
}
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
function missingRates(d) {
  const r = state.rates, miss = [];
  if (d.usd > 0 && !r.usd) miss.push('Dolar'); if (d.eur > 0 && !r.eur) miss.push('Euro');
  if (d.g24 > 0 && !r.g24) miss.push('24 ayar'); if (g22Sum(d) > 0 && !r.g22) miss.push('22 ayar');
  return miss;
}
const debtPaid = d => d.payments.reduce((a, p) => a + num(p.amount), 0);
const debtLeft = d => Math.max(0, num(d.amount) - debtPaid(d));

/* ---------- çizim ---------- */
function record(title, meta, amount, red) {
  const item = txt('div', '', 'record'), left = txt('div', '');
  left.append(txt('strong', title), txt('div', meta, 'muted'));
  const a = txt('div', amount, 'amount'); a.style.color = red ? 'var(--red)' : 'var(--green)';
  item.append(left, a); return item;
}
function matches(q, ...parts) { if (!q) return true; return parts.join(' ').toLocaleLowerCase('tr-TR').includes(q); }
function limitNote(host, shown, total) { if (total > shown) host.append(txt('div', 'İlk ' + shown + ' kayıt gösteriliyor. Eskileri görmek için arama kutusunu kullan.', 'empty')); }

function renderLabels() {
  $('emblem').textContent = S().initials || 'EK';
  document.querySelectorAll('[data-drawer]').forEach(b => { b.textContent = drawerName(b.dataset.drawer); b.classList.toggle('active', b.dataset.drawer === state.drawer); });
  document.querySelectorAll('.drawerSelect').forEach(sel => {
    const v = sel.value, extra = sel.dataset.extra;
    const opts = DRAWERS.map(k => { const o = txt('option', drawerName(k)); o.value = k; return o; });
    if (extra) { const o = txt('option', 'Hiçbirine ekleme'); o.value = 'none'; opts.push(o); }
    sel.replaceChildren(...opts);
    sel.value = extra ? (['d1', 'd2', 'none'].includes(v) ? v : S().extraTo) : (DRAWERS.includes(v) ? v : state.drawer);
  });
  $('tabCari').textContent = cariName(); $('tabDebt').textContent = debtTitle(); $('tabMusteri').textContent = musName();
  $('cariLabel').textContent = cariName() + ' · ' + cariPerson();
  $('cariOdemeBtn').textContent = '+ ' + cariPerson() + ' adına ödeme yaptım';
  $('cariTeslimBtn').textContent = '− ' + cariPerson() + ' para gönderdi (bakiyeden düş)';
}

function renderBackupBanner() {
  const lb = S().lastBackup, hasData = DRAWERS.some(k => state.safe[k].logs.length) || state.cari.logs.length || state.debts.length || state.musteri.logs.length;
  const days = lb ? Math.floor((Date.now() - lb) / DAY) : null;
  $('lastBackupInfo').textContent = lb ? 'Son yedek: ' + fmtDate(lb) + ' (' + (days === 0 ? 'bugün' : days + ' gün önce') + ')' : 'Bu sürümde henüz yedek alınmadı.';
  const show = hasData && (!lb || days >= 7);
  $('backupBanner').hidden = !show;
  if (show) $('backupBannerText').textContent = lb ? 'Son yedeğin ' + days + ' gün önce alındı. Haftada bir yedek almanı öneririm.' : 'Henüz yedek almadın. Verilerin sadece bu telefonda duruyor.';
}

// Cari bakiyesi ve açık alacaklar (TL karşılığı)
function rateOf(cur) { const r = state.rates; return cur === 'try' ? 1 : cur === 'usd' ? r.usd : cur === 'eur' ? r.eur : 0; }
function extras() {
  const cari = {}, debt = { usd: 0, eur: 0, try: 0 };
  CUR.forEach(c => cari[c] = num(state.cari[c]));
  state.debts.filter(d => !d.closed).forEach(d => { debt[unitCur[d.unit]] += debtLeft(d); });
  const cariTl = CUR.reduce((a, c) => a + cari[c] * rateOf(c), 0), debtTl = CUR.reduce((a, c) => a + debt[c] * rateOf(c), 0);
  const mus = musBalance(), musTl = mus * rateOf('usd'); // müşteri hesabı (dolar) bakiyesi: sadece toplamda görünür, kasayı değiştirmez
  return { cari, debt, cariTl, debtTl, mus, musTl, tl: cariTl + debtTl + musTl };
}
const loanLeft = l => Math.max(0, num(l.amount) - l.returns.reduce((a, r) => a + num(r.amount), 0));
const openLoans = k => state.loans.filter(l => !l.closed && l.drawer === k);
function loanSums(k) { const o = { usd: 0, eur: 0, try: 0, g24: 0 }; openLoans(k).forEach(l => o[l.asset] += loanLeft(l)); return o; }
function loansTl(k) { const o = loanSums(k), r = state.rates; return o.usd * r.usd + o.eur * r.eur + o.try + o.g24 * r.g24; }
function drawerTotal(k) { return sum(drawerValue(state.safe[k])) + (S().extraTo === k ? extras().tl : 0) + loansTl(k); }
const curLine = o => CUR.filter(c => Math.abs(o[c]) > 1e-9).map(c => fmt(o[c]) + ' ' + units[c]).join(' + ') || '0';
function tline(label, amount, value) {
  const row = txt('div', '', 'tline'), l = txt('span', label + ': '); l.append(txt('b', amount));
  row.append(l, txt('span', value)); return row;
}
function renderTotal(d) {
  const v = drawerValue(d), k = state.drawer, ex = extras(), withEx = S().extraTo === k;
  $('totalLabel').textContent = 'Toplam varlık · ' + drawerName(k);
  $('totalThis').textContent = '≈ ' + tl(drawerTotal(k));
  const host = $('totalBreak'); host.replaceChildren();
  const show = (label, qty, val) => host.append(tline(label, qty, val ? '≈ ' + tl(val) : (qty === '0' ? '' : 'kur yok')));
  if (d.usd) show('Dolar', fmt(d.usd) + ' $', v.usd);
  if (d.eur) show('Euro', fmt(d.eur) + ' €', v.eur);
  if (d.try) show('TL', fmt(d.try) + ' ₺', v.try);
  if (d.g24) show('24 ayar', fmt(d.g24) + ' gr', v.g24);
  if (g22Sum(d)) show('22 ayar', fmt(g22Sum(d)) + ' gr', v.g22);
  if (withEx && CUR.some(c => ex.cari[c])) show(cariName(), curLine(ex.cari), ex.cariTl);
  if (withEx && CUR.some(c => ex.debt[c])) show(debtTitle() + ' (alacak)', curLine(ex.debt), ex.debtTl);
  if (withEx && Math.abs(ex.mus) > 1e-9) show(musName() + ' (alacak)', fmt(ex.mus) + ' $', ex.musTl);
  const ls = loanSums(k);
  if (CASH.some(c => ls[c] > 1e-9)) show('Ödünç (geri gelecek)', CASH.filter(c => ls[c] > 1e-9).map(c => fmt(ls[c]) + ' ' + units[c]).join(' + '), loansTl(k));
  if (!host.children.length) host.append(txt('div', 'Bu çekmecede henüz varlık yok.'));
  const all = DRAWERS.reduce((a, x) => a + drawerTotal(x), 0);
  $('totalAll').textContent = 'Genel toplam (iki çekmece' + (S().extraTo !== 'none' ? ', cari ve alacaklar dahil' : '') + '): ≈ ' + tl(all);
  const r = state.rates, miss = DRAWERS.flatMap(x => missingRates(state.safe[x]));
  if ((ex.mus || CUR.some(c => ex.cari[c] || ex.debt[c])) && ((ex.cari.usd || ex.debt.usd || ex.mus) && !r.usd || (ex.cari.eur || ex.debt.eur) && !r.eur)) miss.push('Dolar/Euro');
  const warn = [];
  if (miss.length) warn.push('Kuru girilmemiş: ' + [...new Set(miss)].join(', ') + '. "Kurlar" düğmesinden güncelle.');
  if (r.updated && Date.now() - r.updated > DAY) warn.push('Kurlar ' + fmtDate(r.updated) + ' tarihli, güncel olmayabilir.');
  $('ratesWarn').textContent = warn.join(' ');
  recordHistory();
}
// Grafik için her gün bir kez toplamı kaydet
function recordHistory() {
  const r = state.rates; if (!r.usd || loadFailed) return;
  const today = dayKey(Date.now()), snap = { d: today, d1: Math.round(drawerTotal('d1')), d2: Math.round(drawerTotal('d2')) };
  snap.all = snap.d1 + snap.d2;
  const last = state.history[state.history.length - 1];
  if (last && last.d === today) { if (last.all === snap.all && last.d1 === snap.d1) return; Object.assign(last, snap); }
  else state.history.push(snap);
  if (state.history.length > 800) state.history.splice(0, state.history.length - 800);
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
}

function renderSafe() {
  const d = state.safe[state.drawer];
  renderTotal(d);
  $('assetCards').replaceChildren();
  CASH.forEach(asset => {
    const card = txt('div', '', 'card'); card.append(txt('div', names[asset], 'label'));
    const val = txt('div', fmt(d[asset]) + ' ' + units[asset], 'value');
    val.style.color = asset === 'usd' ? 'var(--green)' : asset === 'eur' ? 'var(--blue)' : asset === 'g24' ? 'var(--gold)' : 'var(--text)';
    const actions = txt('div', '', 'actions');
    actions.append(button(asset === 'g24' ? '− Gram Al' : '− Kasadan Al', 'out', () => openTx(asset, 'out')), button('+ Ekle', 'in', () => openTx(asset, 'in')));
    card.append(val, actions); $('assetCards').append(card);
  });
  $('g22Total').textContent = 'Toplam: ' + fmt(g22Sum(d)) + ' gr';
  $('goldList').replaceChildren();
  d.g22.forEach(item => {
    const outer = txt('div', '', 'item row'), left = txt('div', '');
    left.append(txt('strong', item.title), txt('div', (item.qty || '') + ' · ' + fmt(item.grams) + ' gr', 'muted'));
    const btns = txt('div', '', 'row');
    btns.append(button('Düzenle', 'small', () => editGoldItem(item.id)), button('Çıkar', 'out small', () => removeGold(item.id)));
    outer.append(left, btns); $('goldList').append(outer);
  });
  if (!d.g22.length) $('goldList').append(txt('div', 'Henüz kayıtlı 22 ayar altın yok.', 'empty'));
  const q = $('safeSearch').value.trim().toLocaleLowerCase('tr-TR');
  const list = d.logs.filter(l => matches(q, l.note, l.date, assetLabel[l.asset] || l.asset, fmt(l.amount), PURPOSE[l.purpose] || ''));
  renderLoans(); renderBag();
  $('safeLogs').replaceChildren();
  list.slice(0, 100).forEach(l => {
    const tag = l.purpose && PURPOSE[l.purpose] ? '[' + PURPOSE[l.purpose] + '] ' : l.loanId ? '[Ödünç geri] ' : l.bagId ? '[Çanta] ' : '';
    const el = record(tag + String(l.note || l.asset || 'Kasa işlemi'), String(l.date || '') + ' · Kalan: ' + fmt(l.after) + ' ' + String(l.unit || ''), (l.type === 'out' ? '−' : '+') + fmt(l.amount) + ' ' + String(l.unit || ''), l.type === 'out');
    if (['USD', 'EUR', 'TRY', 'G24'].includes(l.asset)) { const b = button('Düzenle', 'small', () => editCashLog(l.id)); el.append(b); }
    $('safeLogs').append(el);
  });
  limitNote($('safeLogs'), 100, list.length);
  if (!list.length) $('safeLogs').append(txt('div', q ? 'Aramaya uyan kayıt yok.' : 'Henüz işlem yapılmadı.', 'empty'));
}

function renderCari() {
  $('cariCards').replaceChildren();
  CUR.forEach(c => { const el = txt('div', '', 'card'); el.append(txt('div', names[c], 'label'), txt('div', fmt(state.cari[c]) + ' ' + units[c], 'value')); $('cariCards').append(el); });
  const q = $('cariSearch').value.trim().toLocaleLowerCase('tr-TR');
  const list = state.cari.logs.filter(l => matches(q, l.customer, l.place, l.date, fmt(l.amount), cariModes()[l.mode]));
  $('cariLogs').replaceChildren();
  list.slice(0, 100).forEach(l => {
    const el = record(String(l.customer || 'Belirtilmedi') + ' · ' + String(l.place || ''), String(l.date || '') + ' · ' + (cariModes()[l.mode] || '') + ' · Kalan: ' + fmt(l.after) + ' ' + String(l.unit || ''), (l.mode === 'teslim' ? '−' : '+') + fmt(l.amount) + ' ' + String(l.unit || ''), l.mode === 'teslim');
    el.append(button('Düzenle', 'small', () => editCari(l.id)));
    $('cariLogs').append(el);
  });
  limitNote($('cariLogs'), 100, list.length);
  if (!list.length) $('cariLogs').append(txt('div', q ? 'Aramaya uyan kayıt yok.' : 'Henüz işlem yapılmadı.', 'empty'));
}

function renderDebts() {
  const open = state.debts.filter(d => !d.closed), closed = state.debts.filter(d => d.closed);
  $('debtTotals').replaceChildren();
  ['$', '€', '₺'].forEach(u => {
    const t = open.filter(d => d.unit === u).reduce((a, d) => a + debtLeft(d), 0);
    const c = txt('div', '', 'card'); c.append(txt('div', u === '$' ? 'Dolar' : u === '€' ? 'Euro' : 'TL', 'label'), txt('div', fmt(t) + ' ' + u, 'value')); c.lastChild.style.margin = '6px 0 0'; c.lastChild.style.fontSize = '18px';
    $('debtTotals').append(c);
  });
  $('debtList').replaceChildren();
  open.forEach(d => {
    const el = txt('div', '', 'item'), top = txt('div', '', 'row'), left = txt('div', '');
    const paid = debtPaid(d), left$ = debtLeft(d);
    left.append(txt('strong', d.person + ': ' + fmt(left$) + ' ' + d.unit + ' kaldı'), txt('div', 'Toplam ' + fmt(d.amount) + ' ' + d.unit + (paid ? ' · Ödenen ' + fmt(paid) + ' ' + d.unit : '') + ' · ' + (d.date || '') + (d.note ? ' · ' + d.note : ''), 'muted'));
    const btns = txt('div', '', 'row'); btns.style.flexDirection = 'column'; btns.style.alignItems = 'stretch'; btns.style.gap = '6px';
    btns.append(button('Tahsilat', 'in small', () => openPay(d.id)), button('Düzenle', 'small', () => editDebt(d.id)));
    if (d.due) {
      const late = Math.floor((Date.now() - d.due) / DAY);
      const b = txt('span', late > 0 ? 'Vade ' + fmtDay(d.due) + ' · ' + late + ' gün geçti' : 'Vade ' + fmtDay(d.due), 'badge ' + (late > 0 ? 'late' : 'wait'));
      b.style.marginTop = '6px'; left.append(b);
      if (late > 0) el.style.borderColor = '#7c3037';
    }
    top.append(left, btns); el.append(top);
    d.payments.slice().reverse().forEach(p => { const row = txt('div', '', 'pay'); row.append(txt('span', (p.date || '') + (p.note ? ' · ' + p.note : '')), txt('span', '+' + fmt(p.amount) + ' ' + d.unit, 'pos')); el.append(row); });
    $('debtList').append(el);
  });
  if (!open.length) $('debtList').append(txt('div', 'Açık borç yok.', 'empty'));
  $('closedSummary').textContent = 'Kapanan borçlar (' + closed.length + ')';
  $('closedList').replaceChildren();
  closed.sort((a, b) => b.closedTs - a.closedTs).forEach(d => {
    const el = txt('div', '', 'item row'), left = txt('div', '');
    left.append(txt('strong', d.person + ': ' + fmt(d.amount) + ' ' + d.unit), txt('div', 'Veriliş: ' + (d.date || '-') + ' · Kapanış: ' + (d.closedTs ? fmtDate(d.closedTs) : '-'), 'muted'));
    el.append(left, button('Düzenle', 'small', () => editDebt(d.id)));
    $('closedList').append(el);
  });
  if (!closed.length) $('closedList').append(txt('div', 'Henüz kapanan borç yok.', 'empty'));
}

function allMonths() {
  const set = new Set([monthKey(Date.now())]);
  DRAWERS.forEach(k => state.safe[k].logs.forEach(l => l.ts && set.add(monthKey(l.ts))));
  state.cari.logs.forEach(l => l.ts && set.add(monthKey(l.ts)));
  state.debts.forEach(d => { d.ts && set.add(monthKey(d.ts)); d.payments.forEach(p => p.ts && set.add(monthKey(p.ts))); });
  state.musteri.logs.forEach(l => l.ts && set.add(monthKey(l.ts)));
  return [...set].sort().reverse();
}
function table(headers, rows) {
  const t = txt('table', '', 'tbl'), tr = txt('tr');
  headers.forEach(h => tr.append(txt('th', h))); t.append(tr);
  rows.forEach(r => { const row = txt('tr'); r.forEach((c, i) => { const td = txt('td', c.t != null ? c.t : c); if (c.cls) td.className = c.cls; row.append(td); }); t.append(row); });
  return t;
}
function renderReport() {
  const sel = $('reportMonth'), months = allMonths(), cur = sel.value;
  sel.replaceChildren(...months.map(k => { const o = txt('option', monthName(k)); o.value = k; return o; }));
  sel.value = months.includes(cur) ? cur : months[0];
  const mk = sel.value, body = $('reportBody'); body.replaceChildren();
  DRAWERS.forEach(k => {
    const logs = state.safe[k].logs.filter(l => l.ts && monthKey(l.ts) === mk);
    body.append(txt('div', drawerName(k), 'label')); body.lastChild.style.margin = '16px 0 4px'; body.lastChild.style.color = 'var(--gold)';
    const rows = [];
    ['USD', 'EUR', 'TRY', 'G24', '22 AYAR'].forEach(a => {
      const L = logs.filter(l => l.asset === a); if (!L.length) return;
      const inn = L.filter(l => l.type === 'in').reduce((s, l) => s + l.amount, 0), out = L.filter(l => l.type === 'out').reduce((s, l) => s + l.amount, 0), u = ' ' + assetUnit[a];
      rows.push([assetLabel[a], { t: '+' + fmt(inn) + u, cls: 'pos' }, { t: '−' + fmt(out) + u, cls: 'neg' }, { t: fmt(inn - out) + u, cls: inn - out < 0 ? 'neg' : 'pos' }]);
    });
    if (rows.length) { body.append(table(['Varlık', 'Giren', 'Çıkan', 'Net'], rows)); body.append(txt('div', logs.length + ' işlem', 'muted')); }
    else body.append(txt('div', 'Bu ay hareket yok.', 'empty'));
  });
  const cl = state.cari.logs.filter(l => l.ts && monthKey(l.ts) === mk);
  body.append(txt('div', cariName(), 'label')); body.lastChild.style.margin = '16px 0 4px'; body.lastChild.style.color = '#a5b4fc';
  const crow = [];
  ['$', '€', '₺'].forEach(u => {
    const L = cl.filter(l => l.unit === u); if (!L.length) return;
    const plus = L.filter(l => l.mode !== 'teslim').reduce((s, l) => s + l.amount, 0), minus = L.filter(l => l.mode === 'teslim').reduce((s, l) => s + l.amount, 0);
    crow.push([u, { t: '+' + fmt(plus), cls: 'pos' }, { t: '−' + fmt(minus), cls: 'neg' }]);
  });
  if (crow.length) body.append(table(['Birim', 'Alacak', 'Gelen'], crow)); else body.append(txt('div', 'Bu ay cari hareket yok.', 'empty'));
  const ml = state.musteri.logs.filter(l => l.ts && monthKey(l.ts) === mk);
  body.append(txt('div', musName(), 'label')); body.lastChild.style.margin = '16px 0 4px'; body.lastChild.style.color = '#a5b4fc';
  if (ml.length) {
    const bo = ml.filter(l => l.type === 'borc').reduce((a, l) => a + l.amount, 0), od = ml.filter(l => l.type === 'odeme').reduce((a, l) => a + l.amount, 0);
    body.append(table(['Birim', 'Borç eklendi', 'Ödeme geldi'], [['$', { t: '+' + fmt(bo), cls: 'neg' }, { t: '−' + fmt(od), cls: 'pos' }]]));
    body.append(txt('div', 'Güncel bakiye: ' + fmt(musBalance()) + ' $', 'muted'));
  } else body.append(txt('div', 'Bu ay hareket yok.', 'empty'));
  body.append(txt('div', debtTitle(), 'label')); body.lastChild.style.margin = '16px 0 4px';
  const drow = [];
  ['$', '€', '₺'].forEach(u => {
    const given = state.debts.filter(d => d.unit === u && d.ts && monthKey(d.ts) === mk).reduce((s, d) => s + d.amount, 0);
    const got = state.debts.filter(d => d.unit === u).reduce((s, d) => s + d.payments.filter(p => p.ts && monthKey(p.ts) === mk).reduce((a, p) => a + p.amount, 0), 0);
    if (given || got) drow.push([u, { t: fmt(given), cls: 'neg' }, { t: fmt(got), cls: 'pos' }]);
  });
  if (drow.length) body.append(table(['Birim', 'Verilen', 'Tahsil edilen'], drow)); else body.append(txt('div', 'Bu ay borç hareketi yok.', 'empty'));
  body.append(txt('div', 'Kira', 'label')); body.lastChild.style.margin = '16px 0 4px';
  const rrow = [];
  ['₺', '$', '€'].forEach(u => {
    const ts = state.rent.tenants.filter(t => t.cur === u);
    const exp = ts.filter(t => tenantLived(t, mk)).reduce((a, t) => a + t.amount, 0), got = ts.reduce((a, t) => a + (t.pays[mk] ? num(t.pays[mk].amount) : 0), 0);
    if (exp || got) rrow.push([u, fmt(exp), { t: fmt(got), cls: 'pos' }, { t: fmt(Math.max(0, exp - got)), cls: exp - got > 0 ? 'neg' : '' }]);
  });
  if (rrow.length) body.append(table(['Birim', 'Beklenen', 'Alınan', 'Kalan'], rrow)); else body.append(txt('div', 'Bu ay kira kaydı yok.', 'empty'));
  renderChart();
  const undated = DRAWERS.reduce((a, k) => a + state.safe[k].logs.filter(l => !l.ts).length, 0);
  if (undated) body.append(txt('div', undated + ' eski kaydın tarihi okunamadığı için rapora girmedi.', 'muted'));
}

let activeTab = 'safe';
function render() {
  renderLabels(); renderBackupBanner();
  if (activeTab === 'safe') renderSafe();
  if (activeTab === 'cari') renderCari();
  if (activeTab === 'musteri') renderMusteri();
  if (activeTab === 'debt') renderDebts();
  if (activeTab === 'rent') renderRent();
  if (activeTab === 'report') renderReport();
}

/* ---------- kasa işlemleri ---------- */
let active = { asset: 'usd', type: 'in' };
const isFatherDrawer = k => S().fatherDrawer === k;
function openTx(asset, type) {
  active = { asset, type }; $('txTitle').textContent = (type === 'out' ? 'Kasadan çıkış: ' : 'Kasaya ekle: ') + names[asset] + ' · ' + drawerName(state.drawer); $('txForm').reset();
  const ask = type === 'out' && isFatherDrawer(state.drawer);
  $('txPurposeWrap').hidden = !ask; $('txLoanHint').hidden = true;
  preview(); $('transaction').showModal();
}
$('txPurpose').addEventListener('change', () => { $('txLoanHint').hidden = $('txPurpose').value !== 'odunc'; });
function preview() { const old = num(state.safe[state.drawer][active.asset]), v = num($('txAmount').value); $('txPreview').textContent = 'Kasada: ' + fmt(old) + ' ' + units[active.asset] + ' → Kalacak: ' + fmt(old + (active.type === 'out' ? -v : v)) + ' ' + units[active.asset]; }
$('txAmount').addEventListener('input', preview);
function addCash(drawerKey, asset, type, amount, note, extra) {
  const d = state.safe[drawerKey];
  d[asset] = num(d[asset]) + (type === 'in' ? amount : -amount);
  const log = Object.assign({ id: uid(), asset: asset.toUpperCase(), type, amount, unit: units[asset], after: d[asset], note }, stamp(), extra || {});
  d.logs.unshift(log); return log;
}
$('txForm').addEventListener('submit', e => {
  e.preventDefault(); const amount = Number($('txAmount').value), d = state.safe[state.drawer];
  if (!positive(amount)) return alert('Pozitif tutar gir.');
  if (active.type === 'out' && amount > num(d[active.asset]) + 1e-9) return alert('Kasadaki miktardan fazla çıkış yapamazsın.');
  const purpose = $('txPurposeWrap').hidden ? '' : $('txPurpose').value;
  if (!$('txPurposeWrap').hidden && !purpose) return alert('"Ne için?" seçimini yap.');
  const note = $('txNote').value.trim();
  if (purpose === 'odunc') {
    const loanId = uid(), log = addCash(state.drawer, active.asset, 'out', amount, note || 'Kendime ödünç', { purpose, loanId });
    state.loans.unshift({ id: loanId, drawer: state.drawer, asset: active.asset, amount, ts: log.ts, date: log.date, note, logId: log.id, closed: false, closedTs: 0, returns: [] });
  } else addCash(state.drawer, active.asset, active.type, amount, note || (active.type === 'in' ? 'Kasaya eklendi' : purpose === 'harclik' ? 'Harçlık' : purpose === 'masraf' ? 'Adına masraf' : 'Kasadan alındı'), purpose ? { purpose } : null);
  $('transaction').close(); save();
});
function editCashLog(id) {
  const l = state.safe[state.drawer].logs.find(x => x.id === id);
  if (!l || !['USD', 'EUR', 'TRY', 'G24'].includes(l.asset)) return;
  if (l.bagId && state.bag.logs.some(x => x.id === l.bagId)) return alert('Bu kayıt çantaya bağlı. Değiştirmek için çanta kartındaki "Çanta hareketleri" listesini kullan.');
  if (l.loanId && state.loans.some(x => x.id === l.loanId)) return alert('Bu kayıt bir ödünce bağlı. Değiştirmek için çekmecedeki "Kendime ödünç" kartını kullan (geri koy veya ödünç kaydını sil).');
  $('editCashTitle').textContent = 'Kasa kaydını düzenle · ' + (assetLabel[l.asset] || l.asset);
  $('editCashAmount').value = l.amount; $('editCashNote').value = l.note || '';
  $('editCashDialog').dataset.id = id; $('editCashDialog').showModal();
}
function adjustCashLog(id, newAmount, remove, drawerKey, note, noSave) {
  const d = state.safe[drawerKey || state.drawer]; if (!d) return false;
  const idx = d.logs.findIndex(x => x.id === id);
  if (idx < 0) return false;
  const l = d.logs[idx], asset = String(l.asset || '').toLowerCase();
  if (!CASH.includes(asset)) return false;
  const sign = l.type === 'out' ? -1 : 1, delta = (remove ? 0 : sign * newAmount) - sign * num(l.amount);
  const newer = d.logs.slice(0, idx).filter(x => x.asset === l.asset); // yeni kayıtlar başta
  // Hem son bakiye hem de sonraki kayıtların "Kalan" değerleri eksiye düşmemeli
  if (num(d[asset]) + delta < -1e-7 || (delta < 0 && newer.some(x => num(x.after) + delta < -1e-7)) || (!remove && num(l.after) + delta < -1e-7)) {
    alert('Bu değişiklik kasa bakiyesini (o tarihte veya bugün) eksiye düşürüyor.'); return false;
  }
  d[asset] = Math.max(0, num(d[asset]) + delta);
  newer.forEach(x => { x.after = num(x.after) + delta; });
  if (remove) d.logs.splice(idx, 1);
  else { l.amount = newAmount; l.note = (note != null ? note : $('editCashNote').value.trim()) || 'Açıklama yok'; l.after = num(l.after) + delta; }
  if (!noSave) save();
  return true;
}
// Birden çok değişikliği tek seferde yapar: biri olmazsa hiçbiri olmaz, veri yarım kalmaz.
function atomic(fn) {
  const snap = JSON.stringify(state);
  let ok = false;
  try { ok = fn() !== false; } catch (e) { ok = false; }
  if (!ok) { state = migrate(JSON.parse(snap)); render(); return false; }
  return save();
}
// Bir kasa kaydını, varsa bozdurma eşiyle birlikte siler (kaydetmez).
function removeCashWithPair(drawerKey, id) {
  const d = state.safe[drawerKey], l = d && d.logs.find(x => x.id === id); if (!l) return false;
  const mate = l.pair ? d.logs.find(x => x.pair === l.pair && x.id !== l.id) : null;
  if (adjustCashLog(id, 0, true, drawerKey, '', true) === false) return false;
  if (mate && adjustCashLog(mate.id, 0, true, drawerKey, '', true) === false) return false;
  return true;
}
$('editCashForm').addEventListener('submit', e => { e.preventDefault(); const amount = Number($('editCashAmount').value); if (!positive(amount)) return alert('Pozitif tutar gir.'); if (adjustCashLog($('editCashDialog').dataset.id, amount, false)) $('editCashDialog').close(); });
$('deleteCashLog').onclick = () => {
  const id = $('editCashDialog').dataset.id, l = state.safe[state.drawer].logs.find(x => x.id === id); if (!l) return;
  if (l.pair && !confirm('Bu bir döviz bozdurma kaydı. Verilen ve alınan iki kayıt birlikte silinecek. Devam edilsin mi?')) return;
  if (withUndo(l.pair ? 'Bozdurma işlemi (iki kayıt) silindi' : 'Kasa hareketi silindi', () => atomic(() => removeCashWithPair(state.drawer, id)))) $('editCashDialog').close();
};

const hasCashLog = (k, id) => !!(k && id && state.safe[k] && state.safe[k].logs.some(l => l.id === id));

/* ---------- 22 ayar ---------- */
$('addGold').onclick = () => { $('goldForm').reset(); $('goldDialog').showModal(); };
$('goldForm').addEventListener('submit', e => {
  e.preventDefault(); const grams = Number($('goldGrams').value); if (!positive(grams)) return alert('Geçerli gram gir.');
  const d = state.safe[state.drawer], title = $('goldTitle').value.trim(), qty = $('goldQty').value.trim() || '1 Adet';
  d.g22.push({ id: uid(), title, qty, grams });
  d.logs.unshift(Object.assign({ id: uid(), asset: '22 AYAR', type: 'in', amount: grams, unit: 'gr', after: g22Sum(d), note: title + ' (' + qty + ') eklendi' }, stamp()));
  $('goldDialog').close(); save();
});
function removeGold(id) {
  const d = state.safe[state.drawer], item = d.g22.find(x => x.id === id); if (!item) return;
  withUndo(item.title + ' kasadan çıkarıldı', () => {
  d.g22 = d.g22.filter(x => x.id !== id);
  d.logs.unshift(Object.assign({ id: uid(), asset: '22 AYAR', type: 'out', amount: num(item.grams), unit: 'gr', after: g22Sum(d), note: item.title + ' çıkarıldı' }, stamp()));
  save(); });
}
function editGoldItem(id) { const item = state.safe[state.drawer].g22.find(x => x.id === id); if (!item) return; $('editGoldDialog').dataset.id = id; $('editGoldTitle').value = item.title; $('editGoldQty').value = item.qty; $('editGoldGrams').value = item.grams; $('editGoldDialog').showModal(); }
$('editGoldForm').addEventListener('submit', e => {
  e.preventDefault(); const d = state.safe[state.drawer], item = d.g22.find(x => x.id === $('editGoldDialog').dataset.id); if (!item) return;
  const grams = Number($('editGoldGrams').value), title = $('editGoldTitle').value.trim(), qty = $('editGoldQty').value.trim() || '1 Adet';
  if (!positive(grams) || !title) return alert('Altın adı ve pozitif gram bilgisi gerekli.');
  const diff = grams - num(item.grams); item.title = title; item.qty = qty; item.grams = grams;
  if (diff !== 0) d.logs.unshift(Object.assign({ id: uid(), asset: '22 AYAR', type: diff > 0 ? 'in' : 'out', amount: Math.abs(diff), unit: 'gr', after: g22Sum(d), note: title + ' gram düzeltmesi' }, stamp()));
  $('editGoldDialog').close(); save();
});

/* ---------- cari ---------- */
let cariMode = 'tahsilat';
document.querySelectorAll('[data-cari]').forEach(b => b.onclick = () => { cariMode = b.dataset.cari; $('cariTitle').textContent = cariModes()[cariMode]; $('cariForm').reset(); $('cariDialog').showModal(); });
$('cariForm').addEventListener('submit', e => {
  e.preventDefault(); const c = $('cariCurrency').value, amount = Number($('cariAmount').value); if (!positive(amount)) return alert('Geçerli tutar gir.');
  state.cari[c] = num(state.cari[c]) + (cariMode === 'teslim' ? -amount : amount);
  state.cari.logs.unshift(Object.assign({ id: uid(), mode: cariMode, amount, unit: units[c], after: state.cari[c], customer: $('cariCustomer').value.trim() || 'Belirtilmedi', place: $('cariPlace').value.trim() || '-' }, stamp()));
  $('cariDialog').close(); save();
});
function editCari(id) {
  const l = state.cari.logs.find(x => x.id === id); if (!l) return;
  $('cariEditTitle').textContent = 'Düzenle · ' + (cariModes()[l.mode] || 'Cari kaydı') + ' (' + l.unit + ')';
  $('cariEditAmount').value = l.amount; $('cariEditCustomer').value = l.customer || ''; $('cariEditPlace').value = l.place || '';
  $('cariEditDialog').dataset.id = id; $('cariEditDialog').showModal();
}
function adjustCari(id, newAmount, remove, fields, noSave) {
  const logs = state.cari.logs, idx = logs.findIndex(x => x.id === id); if (idx < 0) return false;
  const l = logs[idx], c = unitCur[l.unit]; if (!c) return false;
  const sign = l.mode === 'teslim' ? -1 : 1, delta = (remove ? 0 : sign * newAmount) - sign * num(l.amount);
  state.cari[c] = num(state.cari[c]) + delta;
  logs.slice(0, idx).forEach(x => { if (x.unit === l.unit) x.after = num(x.after) + delta; });
  if (remove) logs.splice(idx, 1);
  else {
    l.amount = newAmount; l.after = num(l.after) + delta;
    const f = fields || { customer: $('cariEditCustomer').value.trim(), place: $('cariEditPlace').value.trim() };
    l.customer = f.customer || 'Belirtilmedi'; l.place = f.place || '-';
  }
  if (!noSave) save();
  return true;
}
const musOf = c => c && c.musId ? state.musteri.logs.find(m => m.id === c.musId && m.cariLogId === c.id) : null;
$('cariEditForm').addEventListener('submit', e => {
  e.preventDefault(); const id = $('cariEditDialog').dataset.id, a = Number($('cariEditAmount').value); if (!positive(a)) return alert('Pozitif tutar gir.');
  const m = musOf(state.cari.logs.find(x => x.id === id));
  // Müşteri ödemesine bağlı kayıtta tutar iki tarafta da aynı kalır
  if (atomic(() => { if (adjustCari(id, a, false, null, true) === false) return false; if (m) m.amount = a; })) $('cariEditDialog').close();
});
$('cariDelete').onclick = () => {
  const id = $('cariEditDialog').dataset.id, m = musOf(state.cari.logs.find(x => x.id === id));
  if (m && !confirm('Bu kayıt ' + musName() + ' hesabındaki bir ödemeyle bağlantılı. Sadece buradan silinecek; ' + musName() + ' tarafındaki ödeme kaydı kalır. Devam edilsin mi?')) return;
  if (withUndo('Cari kaydı silindi', () => atomic(() => { if (adjustCari(id, 0, true, null, true) === false) return false; if (m) m.cariLogId = ''; }))) $('cariEditDialog').close();
};

/* ---------- borçlar ---------- */
$('debtFromSafe').onchange = () => $('debtDrawerWrap').hidden = !$('debtFromSafe').checked;
$('payToSafe').onchange = () => $('payDrawerWrap').hidden = !$('payToSafe').checked;
$('addDebt').onclick = () => { $('debtForm').reset(); $('debtDrawerWrap').hidden = true; renderLabels(); $('debtDrawer').value = state.drawer; $('debtDate').value = toDateInput(Date.now()); $('debtDialog').showModal(); };
$('debtForm').addEventListener('submit', e => {
  e.preventDefault(); const amount = Number($('debtAmount').value); if (!positive(amount)) return alert('Geçerli tutar gir.');
  const unit = $('debtCurrency').value, person = $('debtPerson').value.trim();
  let drawer = '', logId = '';
  if ($('debtFromSafe').checked) {
    const k = $('debtDrawer').value, c = unitCur[unit];
    if (amount > num(state.safe[k][c]) + 1e-9) return alert(drawerName(k) + ' kasasında yeterli ' + names[c] + ' yok.');
    drawer = k; logId = addCash(k, c, 'out', amount, 'Borç verildi: ' + person).id;
  }
  const ts = fromDateInput($('debtDate').value) || Date.now();
  state.debts.unshift({ id: uid(), person, amount, unit, note: $('debtNote').value.trim(), closed: false, closedTs: 0, payments: [], ts, date: fmtDate(ts), due: fromDateInput($('debtDue').value), drawer, logId });
  $('debtDialog').close(); save();
});
function openPay(id) {
  const d = state.debts.find(x => x.id === id); if (!d) return;
  $('payForm').reset(); $('payDrawerWrap').hidden = true; renderLabels(); $('payDrawer').value = state.drawer;
  $('payDialog').dataset.id = id; $('payTitle').textContent = 'Tahsilat · ' + d.person;
  $('payInfo').textContent = 'Toplam ' + fmt(d.amount) + ' ' + d.unit + ' · Kalan ' + fmt(debtLeft(d)) + ' ' + d.unit;
  $('payAmount').value = debtLeft(d); $('payDate').value = toDateInput(Date.now()); $('payDialog').showModal();
}
$('payForm').addEventListener('submit', e => {
  e.preventDefault(); const d = state.debts.find(x => x.id === $('payDialog').dataset.id); if (!d) return;
  const amount = Number($('payAmount').value), left = debtLeft(d);
  if (!positive(amount)) return alert('Geçerli tutar gir.');
  if (amount > left + 1e-9) return alert('Kalan borçtan (' + fmt(left) + ' ' + d.unit + ') fazla tahsilat girilemez.');
  const note = $('payNote').value.trim();
  const pts = fromDateInput($('payDate').value) || Date.now();
  const pay = { id: uid(), amount, note, ts: pts, date: fmtDate(pts), drawer: '', logId: '' };
  if ($('payToSafe').checked) { pay.drawer = $('payDrawer').value; pay.logId = addCash(pay.drawer, unitCur[d.unit], 'in', amount, 'Borç tahsilatı: ' + d.person).id; }
  d.payments.push(pay);
  if (debtLeft(d) <= 1e-9) { d.closed = true; d.closedTs = Date.now(); }
  $('payDialog').close(); save();
  if (d.closed) alert(d.person + ' borcunu tamamen ödedi. Kayıt "Kapanan borçlar" bölümüne taşındı.');
});
function editDebt(id) {
  const d = state.debts.find(x => x.id === id); if (!d) return;
  $('debtEditDialog').dataset.id = id; $('debtEditPerson').value = d.person; $('debtEditAmount').value = d.amount; $('debtEditNote').value = d.note || '';
  if (!$('debtEditDialog').open) { $('debtEditDate').value = toDateInput(d.ts); $('debtEditDue').value = toDateInput(d.due); }
  const host = $('debtEditPays'); host.replaceChildren();
  d.payments.forEach(p => {
    const row = txt('div', '', 'pay'); row.append(txt('span', (p.date || '') + ' · +' + fmt(p.amount) + ' ' + d.unit + (p.note ? ' · ' + p.note : '')));
    row.append(button('Sil', 'out small', () => {
      const linked = hasCashLog(p.drawer, p.logId);
      withUndo(linked ? 'Tahsilat ve kasaya eklenen tutar silindi' : 'Tahsilat kaydı silindi', () => atomic(() => {
        if (linked && adjustCashLog(p.logId, 0, true, p.drawer, '', true) === false) return false;
        d.payments = d.payments.filter(x => x.id !== p.id);
        if (debtLeft(d) > 1e-9) { d.closed = false; d.closedTs = 0; }
      }));
      editDebt(id);
    }));
    host.append(row);
  });
  if (!d.payments.length) host.append(txt('div', 'Tahsilat yok.', 'empty'));
  if (!$('debtEditDialog').open) $('debtEditDialog').showModal();
}
$('debtEditForm').addEventListener('submit', e => {
  e.preventDefault(); const d = state.debts.find(x => x.id === $('debtEditDialog').dataset.id); if (!d) return;
  const amount = Number($('debtEditAmount').value), person = $('debtEditPerson').value.trim();
  if (!positive(amount) || !person) return alert('Kişi ve pozitif tutar gerekli.');
  if (amount + 1e-9 < debtPaid(d)) return alert('Toplam borç, ödenen tutardan (' + fmt(debtPaid(d)) + ' ' + d.unit + ') az olamaz.');
  d.person = person; d.amount = amount; d.note = $('debtEditNote').value.trim();
  const nts = fromDateInput($('debtEditDate').value, d.ts); if (nts) { d.ts = nts; d.date = fmtDate(nts); }
  d.due = fromDateInput($('debtEditDue').value);
  const shouldClose = debtLeft(d) <= 1e-9;
  if (shouldClose && !d.closed) { d.closed = true; d.closedTs = Date.now(); }
  if (!shouldClose) { d.closed = false; d.closedTs = 0; }
  $('debtEditDialog').close(); save();
});
$('debtDelete').onclick = () => {
  const id = $('debtEditDialog').dataset.id, d = state.debts.find(x => x.id === id); if (!d) return;
  if (!confirm('Bu borç ve tahsilat geçmişi tamamen silinsin mi?')) return;
  const links = [[d.drawer, d.logId], ...d.payments.map(p => [p.drawer, p.logId])].filter(([k, l]) => hasCashLog(k, l));
  const undoCash = links.length > 0 && confirm('Bu borçla bağlantılı ' + links.length + ' kasa hareketi var (kasadan düşülen / kasaya eklenen). Bunlar da silinip kasa eski haline döndürülsün mü?\n\nTamam: kasa da düzelsin · İptal: sadece borç silinsin');
  const ok = withUndo('Borç kaydı silindi' + (undoCash ? ' (kasa düzeltildi)' : ''), () => atomic(() => {
    if (undoCash) for (const [k, l] of links) if (adjustCashLog(l, 0, true, k, '', true) === false) return false;
    state.debts = state.debts.filter(x => x.id !== id);
  }));
  if (ok) $('debtEditDialog').close();
};

/* ---------- kurlar ---------- */
function toNum(v) {
  if (typeof v === 'number') return v;
  let s = String(v == null ? '' : v).replace(/[^\d,.-]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return num(s);
}
function pickRate(obj, keys) {
  const norm = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''), want = keys.map(norm);
  for (const [k, v] of Object.entries(obj || {})) {
    if (!v || typeof v !== 'object' || !want.includes(norm(k))) continue;
    const n = toNum(v.Buying ?? v.buying ?? v['Alış'] ?? v.Alis ?? v.alis ?? v.Selling ?? v.selling ?? v['Satış']);
    if (n > 0) return n;
  }
  return 0;
}
const sane = (n, lo, hi) => (n >= lo && n <= hi) ? n : 0;
async function fetchJson(url) { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000); try { const r = await fetch(url, { cache: 'no-store', signal: ctl.signal }); return r.ok ? await r.json() : null; } catch (e) { return null; } finally { clearTimeout(t); } }
let fetching = false;
async function fetchRates(manual) {
  if (fetching) return; if (!navigator.onLine) { if (manual) alert('İnternet bağlantısı yok. Kurları elle girebilirsin.'); return; }
  fetching = true; if (manual) $('ratesStatus').textContent = 'Kurlar alınıyor…';
  const got = {}; let source = [];
  const j = await fetchJson('https://finans.truncgil.com/v4/today.json');
  if (j) {
    got.usd = sane(pickRate(j, ['USD', 'ABD DOLARI']), 1, 1000); got.eur = sane(pickRate(j, ['EUR', 'EURO']), 1, 1000);
    got.g24 = sane(pickRate(j, ['GRA', 'GRAM ALTIN', 'gram-altin', 'HAS', 'GRAMHASALTIN']), 100, 200000);
    got.g22 = sane(pickRate(j, ['YIA', '22 AYAR BILEZIK', '22-ayar-bilezik', '22AYAR']), 100, 200000);
    if (got.usd || got.g24) source.push('Truncgil');
  }
  if (!got.usd || !got.eur) {
    const f = await fetchJson('https://open.er-api.com/v6/latest/TRY');
    if (f && f.rates) { if (!got.usd && f.rates.USD) got.usd = sane(1 / f.rates.USD, 1, 1000); if (!got.eur && f.rates.EUR) got.eur = sane(1 / f.rates.EUR, 1, 1000); source.push('ER-API'); }
  }
  if (got.g24 && !got.g22) got.g22 = got.g24 * 0.916; // 22 ayar ≈ 24 ayarın %91,6'sı
  fetching = false;
  const r = state.rates; let changed = false;
  ['usd', 'eur', 'g24', 'g22'].forEach(k => { if (got[k] > 0) { r[k] = Math.round(got[k] * 100) / 100; changed = true; } });
  if (changed) { r.updated = Date.now(); r.source = source.join(', '); save(); fillRates(); }
  const missing = ['usd', 'eur', 'g24', 'g22'].filter(k => !got[k]).map(k => ({ usd: 'Dolar', eur: 'Euro', g24: '24 ayar', g22: '22 ayar' })[k]);
  if (manual) $('ratesStatus').textContent = changed ? ('Güncellendi: ' + fmtDate(r.updated) + (missing.length ? ' · Alınamayan: ' + missing.join(', ') + ' (elle gir)' : '')) : 'Kurlar internetten alınamadı. Aşağıya elle yazabilirsin.';
}
function fillRates() {
  const r = state.rates; $('rUsd').value = r.usd || ''; $('rEur').value = r.eur || ''; $('rG24').value = r.g24 || ''; $('rG22').value = r.g22 || '';
  if (!$('ratesStatus').textContent || !$('ratesDialog').open) $('ratesStatus').textContent = r.updated ? 'Son güncelleme: ' + fmtDate(r.updated) + (r.source ? ' (' + r.source + ')' : '') : 'Henüz kur girilmedi.';
}
$('ratesOpen').onclick = () => { $('ratesStatus').textContent = ''; fillRates(); $('ratesDialog').showModal(); };
$('ratesFetch').onclick = () => fetchRates(true);
$('ratesForm').addEventListener('submit', e => {
  e.preventDefault(); const r = state.rates;
  // Boş bırakılan kutu eski kuru korur (yanlışlıkla sıfırlanmasın). Silmek için 0 yazılır.
  [['usd', 'rUsd'], ['eur', 'rEur'], ['g24', 'rG24'], ['g22', 'rG22']].forEach(([k, id]) => { const v = $(id).value.trim(); if (v !== '') r[k] = Math.max(0, num(v)); });
  r.updated = Date.now(); r.source = 'elle'; $('ratesDialog').close(); save();
});

/* ---------- ayarlar ---------- */
function openSettings(intro) {
  const s = S(); $('settingsIntro').hidden = !intro;
  $('settingsIntro').textContent = intro === 'v6' ? 'Yeni sürüm! Müşteri hesabının adını (örn. firma adı) yaz ve "Kendime ödünç" takibinin yapılacağı çekmeceyi seç. Mevcut kayıtların hiçbiri değişmedi.' : 'Hoş geldiniz! Çekmece ve kişi isimleri sadece bu telefonda saklanır. Lütfen isimleri bir kez yazın.';
  $('sFather').replaceChildren(...DRAWERS.map(k => { const o = txt('option', drawerName(k)); o.value = k; return o; }), (() => { const o = txt('option', 'Ödünç takibi yapma'); o.value = 'none'; return o; })());
  $('sFather').value = s.fatherDrawer; $('sMus').value = s.musteriName;
  renderLabels(); $('sExtra').value = s.extraTo; $('sD1').value = s.drawerNames.d1; $('sD2').value = s.drawerNames.d2; $('sCari').value = s.cariName; $('sPerson').value = s.cariPerson; $('sDebt').value = s.debtTitle; $('sInit').value = s.initials;
  $('settingsDialog').showModal();
}
$('settingsOpen').onclick = () => openSettings(false);
$('settingsForm').addEventListener('submit', e => {
  e.preventDefault(); const s = S();
  s.drawerNames.d1 = $('sD1').value.trim(); s.drawerNames.d2 = $('sD2').value.trim(); s.cariName = $('sCari').value.trim(); s.cariPerson = $('sPerson').value.trim(); s.debtTitle = $('sDebt').value.trim(); s.initials = $('sInit').value.trim().toLocaleUpperCase('tr-TR');
  s.extraTo = $('sExtra').value; s.musteriName = $('sMus').value.trim(); s.fatherDrawer = $('sFather').value; s.named = true; s.v6seen = true; $('settingsDialog').close(); save();
});

/* ---------- yedek ---------- */
function openBackup() { renderBackupBanner(); $('backupDialog').showModal(); }
$('backupOpen').onclick = openBackup; $('backupBannerBtn').onclick = openBackup;
$('downloadBackup').onclick = async () => {
  const name = 'ev-kasa-yedek-' + dayKey(Date.now()) + '.json';
  const text = JSON.stringify(Object.assign({}, state, { settings: Object.assign({}, S(), { lastBackup: Date.now() }) }), null, 2);
  const done = () => { S().lastBackup = Date.now(); save(); renderBackupBanner(); };
  // iPhone ana ekran uygulamasında indirme bağlantısı çoğu zaman çalışmaz; paylaş menüsü ("Dosyalara Kaydet") kullanılır.
  try {
    const file = new File([text], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Ev Kasa yedeği' });
      return done();
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return; // kullanıcı vazgeçti: yedek alınmış sayılmaz
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000); done();
};
$('restoreBackup').onclick = async () => {
  try {
    const file = $('importFile').files[0], raw = file ? await file.text() : $('importText').value.trim();
    if (!raw) return alert('Bir dosya seç veya yedek kodunu yapıştır.');
    const parsed = JSON.parse(raw), incoming = migrate(parsed);
    if (!parsed.settings) incoming.settings = Object.assign(defaultSettings(), S(), { drawerNames: Object.assign({}, S().drawerNames) }); // eski yedekte isim yoksa mevcut isimleri koru
    if (!parsed.rates) incoming.rates = Object.assign({}, state.rates);
    if (!confirm('Mevcut tüm kayıtlar bu yedekle değişecek. Devam edilsin mi?')) return;
    state = incoming; loadFailed = false; if (save()) { $('backupDialog').close(); alert('Yedek geri yüklendi.'); }
  } catch (e) { alert('Yedek okunamadı. Geçerli bir yedek dosyası veya kodu kullan.'); }
};


/* ---------- geri al ---------- */
let undoSnap = null, undoTimer = null;
function withUndo(label, fn) {
  const snap = JSON.stringify(state), r = fn();
  if (r === false) return false;
  undoSnap = snap; $('toastText').textContent = label; $('toast').hidden = false;
  clearTimeout(undoTimer); undoTimer = setTimeout(() => { $('toast').hidden = true; undoSnap = null; }, 8000);
  return true;
}
$('toastUndo').onclick = () => {
  if (!undoSnap) return;
  const keep = { rates: Object.assign({}, state.rates), history: state.history.slice(), drawer: state.drawer };
  state = migrate(JSON.parse(undoSnap)); Object.assign(state, keep); // kurlar ve grafik geçmişi geri gitmesin
  undoSnap = null; $('toast').hidden = true;
  document.querySelectorAll('dialog[open]').forEach(d => d.close()); save();
};

/* ---------- döviz bozdurma ---------- */
const exUnit = { usd: '$', eur: '€', try: '₺', g24: 'gr' };
function exRate(c) { const r = state.rates; return c === 'try' ? 1 : c === 'g24' ? r.g24 : r[c]; }
function exSuggest() {
  const f = $('exFrom').value, t = $('exTo').value, a = num($('exAmount').value), d = state.safe[state.drawer];
  $('exInfo').textContent = drawerName(state.drawer) + ' kasasında: ' + fmt(d[f]) + ' ' + exUnit[f];
  const rf = exRate(f), rt = exRate(t);
  if (a > 0 && rf && rt && f !== t && !$('exGot').dataset.touched) $('exGot').value = Math.round(a * rf / rt * 100) / 100;
  const g = num($('exGot').value);
  $('exRate').textContent = (a > 0 && g > 0 && f !== t) ? 'Uygulanan kur: 1 ' + exUnit[f] + ' = ' + fmt(g / a, 4) + ' ' + exUnit[t] : (rf && rt ? '' : 'Kur bilgisi yok, alınan miktarı elle yazın.');
}
$('exchangeOpen').onclick = () => { $('exchangeForm').reset(); delete $('exGot').dataset.touched; exSuggest(); $('exchangeDialog').showModal(); };
['exFrom', 'exTo', 'exAmount'].forEach(id => $(id).addEventListener('input', exSuggest));
$('exGot').addEventListener('input', () => { $('exGot').dataset.touched = '1'; exSuggest(); });
$('exchangeForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = $('exFrom').value, t = $('exTo').value, a = Number($('exAmount').value), g = Number($('exGot').value), d = state.safe[state.drawer];
  if (f === t) return alert('Verilen ve alınan aynı olamaz.');
  if (!positive(a) || !positive(g)) return alert('Miktarları gir.');
  if (a > num(d[f]) + 1e-9) return alert('Kasada yeterli ' + names[f] + ' yok.');
  const note = 'Bozdurma: ' + fmt(a) + ' ' + exUnit[f] + ' → ' + fmt(g) + ' ' + exUnit[t] + ($('exNote').value.trim() ? ' · ' + $('exNote').value.trim() : '');
  const pair = uid(); addCash(state.drawer, f, 'out', a, note, { pair }); addCash(state.drawer, t, 'in', g, note, { pair });
  $('exchangeDialog').close(); save();
});

/* ---------- kiracılar ---------- */
function tenantDue(t, mk) { return t.active && t.start <= mk; }
// Rapor için: kiracı o ay oturuyor muydu? (taşınan kiracının geçmiş ayları da sayılır)
function tenantLived(t, mk) {
  if (t.start > mk) return false;
  if (t.active) return true;
  if (t.end) return mk <= t.end;
  return !!t.pays[mk]; // taşınma ayı bilinmeyen eski kayıtlarda yalnızca ödenen aylar
}
function tenantStatus(t, mk) {
  if (t.pays[mk]) return 'ok';
  const cur = monthKey(Date.now());
  if (mk < cur) return 'late';
  if (mk === cur && new Date().getDate() > t.day) return 'late';
  return 'wait';
}
function rentMonths() {
  const now = new Date(), out = [];
  for (let i = -1; i < 12; i++) out.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1).getTime()));
  return out;
}
function renderRent() {
  const sel = $('rentMonth'), cur = sel.value, months = rentMonths();
  sel.replaceChildren(...months.map(k => { const o = txt('option', monthName(k)); o.value = k; return o; }));
  sel.value = months.includes(cur) ? cur : monthKey(Date.now());
  const mk = sel.value, active = state.rent.tenants.filter(t => t.active), old = state.rent.tenants.filter(t => !t.active);
  const sumHost = $('rentSummary'); sumHost.replaceChildren();
  ['₺', '$', '€'].forEach(u => {
    const ts = active.filter(t => t.cur === u && tenantDue(t, mk)); if (!ts.length) return;
    const exp = ts.reduce((a, t) => a + t.amount, 0), got = ts.reduce((a, t) => a + (t.pays[mk] ? num(t.pays[mk].amount) : 0), 0);
    sumHost.append(tline(u === '₺' ? 'TL' : u === '$' ? 'Dolar' : 'Euro', 'Beklenen ' + fmt(exp) + ' ' + u, 'Alınan ' + fmt(got) + ' · Kalan ' + fmt(Math.max(0, exp - got))));
  });
  const lateN = active.filter(t => tenantDue(t, mk) && tenantStatus(t, mk) === 'late').length;
  if (lateN) { const w = txt('div', lateN + ' kiracının bu ay kirası gecikti.', 'warning'); w.style.marginTop = '6px'; sumHost.append(w); }
  if (!active.length) sumHost.append(txt('div', 'Henüz kiracı eklenmedi. "+ Kiracı Ekle" ile başlayın.', 'empty'));
  const list = $('rentList'); list.replaceChildren();
  [...new Set(active.map(t => t.prop))].sort((a, b) => a.localeCompare(b, 'tr')).forEach(prop => {
    const card = txt('div', '', 'card'); card.append(txt('div', prop, 'label')); card.lastChild.style.color = 'var(--gold)';
    active.filter(t => t.prop === prop).sort((a, b) => a.unitLabel.localeCompare(b.unitLabel, 'tr')).forEach(t => {
      const el = txt('div', '', 'item'), top = txt('div', '', 'row'), left = txt('div', '');
      left.append(txt('strong', t.name + (t.unitLabel ? ' · ' + t.unitLabel : '')), txt('div', fmt(t.amount) + ' ' + t.cur + ' / ay · her ayın ' + t.day + "'i" + (t.note ? ' · ' + t.note : ''), 'muted'));
      const btns = txt('div', '', 'row'); btns.style.flexDirection = 'column'; btns.style.alignItems = 'stretch'; btns.style.gap = '6px';
      if (!tenantDue(t, mk)) left.append(txt('span', 'Bu ay kira başlamamış', 'badge wait'));
      else {
        const st = tenantStatus(t, mk), p = t.pays[mk];
        const badge = txt('span', st === 'ok' ? 'Ödendi · ' + fmtDay(p.ts) + (num(p.amount) !== t.amount ? ' · ' + fmt(p.amount) + ' ' + t.cur : '') : st === 'late' ? 'Gecikti' : 'Bekleniyor', 'badge ' + st);
        badge.style.marginTop = '6px'; left.append(badge);
        if (st === 'ok') btns.append(button('Geri al', 'small', () => unpayRent(t.id, mk)));
        else btns.append(button('Ödendi', 'in small', () => openRentPay(t.id, mk)));
      }
      btns.append(button('Düzenle', 'small', () => openTenant(t.id)));
      top.append(left, btns); el.append(top); card.append(el);
    });
    list.append(card);
  });
  $('rentOldCard').hidden = !old.length; $('rentOldSummary').textContent = 'Eski kiracılar (' + old.length + ')';
  $('rentOld').replaceChildren(...old.map(t => { const el = txt('div', '', 'item row'), l = txt('div', ''); l.append(txt('strong', t.name), txt('div', t.prop + (t.unitLabel ? ' · ' + t.unitLabel : '') + ' · ' + fmt(t.amount) + ' ' + t.cur, 'muted')); el.append(l, button('Düzenle', 'small', () => openTenant(t.id))); return el; }));
  $('propList').replaceChildren(...[...new Set(state.rent.tenants.map(t => t.prop))].map(p => { const o = document.createElement('option'); o.value = p; return o; }));
}
$('rentMonth').addEventListener('change', renderRent);
function openTenant(id) {
  const t = id ? state.rent.tenants.find(x => x.id === id) : null;
  $('tenantForm').reset(); $('tenantDialog').dataset.id = id || '';
  $('tenantTitle').textContent = t ? 'Kiracıyı düzenle' : 'Yeni kiracı';
  $('tenantDelete').hidden = !t; $('tActiveWrap').hidden = !t;
  $('tName').value = t ? t.name : ''; $('tProp').value = t ? t.prop : ''; $('tUnit').value = t ? t.unitLabel : '';
  $('tAmount').value = t ? t.amount : ''; $('tCur').value = t ? t.cur : '₺'; $('tDay').value = t ? t.day : 5;
  $('tStart').value = t ? t.start : monthKey(Date.now()); $('tNote').value = t ? t.note : ''; $('tActive').checked = t ? t.active : true;
  $('tenantDialog').showModal();
}
$('addTenant').onclick = () => openTenant(null);
$('tenantForm').addEventListener('submit', e => {
  e.preventDefault();
  const amount = Number($('tAmount').value), day = Math.min(31, Math.max(1, Math.round(num($('tDay').value) || 1)));
  if (!positive(amount)) return alert('Kira tutarını gir.');
  const data = { name: $('tName').value.trim(), prop: $('tProp').value.trim() || 'Mülk', unitLabel: $('tUnit').value.trim(), amount, cur: $('tCur').value, day, start: $('tStart').value || monthKey(Date.now()), note: $('tNote').value.trim(), active: $('tActive').checked };
  const id = $('tenantDialog').dataset.id, t = id && state.rent.tenants.find(x => x.id === id);
  if (t) {
    if (t.active && !data.active) data.end = monthKey(Date.now()); // taşındı: bu ay son ay
    else if (data.active) data.end = '';
    Object.assign(t, data);
  } else state.rent.tenants.push(Object.assign({ id: uid(), pays: {} }, data, { active: true }));
  $('tenantDialog').close(); save();
});
$('tenantDelete').onclick = () => {
  const id = $('tenantDialog').dataset.id; if (!confirm('Bu kiracı ve kira geçmişi silinsin mi? (Taşındıysa silmek yerine "hâlâ oturuyor" işaretini kaldırabilirsiniz.)')) return;
  withUndo('Kiracı silindi', () => { state.rent.tenants = state.rent.tenants.filter(x => x.id !== id); save(); }); $('tenantDialog').close();
};
$('rpToSafe').onchange = () => $('rpDrawerWrap').hidden = !$('rpToSafe').checked;
function openRentPay(id, mk) {
  const t = state.rent.tenants.find(x => x.id === id); if (!t) return;
  $('rentPayForm').reset(); $('rpDrawerWrap').hidden = true; renderLabels(); $('rpDrawer').value = state.drawer;
  $('rentPayDialog').dataset.id = id; $('rentPayDialog').dataset.mk = mk;
  $('rentPayTitle').textContent = t.name + ' · ' + monthName(mk) + ' kirası';
  $('rpAmount').value = t.amount;
  const now = Date.now(); $('rpDate').value = toDateInput(monthKey(now) === mk ? now : new Date(+mk.slice(0, 4), +mk.slice(5) - 1, Math.min(t.day, 28), 12).getTime());
  $('rentPayDialog').showModal();
}
$('rentPayForm').addEventListener('submit', e => {
  e.preventDefault();
  const t = state.rent.tenants.find(x => x.id === $('rentPayDialog').dataset.id), mk = $('rentPayDialog').dataset.mk; if (!t) return;
  const amount = Number($('rpAmount').value); if (!positive(amount)) return alert('Tutarı gir.');
  const ts = fromDateInput($('rpDate').value) || Date.now(), pay = { ts, amount, drawer: '', logId: '' };
  if ($('rpToSafe').checked) {
    const k = $('rpDrawer').value; addCash(k, unitCur[t.cur], 'in', amount, 'Kira: ' + t.name + ' · ' + monthName(mk));
    pay.drawer = k; pay.logId = state.safe[k].logs[0].id; // addCash yeni kaydı başa ekler
  }
  t.pays[mk] = pay; $('rentPayDialog').close(); save();
});
function unpayRent(id, mk) {
  const t = state.rent.tenants.find(x => x.id === id); if (!t || !t.pays[mk]) return;
  const p = t.pays[mk];
  withUndo(t.name + ' · ' + monthName(mk) + ' ödemesi geri alındı', () => {
    if (p.drawer && p.logId && state.safe[p.drawer] && state.safe[p.drawer].logs.some(l => l.id === p.logId)) {
      if (adjustCashLog(p.logId, 0, true, p.drawer, '') === false) return false;
    }
    delete t.pays[mk]; save();
  });
}

/* ---------- çanta (sadece takip; hiçbir toplama girmez) ---------- */
const BAG_DRAWER = 'd1';
const BAG_SIGN = { in: 1, out: -1, toSafe: -1, fromSafe: 1, count: 1 };
const BAG_LABEL = { in: 'Çantaya eklendi', out: 'Harcadım', toSafe: 'Kasaya katıldı', fromSafe: 'Kasadan alındı', count: 'Sayım farkı' };
const bagBal = c => state.bag.logs.filter(l => l.cur === c).reduce((a, l) => a + BAG_SIGN[l.type] * num(l.amount), 0);
const bagSorted = () => state.bag.logs.slice().sort((a, b) => (b.ts - a.ts) || (b.created - a.created));
const bagLinked = l => l.safeLogId && hasCashLog(BAG_DRAWER, l.safeLogId);
function renderBag() {
  $('bagCard').hidden = state.drawer !== BAG_DRAWER; if ($('bagCard').hidden) return;
  $('bagCards').replaceChildren(...CUR.map(c => { const el = txt('div', '', 'card'), v = bagBal(c); el.append(txt('div', c === 'try' ? 'TL' : c === 'usd' ? 'Dolar' : 'Euro', 'label'), txt('div', fmt(v) + ' ' + units[c], 'value')); el.lastChild.style.margin = '6px 0 0'; el.lastChild.style.fontSize = '18px'; if (v < -1e-9) el.lastChild.style.color = 'var(--red)'; return el; }));
  $('bagLastCount').textContent = state.bag.lastCount ? 'Son sayım: ' + fmtDate(state.bag.lastCount) : 'Henüz sayım yapılmadı.';
  const list = bagSorted();
  $('bagLogSummary').textContent = 'Çanta hareketleri (' + list.length + ')';
  $('bagLogs').replaceChildren(...(list.length ? list.slice(0, 150).map(l => {
    const sign = BAG_SIGN[l.type] * num(l.amount);
    const el = record(BAG_LABEL[l.type] + (l.note ? ' · ' + l.note : ''), fmtDate(l.ts), (sign < 0 ? '−' : '+') + fmt(Math.abs(sign)) + ' ' + units[l.cur], sign < 0);
    el.append(button('Düzenle', 'small', () => openBag(l.type, l.id))); return el;
  }) : [txt('div', 'Henüz hareket yok.', 'empty')]));
}
function openBag(type, id) {
  const l = id ? state.bag.logs.find(x => x.id === id) : null; if (l) type = l.type;
  $('bagForm').reset(); $('bagDialog').dataset.type = type; $('bagDialog').dataset.id = id || '';
  const k = drawerName(BAG_DRAWER);
  $('bagTitle').textContent = (l ? 'Düzenle · ' : '') + { in: 'Çantaya ekle', out: 'Çantadan harcadım', toSafe: 'Çantadan kasaya kattım', fromSafe: 'Kasadan çantaya aldım', count: 'Sayım farkı' }[type];
  const info = { in: 'Çantadaki para artar. Kasa değişmez.', out: 'Çantadaki para düşer. Kasa değişmez.', toSafe: 'Çantadan düşer, ' + k + ' kasasına eklenir.', fromSafe: k + ' kasasından düşer, çantaya eklenir.', count: 'Akşam sayımında bulunan fark. Sadece silinebilir.' }[type];
  $('bagInfo').textContent = info;
  $('bagCur').value = l ? l.cur : 'try'; $('bagAmount').value = l ? Math.abs(l.amount) : ''; $('bagNote').value = l ? l.note : '';
  $('bagCur').disabled = !!l; $('bagAmount').disabled = type === 'count';
  $('bagForm').querySelector('[type=submit]').hidden = type === 'count';
  $('bagDelete').hidden = !l; $('bagDialog').showModal();
}
document.querySelectorAll('[data-bag]').forEach(b => b.onclick = () => openBag(b.dataset.bag));
$('bagForm').addEventListener('submit', e => {
  e.preventDefault();
  const type = $('bagDialog').dataset.type, id = $('bagDialog').dataset.id, cur = $('bagCur').value, amount = Number($('bagAmount').value), note = $('bagNote').value.trim();
  if (!positive(amount)) return alert('Geçerli miktar gir.');
  const l = id ? state.bag.logs.find(x => x.id === id) : null;
  const have = bagBal(l ? l.cur : cur) + (l ? BAG_SIGN[l.type] * -1 * l.amount : 0); // düzenlemede eski hali hariç bakiye
  if ((type === 'out' || type === 'toSafe') && amount > have + 1e-9) return alert('Çantada yeterli ' + names[l ? l.cur : cur] + ' görünmüyor (' + fmt(have) + ' ' + units[l ? l.cur : cur] + '). Önce "Çantaya ekle" veya akşam sayımı yap.');
  const ok = atomic(() => {
    if (l) {
      if (bagLinked(l) && adjustCashLog(l.safeLogId, amount, false, BAG_DRAWER, safeNote(type, note), true) === false) return false;
      l.amount = amount; l.note = note; return;
    }
    const st = stamp(), log = { id: uid(), cur, type, amount, ts: st.ts, date: st.date, note, safeLogId: '', created: Date.now() };
    if (type === 'toSafe') log.safeLogId = addCash(BAG_DRAWER, cur, 'in', amount, safeNote(type, note), { bagId: log.id }).id;
    if (type === 'fromSafe') {
      if (amount > num(state.safe[BAG_DRAWER][cur]) + 1e-9) { alert(drawerName(BAG_DRAWER) + ' kasasında yeterli ' + names[cur] + ' yok.'); return false; }
      log.safeLogId = addCash(BAG_DRAWER, cur, 'out', amount, safeNote(type, note), { bagId: log.id }).id;
    }
    state.bag.logs.push(log);
  });
  if (ok) $('bagDialog').close();
});
function safeNote(type, note) { return (type === 'toSafe' ? 'Çantadan kasaya' : 'Kasadan çantaya') + (note ? ': ' + note : ''); }
$('bagDelete').onclick = () => {
  const id = $('bagDialog').dataset.id, l = state.bag.logs.find(x => x.id === id); if (!l) return;
  const linked = bagLinked(l);
  if (!confirm('Bu çanta kaydı silinsin mi?' + (linked ? ' ' + drawerName(BAG_DRAWER) + ' kasasındaki bağlı hareket de silinecek.' : ''))) return;
  const ok = withUndo('Çanta kaydı silindi', () => atomic(() => {
    if (linked && adjustCashLog(l.safeLogId, 0, true, BAG_DRAWER, '', true) === false) return false;
    state.bag.logs = state.bag.logs.filter(x => x.id !== id);
  }));
  if (ok) $('bagDialog').close();
};
// Akşam sayımı: sayılan miktar ile olması gereken karşılaştırılır
$('bagCountBtn').onclick = () => {
  $('bagCountForm').reset();
  $('bagCountRows').replaceChildren(...CUR.map(c => {
    const f = txt('label', '', 'field'), sp = txt('span', (c === 'try' ? 'TL' : c === 'usd' ? 'Dolar' : 'Euro') + ' · olması gereken: ' + fmt(bagBal(c)) + ' ' + units[c]);
    const inp = document.createElement('input'); inp.type = 'number'; inp.step = 'any'; inp.min = '0'; inp.inputMode = 'decimal'; inp.id = 'bagCnt_' + c; inp.placeholder = 'Saydığın ' + units[c];
    inp.addEventListener('input', bagCountHint); f.append(sp, inp); return f;
  }));
  bagCountHint(); $('bagCountDialog').showModal();
};
function bagCountDiffs() { return CUR.map(c => { const v = $('bagCnt_' + c).value.trim(); return v === '' ? null : { c, diff: Math.round((num(v) - bagBal(c)) * 100) / 100 }; }).filter(Boolean); }
function bagCountHint() {
  const d = bagCountDiffs();
  $('bagCountHint').textContent = !d.length ? '' : d.map(x => Math.abs(x.diff) < 0.005 ? (units[x.c] + ': tuttu ✓') : (units[x.c] + ': ' + fmt(Math.abs(x.diff)) + ' ' + (x.diff < 0 ? 'eksik' : 'fazla'))).join(' · ') + (d.some(x => Math.abs(x.diff) >= 0.005) ? '. Kaydedersen fark "sayım farkı" olarak yazılır ve bakiye saydığına eşitlenir.' : '');
}
$('bagCountForm').addEventListener('submit', e => {
  e.preventDefault(); const d = bagCountDiffs();
  if (!d.length) return alert('En az bir birim için saydığın miktarı yaz.');
  const note = $('bagCountNote').value.trim(), st = stamp();
  d.filter(x => Math.abs(x.diff) >= 0.005).forEach(x => state.bag.logs.push({ id: uid(), cur: x.c, type: 'count', amount: x.diff, ts: st.ts, date: st.date, note: (x.diff < 0 ? 'eksik çıktı' : 'fazla çıktı') + (note ? ' · ' + note : ''), safeLogId: '', created: Date.now() }));
  state.bag.lastCount = st.ts; $('bagCountDialog').close(); save();
});

/* ---------- kendime ödünç (çekmeceden alınıp geri konan para) ---------- */
function renderLoans() {
  const k = state.drawer, open = openLoans(k), closed = state.loans.filter(l => l.closed && l.drawer === k);
  $('loanCard').hidden = !open.length && !closed.length && !isFatherDrawer(k);
  if ($('loanCard').hidden) return;
  $('loanLabel').textContent = 'Kendime ödünç · ' + drawerName(k) + ' çekmecesinden';
  const ls = loanSums(k);
  $('loanSub').textContent = open.length ? 'Geri konacak: ' + CASH.filter(c => ls[c] > 1e-9).map(c => fmt(ls[c]) + ' ' + units[c]).join(' + ') + ' (≈ ' + tl(loansTl(k)) + ')' : 'Açık ödünç yok. "Kasadan Al" → "Kendime ödünç" ile eklenir.';
  $('loanList').replaceChildren(...open.map(l => {
    const el = txt('div', '', 'item'), top = txt('div', '', 'row'), left = txt('div', '');
    const days = Math.floor((Date.now() - l.ts) / DAY), back = num(l.amount) - loanLeft(l);
    left.append(txt('strong', fmt(loanLeft(l)) + ' ' + units[l.asset] + ' geri konacak'), txt('div', fmtDay(l.ts) + ' · ' + (days <= 0 ? 'bugün' : days + ' gün önce') + ' · Alınan ' + fmt(l.amount) + ' ' + units[l.asset] + (back > 1e-9 ? ' · Geri konan ' + fmt(back) : '') + (l.note ? ' · ' + l.note : ''), 'muted'));
    top.append(left, button('Geri koydum', 'in small', () => openLoan(l.id))); el.append(top); return el;
  }));
  $('loanClosedSummary').textContent = 'Geri konanlar (' + closed.length + ')';
  $('loanClosed').replaceChildren(...(closed.length ? closed.sort((a, b) => b.closedTs - a.closedTs).slice(0, 50).map(l => {
    const el = txt('div', '', 'item row'), left = txt('div', '');
    left.append(txt('strong', fmt(l.amount) + ' ' + units[l.asset] + (l.note ? ' · ' + l.note : '')), txt('div', 'Alındı ' + fmtDay(l.ts) + ' · Geri kondu ' + (l.closedTs ? fmtDay(l.closedTs) : '-'), 'muted'));
    el.append(left, button('Düzenle', 'small', () => openLoan(l.id))); return el;
  }) : [txt('div', 'Henüz yok.', 'empty')]));
}
function openLoan(id) {
  const l = state.loans.find(x => x.id === id); if (!l) return;
  $('loanDialog').dataset.id = id; $('loanForm').reset();
  $('loanTitle').textContent = 'Ödünç · ' + drawerName(l.drawer);
  $('loanInfo').textContent = fmtDay(l.ts) + ' tarihinde ' + fmt(l.amount) + ' ' + units[l.asset] + ' alındı' + (l.note ? ' (' + l.note + ')' : '') + '. Kalan: ' + fmt(loanLeft(l)) + ' ' + units[l.asset] + '. Geri koyduğunda para ' + drawerName(l.drawer) + ' çekmecesine eklenir; başka çekmece değişmez.';
  $('loanAmount').value = loanLeft(l) || ''; $('loanDate').value = toDateInput(Date.now());
  $('loanAmount').disabled = l.closed; $('loanForm').querySelector('[type=submit]').hidden = l.closed;
  $('loanDialog').showModal();
}
$('loanForm').addEventListener('submit', e => {
  e.preventDefault(); const l = state.loans.find(x => x.id === $('loanDialog').dataset.id); if (!l || l.closed) return;
  const amount = Number($('loanAmount').value), left = loanLeft(l);
  if (!positive(amount)) return alert('Geçerli miktar gir.');
  if (amount > left + 1e-9) return alert('Kalan ödünçten (' + fmt(left) + ' ' + units[l.asset] + ') fazla girilemez.');
  const ts = fromDateInput($('loanDate').value) || Date.now();
  const log = addCash(l.drawer, l.asset, 'in', amount, 'Ödünç geri kondu' + (l.note ? ': ' + l.note : ''), { loanId: l.id });
  l.returns.push({ id: uid(), amount, ts, date: fmtDate(ts), logId: log.id });
  if (loanLeft(l) <= 1e-9) { l.closed = true; l.closedTs = ts; }
  $('loanDialog').close(); save();
});
$('loanDelete').onclick = () => {
  const id = $('loanDialog').dataset.id, l = state.loans.find(x => x.id === id); if (!l) return;
  if (!confirm('Bu ödünç kaydı ve ona bağlı kasa hareketleri silinsin mi? ' + drawerName(l.drawer) + ' çekmecesi, ödünç hiç alınmamış gibi düzeltilir.')) return;
  const ok = withUndo('Ödünç kaydı silindi', () => atomic(() => {
    for (const r of l.returns) if (hasCashLog(l.drawer, r.logId) && adjustCashLog(r.logId, 0, true, l.drawer, '', true) === false) return false;
    if (hasCashLog(l.drawer, l.logId) && adjustCashLog(l.logId, 0, true, l.drawer, '', true) === false) return false;
    state.loans = state.loans.filter(x => x.id !== id);
  }));
  if (ok) $('loanDialog').close();
};

/* ---------- müşteri hesabı (dolar bakiye: müşterinin bana borcu) ---------- */
const musBalance = () => state.musteri.logs.reduce((a, l) => a + (l.type === 'borc' ? 1 : -1) * num(l.amount), 0);
const musSorted = () => state.musteri.logs.slice().sort((a, b) => (b.ts - a.ts) || (b.created - a.created));
const sameName = (a, b) => !!a && !!b && a.trim().toLocaleLowerCase('tr-TR') === b.trim().toLocaleLowerCase('tr-TR');
function renderMusteri() {
  $('musLabel').textContent = musName() + ' · hesap';
  const b = musBalance(); $('musBalance').textContent = fmt(b) + ' $'; $('musBalance').style.color = b < 0 ? 'var(--red)' : 'var(--gold)';
  const q = $('musSearch').value.trim().toLocaleLowerCase('tr-TR');
  let run = 0; const after = {};
  musSorted().reverse().forEach(l => { run += (l.type === 'borc' ? 1 : -1) * l.amount; after[l.id] = run; });
  const list = musSorted().filter(l => matches(q, l.who, l.note, fmtDay(l.ts), fmt(l.amount), l.type === 'borc' ? 'borç mal' : 'ödeme'));
  $('musLogs').replaceChildren();
  list.slice(0, 150).forEach(l => {
    const title = l.type === 'borc' ? 'Borç eklendi' + (l.note ? ' · ' + l.note : '') : 'Ödeme geldi' + (l.who ? ' · ' + l.who + ' aldı' : '') + (l.note ? ' · ' + l.note : '');
    const meta = fmtDay(l.ts) + ' · Bakiye: ' + fmt(after[l.id]) + ' $' + (l.cariLogId && state.cari.logs.some(c => c.id === l.cariLogId) ? ' · ' + cariName() + ' hesabına da eklendi' : '');
    const el = record(title, meta, (l.type === 'borc' ? '+' : '−') + fmt(l.amount) + ' $', l.type !== 'borc');
    el.append(button('Düzenle', 'small', () => openMus(l.type, l.id))); $('musLogs').append(el);
  });
  limitNote($('musLogs'), 150, list.length);
  if (!list.length) $('musLogs').append(txt('div', q ? 'Aramaya uyan kayıt yok.' : 'Henüz kayıt yok.', 'empty'));
}
function musWhoOptions() {
  const names = [cariPerson(), ...state.musteri.logs.map(l => l.who)].filter(Boolean);
  $('musWhoList').replaceChildren(...[...new Set(names)].map(n => { const o = document.createElement('option'); o.value = n; return o; }));
}
function updateMusLink() { // ödemeyi cari kişisi aldıysa onun bakiyesine de ekleme seçeneği
  const show = $('musDialog').dataset.type === 'odeme';
  $('musLinkWrap').hidden = !show;
  $('musLinkText').textContent = cariPerson() + ' aldıysa: ' + cariName() + ' hesabına da ekle (' + cariPerson() + '\'daki bakiye artar)';
}
function openMus(type, id) {
  const l = id ? state.musteri.logs.find(x => x.id === id) : null;
  if (l) type = l.type;
  $('musForm').reset(); $('musDialog').dataset.type = type; $('musDialog').dataset.id = id || '';
  $('musTitle').textContent = (l ? 'Düzenle · ' : '') + (type === 'borc' ? musName() + ' · borç ekle (mal gönderdim)' : musName() + ' · ödeme geldi');
  $('musInfo').textContent = 'Şu anki bakiye: ' + fmt(musBalance()) + ' $' + (type === 'borc' ? ' → borç eklenince artar.' : ' → ödeme girilince düşer.');
  $('musWhoWrap').hidden = type !== 'odeme'; musWhoOptions(); updateMusLink();
  $('musAmount').value = l ? l.amount : ''; $('musDate').value = toDateInput(l ? l.ts : Date.now());
  $('musWho').value = l ? l.who : ''; $('musNote').value = l ? l.note : '';
  $('musLink').checked = l ? !!(l.cariLogId && state.cari.logs.some(c => c.id === l.cariLogId)) : false;
  $('musDelete').hidden = !l; $('musDialog').showModal();
}
$('musWho').addEventListener('input', () => { if (!$('musDialog').dataset.id) $('musLink').checked = sameName($('musWho').value, cariPerson()); });
$('musDebtBtn').onclick = () => openMus('borc'); $('musPayBtn').onclick = () => openMus('odeme');
$('musSearch').addEventListener('input', renderMusteri);
// Bağlı cari kaydı: cari hesabına "müşteriden tahsilat" olarak eklenir
function cariPlaceFor(l) { return musName() + ' ödemesi' + (l.who ? ' · ' + l.who + ' aldı' : '') + ' · ' + fmtDay(l.ts) + (l.note ? ' · ' + l.note : ''); }
function addLinkedCari(l) {
  state.cari.usd = num(state.cari.usd) + l.amount;
  const c = Object.assign({ id: uid(), mode: 'tahsilat', amount: l.amount, unit: '$', after: state.cari.usd, customer: musName(), place: cariPlaceFor(l), musId: l.id }, stamp());
  state.cari.logs.unshift(c); l.cariLogId = c.id;
}
$('musForm').addEventListener('submit', e => {
  e.preventDefault();
  const type = $('musDialog').dataset.type, id = $('musDialog').dataset.id, amount = Number($('musAmount').value);
  if (!positive(amount)) return alert('Geçerli tutar gir.');
  const ts = fromDateInput($('musDate').value) || Date.now(), who = type === 'odeme' ? $('musWho').value.trim() : '', note = $('musNote').value.trim(), link = type === 'odeme' && $('musLink').checked;
  const ok = atomic(() => {
    let l = id ? state.musteri.logs.find(x => x.id === id) : null;
    if (!l) { l = { id: uid(), type, amount, ts, date: fmtDate(ts), who, note, cariLogId: '', created: Date.now() }; state.musteri.logs.push(l); }
    else Object.assign(l, { amount, ts: fromDateInput($('musDate').value, l.ts) || l.ts, who, note }), l.date = fmtDate(l.ts);
    const linked = l.cariLogId && state.cari.logs.some(c => c.id === l.cariLogId);
    if (link && !linked) addLinkedCari(l);
    else if (link && linked) { if (adjustCari(l.cariLogId, amount, false, { customer: musName(), place: cariPlaceFor(l) }, true) === false) return false; }
    else if (!link && linked) { if (adjustCari(l.cariLogId, 0, true, null, true) === false) return false; l.cariLogId = ''; }
    else l.cariLogId = '';
  });
  if (ok) $('musDialog').close();
});
$('musDelete').onclick = () => {
  const id = $('musDialog').dataset.id, l = state.musteri.logs.find(x => x.id === id); if (!l) return;
  const linked = l.cariLogId && state.cari.logs.some(c => c.id === l.cariLogId);
  if (!confirm('Bu kayıt silinsin mi?' + (linked ? ' ' + cariName() + ' hesabındaki bağlı tahsilat da silinecek.' : ''))) return;
  const ok = withUndo('Müşteri kaydı silindi', () => atomic(() => {
    if (linked && adjustCari(l.cariLogId, 0, true, null, true) === false) return false;
    state.musteri.logs = state.musteri.logs.filter(x => x.id !== id);
  }));
  if (ok) $('musDialog').close();
};

/* ---------- varlık grafiği ---------- */
function shortTl(x) { const a = Math.abs(x); return a >= 1e6 ? fmt(x / 1e6, 2) + ' Mn' : a >= 1e3 ? fmt(x / 1e3, 0) + ' bin' : fmt(x, 0); }
function renderChart() {
  const host = $('chartBody'); host.replaceChildren();
  let pts = state.history.slice();
  if (pts.length && pts.length > 60) { const byM = {}; pts.forEach(p => byM[p.d.slice(0, 7)] = p); pts = Object.values(byM); }
  if (pts.length < 2) { host.append(txt('div', 'Grafik, uygulamayı açtığınız her gün kendiliğinden bir kayıt ekler. ' + (pts.length ? 'İlk kayıt alındı (' + pts[0].d.split('-').reverse().join('.') + ' · ≈ ' + tl(pts[0].all) + '). ' : '') + 'Birkaç gün sonra çizgi oluşmaya başlar.', 'empty')); return; }
  const W = 600, H = 230, L = 62, R = 12, T = 12, B = 30;
  const top = Math.max(...pts.map(p => p.all));
  // Çok küçük kalan çizgiler grafiği ezmesin diye yalnızca toplamın %5'inden büyük olanlar çizilir
  const series = [{ k: 'all', c: '#f59e0b', n: 'Genel toplam' }, { k: 'd1', c: '#34d399', n: drawerName('d1') }, { k: 'd2', c: '#60a5fa', n: drawerName('d2') }]
    .filter(s => s.k === 'all' || Math.max(...pts.map(p => p[s.k])) > top * 0.05)
    .filter(s => s.k === 'all' || pts.some(p => Math.abs(p[s.k] - p.all) > top * 0.01));
  const vals = pts.flatMap(p => series.map(s => p[s.k])); let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 1; lo = Math.max(0, lo - 1); } const pad2 = (hi - lo) * 0.08; hi += pad2; lo = Math.max(0, lo - pad2);
  const x = i => L + (W - L - R) * (i / (pts.length - 1)), y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  const el = (tag, at, text) => { const e = document.createElementNS(ns, tag); for (const k in at) e.setAttribute(k, at[k]); if (text != null) e.textContent = text; svg.append(e); return e; };
  for (let i = 0; i <= 3; i++) { const v = lo + (hi - lo) * i / 3, yy = y(v); el('line', { x1: L, x2: W - R, y1: yy, y2: yy, stroke: '#263147', 'stroke-width': 1 }); el('text', { x: L - 8, y: yy + 4, 'text-anchor': 'end', fill: '#94a3b8', 'font-size': 12 }, shortTl(v)); }
  const lab = p => { const [yy, mm, dd] = p.d.split('-'); return pts.length > 60 || state.history.length > 60 ? mm + '.' + yy.slice(2) : dd + '.' + mm; };
  [0, Math.floor((pts.length - 1) / 2), pts.length - 1].forEach(i => el('text', { x: x(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle', fill: '#94a3b8', 'font-size': 12 }, lab(pts[i])));
  series.forEach(s => { el('polyline', { points: pts.map((p, i) => x(i) + ',' + y(p[s.k])).join(' '), fill: 'none', stroke: s.c, 'stroke-width': s.k === 'all' ? 3 : 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }); const i = pts.length - 1; el('circle', { cx: x(i), cy: y(pts[i][s.k]), r: 4, fill: s.c }); });
  host.append(svg);
  const lg = txt('div', '', 'legend'); series.forEach(s => { const it = txt('span', s.n); const dot = document.createElement('i'); dot.style.background = s.c; it.prepend(dot); lg.append(it); }); host.append(lg);
  const first = pts[0].all, last = pts[pts.length - 1].all, ch = last - first;
  host.append(txt('div', 'Dönem değişimi: ' + (ch >= 0 ? '+' : '−') + tl(Math.abs(ch)) + (first ? ' (' + (ch >= 0 ? '+' : '−') + fmt(Math.abs(ch / first * 100), 1) + '%)' : '') + ' · Kur değişimleri de etkiler.', 'muted'));
}

/* ---------- gezinme ---------- */
document.querySelectorAll('[data-drawer]').forEach(b => b.onclick = () => { state.drawer = b.dataset.drawer; save(); });
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
  activeTab = b.dataset.tab; ['safe', 'cari', 'musteri', 'debt', 'rent', 'report'].forEach(t => $(t + 'Tab').hidden = t !== activeTab);
  document.querySelectorAll('[data-tab]').forEach(n => n.classList.toggle('active', n.dataset.tab === activeTab)); render(); window.scrollTo(0, 0);
});
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).close());
$('safeSearch').addEventListener('input', renderSafe); $('cariSearch').addEventListener('input', renderCari); $('reportMonth').addEventListener('change', renderReport);

function connectivity() { $('offline').textContent = navigator.onLine ? 'Çevrimdışı hazır' : 'Çevrimdışı'; $('offline').style.color = navigator.onLine ? 'var(--green)' : 'var(--gold)'; }
window.addEventListener('online', connectivity); window.addEventListener('offline', connectivity); connectivity();

render();
try { sessionStorage.removeItem('ek_heal'); } catch (e) {}
if (!S().named && !loadFailed) openSettings(true);
else if (!S().v6seen && !loadFailed) openSettings('v6');
if (!loadFailed && (!state.rates.updated || Date.now() - state.rates.updated > 3600000)) fetchRates(false);

/* ---------- güncelleme (service worker) ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !document.querySelector('dialog[open]')) { reloaded = true; location.reload(); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => { $('offline').textContent = 'Önbellek kurulamadı'; }));
}
