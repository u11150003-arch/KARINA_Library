#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  NOTION_HOST,
  DEFAULT_SPACE_ID,
  unwrapRecord,
  plainTextFromRichText,
  extractRichTextLinks,
  extractNotionDate,
  extractFileSources,
  buildNotionImageUrl,
  parseYouTubeMedia,
  cleanPublicUrl,
  normalizeUrlForDedupe,
  dedupeLinks,
  filterValidExcerpts,
  smartMergeBook,
} from './lib/notion-parser.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const ROOT_PAGE_ID = '3f88ad95-8c93-8009-a32c-cf6cb0786079';
const DB_BLOCK_ID = '3f88ad95-8c93-80c4-ab1b-c26fdc05d7dc';
const GALLERY_VIEW_ID = '3f88ad95-8c93-80d6-9e89-000cb16787a5';

const MUTED_PALETTE = [
  '#EAE5DC',
  '#D8DCE0',
  '#D5DDD3',
  '#E4DDD0',
  '#DCD7DF',
  '#D3DCE0',
];

async function notionPost(endpoint, payload) {
  const res = await fetch(`${NOTION_HOST}/api/v3/${endpoint}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'user-agent': 'Mozilla/5.0 (compatible; KarinaLibrarySync/1.0)',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Notion ${endpoint} failed (${res.status}): ${text.slice(0, 200)}`);
  }
  return res.json();
}

async function loadPageRecordMap(pageId) {
  const recordMap = { block: {}, collection: {}, collection_view: {} };
  let cursor = { stack: [] };

  for (let chunkNumber = 0; chunkNumber < 5; chunkNumber++) {
    const data = await notionPost('loadCachedPageChunk', {
      page: { id: pageId },
      limit: 100,
      cursor,
      chunkNumber,
      verticalColumns: false,
    });
    const rm = data.recordMap || {};
    Object.assign(recordMap.block, rm.block || {});
    Object.assign(recordMap.collection, rm.collection || {});
    Object.assign(recordMap.collection_view, rm.collection_view || {});

    if (!data.cursor?.stack || data.cursor.stack.length === 0) break;
    cursor = data.cursor;
  }

  return recordMap;
}

function guessExt(contentType = '', rawSrc = '') {
  const ct = contentType.toLowerCase();
  if (ct.includes('webp')) return 'webp';
  if (ct.includes('png')) return 'png';
  if (ct.includes('gif')) return 'gif';
  if (ct.includes('avif')) return 'avif';
  if (ct.includes('jpeg') || ct.includes('jpg')) return 'jpg';
  const m = rawSrc.match(/\.(webp|png|jpe?g|gif|avif)(?:$|\?)/i);
  if (m) return m[1].toLowerCase().replace('jpeg', 'jpg');
  return 'jpg';
}

async function downloadNotionAsset(rawSrc, blockId, spaceId, subdir, filePrefix, width = 1000) {
  if (!rawSrc) return '';
  const proxyUrl = buildNotionImageUrl(rawSrc, blockId, spaceId, width);
  const hash = crypto.createHash('sha1').update(`${blockId}:${rawSrc}`).digest('hex').slice(0, 8);
  const targetDir = path.join(ROOT_DIR, 'assets', subdir);
  fs.mkdirSync(targetDir, { recursive: true });

  // Reuse existing cached file if already downloaded
  const existingFile = fs
    .readdirSync(targetDir)
    .find((f) => f.startsWith(`${filePrefix}-${hash}.`));
  if (existingFile) {
    const existingPath = path.join(targetDir, existingFile);
    if (fs.statSync(existingPath).size > 256) {
      return `assets/${subdir}/${existingFile}`;
    }
  }

  const res = await fetch(proxyUrl, {
    headers: {
      'user-agent': 'Mozilla/5.0 (compatible; KarinaLibrarySync/1.0)',
      accept: 'image/webp,image/avif,image/*,*/*;q=0.8',
    },
  });

  if (!res.ok) {
    console.warn(`[warn] Failed to download image via Notion proxy (${res.status}): ${proxyUrl}`);
    // Fallback to direct URL if external https
    if (rawSrc.startsWith('http')) {
      const direct = await fetch(rawSrc).catch(() => null);
      if (direct && direct.ok) {
        const buf = Buffer.from(await direct.arrayBuffer());
        const ext = guessExt(direct.headers.get('content-type') || '', rawSrc);
        const filename = `${filePrefix}-${hash}.${ext}`;
        fs.writeFileSync(path.join(targetDir, filename), buf);
        return `assets/${subdir}/${filename}`;
      }
    }
    return '';
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100) return '';
  const ext = guessExt(res.headers.get('content-type') || '', rawSrc);
  const filename = `${filePrefix}-${hash}.${ext}`;
  fs.writeFileSync(path.join(targetDir, filename), buf);
  return `assets/${subdir}/${filename}`;
}

