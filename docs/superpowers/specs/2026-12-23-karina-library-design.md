# KARINA Library Redesign & Auto-Notion Sync Specification

## 1. Intent & Aesthetic Direction
Transform `KARINA_Library` into a tactile, Japanese fresh indie-literary (`日系清新文青感`) digital reading room for Karina's book/media recommendations. Keep colors calm, natural, and desaturated (unbleached washi paper, sumi ink, pale hinoki wood, muted moss-gray accents), avoiding any flashy colors or decorative geometric shapes.

## 2. Core Goals
1. **Fix All Broken Book Covers & Mention Photos**: Download all Notion-hosted attachment & external images locally into `assets/covers/` and `assets/mentions/` so GitHub Pages serves every cover (Taiwan + Korean/Japanese original editions) and Karina mention screenshot with zero hotlink or missing-file failures.
2. **Complete & Deduplicated Notion Content**:
   - Include missing Notion database context: subtitle (`陸續整理她曾閱覽過的作品`), database views/filters (`全部`, `台灣出版`, `書籍` + ready for future `電影`/`影集`/`台灣未出版`), full video titles (`260209 katarinabluu-log`, `《장도바리바리》Season 3 EP.7 / EP.8` with timestamp `t=47`, Esquire Korea interview title), and embedded Notion images.
   - Deduplicate redundant links (merge duplicate publisher/bookstore URLs, unify source links with mention cards, and fix `在樹下傳達神諭的貓`'s accidental Eslite link collision with `五十人`).
3. **Realistic Book Materiality & Non-Cluttered Open-Book Spread**:
   - Render shelf books with French-groove spine creases, multi-layer fore-edge paper thickness, subtle cover board bevels, edition cover toggle, and natural contact shadow on pale wood planks.
   - Replace the long scrolling modal with a 2-page open-book spread (single-page flip on mobile) organized by 3 understated paper index tabs: **① 扉頁・館藏**, **② 知珉共讀（含內嵌 YouTube 秒數播放與截圖）**, and **③ 讀後節錄（一章節一頁翻閱）**.
4. **Zero-Key Automatic Notion Sync (Route A)**:
   - Implement `scripts/sync-notion.mjs` using Node 22 built-in `fetch` against Notion's public `typical-silverfish-34e.notion.site/api/v3/` endpoints (`loadCachedPageChunk` + `queryCollection`).
   - Smart-merge rule: update metadata, links, videos, and download new images into `assets/`, while **never overwriting non-empty existing `excerpts` or `karinaMentions` translations** when Notion's public page has empty excerpt blocks.
   - Add `.github/workflows/sync-notion.yml` running on a scheduled cron (`0 */6 * * *`) and `workflow_dispatch` to auto-commit any new Notion updates to GitHub Pages.

## 3. Anti-Goals
- No saturated colors, purple gradients, pill badges with pulsing dots, ALL-CAPS kickers, one-sided colored border bars, or emoji icons.
- No loss of existing curated reading excerpts currently stored in `index.html`.
