# KARINA Library｜劉知珉閱讀專區

- **線上閱覽室**：https://u11150003-arch.github.io/KARINA_Library/
- **公開 Notion 資料庫來源**：https://typical-silverfish-34e.notion.site/KARINA-Library-3f88ad958c938009a32ccf6cb0786079

## 特色與自動連動架構

1. **日系清新文青實體書質感**：遵循 [DESIGN.md](./DESIGN.md) 設計規範，採用未漂白和紙色票、墨色字體排印、淺白樺／檜木原木層板與具備書背裝訂書溝（French Groove）及多層書頁切口厚度的實體書造型，支援台版／韓日原版雙書封切換。
2. **雙頁攤開文庫本翻閱體驗**：以「扉頁・館藏」、「知珉共讀（含內嵌秒數播放 YouTube 影片卡與截圖相簿）」、「讀後節錄（按章節雙頁對開翻頁）」三大紙質書籤索引收納豐富內容，保持版面清爽留白。
3. **零金鑰自動同步 Notion + 本地圖片永久備份**：
   - `.github/workflows/sync-notion.yml` 每 6 小時自動執行 `node scripts/sync-notion.mjs`（亦可在 GitHub Actions 頁面點擊 **Run workflow** 立即同步）。
   - 自動從公開 Notion 頁面抓取最新書籍／作品、去重後的閱讀連結與影音出處，並將所有書封與提及圖片下載保存至 `assets/covers/` 與 `assets/mentions/`，徹底避免外部防盜連或連結失效破圖。
