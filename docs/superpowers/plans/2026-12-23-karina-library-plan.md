# KARINA Library Redesign & Notion Auto-Sync Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild KARINA Library with a Japanese fresh literary aesthetic, realistic physical book materiality, paginated open-book reading spreads, zero broken images, and zero-key GitHub Actions sync from the public Notion database.

**Architecture:** Extract book records into `data/books.json` + local cached media in `assets/covers/` and `assets/mentions/` (with an inline fallback copy in `index.html` so opening `index.html` directly or via GitHub Pages always works). A zero-dependency Node.js ES module `scripts/sync-notion.mjs` queries the public Notion site (`typical-silverfish-34e.notion.site`), downloads images via Notion's public image proxy, deduplicates links, and smart-merges updates without erasing curated reading excerpts. `.github/workflows/sync-notion.yml` runs on a 6-hour schedule and manual dispatch.

**Tech Stack:** Vanilla HTML5 / CSS3 (custom properties following `DESIGN.md`) / Vanilla ES6 JS, Node.js 22 (`node:test` for TDD, native `fetch` for Notion public v3 sync), GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-23-karina-library-design.md`

## Global Constraints
- Follow `DESIGN.md` palette (`#F6F4EF` kinari room, `#FCFBF8` washi paper, `#252422` sumi ink, `#5B685E` muted moss accent, `#ECE6DA`–`#C9BFA9` pale hinoki wood) and typography (`Carme`, `Chocolate Classical Sans`, `Gothic A1`, `Shippori Mincho`).
- Preserve all existing Chinese reading excerpts and bilingual Karina quotes when Notion's public entry body has empty/stub excerpt blocks.
- Deduplicate publisher/resource/source links by normalized URL while preserving clean human-readable labels.
- No `transition: all`, no `scale(0)`, no emoji icons, hover gated by `@media (hover: hover) and (pointer: fine)`, full `prefers-reduced-motion` support.

## Review Focus
1. Notion public attachment URLs (`attachment:<uuid>:<filename>`) must be converted to `https://typical-silverfish-34e.notion.site/image/<encoded>?table=block&id=<blockId>&spaceId=<spaceId>&width=1200&cache=v2` so downloads succeed without auth cookies.
2. External hotlink-protected images (e.g. Naver `mblogthumb-phinf.pstatic.net` on 《對我無害之人》) must also be fetched through Notion's image proxy or downloaded locally so the browser never hits 403 hotlink errors.
3. Deduplicating URLs must strip tracking query params (`srsltid`, `rec_sid`, `rec_id`, `si`) when comparing equivalence, while keeping YouTube timestamp `t=47` intact!
4. Books with 0 reading excerpts (e.g. 《其中一句是謊言》 where Notion only has stub `李 / 煥`) must ignore 1–2 character stub fragments and gracefully hide or disable the Excerpts tab rather than showing broken fragments.
5. Long excerpts inside a chapter page must remain comfortably scrollable or paginated inside the open-book page without overflowing or breaking mobile single-page layout.

---

### Task 1: Notion Public Sync Parser, Link Deduplicator & Smart Merger (TDD)

**Files:**
- Create: `scripts/lib/notion-parser.mjs`
- Create: `scripts/sync-notion.mjs`
- Create: `data/seed-books.json`
- Test: `tests/sync-notion.test.mjs`

- [ ] **Step 1: Write failing tests in `tests/sync-notion.test.mjs`** covering:
  - `buildNotionImageUrl(rawSrc, blockId, spaceId)` for both `attachment:...` and `https://...` URLs
  - `dedupeLinks(links)` removing duplicate URLs (ignoring `srsltid` / `rec_*` tracking params while preserving YouTube `t=47` and `list=...`)
  - `parseYouTubeEmbed(url)` extracting videoId / playlistId and start seconds (`t=47` -> `start=47`)
  - `smartMergeBook(existingBook, notionBook)` preserving rich `excerpts` when Notion has empty or `< 10` char stub excerpts, while updating new Notion fields/links/books.
