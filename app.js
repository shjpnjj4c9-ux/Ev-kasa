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
const APP_VERSION = 2;
const KEY = 'ev_kasa_data_v2';
const LEGACY_KEYS = [atob('c2FiYW5fZGVuaXpfa2FzYV92MQ==')]; // 1. sürümün kayıt anahtarı
const DRAWERS = ['d1', 'd2'];
const [OLD1, OLD2, OLDC] = JSON.parse(atob('WyJzYWJhbiIsImJhYmFtIiwibWlyYW4iXQ==')); // 1. sürümdeki alan adları (eski yedekler için)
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
const defaultSettings = () => ({ drawerNames: { d1: '', d2: '' }, cariName: '', cariPerson: '', debtTitle: '', initials: '', named: false, lastBackup: 0 });
const emptyState = () => ({ version: APP_VERSION, drawer: 'd1', safe: { d1: emptyDrawer(), d2: emptyDrawer() }, cari: { usd: 0, eur: 0, try: 0, logs: [] }, debts: [], rates: { usd: 0, eur: 0, g24: 0, g22: 0, updated: 0, source: '' }, settings: defaultSettings() });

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
    note: String(d.note || ''), closed: !!d.closed, closedTs: num(d.closedTs),
    payments: Array.isArray(d.payments) ? d.payments.map(p => ({ id: p.id || uid(), ts: num(p.ts) || parseTr(p.date), date: p.date || '', amount: num(p.amount), note: String(p.note || '') })) : []
  };
}
function looksValid(s) {
  if (!s || typeof s !== 'object' || !s.safe || typeof s.safe !== 'object') return false;
  const a = s.safe.d1 || s.safe[OLD1], b = s.safe.d2 || s.safe[OLD2];
  return [a, b].every(d => d && typeof d === 'object' && Array.isArray(d.logs) && Array.isArray(d.g22));
}
// Eski (1. sürüm) ve yeni veriyi aynı biçime çevirir. Hiçbir kaydı silmez.
function migrate(s) {
  if (!looksValid(s)) throw new Error('Kayıt biçimi tanınmadı');
  const out = emptyState();
  const src = { d1: s.safe.d1 || s.safe[OLD1], d2: s.safe.d2 || s.safe[OLD2] };
  DRAWERS.forEach(k => {
    const from = src[k], d = out.safe[k];
    CASH.forEach(c => d[c] = num(from[c]));
    d.g22 = from.g22.map(g => ({ id: g.id || uid(), title: String(g.title || 'Altın'), qty: String(g.qty || '1 Adet'), grams: num(g.grams) }));
    d.logs = from.logs.map(fixLog);
  });
  const dr = s.drawer === OLD1 ? 'd1' : s.drawer === OLD2 ? 'd2' : s.drawer;
  out.drawer = DRAWERS.includes(dr) ? dr : 'd1';
  const cari = s.cari || s[OLDC] || {};
  CUR.forEach(c => out.cari[c] = num(cari[c]));
  out.cari.logs = Array.isArray(cari.logs) ? cari.logs.map(fixLog) : [];
  out.debts = Array.isArray(s.debts) ? s.debts.map(fixDebt) : [];
  if (s.rates && typeof s.rates === 'object') ['usd', 'eur', 'g24', 'g22', 'updated'].forEach(k => out.rates[k] = num(s.rates[k]));
  if (s.rates && s.rates.source) out.rates.source = String(s.rates.source);
  if (s.settings && typeof s.settings === 'object') {
    const st = s.settings, o = out.settings;
    if (st.drawerNames) DRAWERS.forEach(k => o.drawerNames[k] = String(st.drawerNames[k] || ''));
    ['cariName', 'cariPerson', 'debtTitle', 'initials'].forEach(k => o[k] = String(st[k] || ''));
    o.named = !!st.named; o.lastBackup = num(st.lastBackup);
  }
  return out;
}

/* ---------- yükleme / kaydetme ---------- */
let state = emptyState();
let loadFailed = false;
(function load() {
  try {
    let raw = localStorage.getItem(KEY), legacy = null;
    if (!raw) for (const k of LEGACY_KEYS) { const r = localStorage.getItem(k); if (r) { raw = r; legacy = k; break; } }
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
    const v = sel.value; sel.replaceChildren(...DRAWERS.map(k => { const o = txt('option', drawerName(k)); o.value = k; return o; }));
    sel.value = DRAWERS.includes(v) ? v : state.drawer;
  });
  $('tabCari').textContent = cariName(); $('tabDebt').textContent = debtTitle();
  $('cariLabel').textContent = cariName() + ' · ' + cariPerson();
  $('cariOdemeBtn').textContent = '+ ' + cariPerson() + ' adına ödeme yaptım';
  $('cariTeslimBtn').textContent = '− ' + cariPerson() + ' para gönderdi (bakiyeden düş)';
}

