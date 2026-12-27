import * as C from './calc.js';
import { db, save, storageOk, newId, cleanProduct, backupDue, exportText, readBackup, restore } from './store.js';

/* ---------- small helpers ---------- */
const $ = s => document.querySelector(s);
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false));
  return el;
}
const nf0 = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfp = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 0 });
const kr = v => nf0.format(Math.round(v) || 0) + '\u00a0kr';
const kr2 = v => nf2.format(v || 0) + '\u00a0kr';
const plain = v => String(Math.round(v * 100) / 100).replace('.', ',');
const TIER = { low: 'Low', standard: 'Standard', premium: 'Premium', own: 'Own price' };
const HEALTH = { good: 'Healthy profit', thin: 'Thin profit', bad: 'Losing money', none: '' };
const S = () => db.settings;
const cost = p => C.costOf(p, db.materials, S());
let live = [];                       // things to redraw while she types
const refresh = () => live.forEach(f => f());
const liveBox = (cls, fn, props = {}) => { const el = h('div', { class: cls, ...props }); const f = () => el.replaceChildren(...[fn()].flat(9).filter(Boolean)); live.push(f); f(); return el; };

let toastTimer;
function toast(text, action, fn, ms = 6000) {
  const t = $('#toast'); clearTimeout(toastTimer);
  t.replaceChildren(h('span', {}, text), action ? h('button', { onclick: () => { t.hidden = true; fn(); } }, action) : '');
  t.hidden = false; toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}
const persist = opts => { if (!save(opts)) toast('This phone is not letting the app save. Free up some space, or leave private browsing.'); };

function dialog(title, body, buttons, onclose) {
  const d = h('dialog', { 'aria-label': title }, h('div', { class: 'sheet' }, h('h2', {}, title), body,
    h('div', { class: 'row end' }, buttons.map(([label, cls, fn]) => h('button', { class: 'btn ' + cls, type: 'button', onclick: () => { if (fn?.() !== false) d.close(); } }, label)))));
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal(); return d;
}

/* ---------- fields ---------- */
let fid = 0;
function numField({ label, hint, unit, value, set, max = 1e7, blankZero = true, min = 0 }) {
  const id = 'f' + ++fid, err = h('p', { class: 'err', id: id + 'e', role: 'alert', hidden: true });
  const show = v => (v === 0 && blankZero ? '' : plain(v));
  const input = h('input', { id, inputmode: 'decimal', autocomplete: 'off', placeholder: '0', value: show(value), 'aria-describedby': (hint ? id + 'h ' : '') + id + 'e',
    oninput: () => {
      const v = input.value.trim() === '' ? 0 : C.parseNum(input.value);
      const msg = v === null ? 'Use numbers only, such as 12,5' : v > max ? `The most you can enter is ${plain(max)}` : v < min ? `Enter at least ${plain(min)}` : '';
      err.textContent = msg; err.hidden = !msg; input.toggleAttribute('aria-invalid', !!msg); if (msg) input.setAttribute('aria-invalid', 'true');
      if (!msg) { value = v; set(v); }
    },
    onblur: () => { if (!err.hidden) { input.value = show(value); err.hidden = true; input.removeAttribute('aria-invalid'); } },
    onfocus: () => input.select() });
  return h('div', { class: 'field' }, h('label', { for: id }, label), hint && h('p', { class: 'hint', id: id + 'h' }, hint),
    h('div', { class: 'num' }, input, h('span', { 'aria-hidden': 'true' }, unit)), err);
}
function textField({ label, value, set, placeholder }) {
  const id = 'f' + ++fid;
  const input = h('input', { id, maxlength: 80, autocomplete: 'off', value, placeholder, oninput: () => set(input.value) });
  return h('div', { class: 'field' }, h('label', { for: id }, label), h('div', { class: 'num' }, input));
}
function choice(label, options, value, set) {
  const box = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
  const draw = () => box.replaceChildren(...options.map(([v, t]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === value), onclick: () => { value = v; draw(); set(v); } }, t)));
  draw(); return box;
}

