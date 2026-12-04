# Pokémon GO PVE 陣容圖鑑

單檔網頁圖鑑 + 本機小伺服器，可勾選已擁有的寶可夢並存成本地 `owned.json`。

- `index.html`：圖鑑（搜尋含進化前、屬性克制表、深淺色切換、進化前查看）
- `server.js`：Node 本機伺服器（127.0.0.1:8765），讀寫 `owned.json`，頁面關閉後自動結束
- `launch.vbs`：隱藏主控台啟動伺服器
- `icon.ico` / `make_icon.py`：圖示與產生腳本

執行：`node server.js`，瀏覽器開 http://127.0.0.1:8765/ 。`owned.json` 不納入版控。
