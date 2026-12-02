// Turns positioned PDF text (from lib/extract.mjs) into product rows.
// Works for both the annual wholesale catalog (has UPCs) and monthly sale catalogs (no UPCs).

const DEC = /^\d{1,4}\.\d{2}(\/ea)?$/; // "1.15/ea" appears on display/per-each pricing
const UPC = /^\d-\d{5}-\d{5}-\d$/;
const ITEMNO = /^\d{4,7}$/;
const HEADER_TXT = /^(ITEM\s*#?|PRODUCT NAME|UPC|PRICE|SRP|SALE|WHSL|MFR\.?|SIZE)$/i;

function cleanBrand(b) {
  return (b || '')
    .replace(/\s*[-–]\s*New!?$/i, '').replace(/\s+-$/, '').replace(/\s*New!$/i, '')
    .replace(/\s*([’'])\s*/g, '$1')
    .replace(/^(.*?)\s*\((The)\)$/i, '$2 $1')
    .replace(/\s+/g, ' ').trim();
}

function lineGroup(tokens, tol = 2) {
  // group tokens into lines by y
  const sorted = [...tokens].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const t of sorted) {
    const l = lines.find((L) => Math.abs(L.y - t.y) <= tol);
    if (l) l.t.push(t);
    else lines.push({ y: t.y, t: [t] });
  }
  for (const l of lines) l.t.sort((a, b) => a.x - b.x);
  return lines;
}

function pageSection(pg) {
  const top = pg.items.filter((i) => i.y > 660 && i.y < 710).map((i) => i.s).join(' ');
  const all = top + ' ' + pg.items.slice(0, 60).map((i) => i.s).join(' ');
  if (/Closeouts/i.test(top) || /Closeouts!/i.test(all)) return 'closeout';
  if (/Specials/i.test(top)) return 'special';
  if (/New Products/i.test(top)) return 'new';
  return null;
}

/**
 * @param pages  [{p, items:[{s,x,y,fs,w}]}]
 * @param opts   {kind:'annual'|'sale'}
 * @returns {rows, stats}
 */
export function parsePages(pages, opts = {}) {
  const rows = [];
  let anchorsNoPrice = 0;
  // heading state persists across pages in reading order
  const state = { brand: '', cat: '', sub: '', subRowSeen: true };

  for (const pg of pages) {
    const items = pg.items.filter((i) => i.y > 30);
    const section = pageSection(pg);
    const hasSaleHdr = items.some((i) => /^SALE$/i.test(i.s)) && items.some((i) => /^WHSL$/i.test(i.s));

    // find product anchors: item number token that has a price pair on the same line
    const lines = lineGroup(items, 2);
    const anchors = [];
    for (const L of lines) {
      // Bulk-herb style row: short item #, UPC, botanical name, origin, cups/pkg, price per lb, SRP per oz
      const bUpc = L.t.find((t) => UPC.test(t.s));
      const bInt = L.t.find((t) => /^\d{1,7}$/.test(t.s) && t.x < 70);
      if (bUpc && bInt && !L.t.some((t) => ITEMNO.test(t.s) && t.x < 70 && DEC.test(L.t[L.t.length - 1].s) && false)) {
        const decs = L.t.filter((t) => DEC.test(t.s) && t.x > bUpc.x + 100);
        const dup = L.t.filter((t) => t.x > bInt.x && t.x < bUpc.x);
        const hasBulkHdr = items.some((i) => /BOTANICAL NAME/i.test(i.s));
        if (hasBulkHdr && decs.length >= 2) {
          const name = dup.filter((t) => t.x > bInt.x + 25)
            .map((t) => t.s.trim())
            .filter((s) => s && !/^(ORGANIC|CERTIFIED|FAIRTRADE|,|H|C|i|Ci|Hi|◊i?|◊|®)$/.test(s))
            .join(' ').replace(/\s+/g, ' ').trim();
          const organic = dup.some((t) => /ORGANIC/.test(t.s));
          const fairTrade = dup.some((t) => /FAIRTRADE/.test(t.s));
          rows.push({
            item: parseInt(bInt.s, 10), name, upc: bUpc.s, page: pg.p,
            brand: 'Frontier Bulk', cat: state.cat || state.brand, sub: state.sub,
            price: parseFloat(decs[decs.length - 2].s), srp: parseFloat(decs[decs.length - 1].s),
            bulk: true, organic, fairTrade, isNew: false,
          });
          continue;
        }
      }
      const ints = L.t.filter((t) => ITEMNO.test(t.s));
      for (let k = 0; k < ints.length; k++) {
        const a = ints[k];
        // tokens within ±1.5pt of this item #'s own baseline (line grouping alone can mis-split rows with y jitter)
        const band = items.filter((t) => Math.abs(t.y - a.y) <= 1.5).sort((p, q) => p.x - q.x);
        const nextInt = band.find((t) => ITEMNO.test(t.s) && t.x > a.x + 60);
        const lim = nextInt ? nextInt.x - 1 : Infinity;
        const toks = band.filter((t) => t.x > a.x + 1 && t.x < lim);
        let pi = -1;
        for (let i = 0; i < toks.length - 1; i++) {
          if (DEC.test(toks[i].s) && DEC.test(toks[i + 1].s) && toks[i].x > a.x + 100) { pi = i; break; }
        }
        if (pi < 0) {
          // anchor-looking number but no price pair → likely not a product row
          if (toks.some((t) => UPC.test(t.s))) anchorsNoPrice++;
          continue;
        }
        // case-pack rows carry a 14-digit case GTIN and list case price + per-each SRP
        const gtin = toks.slice(0, pi).find((t) => /^\d{14}$/.test(t.s));
        const nameToks = toks.slice(0, pi).filter((t) => !UPC.test(t.s) && !/^\d{14}$/.test(t.s));
        const upcTok = toks.slice(0, pi).find((t) => UPC.test(t.s));
        let isNew = false;
        const nameParts = [];
        for (const t of nameToks) {
          const s = t.s.trim();
          if (/^new!?$/i.test(s)) { isNew = true; continue; }
          if (s.length <= 1 && /[iC®*]/.test(s)) continue;
          if (s === '®') continue;
          nameParts.push(t);
        }
        anchors.push({
          item: a.s, ax: a.x, y: a.y, fs: a.fs,
          nameToks: nameParts, upc: upcTok ? upcTok.s : null,
          p1: parseFloat(toks[pi].s), p2: parseFloat(toks[pi + 1].s),
          each: !!gtin || /\/ea$/.test(toks[pi].s) || /\/ea$/.test(toks[pi + 1].s),
          gtin: gtin ? gtin.s : null,
          priceX: toks[pi].x, isNew,
          limX: lim,
        });
      }
    }

    // column clustering by anchor x
    const colsX = [];
    for (const a of anchors) {
      let c = colsX.find((c) => Math.abs(c.x - a.ax) <= 4);
      if (!c) { c = { x: a.ax, fs: [] }; colsX.push(c); }
      c.fs.push(a.fs);
      a.col = c;
    }
    colsX.sort((a, b) => a.x - b.x);
    for (const c of colsX) c.rowFs = c.fs.sort((a, b) => a - b)[Math.floor(c.fs.length / 2)];

    const anchorSet = new Set(anchors.map((a) => a.item + '@' + a.y));
    // claimed tokens: anything on an anchor line (we only treat other lines as headings/continuations)
    const anchorYs = anchors.map((a) => a.y);

    // build events per column: rows & headings
    const events = [];
    for (const c of colsX) {
      const cAnchors = anchors.filter((a) => a.col === c).sort((a, b) => b.y - a.y);
      const zoneL = c.x - 9, zoneR = c.x + 75;
      // heading tokens
      const htoks = items.filter((t) =>
        t.x >= zoneL && t.x <= zoneR && t.fs >= c.rowFs + 0.9 && t.fs < 30 &&
        !HEADER_TXT.test(t.s.trim()) && !/^\d+$/.test(t.s.trim()) && t.s.trim() !== '®' &&
        !/(New Products|Specials)$/.test(t.s) &&
        // exclude tokens that sit on a row line of this column
        !cAnchors.some((a) => Math.abs(a.y - t.y) <= 2 && t.x > a.ax + 1 && t.x < (a.limX || 1e9))
      );
      for (const L of lineGroup(htoks, 2)) {
        const text = L.t.map((t) => t.s.trim()).join(' ').replace(/\s+/g, ' ').replace(/\s®/g, '').trim();
        if (!text || text.length > 90) continue;
        if (/Eaches sold|Next-day|No minimum|Over 7,000|Customer service|Made in USA|^[•C]\s|^C$/.test(text)) continue; // page-chrome blurbs
        // descriptive paragraph lines (not section titles): long, comma-trailing, or mid-sentence
        if (Math.max(...L.t.map((t) => t.fs)) < 14 && (text.length > 55 || text.split(' ').length > 8 || /[,;—-]$/.test(text) || /\.$/.test(text) && text.split(' ').length > 4)) continue;
        const fsz = Math.max(...L.t.map((t) => t.fs));
        events.push({ type: 'h', col: c, y: L.y, x: L.t[0].x, text, fsz });
      }
      for (const a of cAnchors) events.push({ type: 'r', col: c, y: a.y, a });
    }
    // reading order: columns left→right, top→bottom
    events.sort((e1, e2) => e1.col.x - e2.col.x || e2.y - e1.y);

    for (const ev of events) {
      if (ev.type === 'h') {
        if (ev.fsz >= 14) { state.brand = ev.text; state.cat = ''; state.sub = ''; state.subRowSeen = true; }
        else if (ev.fsz >= 10.5) { state.cat = ev.text; state.sub = ''; state.subRowSeen = true; }
        else {
          if (state.subRowSeen) { state.sub = ev.text; state.subRowSeen = false; }
          else state.sub = state.sub + ' · ' + ev.text;
        }
        continue;
      }
      const a = ev.a;
      state.subRowSeen = true;
      // name continuation lines below the row, inside this column
      const nextY = (anchors.filter((b) => b.col === a.col && b.y < a.y - 1).sort((p, q) => q.y - p.y)[0] || { y: a.y - 14 }).y;
      const nameX = a.nameToks.length ? a.nameToks[0].x : a.ax + 25;
      const xLimit = (a.upc ? a.priceX - 45 : a.priceX - 10);
      const cont = items.filter((t) =>
        t.y < a.y - 2 && t.y > Math.max(nextY + 1, a.y - 14) &&
        t.x >= nameX - 3 && t.x < xLimit &&
        Math.abs(t.fs - a.fs) <= 0.7 && !DEC.test(t.s) && !UPC.test(t.s) && !ITEMNO.test(t.s.trim())
      );
      let contText = '';
      let contNew = false;
      for (const L of lineGroup(cont, 2)) {
        const txt = L.t.filter((t) => { if (/^new!?$/i.test(t.s.trim())) { contNew = true; return false; } return !(t.s.trim().length <= 1); }).map((t) => t.s.trim()).join(' ');
        if (txt) contText += ' ' + txt;
      }
      const name = (a.nameToks.map((t) => t.s.trim()).join(' ') + contText).replace(/\s+/g, ' ').replace(/\s+®/g, '').trim();

      const row = {
        item: parseInt(a.item, 10),
        name,
        upc: a.upc || a.gtin,
        page: pg.p,
        brand: cleanBrand(state.brand),
        cat: state.cat,
        sub: state.sub,
        isNew: a.isNew || contNew,
      };
      if (a.each) row.eachPrice = true; // one of the prices is a per-each price (display/case items)
      if (opts.kind === 'sale') {
        row.section = section;
        if (hasSaleHdr && section !== 'new') {
          row.salePrice = a.p1; row.whsl = a.p2;
        } else {
          row.price = a.p1; row.srp = a.p2;
        }
      } else {
        row.price = a.p1; row.srp = a.p2;
      }
      rows.push(row);
    }
  }
  return { rows, stats: { anchorsNoPrice } };
}

// Parse "% Off" style promos out of heading strings
export function promoFrom(text) {
  const m = /(\d{1,2})%\s*off/i.exec(text || '');
  return m ? parseInt(m[1], 10) : null;
}
