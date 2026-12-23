export const NOTION_HOST = 'https://typical-silverfish-34e.notion.site';
export const DEFAULT_SPACE_ID = '5eb8ad95-8c93-810d-95e7-000305542308';

const STRIP_QUERY_PARAMS = new Set([
  'srsltid',
  'si',
  'cplk',
  'igsh',
  'igshid',
  'rec_sid',
  'rec_mid',
  'rec_pid',
  'rec_id',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'qs',
  'serialNo',
]);

/**
 * Unwraps Notion recordMap entries across both legacy `{ value: {...} }`
 * and nested `{ value: { value: {...}, role } }` shapes.
 */
export function unwrapRecord(entry) {
  if (!entry) return null;
  if (entry.value && entry.value.value && typeof entry.value.value === 'object') {
    return entry.value.value;
  }
  if (entry.value && typeof entry.value === 'object') {
    return entry.value;
  }
  return entry;
}

/**
 * Extracts concatenated plain text from a Notion v3 rich-text array.
 */
export function plainTextFromRichText(prop) {
  if (!Array.isArray(prop)) return '';
  return prop.map((seg) => (Array.isArray(seg) ? seg[0] || '' : '')).join('');
}

/**
 * Extracts all `['a', url]` links (and non-empty plain-text tokens if requested)
 * from a Notion v3 rich-text property.
 */
export function extractRichTextLinks(prop, { includeUnlinkedTokens = false } = {}) {
  if (!Array.isArray(prop)) return [];
  const results = [];
  for (const seg of prop) {
    if (!Array.isArray(seg)) continue;
    const text = String(seg[0] || '').trim();
    const decorations = Array.isArray(seg[1]) ? seg[1] : [];
    const anchor = decorations.find((d) => Array.isArray(d) && d[0] === 'a' && d[1]);
    if (anchor) {
      results.push({ label: text || anchor[1], url: anchor[1] });
    } else if (includeUnlinkedTokens) {
      const cleaned = text.replace(/^[,、，\s]+|[,、，\s]+$/g, '');
      if (cleaned) {
        results.push({ label: cleaned, url: '' });
      }
    }
  }
  return results;
}

/**
 * Extracts ISO date (`YYYY-MM-DD`) and Traditional Chinese formatted date
 * (`YYYY年M月D日`) from a Notion v3 date property.
 */
export function extractNotionDate(prop) {
  if (!Array.isArray(prop)) return { iso: '', formatted: '' };
  for (const seg of prop) {
    const decorations = Array.isArray(seg?.[1]) ? seg[1] : [];
    for (const d of decorations) {
      if (Array.isArray(d) && d[0] === 'd' && d[1]?.start_date) {
        const iso = d[1].start_date;
        const [y, m, day] = iso.split('-').map((n) => parseInt(n, 10));
        if (y && m && day) {
          return { iso, formatted: `${y}年${m}月${day}日` };
        }
        return { iso, formatted: iso };
      }
    }
  }
  return { iso: '', formatted: '' };
}

/**
 * Extracts raw file/media source strings (`attachment:...` or `https://...`)
 * from a Notion v3 `file` property.
 */
export function extractFileSources(prop) {
  if (!Array.isArray(prop)) return [];
  const sources = [];
  for (const seg of prop) {
    if (!Array.isArray(seg)) continue;
    const text = String(seg[0] || '').trim();
    const decorations = Array.isArray(seg[1]) ? seg[1] : [];
    const anchor = decorations.find((d) => Array.isArray(d) && d[0] === 'a' && d[1]);
    if (anchor && anchor[1]) {
      sources.push(anchor[1]);
    } else if (text.startsWith('http://') || text.startsWith('https://') || text.startsWith('attachment:')) {
      sources.push(text);
    }
  }
  return sources;
}

/**
 * Builds a public Notion image proxy URL that works without cookies for both
 * `attachment:<uuid>:<filename>` and external `https://...` image URLs.
 */
export function buildNotionImageUrl(rawSrc, blockId, spaceId = DEFAULT_SPACE_ID, width = 1000) {
  if (!rawSrc) return '';
  if (rawSrc.startsWith(`${NOTION_HOST}/image/`)) return rawSrc;
  if (rawSrc.startsWith('/image/')) return `${NOTION_HOST}${rawSrc}`;

  const encoded = encodeURIComponent(rawSrc);
  const params = new URLSearchParams({
    table: 'block',
    id: blockId,
    spaceId,
    width: String(width),
    userId: '',
    cache: 'v2',
  });
  return `${NOTION_HOST}/image/${encoded}?${params.toString()}`;
}

