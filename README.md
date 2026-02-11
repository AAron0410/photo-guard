# Photo Guard 網頁版

在瀏覽器**本地**為照片加上防 AI 竄改保護，靈感來自 [MIT Photo Guard](https://github.com/MadryLab/photoguard)。  
照片**不會上傳、不會被儲存**，全部在您裝置內處理，以增加信任。

## 功能

- **批量上傳**：最多 20 張照片（點擊或拖曳）
- **本地處理**：以肉眼難以察覺的像素擾動干擾 AI 圖像編輯（換裝、換臉等）
- **下載**：每張處理完成後可點擊「下載照片」取得保護後的 PNG

## 使用方式

1. 用瀏覽器直接開啟 `index.html`，或在本機起一個靜態伺服器：
   ```bash
   # 例如用 Python
   python -m http.server 8080
   # 或 npx
   npx serve .
   ```
2. 開啟網頁後，將照片拖曳到上傳區或點擊選擇檔案。
3. 等待處理完成，在每張照片旁點「下載照片」儲存保護後的圖片。

## 技術說明

- 使用 Canvas 2D 讀取像素，施加**高頻低幅擾動**與**輕微隨機噪聲**，干擾常見 AI 編碼器與擴散模型對圖片的理解。
- 不依賴任何後端或雲端服務，無需安裝，純前端執行。

## 對抗測試（評估保護強度）

**推薦**：開啟 **`test.html`** 做**本地對抗測試**，使用瀏覽器內建的 MobileNet 對「原圖 vs 保護後」做辨識並比較結果，**無上傳、無免費額度限制**，可直接執行一輪檢視效果。

另有 **[對抗測試計畫](docs/ADVERSARIAL_TEST_PLAN.md)**：本地測試步驟、市面免費 AI 工具清單（可選）、評估標準、強度調整方式。

網頁提供**保護強度**選項（低 / 中 / 高），可產生不同強度版本供 A/B 測試；下載檔名會帶 `-protected-low` / `-protected` / `-protected-high` 方便對照。

## 檔案結構

```
photo-guard/
├── index.html
├── css/style.css
├── js/photoGuard.js   # 擾動演算法（支援 strength 參數）
├── js/app.js          # 上傳、批次、下載、強度選項
├── docs/
│   └── ADVERSARIAL_TEST_PLAN.md   # 對抗測試計畫
└── README.md
```