/* ---------- the three figures ---------- */
function figures(p, { onCost } = {}) {
  const c = cost(p), r = C.resultAt(p.price, c.total, S());
  // Round so that the figures on screen always add up.
  const shownCost = Math.round(c.total), shownProfit = Math.round(r.net) - shownCost;
  const costKids = [h('span', { class: 'lab' }, 'Total cost'), h('span', { class: 'val' }, kr(shownCost))];
  return [h('div', { class: 'trio' },
    onCost ? h('button', { type: 'button', class: 'fig tap', onclick: onCost }, costKids) : h('div', { class: 'fig' }, costKids),
    h('div', { class: 'fig' }, h('span', { class: 'lab' }, 'Selling price'), h('span', { class: 'val' }, p.price ? kr(p.price) : '–')),
    h('div', { class: 'fig ' + r.health }, h('span', { class: 'lab' }, 'Gross profit'), h('span', { class: 'val' }, r.health === 'none' ? '–' : kr(shownProfit)))),
  r.health !== 'none' && h('p', { class: 'status ' + r.health }, h('b', {}, HEALTH[r.health]), ` · ${nfp.format(r.margin)}\u00a0% margin`, S().vatOn && ` · ${kr(r.vat)} of the price is VAT`)];
}
function breakdownRows(p) {
  const c = cost(p), rows = [['Material', c.material], ['Design, share per piece', c.design], ['Personalising', c.personalise], ['Labour', c.labour],
    ['Laser', c.laser], ['Packaging', c.packaging], ['Shipping and fees', c.shipping], [`Ruined pieces, ${plain(p.spoilagePct)}\u00a0%`, c.spoilage]];
  return h('table', { class: 'break' }, h('tbody', {}, rows.filter(r => r[1] > 0).map(([a, b]) => h('tr', {}, h('th', { scope: 'row' }, a), h('td', {}, kr2(b))))),
    h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, 'Total cost'), h('td', {}, kr2(c.total)))));
}
const herPay = p => { const c = cost(p); return c.herTime > 0 && h('p', { class: 'pay' }, 'The cost includes ', h('b', {}, kr(c.herTime)), ' for your time.'); };
const showBreakdown = p => dialog('What it costs you', h('div', {}, breakdownRows(p), herPay(p), S().vatOn && h('p', { class: 'hint' }, 'Material and packaging are shown without VAT, because you can claim that VAT back.')), [['Close', 'quiet']]);

/* ---------- price choice ---------- */
function priceChooser(p, touch, held) {
  const own = h('div', { class: 'ownwrap' });
  const ownInput = () => { own.replaceChildren(numField({ label: 'Or set your own price', unit: 'kr', value: p.tier === 'own' ? p.price : 0,
    set: v => { if (v > 0) { p.tier = 'own'; p.price = v; } else if (p.tier === 'own') { p.tier = 'standard'; p.price = C.tierPrices(cost(p).total, S()).standard; } touch(); } })); };
  ownInput();
  return h('div', {}, liveBox('', () => {
    const c = cost(p), rec = C.tierPrices(c.total, S());
    if (!(c.total > 0)) return h('p', { class: 'hint' }, 'Add some costs to see the prices.');
    const vat = !S().vatOn && C.costOf(p, db.materials, S(), true);
    const vatPrice = vat && (p.tier === 'own' ? p.price * (1 + S().vatRate / 100) : C.priceFor(vat.total, S().margins[p.tier], S(), true));
    return [h('div', { class: 'tiers', role: 'radiogroup', 'aria-label': 'Price level' }, C.TIERS.map(t => {
      const r = C.resultAt(rec[t], c.total, S());
      return h('button', { type: 'button', role: 'radio', 'aria-checked': String(p.tier === t && Math.abs(p.price - rec[t]) < 0.01), onclick: () => { p.tier = t; p.price = rec[t]; ownInput(); touch(); } },
        h('span', { class: 'lab' }, TIER[t]), h('span', { class: 'val' }, kr(rec[t])), h('span', { class: 'gain' }, kr(Math.round(r.net) - Math.round(c.total)) + ' profit'));
    })),
    held && p.tier !== 'own' && Math.abs(p.price - rec[p.tier]) >= 0.01 && h('p', { class: 'note' }, `Your price stays at ${kr(p.price)} until you change it. ${TIER[p.tier]} would now be ${kr(rec[p.tier])}.`),
    vatPrice > 0 && h('p', { class: 'hint' }, 'If you become VAT-registered, charge about ', h('b', {}, kr(vatPrice)), p.tier === 'own' ? ' to keep the same income.' : ' for the same margin.')];
  }), own);
}

