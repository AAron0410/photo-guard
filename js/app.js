(function () {
  "use strict";

  const MAX_FILES = 20;
  const DEFAULT_STRENGTH = 2.5;
  const uploadZone = document.getElementById("uploadZone");
  const fileInput = document.getElementById("fileInput");
  const limitHint = document.getElementById("limitHint");
  const photoGrid = document.getElementById("photoGrid");
  const downloadAllRow = document.getElementById("downloadAllRow");
  const downloadAllBtn = document.getElementById("downloadAllBtn");

  function getProcessOptions() {
    return {
      strength: DEFAULT_STRENGTH,
      adaptive: true,
      maxDimension: 1024
    };
  }

  function setLimitHint(text, warn) {
    limitHint.textContent = text;
    limitHint.classList.toggle("warn", !!warn);
  }

  function addCards(files) {
    const fragment = document.createDocumentFragment();
    const seed = Math.floor(Math.random() * 0x7fffffff);

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const card = document.createElement("div");
      card.className = "card";
      card.dataset.index = String(photoGrid.children.length + fragment.childNodes.length);

      const name = file.name || "image";
      card.innerHTML =
        '<div class="thumb-placeholder">載入中…</div>' +
        '<div class="card-info">' +
        '<div class="card-name" title="' + escapeHtml(name) + '">' + escapeHtml(name) + '</div>' +
        '<div class="card-status">等待處理</div>' +
        '<div class="card-actions"></div>' +
        "</div>";

      const thumbEl = card.querySelector(".thumb-placeholder");
      const statusEl = card.querySelector(".card-status");
      const actionsEl = card.querySelector(".card-actions");

      fragment.appendChild(card);

      const img = new Image();
      const objectUrl = URL.createObjectURL(file);

      img.onload = function () {
        URL.revokeObjectURL(objectUrl);
        thumbEl.classList.remove("thumb-placeholder");
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        let w = img.width;
        let h = img.height;
        const max = 400;
        if (w > max || h > max) {
          const r = Math.min(max / w, max / h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(img, 0, 0, w, h);
        canvas.style.width = "100%";
        canvas.style.aspectRatio = "1";
        canvas.style.objectFit = "cover";
        thumbEl.replaceWith(canvas);

        statusEl.textContent = "處理中…";
        statusEl.classList.add("processing");

        PhotoGuard.processImage(img, seed + i, getProcessOptions())
          .then(function (result) {
            statusEl.textContent = "已保護，可下載";
            statusEl.classList.remove("processing");
            statusEl.classList.add("done");

            const fileName = getDownloadName(name);
            card.protectedBlob = result.blob;
            card.protectedName = fileName;

            const downloadBtn = document.createElement("a");
            downloadBtn.className = "btn btn-primary";
            downloadBtn.textContent = "下載照片";
            downloadBtn.download = fileName;
            downloadBtn.href = URL.createObjectURL(result.blob);
            downloadBtn.target = "_blank";
            actionsEl.appendChild(downloadBtn);

            updateDownloadAllVisibility();
          })
          .catch(function (err) {
            statusEl.textContent = "處理失敗：" + (err && err.message ? err.message : "未知錯誤");
            statusEl.classList.remove("processing");
          });
      };

      img.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        thumbEl.textContent = "無法載入圖片";
        statusEl.textContent = "載入失敗";
      };

      img.src = objectUrl;
    }

    photoGrid.appendChild(fragment);
    updateLimitHint();
  }

  function getDownloadName(originalName) {
    const base = originalName.replace(/\.[^.]+$/, "") || "image";
    return base + "-protected.png";
  }

  function updateDownloadAllVisibility() {
    const cards = photoGrid.querySelectorAll(".card");
    const doneCount = Array.from(cards).filter(function (c) { return c.protectedBlob; }).length;
    if (downloadAllRow) {
      downloadAllRow.hidden = doneCount === 0;
    }
  }

  function downloadAllSequential() {
    const cards = photoGrid.querySelectorAll(".card");
    const items = Array.from(cards).filter(function (c) { return c.protectedBlob; });
    if (items.length === 0) return;
    var delay = 0;
    var step = 400;
    items.forEach(function (card, idx) {
      setTimeout(function () {
        var name = card.protectedName || ("image-" + (idx + 1) + "-protected.png");
        var a = document.createElement("a");
        a.href = URL.createObjectURL(card.protectedBlob);
        a.download = name;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
      }, delay);
      delay += step;
    });
  }

  function escapeHtml(s) {
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function updateLimitHint() {
    const n = photoGrid.querySelectorAll(".card").length;
    if (n >= MAX_FILES) {
      setLimitHint("已達上限 " + MAX_FILES + " 張。", true);
    } else {
      setLimitHint("目前 " + n + " 張，最多 " + MAX_FILES + " 張。", false);
    }
  }

  function handleFiles(files) {
    if (!files || !files.length) return;
    const list = Array.from(files).filter(function (f) {
      return f.type && f.type.indexOf("image/") === 0;
    });
    const current = photoGrid.querySelectorAll(".card").length;
    const remaining = Math.max(0, MAX_FILES - current);
    const toAdd = list.slice(0, remaining);
    if (toAdd.length < list.length) {
      setLimitHint("已達上限，僅加入前 " + toAdd.length + " 張。", true);
    }
    if (toAdd.length) addCards(toAdd);
  }

  uploadZone.addEventListener("click", function () {
    if (photoGrid.querySelectorAll(".card").length >= MAX_FILES) return;
    fileInput.click();
  });

  fileInput.addEventListener("change", function () {
    handleFiles(fileInput.files);
    fileInput.value = "";
  });

  uploadZone.addEventListener("dragover", function (e) {
    e.preventDefault();
    uploadZone.classList.add("drag-over");
  });

  uploadZone.addEventListener("dragleave", function () {
    uploadZone.classList.remove("drag-over");
  });

  uploadZone.addEventListener("drop", function (e) {
    e.preventDefault();
    uploadZone.classList.remove("drag-over");
    handleFiles(e.dataTransfer.files);
  });

  uploadZone.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      uploadZone.click();
    }
  });

  if (downloadAllBtn) {
    downloadAllBtn.addEventListener("click", downloadAllSequential);
  }

  updateLimitHint();
})();
