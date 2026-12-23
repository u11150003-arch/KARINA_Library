#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function mimeForExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.png') return 'image/png';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.avif') return 'image/avif';
  return 'image/jpeg';
}

export function embedLibraryDataIntoHtml() {
  const booksJsonPath = path.join(ROOT_DIR, 'data', 'books.json');
  const indexHtmlPath = path.join(ROOT_DIR, 'index.html');
  if (!fs.existsSync(booksJsonPath) || !fs.existsSync(indexHtmlPath)) {
    throw new Error('Missing data/books.json or index.html');
  }

  const payload = JSON.parse(fs.readFileSync(booksJsonPath, 'utf8'));
  const assetPaths = new Set();

  if (payload.banner) assetPaths.add(payload.banner);
  for (const b of payload.books || []) {
    (b.covers || []).forEach((p) => p && assetPaths.add(p));
    (b.karinaImages || []).forEach((p) => p && assetPaths.add(p));
    (b.sources || []).forEach((s) => {
      if (s?.youtube?.thumbnail) assetPaths.add(s.youtube.thumbnail);
    });
  }

  const assetMap = {};
  for (const relPath of assetPaths) {
    if (relPath.startsWith('http://') || relPath.startsWith('https://') || relPath.startsWith('data:')) {
      continue;
    }
    const absPath = path.join(ROOT_DIR, relPath);
    if (fs.existsSync(absPath) && fs.statSync(absPath).size > 100) {
      const mime = mimeForExt(absPath);
      const b64 = fs.readFileSync(absPath).toString('base64');
      assetMap[relPath] = `data:${mime};base64,${b64}`;
    }
  }

  let html = fs.readFileSync(indexHtmlPath, 'utf8');
  const markerRegex = /\/\* __NOTION_DATA_START__ \*\/[\s\S]*?\/\* __NOTION_DATA_END__ \*\//;
  if (!markerRegex.test(html)) {
    throw new Error('Could not find __NOTION_DATA_START__ marker in index.html');
  }

  const block = [
    '/* __NOTION_DATA_START__ */',
    `    const FALLBACK_LIBRARY_DATA = ${JSON.stringify(payload, null, 2)};`,
    `    const EMBEDDED_ASSET_MAP = ${JSON.stringify(assetMap)};`,
    '    /* __NOTION_DATA_END__ */',
  ].join('\n');

  html = html.replace(markerRegex, () => block);
  fs.writeFileSync(indexHtmlPath, html);
  console.log(`[embed] Embedded ${ (payload.books || []).length } books and ${Object.keys(assetMap).length} images into index.html.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  embedLibraryDataIntoHtml();
}