/* ---------- the parts of a product ---------- */
const PARTS = [
  { title: 'Material', build: (p, touch) => {
    const box = h('div', { class: 'lines' });
    const draw = () => {
      box.replaceChildren(...p.lines.map((l, i) => {
        const m = db.materials.find(x => x.id === l.materialId);
        const sel = h('select', { 'aria-label': 'Material ' + (i + 1), onchange: () => { l.materialId = sel.value; draw(); touch(); } }, db.materials.map(x => h('option', { value: x.id, selected: x.id === l.materialId }, x.name)));
        const info = h('p', { class: 'hint' });
        const upd = () => { const r = C.lineCost(l, m, S().gapMm);
          info.classList.toggle('bad', r.problem === 'too-big');
          info.textContent = r.problem === 'too-big' ? 'This piece is bigger than the sheet.' : r.problem === 'size' ? 'Enter the size of the piece.' : r.fits ? `${r.fits} fit on a sheet, so ${kr2(m.price / r.fits)} each including offcuts.` : `${kr2(r.cost)} in total`; };
        const s = (k, v) => { l[k] = v; upd(); touch(); };
        const el = h('div', { class: 'line' }, h('div', { class: 'row' }, h('div', { class: 'num grow' }, sel), h('button', { type: 'button', class: 'btn quiet', 'aria-label': 'Remove ' + (m?.name ?? 'material'), onclick: () => { p.lines.splice(i, 1); draw(); touch(); } }, 'Remove')),
          h('div', { class: 'cols' }, m?.type === 'sheet' && [numField({ label: 'Width', unit: 'mm', value: l.w, set: v => s('w', v) }), numField({ label: 'Height', unit: 'mm', value: l.h, set: v => s('h', v) })],
            numField({ label: 'Pieces used', unit: 'pcs', value: l.qty, set: v => s('qty', v) })), info);
        upd(); return el;
      }), h('div', { class: 'row' }, db.materials.length > 0 && h('button', { type: 'button', class: 'btn', onclick: () => { p.lines.push({ materialId: db.materials[0].id, qty: 1, w: 0, h: 0 }); draw(); touch(); } }, p.lines.length ? 'Add another' : 'Choose a material'),
        h('button', { type: 'button', class: 'btn', onclick: () => editMaterial(null, m => { p.lines.push({ materialId: m.id, qty: 1, w: 0, h: 0 }); draw(); touch(); }) }, 'New material')));
    };
    draw(); return [h('p', { class: 'hint' }, 'What goes into one product. For a set of 4 coasters, use 4 pieces.'), box];
  } },
  { title: 'Design', build: (p, touch) => [
    numField({ label: 'Creating the design', hint: 'Done once, then used again for every sale.', unit: 'hours', value: p.designHours, set: v => { p.designHours = v; touch(); } }),
    numField({ label: 'How many do you expect to sell?', hint: 'The design cost is shared between them. Guess low to be safe.', unit: 'pcs', value: p.designSpread, min: 1, blankZero: false, set: v => { p.designSpread = v; touch(); } }),
    numField({ label: 'Personalising each order', hint: 'Names, dates and checking the file.', unit: 'min', value: p.personaliseMin, set: v => { p.personaliseMin = v; touch(); } })] },
  { title: 'Labour', build: (p, touch) => [numField({ label: 'Hands-on time per product', hint: 'Setting up, sanding, finishing and packing. If you make a batch, divide the time by the number of pieces. Leave out time when only the laser is working.', unit: 'min', value: p.labourMin, set: v => { p.labourMin = v; touch(); } })] },
  { title: 'Laser', build: (p, touch) => [numField({ label: 'Laser time per product', hint: 'Your laser software shows the time for each job.', unit: 'min', value: p.laserMin, set: v => { p.laserMin = v; touch(); } })] },
  { title: 'Packaging and extras', build: (p, touch) => [
    numField({ label: 'Packaging', hint: 'Box, tissue paper, card and tape.', unit: 'kr', value: p.packaging, set: v => { p.packaging = v; touch(); } }),
    numField({ label: 'Shipping and fees you pay', hint: 'Leave empty if the customer pays for shipping.', unit: 'kr', value: p.shipping, set: v => { p.shipping = v; touch(); } }),
    numField({ label: 'Ruined pieces', hint: 'If 1 in 20 goes wrong, enter 5.', unit: '%', max: 100, blankZero: false, value: p.spoilagePct, set: v => { p.spoilagePct = v; touch(); } })] }
];