- [ ] **Step 2: Run `node --test tests/sync-notion.test.mjs` and verify it fails.**
- [ ] **Step 3: Implement `scripts/lib/notion-parser.mjs`, extract current curated data into `data/seed-books.json` (fixing 《在樹下傳達神諭的貓》's Eslite URL), and implement `scripts/sync-notion.mjs` to query `https://typical-silverfish-34e.notion.site/api/v3/`, download all cover & mention images to `assets/covers/` and `assets/mentions/`, write `data/books.json`, and sync embedded fallback JSON.**
- [ ] **Step 4: Run `node --test tests/sync-notion.test.mjs` and `node scripts/sync-notion.mjs`, verifying all unit tests pass and every image file in `data/books.json` exists locally on disk with non-zero bytes.**

### Task 2: GitHub Actions Zero-Key Auto-Sync Workflow

**Files:**
- Create: `.github/workflows/sync-notion.yml`

- [ ] **Step 1: Create `.github/workflows/sync-notion.yml`** with `schedule` (`cron: '0 */6 * * *'`), `workflow_dispatch`, Node 22 setup, running `node scripts/sync-notion.mjs`, and committing `data/books.json`, `assets/`, and `index.html` if changed.
- [ ] **Step 2: Validate YAML syntax with Python/Node check.**

### Task 3: Realistic Japanese Indie-Literary Bookshelf & Paginated Open-Book UI

**Files:**
- Modify: `index.html`
- Modify: `README.md`

- [ ] **Step 1: Rebuild `index.html` following `DESIGN.md`**:
  - Warm Kinari & Washi palette, `Shippori Mincho` + `Carme` + `Chocolate Classical Sans` + `Gothic A1` typography, 1.5px authored SVG icons.
  - Header & calm library intro bar incorporating Notion's subtitle (`陸續整理她曾閱覽過的作品`), search, view toggle (`書架陳列` / `藏書目錄`), category/edition filters (`全部`, `台灣出版`, `書籍`, dynamic future tags like `電影` / `影集`), and sync timestamp / Notion link.
  - Realistic 3D book component on pale Hinoki shelves: French groove spine crease, multi-layered fore-edge paper thickness, contact shadow, subtle hover pull-out (`@media (hover: hover)`), and dual-cover toggle badge when original KR/JP cover exists.
  - Open-Book 2-page spread modal with central spine gutter shadow, keyboard navigation (`Esc`, `←`, `→`), mobile single-page responsive layout, and 3 calm paper index tabs:
    1. `扉頁・館藏` (Book cover with TW/Original toggle + catalog metadata card + deduplicated library/ebook/bookstore links)
    2. `知珉共讀` (Karina quotes in KR/ZH + inline playable YouTube embed card with timestamp support + IG/Weverse/Esquire bookmark cards + lightbox-viewable mention screenshots)
    3. `讀後節錄` (Chapter-by-chapter paginated book pages with chapter index pills, page numbers, and `上一頁 / 下一頁` page-flip transition so long text is never overwhelming).
- [ ] **Step 2: Re-run `node scripts/sync-notion.mjs` so `index.html`'s inline fallback dataset matches `data/books.json` identically.**

### Task 4: Live Browser Verification (Desktop & Mobile) & Motion/Craft Audit

- [ ] **Step 1: Start local HTTP server (`IsDaemon: true`) and inspect via `browser` subagent** at desktop (`1280x800`) and mobile (`390x844`):
  - Verify all 6 book covers load with `naturalWidth > 0` (0 broken images) and edition cover toggle works.
  - Click books to verify all 3 open-book tabs (`扉頁・館藏`, `知珉共讀`, `讀後節錄`), chapter page turning, YouTube timestamped card, and mention photos (`naturalWidth > 0`).
- [ ] **Step 2: Run motion & craft-floor self-audit, commit cleanly, and push/report to user.**