function renderBackupBanner() {
  const lb = S().lastBackup, hasData = DRAWERS.some(k => state.safe[k].logs.length) || state.cari.logs.length || state.debts.length;
  const days = lb ? Math.floor((Date.now() - lb) / DAY) : null;
  $('lastBackupInfo').textContent = lb ? 'Son yedek: ' + fmtDate(lb) + ' (' + (days === 0 ? 'bugün' : days + ' gün önce') + ')' : 'Bu sürümde henüz yedek alınmadı.';
  const show = hasData && (!lb || days >= 7);
  $('backupBanner').hidden = !show;
  if (show) $('backupBannerText').textContent = lb ? 'Son yedeğin ' + days + ' gün önce alındı. Haftada bir yedek almanı öneririm.' : 'Henüz yedek almadın. Verilerin sadece bu telefonda duruyor.';
}

function renderTotal(d) {
  const v = drawerValue(d), total = sum(v);
  $('totalLabel').textContent = 'Toplam varlık · ' + drawerName(state.drawer);
  $('totalThis').textContent = '≈ ' + tl(total);
  const host = $('totalBreak'); host.replaceChildren();
  [['usd', 'Dolar'], ['eur', 'Euro'], ['try', 'TL'], ['g24', '24 ayar'], ['g22', '22 ayar']].forEach(([k, n]) => { if (v[k] > 0) host.append(txt('div', n + ': ' + tl(v[k]))); });
  const all = DRAWERS.reduce((a, k) => a + sum(drawerValue(state.safe[k])), 0);
  $('totalAll').textContent = 'İki çekmece toplamı: ≈ ' + tl(all);
  const r = state.rates, miss = DRAWERS.flatMap(k => missingRates(state.safe[k]));
  const warn = [];
  if (miss.length) warn.push('Kuru girilmemiş: ' + [...new Set(miss)].join(', ') + '. "Kurlar" düğmesinden güncelle.');
  if (r.updated && Date.now() - r.updated > DAY) warn.push('Kurlar ' + fmtDate(r.updated) + ' tarihli, güncel olmayabilir.');
  $('ratesWarn').textContent = warn.join(' ');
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
  const list = d.logs.filter(l => matches(q, l.note, l.date, assetLabel[l.asset] || l.asset, fmt(l.amount)));
  $('safeLogs').replaceChildren();
  list.slice(0, 100).forEach(l => {
    const el = record(String(l.note || l.asset || 'Kasa işlemi'), String(l.date || '') + ' · Kalan: ' + fmt(l.after) + ' ' + String(l.unit || ''), (l.type === 'out' ? '−' : '+') + fmt(l.amount) + ' ' + String(l.unit || ''), l.type === 'out');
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
  body.append(txt('div', debtTitle(), 'label')); body.lastChild.style.margin = '16px 0 4px';
  const drow = [];
  ['$', '€', '₺'].forEach(u => {
    const given = state.debts.filter(d => d.unit === u && d.ts && monthKey(d.ts) === mk).reduce((s, d) => s + d.amount, 0);
    const got = state.debts.filter(d => d.unit === u).reduce((s, d) => s + d.payments.filter(p => p.ts && monthKey(p.ts) === mk).reduce((a, p) => a + p.amount, 0), 0);
    if (given || got) drow.push([u, { t: fmt(given), cls: 'neg' }, { t: fmt(got), cls: 'pos' }]);
  });
  if (drow.length) body.append(table(['Birim', 'Verilen', 'Tahsil edilen'], drow)); else body.append(txt('div', 'Bu ay borç hareketi yok.', 'empty'));
  const undated = DRAWERS.reduce((a, k) => a + state.safe[k].logs.filter(l => !l.ts).length, 0);
  if (undated) body.append(txt('div', undated + ' eski kaydın tarihi okunamadığı için rapora girmedi.', 'muted'));
}

let activeTab = 'safe';
function render() {
  renderLabels(); renderBackupBanner();
  if (activeTab === 'safe') renderSafe();
  if (activeTab === 'cari') renderCari();
  if (activeTab === 'debt') renderDebts();
  if (activeTab === 'report') renderReport();
}

/* ---------- kasa işlemleri ---------- */
let active = { asset: 'usd', type: 'in' };
function openTx(asset, type) { active = { asset, type }; $('txTitle').textContent = (type === 'out' ? 'Kasadan çıkış: ' : 'Kasaya ekle: ') + names[asset]; $('txForm').reset(); preview(); $('transaction').showModal(); }
function preview() { const old = num(state.safe[state.drawer][active.asset]), v = num($('txAmount').value); $('txPreview').textContent = 'Kasada: ' + fmt(old) + ' ' + units[active.asset] + ' → Kalacak: ' + fmt(old + (active.type === 'out' ? -v : v)) + ' ' + units[active.asset]; }
$('txAmount').addEventListener('input', preview);
function addCash(drawerKey, asset, type, amount, note) {
  const d = state.safe[drawerKey];
  d[asset] = num(d[asset]) + (type === 'in' ? amount : -amount);
  d.logs.unshift(Object.assign({ id: uid(), asset: asset.toUpperCase(), type, amount, unit: units[asset], after: d[asset], note }, stamp()));
}
$('txForm').addEventListener('submit', e => {
  e.preventDefault(); const amount = Number($('txAmount').value), d = state.safe[state.drawer];
  if (!positive(amount)) return alert('Pozitif tutar gir.');
  if (active.type === 'out' && amount > num(d[active.asset]) + 1e-9) return alert('Kasadaki miktardan fazla çıkış yapamazsın.');
  addCash(state.drawer, active.asset, active.type, amount, $('txNote').value.trim() || (active.type === 'in' ? 'Kasaya eklendi' : 'Kasadan alındı'));
  $('transaction').close(); save();
});
function editCashLog(id) {
  const l = state.safe[state.drawer].logs.find(x => x.id === id);
  if (!l || !['USD', 'EUR', 'TRY', 'G24'].includes(l.asset)) return;
  $('editCashTitle').textContent = 'Kasa kaydını düzenle · ' + (assetLabel[l.asset] || l.asset);
  $('editCashAmount').value = l.amount; $('editCashNote').value = l.note || '';
  $('editCashDialog').dataset.id = id; $('editCashDialog').showModal();
}
function adjustCashLog(id, newAmount, remove) {
  const d = state.safe[state.drawer], idx = d.logs.findIndex(x => x.id === id);
  if (idx < 0) return false;
  const l = d.logs[idx], asset = l.asset.toLowerCase();
  if (!CASH.includes(asset)) return false;
  const sign = l.type === 'out' ? -1 : 1, delta = (remove ? 0 : sign * newAmount) - sign * num(l.amount);
  if (num(d[asset]) + delta < -1e-7) { alert('Bu değişiklik kasa bakiyesini eksiye düşürüyor.'); return false; }
  d[asset] = Math.max(0, num(d[asset]) + delta);
  d.logs.slice(0, idx).forEach(x => { if (x.asset === l.asset) x.after = num(x.after) + delta; }); // yeni kayıtlar başta
  if (remove) d.logs.splice(idx, 1);
  else { l.amount = newAmount; l.note = $('editCashNote').value.trim() || 'Açıklama yok'; l.after = num(l.after) + delta; }
  save(); return true;
}
$('editCashForm').addEventListener('submit', e => { e.preventDefault(); const amount = Number($('editCashAmount').value); if (!positive(amount)) return alert('Pozitif tutar gir.'); if (adjustCashLog($('editCashDialog').dataset.id, amount, false)) $('editCashDialog').close(); });
$('deleteCashLog').onclick = () => { if (!confirm('Bu kasa hareketini kalıcı olarak silmek istiyor musun? Bakiye buna göre düzeltilecek.')) return; if (adjustCashLog($('editCashDialog').dataset.id, 0, true)) $('editCashDialog').close(); };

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
  if (!confirm('Bu altın kalemini kasadan çıkarmak istiyor musun?')) return;
  d.g22 = d.g22.filter(x => x.id !== id);
  d.logs.unshift(Object.assign({ id: uid(), asset: '22 AYAR', type: 'out', amount: num(item.grams), unit: 'gr', after: g22Sum(d), note: item.title + ' çıkarıldı' }, stamp()));
  save();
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
function adjustCari(id, newAmount, remove) {
  const logs = state.cari.logs, idx = logs.findIndex(x => x.id === id); if (idx < 0) return false;
  const l = logs[idx], c = unitCur[l.unit]; if (!c) return false;
  const sign = l.mode === 'teslim' ? -1 : 1, delta = (remove ? 0 : sign * newAmount) - sign * num(l.amount);
  state.cari[c] = num(state.cari[c]) + delta;
  logs.slice(0, idx).forEach(x => { if (x.unit === l.unit) x.after = num(x.after) + delta; });
  if (remove) logs.splice(idx, 1);
  else { l.amount = newAmount; l.after = num(l.after) + delta; l.customer = $('cariEditCustomer').value.trim() || 'Belirtilmedi'; l.place = $('cariEditPlace').value.trim() || '-'; }
  save(); return true;
}
$('cariEditForm').addEventListener('submit', e => { e.preventDefault(); const a = Number($('cariEditAmount').value); if (!positive(a)) return alert('Pozitif tutar gir.'); if (adjustCari($('cariEditDialog').dataset.id, a, false)) $('cariEditDialog').close(); });
$('cariDelete').onclick = () => { if (!confirm('Bu cari kaydını kalıcı olarak silmek istiyor musun? Bakiye buna göre düzeltilecek.')) return; if (adjustCari($('cariEditDialog').dataset.id, 0, true)) $('cariEditDialog').close(); };

/* ---------- borçlar ---------- */
$('debtFromSafe').onchange = () => $('debtDrawerWrap').hidden = !$('debtFromSafe').checked;
$('payToSafe').onchange = () => $('payDrawerWrap').hidden = !$('payToSafe').checked;
$('addDebt').onclick = () => { $('debtForm').reset(); $('debtDrawerWrap').hidden = true; renderLabels(); $('debtDrawer').value = state.drawer; $('debtDialog').showModal(); };
$('debtForm').addEventListener('submit', e => {
  e.preventDefault(); const amount = Number($('debtAmount').value); if (!positive(amount)) return alert('Geçerli tutar gir.');
  const unit = $('debtCurrency').value, person = $('debtPerson').value.trim();
  if ($('debtFromSafe').checked) {
    const k = $('debtDrawer').value, c = unitCur[unit];
    if (amount > num(state.safe[k][c]) + 1e-9) return alert(drawerName(k) + ' kasasında yeterli ' + names[c] + ' yok.');
    addCash(k, c, 'out', amount, 'Borç verildi: ' + person);
  }
  state.debts.unshift(Object.assign({ id: uid(), person, amount, unit, note: $('debtNote').value.trim(), closed: false, closedTs: 0, payments: [] }, stamp()));
  $('debtDialog').close(); save();
});
function openPay(id) {
  const d = state.debts.find(x => x.id === id); if (!d) return;
  $('payForm').reset(); $('payDrawerWrap').hidden = true; renderLabels(); $('payDrawer').value = state.drawer;
  $('payDialog').dataset.id = id; $('payTitle').textContent = 'Tahsilat · ' + d.person;
  $('payInfo').textContent = 'Toplam ' + fmt(d.amount) + ' ' + d.unit + ' · Kalan ' + fmt(debtLeft(d)) + ' ' + d.unit;
  $('payAmount').value = debtLeft(d); $('payDialog').showModal();
}
$('payForm').addEventListener('submit', e => {
  e.preventDefault(); const d = state.debts.find(x => x.id === $('payDialog').dataset.id); if (!d) return;
  const amount = Number($('payAmount').value), left = debtLeft(d);
  if (!positive(amount)) return alert('Geçerli tutar gir.');
  if (amount > left + 1e-9) return alert('Kalan borçtan (' + fmt(left) + ' ' + d.unit + ') fazla tahsilat girilemez.');
  const note = $('payNote').value.trim();
  d.payments.push(Object.assign({ id: uid(), amount, note }, stamp()));
  if ($('payToSafe').checked) addCash($('payDrawer').value, unitCur[d.unit], 'in', amount, 'Borç tahsilatı: ' + d.person);
  if (debtLeft(d) <= 1e-9) { d.closed = true; d.closedTs = Date.now(); }
  $('payDialog').close(); save();
  if (d.closed) alert(d.person + ' borcunu tamamen ödedi. Kayıt "Kapanan borçlar" bölümüne taşındı.');
});
function editDebt(id) {
  const d = state.debts.find(x => x.id === id); if (!d) return;
  $('debtEditDialog').dataset.id = id; $('debtEditPerson').value = d.person; $('debtEditAmount').value = d.amount; $('debtEditNote').value = d.note || '';
  const host = $('debtEditPays'); host.replaceChildren();
  d.payments.forEach(p => {
    const row = txt('div', '', 'pay'); row.append(txt('span', (p.date || '') + ' · +' + fmt(p.amount) + ' ' + d.unit + (p.note ? ' · ' + p.note : '')));
    row.append(button('Sil', 'out small', () => {
      if (!confirm('Bu tahsilat kaydı silinsin mi?')) return;
      d.payments = d.payments.filter(x => x.id !== p.id);
      if (debtLeft(d) > 1e-9) { d.closed = false; d.closedTs = 0; }
      save(); editDebt(id);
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
  const shouldClose = debtLeft(d) <= 1e-9;
  if (shouldClose && !d.closed) { d.closed = true; d.closedTs = Date.now(); }
  if (!shouldClose) { d.closed = false; d.closedTs = 0; }
  $('debtEditDialog').close(); save();
});
$('debtDelete').onclick = () => {
  const id = $('debtEditDialog').dataset.id; if (!confirm('Bu borç ve tahsilat geçmişi tamamen silinsin mi? Kasa hareketleri değişmez.')) return;
  state.debts = state.debts.filter(x => x.id !== id); $('debtEditDialog').close(); save();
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
  r.usd = num($('rUsd').value); r.eur = num($('rEur').value); r.g24 = num($('rG24').value); r.g22 = num($('rG22').value);
  r.updated = Date.now(); r.source = 'elle'; $('ratesDialog').close(); save();
});

/* ---------- ayarlar ---------- */
function openSettings(intro) {
  const s = S(); $('settingsIntro').hidden = !intro;
  $('sD1').value = s.drawerNames.d1; $('sD2').value = s.drawerNames.d2; $('sCari').value = s.cariName; $('sPerson').value = s.cariPerson; $('sDebt').value = s.debtTitle; $('sInit').value = s.initials;
  $('settingsDialog').showModal();
}
$('settingsOpen').onclick = () => openSettings(false);
$('settingsForm').addEventListener('submit', e => {
  e.preventDefault(); const s = S();
  s.drawerNames.d1 = $('sD1').value.trim(); s.drawerNames.d2 = $('sD2').value.trim(); s.cariName = $('sCari').value.trim(); s.cariPerson = $('sPerson').value.trim(); s.debtTitle = $('sDebt').value.trim(); s.initials = $('sInit').value.trim().toLocaleUpperCase('tr-TR');
  s.named = true; $('settingsDialog').close(); save();
});

/* ---------- yedek ---------- */
function openBackup() { renderBackupBanner(); $('backupDialog').showModal(); }
$('backupOpen').onclick = openBackup; $('backupBannerBtn').onclick = openBackup;
$('downloadBackup').onclick = () => {
  S().lastBackup = Date.now(); save();
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = 'ev-kasa-yedek-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000); renderBackupBanner();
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

/* ---------- gezinme ---------- */
document.querySelectorAll('[data-drawer]').forEach(b => b.onclick = () => { state.drawer = b.dataset.drawer; save(); });
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
  activeTab = b.dataset.tab; ['safe', 'cari', 'debt', 'report'].forEach(t => $(t + 'Tab').hidden = t !== activeTab);
  document.querySelectorAll('[data-tab]').forEach(n => n.classList.toggle('active', n.dataset.tab === activeTab)); render(); window.scrollTo(0, 0);
});
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).close());
$('safeSearch').addEventListener('input', renderSafe); $('cariSearch').addEventListener('input', renderCari); $('reportMonth').addEventListener('change', renderReport);

function connectivity() { $('offline').textContent = navigator.onLine ? 'Çevrimdışı hazır' : 'Çevrimdışı'; $('offline').style.color = navigator.onLine ? 'var(--green)' : 'var(--gold)'; }
window.addEventListener('online', connectivity); window.addEventListener('offline', connectivity); connectivity();

render();
try { sessionStorage.removeItem('ek_heal'); } catch (e) {}
if (!S().named && !loadFailed) openSettings(true);
if (!loadFailed && (!state.rates.updated || Date.now() - state.rates.updated > 3600000)) fetchRates(false);

/* ---------- güncelleme (service worker) ---------- */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const hadController = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !document.querySelector('dialog[open]')) { reloaded = true; location.reload(); } });
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => { $('offline').textContent = 'Önbellek kurulamadı'; }));
}
