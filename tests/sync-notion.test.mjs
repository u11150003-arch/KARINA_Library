import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNotionImageUrl,
  normalizeUrlForDedupe,
  dedupeLinks,
  parseYouTubeMedia,
  smartMergeBook,
  plainTextFromRichText,
  extractRichTextLinks,
  extractNotionDate,
} from '../scripts/lib/notion-parser.mjs';

test('buildNotionImageUrl converts attachment: and external https: URLs into Notion public proxy URLs', () => {
  const spaceId = '5eb8ad95-8c93-810d-95e7-000305542308';
  const blockId = '3f88ad95-8c93-809d-b01b-e76190c44634';

  const attUrl = buildNotionImageUrl(
    'attachment:8c343dee-aeb9-4db6-8da6-6825ca68d4fd:438B3D59-7A61-40CB-B795-92229E57A268.webp',
    blockId,
    spaceId,
    800
  );
  assert.match(attUrl, /^https:\/\/typical-silverfish-34e\.notion\.site\/image\/attachment%3A8c343dee/);
  assert.match(attUrl, /table=block/);
  assert.match(attUrl, /id=3f88ad95-8c93-809d-b01b-e76190c44634/);
  assert.match(attUrl, /spaceId=5eb8ad95-8c93-810d-95e7-000305542308/);
  assert.match(attUrl, /width=800/);

  const extUrl = buildNotionImageUrl(
    'https://mblogthumb-phinf.pstatic.net/sample/book.jpg?type=w800',
    blockId,
    spaceId,
    800
  );
  assert.match(extUrl, /^https:\/\/typical-silverfish-34e\.notion\.site\/image\/https%3A%2F%2Fmblogthumb-phinf\.pstatic\.net/);
});

test('dedupeLinks merges identical URLs ignoring tracking parameters while preserving YouTube timestamps and playlists', () => {
  const links = [
    { label: '春天出版社', url: 'https://www.eslite.com/product/1001117012868896' },
    { label: '誠品線上', url: 'https://www.eslite.com/product/1001117012868896?srsltid=AYCX9vL_abc123' },
    { label: 'Readmoo 電子書', url: 'https://readmoo.com/book/210157016000101?rec_sid=cFs&rec_mid=543&srsltid=xyz' },
    { label: 'Readmoo 重複', url: 'https://readmoo.com/book/210157016000101' },
  ];

  const deduped = dedupeLinks(links);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].url, 'https://www.eslite.com/product/1001117012868896');
  assert.equal(deduped[1].url, 'https://readmoo.com/book/210157016000101');

  // Ensure YouTube timestamp t=47 is preserved in clean URL
  const ytKey1 = normalizeUrlForDedupe('https://youtu.be/h2kyDRDsTYM?si=7IKWUx-4h-3QCEXh&t=47');
  const ytKey2 = normalizeUrlForDedupe('https://www.youtube.com/watch?v=h2kyDRDsTYM&t=47');
  assert.equal(ytKey1, ytKey2);
});

test('parseYouTubeMedia extracts videoId, playlistId, and start seconds accurately', () => {
  const videoWithTime = parseYouTubeMedia('https://youtu.be/h2kyDRDsTYM?si=7IKWUx-4h-3QCEXh&t=47');
  assert.deepEqual(videoWithTime, {
    kind: 'video',
    videoId: 'h2kyDRDsTYM',
    startSeconds: 47,
    embedUrl: 'https://www.youtube-nocookie.com/embed/h2kyDRDsTYM?start=47',
    watchUrl: 'https://www.youtube.com/watch?v=h2kyDRDsTYM&t=47s',
  });

  const playlist = parseYouTubeMedia('https://youtube.com/playlist?list=PLWk6nxHc-4qZHGnQa6FuRWfr4vUV2d8a0&si=Ylm-jHksJ79kxp8d');
  assert.deepEqual(playlist, {
    kind: 'playlist',
    playlistId: 'PLWk6nxHc-4qZHGnQa6FuRWfr4vUV2d8a0',
    embedUrl: 'https://www.youtube-nocookie.com/embed/videoseries?list=PLWk6nxHc-4qZHGnQa6FuRWfr4vUV2d8a0',
    watchUrl: 'https://www.youtube.com/playlist?list=PLWk6nxHc-4qZHGnQa6FuRWfr4vUV2d8a0',
  });

  assert.equal(parseYouTubeMedia('https://www.instagram.com/p/DZg1dp7FIgm/'), null);
});