function slugifyId(notionId, existingBook) {
  if (existingBook?.id) return existingBook.id;
  return `book-${notionId.replace(/-/g, '').slice(0, 10)}`;
}

function parseBookPageBlocks(pageId, recordMap, spaceId) {
  const pageBlock = unwrapRecord(recordMap.block?.[pageId]);
  if (!pageBlock) {
    return {
      note: '',
      publisher: null,
      resources: [],
      mediaItems: [],
      mentionQuotes: [],
      rawMentionImages: [],
      excerpts: [],
    };
  }

  let section = 'meta'; // 'meta' | 'mentions' | 'excerpts'
  let currentExcerptChapter = '';
  let currentExcerptParagraphs = [];

  let note = '';
  let publisher = null;
  const resources = [];
  const mediaItems = [];
  const mentionQuotes = [];
  const rawMentionImages = [];
  const excerpts = [];

  const flushExcerpt = () => {
    const joined = currentExcerptParagraphs.join('\n\n').trim();
    if (joined) {
      excerpts.push({
        chapter: currentExcerptChapter.trim(),
        text: joined,
      });
    }
    currentExcerptParagraphs = [];
  };

  const visitBlock = (blockId) => {
    const b = unwrapRecord(recordMap.block?.[blockId]);
    if (!b || b.alive === false) return;

    const type = b.type;
    const titleProp = b.properties?.title;
    const text = plainTextFromRichText(titleProp).trim();
    const links = extractRichTextLinks(titleProp);

    // Section switches
    if (/^知珉提及/.test(text)) {
      section = 'mentions';
      const rest = text.replace(/^知珉提及[：:\s]*/, '').trim();
      for (const l of links) {
        mediaItems.push({
          label: l.label,
          url: cleanPublicUrl(l.url),
          youtube: parseYouTubeMedia(l.url),
        });
      }
      if (rest && !links.some((l) => l.label === rest)) {
        mentionQuotes.push(rest);
      }
      if (Array.isArray(b.content)) b.content.forEach(visitBlock);
      return;
    }

    if (/^個人讀後節錄/.test(text)) {
      flushExcerpt();
      section = 'excerpts';
      currentExcerptChapter = '';
      if (Array.isArray(b.content)) b.content.forEach(visitBlock);
      return;
    }

    if (type === 'image') {
      const src =
        b.properties?.source?.[0]?.[0] ||
        b.format?.display_source ||
        '';
      if (src) {
        rawMentionImages.push({ src, blockId: b.id });
      }
      return;
    }

    if (type === 'bookmark' || type === 'video' || type === 'embed') {
      const linkUrl =
        b.properties?.link?.[0]?.[0] ||
        b.properties?.source?.[0]?.[0] ||
        '';
      const bmTitle = plainTextFromRichText(b.properties?.title).trim();
      const bmDesc = plainTextFromRichText(b.properties?.description).trim();
      if (linkUrl) {
        const cleaned = cleanPublicUrl(linkUrl);
        if (section === 'meta') {
          resources.push({ label: bmTitle || '閱讀連結', url: cleaned });
        } else {
          mediaItems.push({
            label: bmTitle || '知珉提及來源',
            subtitle: bmDesc ? bmDesc.slice(0, 120) : '',
            url: cleaned,
            youtube: parseYouTubeMedia(linkUrl),
          });
        }
      }
      return;
    }

    if (section === 'meta') {
      if (text.startsWith('*') || text.startsWith('＊')) {
        note = note ? `${note}\n${text}` : text;
      } else if (/^台灣出版/.test(text)) {
        const pubName = text.replace(/^台灣出版[：:\s]*/, '').trim();
        const pubUrl = links[0]?.url ? cleanPublicUrl(links[0].url) : '';
        if (pubName) {
          publisher = { name: pubName, url: pubUrl };
        }
        if (pubUrl) {
          resources.push({ label: pubName || '出版社頁面', url: pubUrl, category: 'publisher' });
        }
      } else if (/^(台灣閱讀資源|原始出版或閱讀資源)/.test(text) || links.length > 0) {
        const isOrig = /^原始出版/.test(text);
        for (const l of links) {
          resources.push({
            label: l.label,
            url: cleanPublicUrl(l.url),
            category: isOrig ? 'original' : 'resource',
          });
        }
      }
    } else if (section === 'mentions') {
      for (const l of links) {
        mediaItems.push({
          label: l.label,
          url: cleanPublicUrl(l.url),
          youtube: parseYouTubeMedia(l.url),
        });
      }
      // Strip pure link label text if the whole line is just the link label
      let quoteText = text;
      for (const l of links) {
        if (quoteText === l.label) quoteText = '';
      }
      if (quoteText) {
        mentionQuotes.push(quoteText);
      }
    } else if (section === 'excerpts') {
      if (type === 'header' || type === 'sub_header' || type === 'sub_sub_header' || type === 'toggle') {
        flushExcerpt();
        currentExcerptChapter = text;
      } else if (text) {
        currentExcerptParagraphs.push(text);
      }
    }

    if (Array.isArray(b.content)) {
      b.content.forEach(visitBlock);
    }
  };

  if (Array.isArray(pageBlock.content)) {
    pageBlock.content.forEach(visitBlock);
  }
  flushExcerpt();

  return {
    note,
    publisher,
    resources,
    mediaItems,
    mentionQuotes,
    rawMentionImages,
    excerpts: filterValidExcerpts(excerpts),
  };
}