/* ---------- screens ---------- */
const screens = {};
const go = hash => { if (location.hash === hash) render(); else location.hash = hash; };
const head = (title, back, extra) => h('header', { class: 'top' }, back && h('a', { class: 'back', href: back }, 'Back'), h('h1', { tabindex: -1 }, title), extra);
const standalone = () => window.ATELJE_PREVIEW || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installEvent = null;

function installCard() {
  if (standalone()) return null;
  if (installEvent) return h('section', { class: 'card notice' }, h('h2', {}, 'Install the app'), h('p', {}, 'It gets its own icon and works without internet.'),
    h('button', { class: 'btn main', onclick: async () => { const e = installEvent; installEvent = null; await e.prompt(); render(); } }, 'Install'));
  if (isIOS()) return h('section', { class: 'card notice' }, h('h2', {}, 'Install before you start'), h('p', {}, 'Tap the Share button in your browser, then Add to Home Screen. Open Ateljé from the new icon.'), h('p', { class: 'hint' }, 'Products you add here in the browser will not follow you to the installed app.'));
  return null;
}

screens.products = () => {
  const draft = db.drafts.new;
  const list = db.products.map(p => {
    const c = cost(p), low = C.priceTooLow(p, c.total, S());
    return h('li', {}, h('a', { class: 'card item', href: '#product-' + p.id }, h('div', { class: 'row' }, h('h2', { class: 'grow' }, p.name), h('span', { class: 'tag' }, db.drafts[p.id] ? 'Unsaved changes' : TIER[p.tier])),
      figures(p), low && h('p', { class: 'note' }, 'Your costs or settings have changed. This price is now too low for the margin you chose.')));
  });
  return [h('header', { class: 'brand' }, h('img', { src: 'icons/mark.svg', alt: '', width: 40, height: 40 }), h('div', {}, h('p', { class: 'word' }, 'Västkust Ateljé'), h('h1', { tabindex: -1 }, 'Products'))),
    installCard(),
    backupDue() && h('section', { class: 'card notice' }, h('h2', {}, 'Time for a backup'), h('p', {}, 'Your products are only on this phone. Save a copy somewhere else.'),
      h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: doBackup }, 'Back up now'), h('button', { class: 'btn quiet', onclick: () => { db.backup.snooze = Date.now() + 7 * 864e5; persist({ changed: false }); render(); } }, 'In a week'))),
    list.length ? h('ul', { class: 'list' }, list) : h('section', { class: 'empty' }, h('h2', {}, 'What are you making first?'), h('p', {}, 'Answer five short steps about material and time. You get the total cost, three prices to choose from, and the profit on each.')),
    h('div', { class: 'dock' }, h('button', { class: 'btn main wide', onclick: () => go('#new-' + (draft?.step ?? 0)) }, draft ? `Continue ${draft.name || 'new product'}` : 'Add product'))];
};

screens.new = arg => {
  const step = Math.min(5, Math.max(0, parseInt(arg, 10) || 0));
  const p = db.drafts.new ??= { ...cleanProduct({ spoilagePct: S().spoilagePct }), step };
  if (step > 0 && !p.name.trim()) { queueMicrotask(() => location.replace('#new-0')); return []; }
  p.step = step;
  const follow = () => { if (p.tier !== 'own') p.price = C.tierPrices(cost(p).total, S())[p.tier]; };
  const touch = () => { follow(); persist({ changed: false }); refresh(); };
  follow(); persist({ changed: false });
  const last = step === 5, nameErr = h('p', { class: 'err', role: 'alert', hidden: true }, 'Give the product a name first.');
  const finish = () => { const { step: _, ...clean } = p; db.products.unshift({ ...clean, name: p.name.trim() }); delete db.drafts.new; persist(); location.replace('#products'); toast(clean.name.trim() + ' saved'); };
  const next = () => { if (!p.name.trim()) { nameErr.hidden = false; $('#main input')?.focus(); return; } go('#new-' + (step + 1)); };
  return [head(last ? 'Choose your price' : PARTS[step].title, step ? '#new-' + (step - 1) : '#products',
      h('button', { class: 'btn quiet', onclick: () => dialog('Discard this product?', h('p', {}, 'Everything you have entered for it will be removed.'), [['Keep it', 'quiet'], ['Discard', 'danger', () => { delete db.drafts.new; persist({ changed: false }); go('#products'); }]]) }, 'Discard')),
    h('div', { class: 'progress', role: 'img', 'aria-label': `Step ${step + 1} of 6` }, [0, 1, 2, 3, 4, 5].map(i => h('i', { class: i <= step ? 'on' : '' }))),
    step === 0 && h('section', { class: 'card' }, textField({ label: 'Product name', value: p.name, placeholder: 'Cutting board, oak', set: v => { p.name = v; nameErr.hidden = true; persist({ changed: false }); } }), nameErr),
    last ? [h('section', { class: 'card hero' }, h('h2', {}, p.name), liveBox('', () => [figures(p, { onCost: () => showBreakdown(p) }), herPay(p)])), h('section', { class: 'card' }, priceChooser(p, touch, false))]
      : h('section', { class: 'card' }, PARTS[step].build(p, touch)),
    h('div', { class: 'dock' }, !last && liveBox('sofar', () => [h('span', {}, 'Cost so far'), h('b', {}, kr(cost(p).total))]),
      h('button', { class: 'btn main wide', onclick: last ? finish : next }, last ? 'Save product' : step === 4 ? 'See the prices' : 'Next'))];
};