test('smartMergeBook keeps rich curated excerpts when Notion has empty or 1-char stub excerpts, but adopts new Notion links and excerpts when substantive', () => {
  const existing = {
    id: 'book-one-is-a-lie',
    title: '其中一句是謊言',
    excerpts: [
      { chapter: '第一章', text: '這是一段已經整理好的完整讀後節錄內容，不應該被空白或殘缺字元覆蓋。' }
    ],
    karinaMentions: [
      { tag: '260401 Bubble', ko: '만우절을 맞이하여...', zh: '為了迎接愚人節...' }
    ],
  };

  const fromNotionStub = {
    notionId: '40d8ad95-8c93-8065-a9bd-eaa958e0ce33',
    title: '其中一句是謊言',
    excerpts: [{ chapter: '李', text: '煥' }], // incomplete 1-char stub on Notion
    karinaMentions: [],
  };

  const merged1 = smartMergeBook(existing, fromNotionStub);
  assert.equal(merged1.excerpts.length, 1);
  assert.equal(merged1.excerpts[0].chapter, '第一章');
  assert.equal(merged1.karinaMentions.length, 1);

  const fromNotionUpdated = {
    notionId: '40d8ad95-8c93-8065-a9bd-eaa958e0ce33',
    title: '其中一句是謊言',
    excerpts: [
      { chapter: '第一章', text: '這是一段已經整理好的完整讀後節錄內容，不應該被空白或殘缺字元覆蓋。' },
      { chapter: '第二章', text: '這是後來在 Notion 新增的第二段完整讀後節錄，長度超過十個字，應該自動同步進網站！' }
    ],
  };

  const merged2 = smartMergeBook(existing, fromNotionUpdated);
  assert.equal(merged2.excerpts.length, 2);
  assert.equal(merged2.excerpts[1].chapter, '第二章');
});

test('Notion rich text & date helpers extract plain text, inline links, and formatted dates', () => {
  const prop = [
    ['260613-IG', [['a', 'https://www.instagram.com/p/DZg1dp7FIgm/']]],
    [', '],
    ['260401 bubble'],
  ];
  assert.equal(plainTextFromRichText(prop), '260613-IG, 260401 bubble');
  assert.deepEqual(extractRichTextLinks(prop), [
    { label: '260613-IG', url: 'https://www.instagram.com/p/DZg1dp7FIgm/' },
  ]);

  const dateProp = [['‣', [['d', { type: 'date', start_date: '2026-06-13' }]]]];
  assert.deepEqual(extractNotionDate(dateProp), {
    iso: '2026-06-13',
    formatted: '2026年6月13日',
  });
});

test('dedupeLinks strips Instagram cplk tracking param and deduplicates unlinked Bubble source tags', () => {
  const links = [
    { label: '知珉提及來源', url: 'https://www.instagram.com/p/DThhrHRj2r4/?cplk=N204enQyMnlycno2' },
    { label: 'Instagram 相關貼文', url: 'https://www.instagram.com/p/DThhrHRj2r4/' },
    { label: '260401 bubble', url: '' },
    { label: '260401 Bubble 推薦', url: '' },
  ];
  const deduped = dedupeLinks(links);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].url, 'https://www.instagram.com/p/DThhrHRj2r4/');
  assert.equal(deduped[0].label, 'Instagram 相關貼文');
});