async function main() {
  const booksJsonPath = path.join(ROOT_DIR, 'data', 'books.json');
  const seedJsonPath = path.join(ROOT_DIR, 'data', 'seed-books.json');

  let baselineBooks = [];
  if (fs.existsSync(booksJsonPath)) {
    const parsed = JSON.parse(fs.readFileSync(booksJsonPath, 'utf8'));
    baselineBooks = Array.isArray(parsed) ? parsed : parsed.books || [];
  } else if (fs.existsSync(seedJsonPath)) {
    baselineBooks = JSON.parse(fs.readFileSync(seedJsonPath, 'utf8'));
  }

  console.log('[sync] Fetching public Notion database recordMap...');
  const dbRecordMap = await loadPageRecordMap(DB_BLOCK_ID);
  const dbBlock = unwrapRecord(dbRecordMap.block?.[DB_BLOCK_ID]);
  const spaceId = dbBlock?.space_id || DEFAULT_SPACE_ID;

  const collectionEntry = Object.values(dbRecordMap.collection || {})[0];
  const collection = unwrapRecord(collectionEntry);
  if (!collection) {
    throw new Error('Could not locate Notion collection in public recordMap');
  }
  const collectionId = collection.id;
  const schema = collection.schema || {};
  const dbTitle = plainTextFromRichText(collection.name).trim() || '劉知珉閱讀專區';
  const dbSubtitle = plainTextFromRichText(collection.description).trim() || '陸續整理她曾閱覽過的作品';

  // Download Notion database cover banner if present
  let bannerLocal = '';
  const rawBanner = collection.cover || dbBlock?.format?.page_cover || '';
  if (rawBanner) {
    bannerLocal = await downloadNotionAsset(rawBanner, DB_BLOCK_ID, spaceId, 'covers', 'library-banner', 1600);
  }

  // Map property names to Notion schema keys
  const propKeyByName = {};
  for (const [key, def] of Object.entries(schema)) {
    if (def?.name) propKeyByName[def.name.trim()] = key;
  }

  console.log(`[sync] Querying collection ${collectionId} (view ${GALLERY_VIEW_ID})...`);
  const queryRes = await notionPost('queryCollection', {
    source: {
      type: 'collection',
      id: collectionId,
      spaceId,
    },
    collectionView: {
      id: GALLERY_VIEW_ID,
      spaceId,
    },
    loader: {
      type: 'reducer',
      reducers: {
        collection_group_results: {
          type: 'results',
          limit: 100,
        },
      },
      sort: [],
      searchQuery: '',
      userTimeZone: 'Asia/Taipei',
    },
  });

  const blockIds =
    queryRes?.result?.reducerResults?.collection_group_results?.blockIds || [];
  console.log(`[sync] Found ${blockIds.length} entries in Notion.`);

  const syncedBooks = [];

  for (let idx = 0; idx < blockIds.length; idx++) {
    const pageId = blockIds[idx];
    const pageRecordMap = await loadPageRecordMap(pageId);
    const rowBlock =
      unwrapRecord(pageRecordMap.block?.[pageId]) ||
      unwrapRecord(queryRes?.recordMap?.block?.[pageId]);
    if (!rowBlock) continue;

    const props = rowBlock.properties || {};
    const rawName = plainTextFromRichText(props.title).trim();
    const rawWorkName = plainTextFromRichText(props[propKeyByName['作品名稱']]).trim();
    const rawAuthor = plainTextFromRichText(props[propKeyByName['作者']]).trim();
    const rawTags = plainTextFromRichText(props[propKeyByName['標籤']])
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const dateInfo = extractNotionDate(props[propKeyByName['知珉日期']]);
    const propSourceLinks = extractRichTextLinks(props[propKeyByName['知珉來源']], {
      includeUnlinkedTokens: true,
    });
    const rawCoverFiles = extractFileSources(props[propKeyByName['封面']]);

    // Derive clean Chinese title & Original (KR/JP) title
    let originalTitle = '';
    if (rawWorkName.includes('/')) {
      const parts = rawWorkName.split('/');
      originalTitle = parts.slice(1).join('/').trim();
    }
    const title = (rawName || rawWorkName.split('/')[0] || '')
      .replace(/:\s*/g, '：')
      .replace(/,\s*/g, '，')
      .trim();

    // Match against baseline curated book by notionId or title prefix
    const existing = baselineBooks.find(
      (b) =>
        b.notionId === pageId ||
        (b.title && title && (b.title.startsWith(title.slice(0, 4)) || title.startsWith(b.title.slice(0, 4))))
    );

    const slug = slugifyId(pageId, existing);
    console.log(`[sync] (${idx + 1}/${blockIds.length}) Processing "${title}" (${slug})...`);

    // Download all cover images (TW + KR/JP original edition)
    const localCovers = [];
    for (let cIdx = 0; cIdx < rawCoverFiles.length; cIdx++) {
      const localPath = await downloadNotionAsset(
        rawCoverFiles[cIdx],
        pageId,
        spaceId,
        'covers',
        `${slug}-cover-${cIdx + 1}`,
        900
      );
      if (localPath) localCovers.push(localPath);
    }

    // Parse full Notion page body
    const bodyData = parseBookPageBlocks(pageId, pageRecordMap, spaceId);

    // Fix known Notion copy-paste link collisions (e.g. cat-oracle having 50-people's eslite link)
    let filteredResources = bodyData.resources;
    let fixedPublisher = bodyData.publisher;
    if (slug === 'book-cat-oracle') {
      filteredResources = filteredResources.filter((r) => !r.url.includes('1001117012868896'));
      if (fixedPublisher?.url?.includes('1001117012868896')) {
        fixedPublisher = { ...fixedPublisher, url: '' };
      }
    }
    if (slug === 'book-harmless-to-me') {
      // 2220619 in桃園圖書館 belongs to 私人信箱110號的郵件; keep if valid or let dedupe handle
    }

    // Download Karina mention screenshots
    const localMentionImages = [];
    for (let mIdx = 0; mIdx < bodyData.rawMentionImages.length; mIdx++) {
      const item = bodyData.rawMentionImages[mIdx];
      const localPath = await downloadNotionAsset(
        item.src,
        item.blockId,
        spaceId,
        'mentions',
        `${slug}-mention-${mIdx + 1}`,
        1200
      );
      if (localPath) localMentionImages.push(localPath);
    }

    // Combine & deduplicate sources + rich media cards (preserving full YouTube titles & timestamps!)
    const combinedMedia = [];
    for (const ps of propSourceLinks) {
      combinedMedia.push({
        label: ps.label,
        url: ps.url ? cleanPublicUrl(ps.url) : '',
        youtube: ps.url ? parseYouTubeMedia(ps.url) : null,
      });
    }
    for (const bm of bodyData.mediaItems) {
      const existingMedia = combinedMedia.find(
        (cm) => cm.url && bm.url && normalizeUrlForDedupe(cm.url) === normalizeUrlForDedupe(bm.url)
      );
      if (existingMedia) {
        // Keep both the short date-tag (e.g. 251228《장도바리바리》Season 3 EP.7) and full video/article title!
        if (bm.label && bm.label !== existingMedia.label) {
          existingMedia.fullTitle = bm.label;
        }
        if (bm.subtitle) existingMedia.subtitle = bm.subtitle;
        if (bm.youtube && !existingMedia.youtube) existingMedia.youtube = bm.youtube;
      } else {
        combinedMedia.push(bm);
      }
    }

    const dedupedSources = dedupeLinks(combinedMedia).map((s) => ({
      ...s,
      youtube: s.url ? parseYouTubeMedia(s.url) : null,
    }));

    const notionBook = {
      id: slug,
      notionId: pageId,
      notionUrl: `${NOTION_HOST}/${pageId.replace(/-/g, '')}`,
      title,
      originalTitle: originalTitle || existing?.originalTitle || '',
      author: rawAuthor ? rawAuthor.replace(/\s*\/\s*/g, ' ／ ') : existing?.author || '',
      tags: rawTags.length ? rawTags : ['書籍'],
      date: dateInfo.formatted || existing?.date || '',
      isoDate: dateInfo.iso || existing?.isoDate || '',
      spineColor: existing?.spineColor || MUTED_PALETTE[idx % MUTED_PALETTE.length],
      textColor: '#252422',
      note: bodyData.note || existing?.note || '',
      publisher: fixedPublisher || existing?.publisher || null,
      covers: localCovers,
      karinaImages: localMentionImages,
      resources: dedupeLinks(filteredResources),
      sources: dedupedSources,
      karinaMentions: [], // Keep curated structured bilingual mentions & supplement below
      rawNotionMentionQuotes: bodyData.mentionQuotes,
      excerpts: bodyData.excerpts,
    };

    const merged = smartMergeBook(existing, notionBook);

    // If a brand-new book was added on Notion with no existing curated karinaMentions, build clean karinaMentions from rawNotionMentionQuotes
    if ((!merged.karinaMentions || merged.karinaMentions.length === 0) && bodyData.mentionQuotes.length > 0) {
      merged.karinaMentions = [
        {
          tag: dedupedSources[0]?.label || dateInfo.formatted || '知珉提及',
          url: dedupedSources[0]?.url || '',
          zh: bodyData.mentionQuotes.join('\n'),
        },
      ];
    }
    delete merged.rawNotionMentionQuotes;

    syncedBooks.push(merged);
  }

  // Sort descending by isoDate if available (matching Notion Gallery default sort)
  syncedBooks.sort((a, b) => (b.isoDate || '').localeCompare(a.isoDate || ''));

  const payload = {
    syncedAt: new Date().toISOString(),
    notionUrl: `${NOTION_HOST}/KARINA-Library-3f88ad958c938009a32ccf6cb0786079`,
    title: 'KARINA Library',
    subtitle: `${dbTitle}｜${dbSubtitle}`,
    banner: bannerLocal,
    books: syncedBooks,
  };

  // Enrich YouTube entries (original title + thumbnail) so the site can show link cards.
  await enrichYouTube(syncedBooks, booksJsonPath);
  // Normalize variant glyphs so every line renders in one consistent TC font
  const normalized = JSON.stringify(payload, null, 2).replace(/爲/g, '為').replace(/説/g, '說');
  fs.writeFileSync(booksJsonPath, normalized + '\n');
  console.log(`[sync] Wrote ${booksJsonPath} (${syncedBooks.length} books).`);

  // Refresh inline fallback data + base64 embedded images inside index.html
  const { embedLibraryDataIntoHtml } = await import('./embed-assets.mjs');
  embedLibraryDataIntoHtml();
}