screens.product = id => {
  const orig = db.products.find(p => p.id === id);
  if (!orig) { queueMicrotask(() => location.replace('#products')); return []; }
  const p = db.drafts[id] ? db.drafts[id] : cleanProduct(orig);
  const dirty = () => JSON.stringify(cleanProduct(p)) !== JSON.stringify(cleanProduct(orig));
  const touch = () => { if (dirty()) db.drafts[id] = p; else delete db.drafts[id]; persist({ changed: false }); refresh(); };
  const saveIt = () => { if (!p.name.trim()) { toast('Give the product a name first.'); return; } p.name = p.name.trim(); db.products[db.products.indexOf(orig)] = cleanProduct(p); delete db.drafts[id]; persist(); go('#products'); toast(p.name + ' saved'); };
  const copy = () => { db.drafts.new = { ...cleanProduct(p), id: newId(), name: (p.name + ' copy').slice(0, 80), step: 0 }; persist({ changed: false }); go('#new-0'); };
  const askCopy = () => db.drafts.new ? dialog('Replace the unfinished product?', h('p', {}, `You have not finished ${db.drafts.new.name || 'a new product'}. Copying this one replaces it.`), [['Cancel', 'quiet'], ['Replace', 'danger', copy]]) : copy();
  const remove = () => { const i = db.products.indexOf(orig); db.products.splice(i, 1); delete db.drafts[id]; persist(); go('#products'); toast(orig.name + ' deleted', 'Undo', () => { db.products.splice(i, 0, orig); persist(); render(); }); };
  return [head(orig.name, '#products'),
    h('section', { class: 'card' }, h('h2', {}, 'Price'), priceChooser(p, touch, true)),
    h('section', { class: 'card' }, textField({ label: 'Product name', value: p.name, set: v => { p.name = v; touch(); } })),
    PARTS.map(part => h('section', { class: 'card' }, h('h2', {}, part.title), part.build(p, touch))),
    h('section', { class: 'card' }, h('h2', {}, 'What it costs you'), liveBox('', () => [breakdownRows(p), herPay(p)])),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: askCopy }, 'Copy product'), h('button', { class: 'btn danger', onclick: remove }, 'Delete')),
    h('div', { class: 'dock tall' }, liveBox('', () => figures(p, { onCost: () => showBreakdown(p) })),
      liveBox('row', () => dirty() && [h('button', { class: 'btn', onclick: () => { delete db.drafts[id]; persist({ changed: false }); render(); } }, 'Undo changes'), h('button', { class: 'btn main grow', onclick: saveIt }, 'Save changes')]))];
};