/**
 * Parses YouTube video / playlist links (preserving `t=` start seconds).
 */
export function parseYouTubeMedia(rawUrl) {
  if (!rawUrl) return null;
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  if (host !== 'youtube.com' && host !== 'youtu.be' && host !== 'm.youtube.com') {
    return null;
  }

  const parseStart = (val) => {
    if (!val) return 0;
    const num = parseInt(String(val).replace(/s$/i, ''), 10);
    return Number.isFinite(num) && num > 0 ? num : 0;
  };

  if (u.pathname === '/playlist' && u.searchParams.get('list')) {
    const playlistId = u.searchParams.get('list');
    return {
      kind: 'playlist',
      playlistId,
      embedUrl: `https://www.youtube-nocookie.com/embed/videoseries?list=${playlistId}`,
      watchUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
    };
  }

  let videoId = '';
  if (host === 'youtu.be') {
    videoId = u.pathname.replace(/^\//, '').split('/')[0];
  } else if (u.pathname === '/watch') {
    videoId = u.searchParams.get('v') || '';
  } else if (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/embed/')) {
    videoId = u.pathname.split('/')[2] || '';
  }

  if (!videoId) return null;
  const startSeconds = parseStart(u.searchParams.get('t') || u.searchParams.get('start'));
  const embedParams = startSeconds > 0 ? `?start=${startSeconds}` : '';
  const watchParams = startSeconds > 0 ? `&t=${startSeconds}s` : '';

  return {
    kind: 'video',
    videoId,
    startSeconds,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}${embedParams}`,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}${watchParams}`,
  };
}

/**
 * Produces a cleaned URL string with tracking query parameters stripped.
 */
export function cleanPublicUrl(rawUrl) {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl.trim());
    for (const key of [...u.searchParams.keys()]) {
      if (STRIP_QUERY_PARAMS.has(key)) {
        u.searchParams.delete(key);
      }
    }
    return u.toString();
  } catch {
    return rawUrl.trim();
  }
}

/**
 * Normalizes a URL into a canonical equivalence key for deduplication.
 */
