# Lib Staff Catalog Search

A searchable, sortable view of a supplier's annual wholesale catalog plus its monthly sale catalogs, with an
order-sheet builder (exports the items you pick to an .xls). It runs entirely in the browser; the data is a
static file (`app/data.js`) that gets rebuilt whenever new catalogs arrive.

## Using it

Open `app/index.html` (double-click), or the published site. Search by name, brand, item # or UPC; filter by
category, section, brand, price, sale/new and dietary attributes. Type a quantity next to any product to add it
to the order sheet, enter your name, then download the .xls.

## Updating when new catalogs arrive

The source PDFs/spreadsheets are **not in this repo** (large files). To rebuild the data:

1. Install [Node.js](https://nodejs.org) and run `npm install` in this folder (first time only).
2. Drop the new file into this folder (or a `catalogs/` subfolder):
   - Monthly sale catalog: file name must contain "Sale" and `M-YY`, e.g. `Sale Catalog 1-27.pdf`
   - New annual catalog: file name must contain "Wholesale" or "Annual"; the newest file wins
   - Optional spreadsheet `Annual_Catalog_*.xlsx`: adds brand, dietary flags and case counts
3. Double-click `update.bat` (same as `npm run build`). It re-reads the files, rewrites `app/data.js`
   and opens the app. PDFs are cached in `.cache/`, so only new files take time.
4. Commit and push `app/data.js`; the site redeploys automatically (see `.github/workflows/pages.yml`).

## How it works

- `lib/extract.mjs` pulls positioned text out of each PDF. `lib/parse.mjs` turns table rows
  (item #, name, UPC, price, SRP) into products, tracking brand/category headings. `lib/toc.mjs` reads the
  annual catalog's table of contents.
- `build.mjs` merges everything by item # and writes `app/data.js`.
- Brand and dietary flags come from the spreadsheet when the item is in it; items only in the PDFs use the
  brand heading printed in the catalog. Items only in the spreadsheet (not in the current annual PDF or the
  latest sale catalog) are dropped.
- Categories: `lib/classify.mjs` assigns each product to a department by keyword rules (edit to taste);
  the catalog's own section/heading is kept as the "Section" filter.
- The price shown is the sale price when the item is on sale in the latest sale catalog, otherwise the
  regular wholesale price.
