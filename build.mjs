// Rebuilds app/data.js from every catalog file it finds.
//
//   Put new files in this folder (or ./catalogs):
//     * "...Sale Catalog 1-27.pdf"      monthly sale catalog  (month/year taken from the name: M-YY)
//     * "...Wholesale Catalog ....pdf"  annual catalog (the newest by modified date wins)
//     * "Annual_Catalog_*.xlsx"         optional spreadsheet; adds brand, flags, case counts
//   then run  update.bat  (or: npm run build).  Already-read PDFs are cached, so only new ones take time.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import XLSX from 'xlsx';
import { extractPdf } from './lib/extract.mjs';
import { parsePages, promoFrom } from './lib/parse.mjs';
import { parseToc, pageOffset } from './lib/toc.mjs';
import { classify } from './lib/classify.mjs';

// headings sometimes carry sizes/notes ("Lotions 16 fl. oz.") or stray marks; keep the clean label only
const tidyCat = (s) => (s || '').replace(/\s+(\d[\d.]*\s*(fl\.?\s*)?(oz|lb|lbs|ml|g|ct|count)\b.*)$/i, '').replace(/\s*\*+$/, '').replace(/\s+/g, ' ').trim();

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(ROOT, '.cache');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------- find files ----------
const dirs = [ROOT, path.join(ROOT, 'catalogs')].filter((d) => fs.existsSync(d));
const files = dirs.flatMap((d) => fs.readdirSync(d).filter((f) => !f.startsWith('~$')).map((f) => path.join(d, f)))
  .filter((f) => fs.statSync(f).isFile());

const saleFiles = [];
let annualPdf = null;
let xlsxFile = null;
for (const f of files) {
  const b = path.basename(f);
  if (/\.pdf$/i.test(b) && /\bsales?\b/i.test(b.replace(/wholesale/gi, ''))) {
    const m = /(\d{1,2})[-_.](\d{2,4})/.exec(b);
    if (!m) { console.warn(`! Can't read month from "${b}" (expected like "Sale Catalog 1-27.pdf") – skipped`); continue; }
    const mo = +m[1]; const yr = m[2].length === 2 ? 2000 + +m[2] : +m[2];
    saleFiles.push({ f, key: `${yr}-${String(mo).padStart(2, '0')}`, label: `${MONTHS[mo - 1]} ${yr}` });
  } else if (/\.pdf$/i.test(b) && /(wholesale|annual)/i.test(b)) {
    if (!annualPdf || fs.statSync(f).mtimeMs > fs.statSync(annualPdf).mtimeMs) annualPdf = f;
  } else if (/\.xlsx$/i.test(b) && /catalog/i.test(b)) {
    if (!xlsxFile || fs.statSync(f).mtimeMs > fs.statSync(xlsxFile).mtimeMs) xlsxFile = f;
  }
}
saleFiles.sort((a, b) => a.key.localeCompare(b.key));
console.log('Annual PDF :', annualPdf ? path.basename(annualPdf) : '(none)');
console.log('Spreadsheet:', xlsxFile ? path.basename(xlsxFile) : '(none)');
console.log('Sale PDFs  :', saleFiles.map((s) => s.label).join(', ') || '(none)');

// sub-headings picked up from page text sometimes are description fragments; keep only title-like ones
const cleanSub = (s) => (!s || s.length > 50 || / · /.test(s) || /\b(of|and|to|the|are|with|a|from|for|in|that)$/i.test(s) || /^[a-z]/.test(s) ? '' : s);

// ---------- products map ----------
const P = new Map(); // item# -> product
const get = (id) => {
  if (!P.has(id)) P.set(id, { id, name: '', pname: '', brand: '', cat: '', grp: '', upc: '', price: null, srp: null, sales: [] });
  return P.get(id);
};
const sources = [];