function editMaterial(m, done) {
  const d = m ? { ...m } : { id: newId(), name: '', type: 'piece', price: 0, w: 0, h: 0 };
  const err = h('p', { class: 'err', role: 'alert', hidden: true }), sizes = h('div', { class: 'cols' }), priceBox = h('div');
  const draw = () => {
    priceBox.replaceChildren(numField({ label: d.type === 'sheet' ? 'Price per sheet' : 'Price per piece', hint: 'What you paid, including VAT.', unit: 'kr', value: d.price, set: v => { d.price = v; } }));
    sizes.replaceChildren(...(d.type === 'sheet' ? [numField({ label: 'Sheet width', unit: 'mm', value: d.w, set: v => { d.w = v; } }), numField({ label: 'Sheet height', unit: 'mm', value: d.h, set: v => { d.h = v; } })] : []));
  };
  draw();
  const ok = () => {
    const msg = !d.name.trim() ? 'Give the material a name.' : !(d.price > 0) ? 'Enter what you paid for it.' : d.type === 'sheet' && !(d.w > 0 && d.h > 0) ? 'Enter the size of the sheet.' : '';
    if (msg) { err.textContent = msg; err.hidden = false; return false; }
    d.name = d.name.trim(); const i = db.materials.findIndex(x => x.id === d.id);
    if (i < 0) db.materials.push(d); else db.materials[i] = d;
    db.materials.sort((a, b) => a.name.localeCompare(b.name, 'sv')); persist(); done(d);
  };
  dialog(m ? 'Edit material' : 'New material', h('div', {}, textField({ label: 'Name', value: d.name, placeholder: 'Bamboo board, large', set: v => { d.name = v; } }),
    choice('Kind of material', [['piece', 'Ready-made'], ['sheet', 'Sheet']], d.type, v => { d.type = v; draw(); }), priceBox, sizes, err), [['Cancel', 'quiet'], ['Save material', 'main', ok]]);
}
screens.materials = () => {
  const usedBy = m => [...db.products, ...Object.values(db.drafts)].filter((p, i, a) => a.findIndex(q => q.id === p.id) === i && [p, db.drafts[p.id]].some(q => q?.lines.some(l => l.materialId === m.id)));
  const del = m => { const u = usedBy(m);
    if (u.length) { dialog('This material is in use', h('p', {}, `Remove it from ${u.map(p => p.name || 'your unfinished product').join(', ')} first.`), [['OK', 'main']]); return; }
    const i = db.materials.indexOf(m); db.materials.splice(i, 1); persist(); render(); toast(m.name + ' deleted', 'Undo', () => { db.materials.splice(i, 0, m); persist(); render(); }); };
  return [head('Materials'), db.materials.length ? h('ul', { class: 'list' }, db.materials.map(m => h('li', { class: 'card' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('h2', {}, m.name), h('p', { class: 'hint' }, m.type === 'sheet' ? `${kr2(m.price)} per sheet, ${plain(m.w)} × ${plain(m.h)} mm` : `${kr2(m.price)} per piece`)),
      h('button', { class: 'btn', 'aria-label': 'Edit ' + m.name, onclick: () => editMaterial(m, render) }, 'Edit'), h('button', { class: 'btn quiet', 'aria-label': 'Delete ' + m.name, onclick: () => del(m) }, 'Delete')))))
    : h('section', { class: 'empty' }, h('h2', {}, 'Enter each material once'), h('p', {}, 'Then pick it from a list for any product. When a price goes up, change it here and every product follows.')),
    h('div', { class: 'dock' }, h('button', { class: 'btn main wide', onclick: () => editMaterial(null, render) }, 'Add material'))];
};

async function doBackup() {
  if (window.ATELJE_PREVIEW) { toast('Backup works in the real app, not in this preview.'); return; }
  const text = exportText(), name = `atelje-backup-${new Date().toLocaleDateString('sv-SE')}.json`;
  const file = new File([text], name, { type: 'application/json' });
  let done = false;
  if (isIOS() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); done = true; } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (!done) { const a = h('a', { href: URL.createObjectURL(file), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); }
  Object.assign(db.backup, { last: Date.now(), snooze: 0, since: 0 }); persist({ changed: false }); render();
  toast('Backup made. Keep it somewhere other than this phone.');
}
function askRestore(file) {
  file.text().then(t => { const data = readBackup(t);
    if (!data) { dialog('That file is not an Ateljé backup', h('p', {}, 'Choose a file whose name starts with atelje-backup.'), [['OK', 'main']]); return; }
    dialog('Replace everything on this phone?', h('p', {}, `The backup has ${data.products.length} products and ${data.materials.length} materials. They replace the ${db.products.length} products and ${db.materials.length} materials here now, and your settings.`),
      [['Cancel', 'quiet'], ['Replace', 'danger', () => { restore(data); applyTheme(); render(); toast('Backup restored'); }]]);
  }).catch(() => toast('The file could not be read.'));
}