export function normalizeUrlForDedupe(rawUrl) {
  if (!rawUrl) return '';
  const yt = parseYouTubeMedia(rawUrl);
  if (yt) {
    return yt.kind === 'playlist'
      ? `yt:playlist:${yt.playlistId}`
      : `yt:video:${yt.videoId}:${yt.startSeconds || 0}`;
  }
  try {
    const cleaned = cleanPublicUrl(rawUrl);
    const u = new URL(cleaned);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    const path = u.pathname.replace(/\/+$/, '');
    const sortedParams = [...u.searchParams.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    return `${host}${path}${sortedParams ? '?' + sortedParams : ''}`;
  } catch {
    return rawUrl.trim();
  }
}

/**
 * Deduplicates an array of `{ label, url, ... }` link objects while keeping
 * cleaned URLs and preferring more informative labels when duplicates collide.
 */
export function dedupeLinks(links = []) {
  const isGenericLabel = (lbl = '') =>
    !lbl ||
    lbl === '知珉提及來源' ||
    lbl === '閱讀連結' ||
    lbl === '相關連結' ||
    /^https?:\/\//i.test(lbl) ||
    lbl.includes('重複');

  const map = new Map();
  for (const item of links) {
    if (!item || (!item.url && !item.label)) continue;
    if (!item.url) {
      const normText = item.label
        .trim()
        .toLowerCase()
        .replace(/\s*(推薦|分享)\s*$/g, '')
        .replace(/\s+/g, ' ');
      const textKey = `text:${normText}`;
      if (!map.has(textKey)) {
        map.set(textKey, { ...item, url: '' });
      } else {
        const prev = map.get(textKey);
        if ((item.label || '').length > (prev.label || '').length) {
          prev.label = item.label;
        }
      }
      continue;
    }
    const key = normalizeUrlForDedupe(item.url);
    const cleanedUrl = cleanPublicUrl(item.url);
    if (!map.has(key)) {
      map.set(key, { ...item, url: cleanedUrl });
    } else {
      const prev = map.get(key);
      if (
        (isGenericLabel(prev.label) && !isGenericLabel(item.label)) ||
        (!isGenericLabel(item.label) && (item.label || '').length > (prev.label || '').length)
      ) {
        prev.label = item.label;
      }
    }
  }
  return [...map.values()];
}

/**
 * Filters out empty or accidental 1-3 character stub excerpts from Notion
 * and splits standalone `-` / `---` separated passages into individual pages
 * with extracted page numbers (e.g. `p.213-214`) when no chapter heading exists.
 */
export function filterValidExcerpts(excerpts = []) {
  const expanded = [];
  for (const ex of excerpts || []) {
    const rawBody = (ex?.text || '').trim();
    if (rawBody.length < 10) continue;
    const chapter = (ex?.chapter || '').trim();

    if (!chapter && /\n\s*[-—]{1,3}\s*(?:\n|$)/.test(rawBody)) {
      const chunks = rawBody
        .split(/\n\s*[-—]{1,3}\s*(?:\n|$)/)
        .map((c) => c.trim())
        .filter((c) => c.length >= 10);
      chunks.forEach((chunk, idx) => {
        const pageMatch = chunk.match(/p\.?\s*(\d+(?:\s*[-–~至]\s*\d+)?)\s*$/i);
        const autoLabel = pageMatch ? `p.${pageMatch[1].replace(/\s+/g, '')}` : `節錄 ${idx + 1}`;
        expanded.push({ chapter: autoLabel, text: chunk });
      });
    } else {
      expanded.push({ chapter, text: rawBody });
    }
  }
  return expanded;
}

/**
 * Smart-merges a newly synced Notion book record with an existing curated book record:
 * - Always adopts new/updated Notion metadata, cover images, mention images, and deduplicated links
 * - Preserves curated `excerpts` and bilingual `karinaMentions` when Notion's public body is empty/stub
 */
export function smartMergeBook(existing = {}, notionBook = {}) {
  const validNotionExcerpts = filterValidExcerpts(notionBook.excerpts);
  const validExistingExcerpts = filterValidExcerpts(existing.excerpts);

  const excerpts =
    validNotionExcerpts.length > 0 ? validNotionExcerpts : validExistingExcerpts;

  const hasSubstantiveNotionMentions =
    Array.isArray(notionBook.karinaMentions) &&
    notionBook.karinaMentions.some((m) => ((m.ko || '') + (m.zh || '')).trim().length >= 8);

  let karinaMentions = existing.karinaMentions || [];
  if (hasSubstantiveNotionMentions) {
    // Merge while keeping existing bilingual pairs if Notion only has Korean or only Chinese
    karinaMentions = notionBook.karinaMentions.map((nm) => {
      const match = (existing.karinaMentions || []).find(
        (em) =>
          (nm.url && em.url && normalizeUrlForDedupe(nm.url) === normalizeUrlForDedupe(em.url)) ||
          (nm.ko && em.ko && em.ko.includes(nm.ko.slice(0, 12)))
      );
      if (!match) return nm;
      return {
        ...match,
        ...nm,
        ko: nm.ko || match.ko,
        zh: nm.zh && nm.zh.length >= (match.zh || '').length ? nm.zh : match.zh || nm.zh,
      };
    });
    // Also retain any additional curated mentions from existing that weren't in Notion's body (e.g., 260805-IG quote)
    for (const em of existing.karinaMentions || []) {
      const alreadyIncluded = karinaMentions.some(
        (km) =>
          (km.url && em.url && normalizeUrlForDedupe(km.url) === normalizeUrlForDedupe(em.url)) ||
          (km.tag && em.tag && km.tag === em.tag)
      );
      if (!alreadyIncluded) {
        karinaMentions.push(em);
      }
    }
  }

  const covers =
    notionBook.covers && notionBook.covers.length > 0
      ? notionBook.covers
      : existing.covers || [];

  const karinaImages =
    notionBook.karinaImages && notionBook.karinaImages.length > 0
      ? notionBook.karinaImages
      : existing.karinaImages || [];

  const resources = dedupeLinks([
    ...(notionBook.resources || []),
    ...(existing.resources || []),
  ]);

  const sources = dedupeLinks([
    ...(notionBook.sources || []),
    ...(existing.sources || []),
  ]);

  return {
    ...existing,
    ...notionBook,
    id: existing.id || notionBook.id,
    notionId: notionBook.notionId || existing.notionId,
    title: notionBook.title || existing.title,
    originalTitle: notionBook.originalTitle || existing.originalTitle,
    author: notionBook.author || existing.author,
    date: notionBook.date || existing.date,
    isoDate: notionBook.isoDate || existing.isoDate,
    tags: notionBook.tags?.length ? notionBook.tags : existing.tags || ['書籍'],
    spineColor: existing.spineColor || notionBook.spineColor || '#D9D3C7',
    textColor: existing.textColor || notionBook.textColor || '#252422',
    publisher: notionBook.publisher || existing.publisher || null,
    note: notionBook.note || existing.note || '',
    covers,
    karinaImages,
    resources,
    sources,
    karinaMentions,
    excerpts,
  };
}