// ---------- spreadsheet (flags etc.) ----------
const FLAGS = [['organic', 'Organic'], ['fair_trade', 'Fair Trade'], ['gluten_free', 'Gluten Free'], ['kosher', 'Kosher'], ['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'], ['non_gmo', 'Non-GMO']];
const truthy = (v) => v === true || (typeof v === 'string' && /^(y|yes|true|1|x)/i.test(v.trim())) || (typeof v === 'number' && v > 0);
const xlsxIds = new Set();
if (xlsxFile) {
  const wb = XLSX.readFile(xlsxFile);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
  const hi = aoa.findIndex((r) => r.some((c) => /^item number$/i.test(String(c || ''))));
  const hdr = aoa[hi].map((h) => String(h || '').trim().toLowerCase());
  const col = (name) => hdr.indexOf(name);
  const c = {
    upc: col('upc'), id: col('item number'), cat: col('catalog name'), name: col('long product name'), case: col('case count'),
    w: col('label weight'), wu: col('label weight uom'), price: col('whls price'), srp: col('srp'), brand: col('brand'), status: col('status'),
    org: col('organic'), ft: col('fair trade'), gf: col('gluten free'), kosher: col('kosher'), veg: col('vegetarian'), vegan: col('vegan'), gmo: col('non gmo'),
    shelf: col('shelf life(days)'), gw: col('grossweight (lbs)'),
  };
  for (const r of aoa.slice(hi + 1)) {
    const id = parseInt(r[c.id], 10);
    if (!id) continue;
    xlsxIds.add(id);
    const p = get(id);
    p.x = true;
    p.name = r[c.name] || '';
    p.brand = r[c.brand] || '';
    p.line = r[c.cat] || ''; // spreadsheet "Catalog Name" is a product-line name, not a category; kept for search only
    p.upc = r[c.upc] || '';
    p.xprice = r[c.price]; p.xsrp = r[c.srp];
    p.case = r[c.case] || null;
    p.status = r[c.status] || null;
    p.shelf = r[c.shelf] || null;
    p.weight = r[c.gw] || null;
    const fl = [];
    if (truthy(r[c.org])) fl.push('organic');
    if (truthy(r[c.ft])) fl.push('fair_trade');
    if (truthy(r[c.gf])) fl.push('gluten_free');
    if (truthy(r[c.kosher])) fl.push('kosher');
    if (truthy(r[c.veg])) fl.push('vegetarian');
    if (truthy(r[c.vegan])) fl.push('vegan');
    if (truthy(r[c.gmo])) fl.push('non_gmo');
    p.flags = fl;
  }
  sources.push({ type: 'spreadsheet', items: xlsxIds.size });
  console.log(`Spreadsheet items: ${xlsxIds.size}`);
}

// ---------- annual PDF ----------
const annualIds = new Set();
let annualLabel = null;
if (annualPdf) {
  const m = /(20\d{2})[-_ ]*(\d{2})/.exec(path.basename(annualPdf));
  annualLabel = m ? `${m[1]}–${m[2]}` : path.basename(annualPdf);
  const pages = await extractPdf(annualPdf, CACHE);
  const { rows, stats } = parsePages(pages, { kind: 'annual' });
  // real categories = the catalog's own table-of-contents sections, looked up by printed page number
  const toc = parseToc(pages), off = pageOffset(pages);
  const SKIP = /new products|best.?sellers|ordering|safety|ingredients|index|trending|shippers/i;
  const secOf = (pdfPage) => {
    const pp = pdfPage - off;
    const hits = toc.filter((e) => e.start <= pp && pp <= e.end);
    const good = hits.filter((e) => !SKIP.test(e.title)).sort((a, b) => (a.end - a.start) - (b.end - b.start))[0];
    if (good && good.end - good.start >= 50) return { manu: true };       // "Other manufacturers" – use printed headings
    return good ? { title: good.title } : { skipped: hits.length > 0 };
  };
  for (const r of rows) {
    const p = get(r.item);
    const sec = secOf(r.page);
    r._cat = sec.title || (sec.skipped ? '' : (r.cat || r.sub)) || r.cat || r.sub || '';
    r._manu = !!sec.manu || (!sec.title && !!(r.cat || r.sub));
    if (p.annualPage) { // seen already (best-sellers/new-product pages repeat items); keep the first listing, but take a real section if it only had a generic one
      if (!p.upc && r.upc) p.upc = r.upc;
      if ((!p.secOk) && sec.title) { p.cat = sec.title; p.manu = false; p.secOk = true; p.annualPage = r.page; }
      continue;
    }
    p.secOk = !!sec.title;
    annualIds.add(r.item);
    p.annualPage = r.page;
    p.pname = r.name;
    p.price = r.price; p.srp = r.srp;
    if (r.upc) p.upc = r.upc;
    if (r.eachPrice) p.eachPrice = true;
    if (r.bulk) { p.bulk = true; p.flags = p.flags || []; if (r.organic && !p.flags.includes('organic')) p.flags.push('organic'); if (r.fairTrade && !p.flags.includes('fair_trade')) p.flags.push('fair_trade'); }
    if (!p.brand) p.brand = r.brand;
    p.cat = r._cat; p.manu = r._manu;
    p.grp = [r.brand, r.cat, cleanSub(r.sub)].filter(Boolean).join(' › ');
    if (r.isNew) p.isNew = true;
  }
  sources.push({ type: 'annual', label: annualLabel, items: annualIds.size, pages: pages.length });
  console.log(`Annual PDF items: ${annualIds.size}  (rows w/o price pair: ${stats.anchorsNoPrice})`);
}

