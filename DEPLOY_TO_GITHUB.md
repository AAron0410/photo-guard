# 將 Photo Guard 推送到 GitHub

本專案已備好可上傳的內容與 `.gitignore`，本地保留一份供 Cursor 修改，再推一份到 GitHub 留存／分享。

---

## 一、確認已安裝 Git

- 若未安裝：到 [https://git-scm.com/download/win](https://git-scm.com/download/win) 下載並安裝。
- 安裝後重新開一個終端機，執行 `git --version` 確認可用。

---

## 二、在 GitHub 建立一個「空」的儲存庫

1. 登入 [https://github.com](https://github.com)。
2. 右上角 **+** → **New repository**。
3. **Repository name** 自訂（例如 `photo-guard` 或 `anti-ai-photo-guard`）。
4. 選 **Public**。
5. **不要**勾選 "Add a README file"（保持空 repo）。
6. 按 **Create repository**。
7. 記下顯示的 **Repository URL**，例如：  
   `https://github.com/你的帳號/photo-guard.git`

---

## 三、在本機 photo-guard 資料夾執行（PowerShell 或命令提示字元）

在 **`photo-guard`** 資料夾裡執行（路徑請改成你的實際路徑）：

```powershell
cd "C:\Users\USER\Desktop\Anti-AI\photo-guard"

git init
git add .
git commit -m "Initial commit: Photo Guard 圖像防護網頁"

git branch -M main
git remote add origin https://github.com/你的帳號/你的repo名稱.git
git push -u origin main
```

- 把 **`https://github.com/你的帳號/你的repo名稱.git`** 換成你在第二步建立的儲存庫網址。
- 若 GitHub 要求登入，請用 Personal Access Token 或 GitHub CLI 認證（密碼已不支援）。

---

## 四、之後本地有修改，要再同步到 GitHub

在 `photo-guard` 資料夾執行：

```powershell
git add .
git commit -m "說明你做了什麼修改"
git push
```

---

## 五、別人要測試時

- 若你啟用 **GitHub Pages**：  
  **Settings** → **Pages** → Source 選 **main**、資料夾選 **/ (root)** → Save。  
  幾分鐘後網址會是：`https://你的帳號.github.io/你的repo名稱/`
- 或直接把 repo 的 **Clone / download** 網址給對方，請對方下載後用瀏覽器開 `index.html` 或在資料夾內用 `npx serve .` 跑本地預覽。