screens.setup = () => {
  const st = S(), set = (k, o = st) => v => { o[k] = v; persist(); };
  const vatBox = h('div'), drawVat = () => vatBox.replaceChildren(...(st.vatOn ? [numField({ label: 'VAT rate', unit: '%', max: 100, value: st.vatRate, set: set('vatRate') })] : []));
  drawVat();
  const file = h('input', { type: 'file', accept: '.json,application/json,text/plain', hidden: true, onchange: () => { if (file.files[0]) askRestore(file.files[0]); file.value = ''; } });
  return [head('Settings'),
    h('section', { class: 'card' }, h('h2', {}, 'Theme'), choice('Theme', [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Match my phone']], st.theme, v => { st.theme = v; persist({ changed: false }); applyTheme(); })),
    h('section', { class: 'card' }, h('h2', {}, 'Your rates'), h('p', { class: 'hint' }, 'Changes apply to every product. The app tells you if a price becomes too low.'),
      numField({ label: 'Laser', unit: 'kr/min', value: st.laserPerMin, set: set('laserPerMin') }), numField({ label: 'Design time', unit: 'kr/hour', value: st.designPerHour, set: set('designPerHour') }), numField({ label: 'Labour', unit: 'kr/hour', value: st.labourPerHour, set: set('labourPerHour') })),
    h('section', { class: 'card' }, h('h2', {}, 'Profit margins'), h('p', { class: 'hint' }, 'The share of the selling price that is left after all costs. At 30 %, a 100 kr sale leaves 30 kr.'),
      h('div', { class: 'cols' }, C.TIERS.map(t => numField({ label: TIER[t], unit: '%', max: 95, blankZero: false, value: st.margins[t], set: set(t, st.margins) }))),
      h('p', { class: 'fieldlabel' }, 'Round prices up to the nearest'), choice('Round prices up to the nearest', [[1, '1 kr'], [5, '5 kr'], [10, '10 kr']], st.roundTo, set('roundTo'))),
    h('section', { class: 'card' }, h('h2', {}, 'VAT'), choice('VAT', [[false, 'Not registered'], [true, 'Registered']], st.vatOn, v => { st.vatOn = v; persist(); drawVat(); }), vatBox,
      h('p', { class: 'hint' }, 'When registered, prices include VAT and the VAT on your material and packaging is taken off the cost.')),
    h('section', { class: 'card' }, h('h2', {}, 'Material'), numField({ label: 'Ruined pieces, for new products', unit: '%', max: 100, blankZero: false, value: st.spoilagePct, set: set('spoilagePct') }), numField({ label: 'Gap between pieces on a sheet', unit: 'mm', max: 100, blankZero: false, value: st.gapMm, set: set('gapMm') })),
    h('section', { class: 'card' }, h('h2', {}, 'Backup'), h('p', {}, db.backup.last ? `Last backup: ${new Date(db.backup.last).toLocaleDateString('sv-SE')}.` : 'No backup yet.', ' Everything is stored on this phone only.'),
      h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: doBackup }, 'Back up'), h('button', { class: 'btn', onclick: () => file.click() }, 'Restore'), file))];
};

/* ---------- running it ---------- */
const dark = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = S().theme === 'auto' ? (dark.matches ? 'dark' : 'light') : S().theme;
  document.documentElement.dataset.theme = t;
  $('meta[name=theme-color]').content = t === 'dark' ? '#0d2131' : '#f2f1ec';
}
dark.addEventListener('change', applyTheme);
let lastHash = null;
function render() {
  const [name, arg] = (location.hash.slice(1) || 'products').split('-');
  const scr = screens[name] ? name : 'products', moved = lastHash !== null && lastHash !== location.hash;
  live = [];
  const main = $('#main'); main.replaceChildren(...screens[scr](arg).flat(9).filter(Boolean));
  main.dataset.screen = scr;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + scr ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('nav').hidden = scr === 'new' || scr === 'product';
  if (moved) { document.querySelectorAll('dialog').forEach(d => d.close()); scrollTo(0, 0); $('#main h1')?.focus({ preventScroll: true }); }
  lastHash = location.hash;
}
addEventListener('hashchange', render);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; if ($('#main').dataset.screen === 'products') render(); });
addEventListener('appinstalled', () => { installEvent = null; render(); });
applyTheme(); render();
if (!storageOk) toast('This phone is not letting the app save.');
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.ATELJE_PREVIEW) {
  const had = !!navigator.serviceWorker.controller; let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then(reg => {
    const offer = w => toast('A new version is ready', 'Update', () => w.postMessage('update'), 6e4);
    if (reg.waiting && had) offer(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); }); });
  }).catch(() => {});
}
