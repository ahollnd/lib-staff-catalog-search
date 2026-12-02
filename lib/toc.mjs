// Reads the annual catalog's table of contents (first ~8 pages) into sections with page ranges,
// so every product can be given a real category based on the page it is printed on.
const DOTS = /^[.\s…]{2,}$/;
const PAGE = /^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/;

function lines(tokens, tol = 1.5) {
  const out = [];
  for (const t of [...tokens].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const l = out.find((L) => Math.abs(L.y - t.y) <= tol);
    if (l) l.t.push(t); else out.push({ y: t.y, t: [t] });
  }
  out.forEach((l) => l.t.sort((a, b) => a.x - b.x));
  return out;
}

// printed page number = pdf page - offset (cover pages aren't numbered)
export function pageOffset(pages) {
  const diffs = {};
  for (const pg of pages.slice(8, 120)) {
    const n = pg.items.find((i) => i.fs >= 15 && i.y < 40 && /^\d{1,3}$/.test(i.s.trim()));
    if (n) { const d = pg.p - parseInt(n.s, 10); diffs[d] = (diffs[d] || 0) + 1; }
  }
  const best = Object.entries(diffs).sort((a, b) => b[1] - a[1])[0];
  return best ? +best[0] : 0;
}

export function parseToc(pages) {
  const entries = [];
  let dept = '';
  for (const pg of pages.slice(0, 10)) {
    const items = pg.items.filter((i) => i.y > 40 && !/^®$/.test(i.s.trim()));
    if (!items.some((i) => DOTS.test(i.s))) continue;
    const L = lines(items);
    // headings (no dots on their line)
    const heads = [];
    for (const l of L) {
      if (l.t.some((t) => DOTS.test(t.s))) continue;
      for (const t of l.t) if (t.fs >= 9.8 && !PAGE.test(t.s.trim()) && !/Order online|wholesale|phone|M-F/.test(t.s)) heads.push({ ...t, big: t.fs >= 13.5 });
    }
    // merge wrapped big headings ("BOTTLED SPICES &" + "BAKING FLAVORS")
    const bigs = heads.filter((h) => h.big).sort((a, b) => a.x - b.x || b.y - a.y);
    const merged = [];
    for (const h of bigs) {
      const prev = merged.find((m) => Math.abs(m.x - h.x) < 6 && m.yEnd - h.y < 19 && m.yEnd > h.y);
      if (prev) { prev.text += ' ' + h.s.trim(); prev.yEnd = h.y; } else merged.push({ x: h.x, y: h.y, yEnd: h.y, text: h.s.trim() });
    }
    const smalls = heads.filter((h) => !h.big);

    const found = [];
    for (const l of L) {
      const dots = l.t.filter((t) => DOTS.test(t.s));
      for (const d of dots) {
        const p = l.t.find((t) => t.x > d.x && PAGE.test(t.s.trim()) && t.x - d.x < 120);
        if (!p) continue;
        const prevP = l.t.filter((t) => t.x < d.x && PAGE.test(t.s.trim()) && t.x < d.x - 20).pop();
        const left = prevP ? prevP.x + 5 : -1;
        let titleToks = l.t.filter((t) => t.x < d.x && t.x > left && !DOTS.test(t.s) && !/^new!?$/i.test(t.s.trim()) && !PAGE.test(t.s.trim()));
        // a heading from the neighbouring column can share this line; entry text is the smaller font
        if (titleToks.some((t) => t.fs < 9.6)) titleToks = titleToks.filter((t) => t.fs < 9.6 && t.x > d.x - 260);
        if (!titleToks.length) continue;
        let title = titleToks.map((t) => t.s.trim()).join(' ');
        const x0 = titleToks[0].x;
        // wrapped titles: a short line directly above, same left edge, no dots
        const above = L.find((al) => al.y > l.y + 4 && al.y < l.y + 13 && !al.t.some((t) => DOTS.test(t.s)) && al.t.some((t) => Math.abs(t.x - x0) < 4 && t.fs < 9.8));
        if (above) title = above.t.filter((t) => t.x >= x0 - 4 && t.x < d.x && t.fs < 9.8 && !/^new!?$/i.test(t.s.trim())).map((t) => t.s.trim()).join(' ') + ' ' + title;
        const m = PAGE.exec(p.s.trim());
        found.push({ title: title.replace(/\s+/g, ' ').trim(), x: x0, y: l.y, start: +m[1], end: m[2] ? +m[2] : +m[1], pdfPage: pg.p });
      }
    }
    // entries printed in the larger heading font without dot leaders ("Bulk Products A - Z ...... 36-49")
    for (const l of L) {
      if (l.t.some((t) => DOTS.test(t.s))) continue;
      for (const p of l.t.filter((t) => t.fs >= 9.8 && t.fs < 13 && PAGE.test(t.s.trim()) && t.x > 100)) {
        const title = l.t.filter((t) => t.x < p.x && t.x > p.x - 200 && t.fs >= 9.8 && t.fs < 13 && !PAGE.test(t.s.trim())).map((t) => t.s.trim()).join(' ');
        const m = PAGE.exec(p.s.trim());
        if (title.length > 3 && !/Order online/.test(title) && p.y > 60) found.push({ title, x: l.t[0].x, y: l.y, start: +m[1], end: m[2] ? +m[2] : +m[1], pdfPage: pg.p });
      }
    }
    // assign departments by column (nearest heading above, same column), carrying over when none
    found.sort((a, b) => (Math.round(a.x / 45) - Math.round(b.x / 45)) || b.y - a.y);
    for (const e of found) {
      const big = merged.filter((h) => Math.abs(h.x - e.x) < 14 && h.y > e.y).sort((a, b) => a.y - b.y)[0];
      const sm = smalls.filter((h) => Math.abs(h.x - e.x) < 14 && h.y > e.y).sort((a, b) => a.y - b.y)[0];
      if (big && (!sm || big.y <= sm.y + 0 || true)) dept = (sm && sm.y < big.y ? sm.s.trim() : big.text);
      else if (sm) dept = sm.s.trim();
      entries.push({ title: e.title, dept: dept.replace(/\s+/g, ' ').trim(), start: e.start, end: e.end });
    }
  }
  return entries;
}
