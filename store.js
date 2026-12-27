// Everything is kept in this phone's storage. Nothing is sent anywhere.
import { DEFAULTS, TIERS } from './calc.js';
const KEY = 'atelje.v1';
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = (v, d = 0, max = 1e7) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, max) : d);
const str = (v, len = 80) => (typeof v === 'string' ? v.slice(0, len) : '');
const arr = v => (Array.isArray(v) ? v : []);

const cleanMaterial = m => ({ id: str(m?.id, 40) || newId(), name: str(m?.name) || 'Unnamed material',
  type: m?.type === 'sheet' ? 'sheet' : 'piece', price: num(m?.price), w: num(m?.w), h: num(m?.h) });
export const cleanProduct = p => ({ id: str(p?.id, 40) || newId(), name: str(p?.name),
  lines: arr(p?.lines).map(l => ({ materialId: str(l?.materialId, 40), qty: num(l?.qty, 1), w: num(l?.w), h: num(l?.h) })),
  designHours: num(p?.designHours), designSpread: num(p?.designSpread, 1), personaliseMin: num(p?.personaliseMin),
  labourMin: num(p?.labourMin), laserMin: num(p?.laserMin), packaging: num(p?.packaging), shipping: num(p?.shipping),
  spoilagePct: num(p?.spoilagePct, DEFAULTS.spoilagePct, 100),
  tier: [...TIERS, 'own'].includes(p?.tier) ? p.tier : 'standard', price: num(p?.price) });
function cleanSettings(s = {}) {
  const d = DEFAULTS, m = s?.margins ?? {};
  return { laserPerMin: num(s?.laserPerMin, d.laserPerMin), designPerHour: num(s?.designPerHour, d.designPerHour),
    labourPerHour: num(s?.labourPerHour, d.labourPerHour),
    margins: Object.fromEntries(TIERS.map(t => [t, num(m[t], d.margins[t], 95)])),
    spoilagePct: num(s?.spoilagePct, d.spoilagePct, 100), roundTo: [1, 5, 10].includes(s?.roundTo) ? s.roundTo : 1,
    gapMm: num(s?.gapMm, d.gapMm, 100), vatOn: s?.vatOn === true, vatRate: num(s?.vatRate, d.vatRate, 100),
    theme: ['light', 'dark', 'auto'].includes(s?.theme) ? s.theme : d.theme };
}
function clean(raw) {
  const drafts = {};
  for (const [k, v] of Object.entries(raw?.drafts ?? {})) if (/^\w{1,40}$/.test(k) && v) drafts[k] = { ...cleanProduct(v), step: num(v.step, 0, 5) };
  return { products: arr(raw?.products).map(cleanProduct), materials: arr(raw?.materials).map(cleanMaterial),
    settings: cleanSettings(raw?.settings), drafts,
    backup: { last: num(raw?.backup?.last, 0, 1e14), snooze: num(raw?.backup?.snooze, 0, 1e14),
      since: num(raw?.backup?.since, 0, 1e14) } };
}
let saved = null;
export let storageOk = true;
try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { saved = null; }
export const db = clean(saved);

export function save({ changed = true } = {}) {
  if (changed && !db.backup.since) db.backup.since = Date.now(); // first change since the last backup
  try { localStorage.setItem(KEY, JSON.stringify(db)); storageOk = true; } catch { storageOk = false; }
  return storageOk;
}
const DAY = 864e5;
export function backupDue(now = Date.now()) {
  const b = db.backup;
  if (!b.since || now < b.snooze || !db.products.length) return false;
  return now - b.since > 14 * DAY || (!b.last && db.products.length >= 3);
}
export const exportText = () => JSON.stringify({ app: 'atelje', version: 1, exported: new Date().toISOString(),
  products: db.products, materials: db.materials, settings: db.settings }, null, 1);
export function readBackup(text) {
  let raw; try { raw = JSON.parse(text); } catch { return null; }
  if (raw?.app !== 'atelje' || !Array.isArray(raw.products) || !Array.isArray(raw.materials)) return null;
  return clean({ ...raw, drafts: {}, backup: {} });
}
export function restore(data) {
  Object.assign(db, { products: data.products, materials: data.materials, settings: data.settings, drafts: {},
    backup: { last: Date.now(), snooze: 0, since: 0 } });
  return save({ changed: false });
}
