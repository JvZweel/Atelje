// Pricing maths. No screen code in here, so it can be tested on its own.
export const DEFAULTS = {
  laserPerMin: 1.25, designPerHour: 350, labourPerHour: 250,
  margins: { low: 20, standard: 30, premium: 40 },
  spoilagePct: 5, roundTo: 1, gapMm: 3,
  vatOn: false, vatRate: 25, theme: 'light'
};
export const TIERS = ['low', 'standard', 'premium'];
const n = v => (Number.isFinite(v) && v > 0 ? v : 0);

// Pieces that fit on a sheet, in a straight grid, trying the piece both ways round.
export function piecesPerSheet(sheetW, sheetH, w, h, gap = 0) {
  if (!(sheetW > 0 && sheetH > 0 && w > 0 && h > 0)) return 0;
  const g = n(gap), e = 1e-9;
  const fit = (a, b) => Math.floor((sheetW + g) / (a + g) + e) * Math.floor((sheetH + g) / (b + g) + e);
  return Math.max(fit(w, h), fit(h, w));
}

// Cost of one material line, as paid (including any VAT on the receipt).
export function lineCost(line, material, gap) {
  if (!material) return { cost: 0, fits: null, problem: 'missing' };
  const qty = n(line.qty);
  if (material.type === 'sheet') {
    if (!(line.w > 0 && line.h > 0)) return { cost: 0, fits: null, problem: 'size' };
    const fits = piecesPerSheet(material.w, material.h, line.w, line.h, gap);
    if (!fits) return { cost: 0, fits: 0, problem: 'too-big' };
    return { cost: n(material.price) / fits * qty, fits, problem: null };
  }
  return { cost: n(material.price) * qty, fits: null, problem: null };
}

export function costOf(product, materials, s, vatOn = s.vatOn) {
  // Once VAT-registered, the VAT on purchases can be claimed back.
  const exVat = vatOn ? 1 / (1 + s.vatRate / 100) : 1;
  const problems = [];
  let material = 0;
  for (const l of product.lines || []) {
    const r = lineCost(l, materials.find(m => m.id === l.materialId), s.gapMm);
    if (r.problem) problems.push(r.problem);
    material += r.cost * exVat;
  }
  const spread = Math.max(1, n(product.designSpread));
  const design = n(product.designHours) * s.designPerHour / spread;
  const personalise = n(product.personaliseMin) / 60 * s.designPerHour;
  const labour = n(product.labourMin) / 60 * s.labourPerHour;
  const laser = n(product.laserMin) * s.laserPerMin;
  const packaging = n(product.packaging) * exVat;
  const shipping = n(product.shipping);
  // A ruined piece wastes material, laser time and hands-on time, but not packaging or the design.
  const spoilage = (material + personalise + labour + laser) * n(product.spoilagePct) / 100;
  const total = material + design + personalise + labour + laser + packaging + shipping + spoilage;
  return { material, design, personalise, labour, laser, packaging, shipping, spoilage, total,
    herTime: design + personalise + labour, problems };
}

const roundUp = (v, step) => { const st = step > 0 ? step : 1; return Math.ceil(v / st - 1e-9) * st; };

// The price a customer pays that gives the wanted margin.
export function priceFor(total, marginPct, s, vatOn = s.vatOn) {
  if (!(total > 0)) return 0;
  const m = Math.min(95, Math.max(0, marginPct)) / 100;
  return roundUp(total / (1 - m) * (vatOn ? 1 + s.vatRate / 100 : 1), s.roundTo);
}
export function tierPrices(total, s, vatOn = s.vatOn) {
  return Object.fromEntries(TIERS.map(t => [t, priceFor(total, s.margins[t], s, vatOn)]));
}

export function resultAt(price, total, s, vatOn = s.vatOn) {
  const net = n(price) / (vatOn ? 1 + s.vatRate / 100 : 1);
  const profit = net - total;
  const margin = net > 0 ? profit / net * 100 : 0;
  let health = 'good';
  if (!(price > 0) || !(total > 0)) health = 'none';
  else if (profit <= 0.005) health = 'bad';
  else if (margin < s.margins.low - 0.05) health = 'thin';
  return { net, vat: n(price) - net, profit, margin, health };
}

// True when costs or settings have moved so the saved price no longer gives the chosen margin.
export function priceTooLow(product, total, s) {
  if (!(product.price > 0) || !(total > 0)) return false;
  const r = resultAt(product.price, total, s);
  const wanted = product.tier === 'own' ? s.margins.low : s.margins[product.tier] ?? s.margins.standard;
  return r.margin < wanted - 0.5;
}

// Accepts 1 250,50 and 1250.50. Returns null when it isn't a number.
export function parseNum(text) {
  const t = String(text ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (t === '') return null;
  return /^\d*\.?\d*$/.test(t) && t !== '.' ? Number(t) : null;
}
