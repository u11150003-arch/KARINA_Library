# DESIGN.md — KARINA Library（日系清新文青閱讀室）

## Creative North Star: "Morning Light in a Quiet Tokyo Bookshop"
靈感取自代官山蔦屋書店與日本獨立文庫選書室的清晨光景：溫潤未漂白的和紙肌理、淺白樺／檜木原木層板、沉靜的墨色排印與克制的留白。沒有任何鮮豔刺眼的色彩，也沒有多餘的幾何裝飾或花俏圖形，讓「實體書本的紙張立體感」與「知珉的閱讀文字」成為唯一主角。

---

## 1. Color Palette (Desaturated Natural Paper & Sumi Ink)

嚴格禁止高飽和色彩、螢光色、紫色漸層或大面積鮮豔色塊。所有色彩皆帶有自然紙張與礦物墨水的低彩度溫潤感：

| Token | Hex | Role & Contrast |
| :--- | :--- | :--- |
| `--bg-room` | `#F6F4EF` | 生成り色（Kinari）— 閱讀室牆面與背景底色 |
| `--bg-paper` | `#FCFBF8` | 和紙白（Washi）— 攤開書頁右頁／主紙張表面 |
| `--bg-paper-verso` | `#F8F5EE` | 左頁微陰影紙色，營造雙頁書本的自然受光差 |
| `--bg-inset` | `#EFECE4` | 亞麻淺灰米 — 搜尋框、內嵌書籤卡與次級容器底色 |
| `--ink-primary` | `#252422` | 墨色（Sumi）— 主標題與內文（對比度 > 12.5:1） |
| `--ink-secondary` | `#57534E` | 灰墨 — 作者、出版資訊、次要內文（對比度 > 6.5:1） |
| `--ink-muted` | `#6E6A63` | 枯茶灰 — 日期、頁碼與輔助說明（對比度 ≥ 4.7:1，符合 WCAG AA） |
| `--accent-moss` | `#5B685E` | 青磁鼠／淡千歳綠 — 唯一低彩度點綴色（用於目前啟用的書籤索引與互動焦點） |
| `--wood-top` | `#ECE6DA` | 淺檜木／白樺木層板頂面受光色 |
| `--wood-face` | `#DFD7C7` | 原木層板正面木色 |
| `--wood-shadow` | `#C9BFA9` | 原木層板下緣收邊色 |
| `--border-hairline` | `rgba(37, 36, 34, 0.10)` | 極細紙張分隔線與書頁邊界 |

---

## 2. Typography

延續專案指定的跨語系字體基礎，並融入日系文庫本的呼吸感排版：

- **主要無襯線／古典人文體**：`'Carme', 'Chocolate Classical Sans', 'Gothic A1', sans-serif` — 負責介面導覽、中英韓對照資訊、清晰易讀的長篇內文。
- **文庫本襯線點綴**：`'Shippori Mincho', 'Chocolate Classical Sans', serif` — 僅用於攤開書本內的書名扉頁、章節標題與書頁頁碼（`tabular-nums`），帶出日系實體文庫本的印刷氣質。
- **排版紀律**：
  - 內文行寬控制在 `60–72ch`（雙頁書單頁內控制在 `34–42ch`），中文行高 `1.85`、韓文行高 `1.75`。
  - 禁止在標題上方放置全大寫英文小標（No ALL-CAPS eyebrow/kicker）。
  - 禁止使用 Emoji 充當介面圖示；一律使用 `1.5px` 等線條極簡 SVG 圖示。

---

## 3. Physical Book Materiality (擬真實體書材質規範)

每本書在書架上必須呈現真實印刷品的物理結構，而非扁平圖片卡：

1. **書背裝訂壓槽（French Groove & Spine Crease）**：左側 `0%–7%` 處具備精裝／平裝書裝訂壓痕的微亮邊與凹槽暗影。
2. **紙張漫反射與微倒角封皮**：書封表面帶有極淡的紙張漫射光澤（無塑膠反光），封皮邊緣具 `2px–4px` 微圓角。
3. **真實書頁切口厚度（Fore-Edge Paper Stack）**：書本右側與上緣透過多層米白紙張堆疊投影（`#F5F2EA` → `#E9E4D8` → `#DDD6C7`）呈現實體書頁厚度；書本立於淺檜木層板上時投下柔和接觸陰影（Contact Shadow）。
4. **雙版本書封切換（台版／韓日原版）**：若該書收錄多張封面，可在書封與扉頁一鍵切換檢視台灣譯本與韓／日原版封面。

---

## 4. Open-Book Spread & Page-Turn Architecture (雙頁攤開翻書結構)

為徹底避免長彈窗的冗長感，點擊書籍後展開為**「實體雙頁攤開文庫本」**（桌面版左右雙頁＋中央書縫立體陰影；手機版自動轉為單頁左右翻閱），右側邊緣附有**低彩度紙質索引書籤（Bookmark Tabs）**：

- **索引一｜扉頁・館藏（About & Editions）**：
  - 左頁：立體書封（可切換台版／原版封面）、原文與中文書名。
  - 右頁：圖書館藏書票風格的作者、知珉提及日期、出版資訊，以及**去重整併後**的借閱與購書入口（圖書館實體書、電子書、台／韓／日書店，絕不重複列出相同網址）。
- **索引二｜知珉共讀（Karina's Note & Media）**：
  - 左頁：知珉提及原話（韓中雙語對照引文）與出處日期。
  - 右頁：Notion 完整影音與連結（YouTube 影片支援點擊直接在書頁內嵌播放並自動跳轉對應秒數，如 `0:47`；IG／Weverse／Esquire 專訪以素雅書籤卡呈現）＋知珉提及現場截圖相簿（點擊可放大檢視原圖）。
- **索引三｜讀後節錄（Reading Excerpts — 按章節分頁翻閱）**：
  - 若該書有個人讀後節錄，頂部顯示極簡章節書籤列，**每一頁僅呈現單一章節／段落與原書頁碼**，透過「上一頁／下一頁」或鍵盤方向鍵 `←` `→` 翻頁閱讀，版面始終留有舒適留白。

---

## 5. Motion & Accessibility Rules

- 曲線統一採用 `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`。
- 書架取書微傾（Hover）僅在 `@media (hover: hover) and (pointer: fine)` 觸發，耗時 `220ms`，僅動畫化 `transform` 與 `box-shadow`（嚴禁 `transition: all`）。
- 攤開書本進場耗時 `260ms`（由 `scale(0.97) translateY(8px)` 至 `1`），翻頁過渡 `220ms`。
- 完整支援 `@media (prefers-reduced-motion: reduce)`（移除位移，保留柔和透明度切換）與鍵盤操作（`Esc` 闔上書本、`←` / `→` 翻頁）。
