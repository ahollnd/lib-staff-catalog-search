// Extracts positioned text from a PDF, with an on-disk cache keyed by file size + mtime
// so only new/changed PDFs get re-read when you run the update.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'fs';
import path from 'path';

export async function extractPdf(file, cacheDir) {
  const st = fs.statSync(file);
  const key = path.basename(file).replace(/[^\w.-]+/g, '_') + `.${st.size}.${Math.round(st.mtimeMs)}.json`;
  const cachePath = path.join(cacheDir, key);
  if (fs.existsSync(cachePath)) return JSON.parse(fs.readFileSync(cachePath, 'utf8'));

  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), verbosity: 0 }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    pages.push({
      p,
      items: tc.items.filter((i) => i.str.trim()).map((i) => ({
        s: i.str,
        x: Math.round(i.transform[4] * 10) / 10,
        y: Math.round(i.transform[5] * 10) / 10,
        fs: Math.round(Math.hypot(i.transform[0], i.transform[1]) * 10) / 10,
        w: Math.round(i.width * 10) / 10,
      })),
    });
    page.cleanup();
    if (p % 25 === 0) process.stdout.write(`  page ${p}/${doc.numPages}\r`);
  }
  await doc.destroy();
  fs.mkdirSync(cacheDir, { recursive: true });
  // drop stale cache entries for this file
  for (const f of fs.readdirSync(cacheDir)) if (f.startsWith(path.basename(file).replace(/[^\w.-]+/g, '_') + '.') && f !== key) fs.unlinkSync(path.join(cacheDir, f));
  fs.writeFileSync(cachePath, JSON.stringify(pages));
  return pages;
}