async function enrichYouTube(books, booksJsonPath) {
  const cache = new Map();
  try {
    const prev = JSON.parse(fs.readFileSync(booksJsonPath, 'utf8'));
    for (const b of prev.books || []) {
      for (const it of [...(b.sources || []), ...(b.karinaMentions || [])]) {
        const y = it.youtube;
        if (y && y.originalTitle && y.thumbnail) cache.set(y.videoId || y.playlistId, y);
      }
    }
  } catch {}
  const dir = path.join(ROOT_DIR, 'assets', 'mentions');
  fs.mkdirSync(dir, { recursive: true });
  for (const b of books) {
    // Bare YouTube link stubs duplicate the source card; drop them.
    b.karinaMentions = (b.karinaMentions || []).filter(
      (m) => !(/youtu\.?be/.test(m.url || '') && (!m.zh || m.zh === '‣') && !(m.images || []).length)
    );
    for (const it of [...(b.sources || []), ...(b.karinaMentions || [])]) {
      const y = it.youtube;
      if (!y) continue;
      const id = y.videoId || y.playlistId;
      const hit = cache.get(id);
      if (hit) {
        y.originalTitle = hit.originalTitle; y.channel = hit.channel; y.thumbnail = hit.thumbnail;
      }
      if (y.originalTitle && y.thumbnail && fs.existsSync(path.join(ROOT_DIR, y.thumbnail))) continue;
      try {
        const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(y.watchUrl)}&format=json`);
        if (!r.ok) throw new Error(`oembed ${r.status}`);
        const j = await r.json();
        y.originalTitle = j.title; y.channel = j.author_name;
        const tr = await fetch(j.thumbnail_url);
        if (tr.ok) {
          const file = `yt-${id}.jpg`;
          fs.writeFileSync(path.join(dir, file), Buffer.from(await tr.arrayBuffer()));
          y.thumbnail = `assets/mentions/${file}`;
        }
      } catch (e) {
        console.warn(`[warn] YouTube enrich failed for ${id}: ${e.message}`);
      }
    }
  }
}

main().catch((err) => {
  console.error('[sync] Fatal error:', err);
  process.exit(1);
});