// ---------- sale PDFs ----------
for (const s of saleFiles) {
  const pages = await extractPdf(s.f, CACHE);
  const { rows } = parsePages(pages, { kind: 'sale' });
  const seen = new Set();
  let n = 0;
  for (const r of rows) {
    const kind = r.section || (r.salePrice != null ? 'special' : 'new');
    const k = r.item + '|' + kind;
    if (seen.has(k)) continue;
    seen.add(k);
    const p = get(r.item);
    if (!p.name && !p.pname) { p.pname = r.name; }
    if (!p.brand) p.brand = r.brand;
    if (!p.cat) { p.cat = r.cat || r.sub; p.manu = true; }
    if (!p.grp) p.grp = [r.brand, r.cat, cleanSub(r.sub)].filter(Boolean).join(' › ');
    const e ={ m: s.key, kind, page: r.page };
    if (r.salePrice != null) { e.sale = r.salePrice; e.whsl = r.whsl; const pr = promoFrom(r.brand + ' ' + r.cat + ' ' + r.sub); if (pr) e.promo = pr; }
    else { e.price = r.price; e.srp = r.srp; if (p.price == null) { p.price = r.price; p.srp = r.srp; p.saleOnlyPrice = true; } }
    if (r.isNew) p.isNew = true;
    p.sales.push(e);
    n++;
  }
  sources.push({ type: 'sale', key: s.key, label: s.label, items: n, pages: pages.length });
  console.log(`${s.label} sale items: ${n}`);
}

// ---------- finalize ----------
const latestSale = saleFiles.length ? saleFiles[saleFiles.length - 1].key : null;
const out = [];
for (const p of P.values()) {
  // "current" = in the annual PDF, or in the most recent sale catalog (older sale-only items count as old)
  const inCurrent = annualIds.has(p.id) || p.sales.some((s) => s.m === latestSale);
  if (p.bulk && !p.secOk) { p.cat = 'Bulk Products A - Z'; p.manu = false; }
  if (p.price == null && p.xprice != null) { p.price = p.xprice; p.srp = p.xsrp; p.oldPrice = true; }
  if (p.price == null) continue;
  if (!inCurrent) continue; // older / discontinued items are dropped
  const rec = {
    id: p.id,
    n: p.name || ((p.brand && !p.pname.toLowerCase().startsWith(p.brand.toLowerCase()) ? p.brand + ' ' : '') + p.pname),
    pn: p.pname || undefined,
    b: p.brand || '',
    c: classify(tidyCat(p.cat), p.name || p.pname, p.line, p.brand),   // broad department used by the Category filter
    sc: tidyCat(p.cat) || undefined,                                   // the catalog's own section/heading
    ln: p.line || undefined,
    g: p.grp || undefined,
    u: p.upc || undefined,
    p: p.price, s: p.srp,
    cs: p.case || undefined,
    f: p.flags && p.flags.length ? p.flags : undefined,
    pg: p.annualPage || undefined,
    nw: p.isNew ? 1 : undefined,
    bk: p.bulk ? 1 : undefined,
    ea: p.eachPrice ? 1 : undefined,
    old: !inCurrent ? 1 : undefined, // only in the older spreadsheet, not in any current catalog
    sl: p.sales.length ? p.sales : undefined,
    st: p.status || undefined,
  };
  out.push(rec);
}
out.sort((a, b) => a.n.localeCompare(b.n, undefined, { sensitivity: 'base' }));

const data = { generated: new Date().toISOString(), annual: annualLabel, latestSale, sources, flags: Object.fromEntries(FLAGS), products: out };
fs.mkdirSync(path.join(ROOT, 'app'), { recursive: true });
// the browser copy of SheetJS (used for the order-sheet export) isn't stored in git; copy it from node_modules
const sheetjs = path.join(ROOT, 'node_modules', 'xlsx', 'dist', 'xlsx.full.min.js');
if (fs.existsSync(sheetjs)) fs.copyFileSync(sheetjs, path.join(ROOT, 'app', 'xlsx.full.min.js'));
fs.writeFileSync(path.join(ROOT, 'app', 'data.js'), 'window.CATALOG_DATA = ' + JSON.stringify(data) + ';\n');
const cur = out.filter((r) => !r.old).length;
console.log(`\nWrote app/data.js: ${out.length} products (${cur} in current catalogs, ${out.length - cur} older/discontinued).`);
