(function () {
  "use strict";

  const DEFAULT_STRENGTH = 2.5;
  const testFile = document.getElementById("testFile");
  const runTest = document.getElementById("runTest");

  function getProcessOptions() {
    return { strength: DEFAULT_STRENGTH, adaptive: true };
  }
  const statusBox = document.getElementById("statusBox");
  const previewRow = document.getElementById("previewRow");
  const previewOriginal = document.getElementById("previewOriginal");
  const previewProtected = document.getElementById("previewProtected");
  const resultsRow = document.getElementById("resultsRow");
  const resultOriginal = document.getElementById("resultOriginal");
  const resultProtected = document.getElementById("resultProtected");
  const summaryBox = document.getElementById("summaryBox");
  const posePreviewRow = document.getElementById("posePreviewRow");
  const poseCanvasOriginal = document.getElementById("poseCanvasOriginal");
  const poseCanvasProtected = document.getElementById("poseCanvasProtected");
  const poseStatsOriginal = document.getElementById("poseStatsOriginal");
  const poseStatsProtected = document.getElementById("poseStatsProtected");
  const poseSummaryBox = document.getElementById("poseSummaryBox");

  let mobilenetModel = null;
  let poseDetector = null;

  /** MoveNet COCO 17 關鍵點連線（索引）用於畫骨架 */
  var POSE_EDGES = [
    [0, 1], [0, 2], [1, 3], [2, 4],
    [5, 6], [5, 7], [7, 9], [6, 8], [8, 10],
    [5, 11], [6, 12], [11, 12],
    [11, 13], [13, 15], [12, 14], [14, 16]
  ];
  var KEYPOINT_NAMES = ["nose", "left_eye", "right_eye", "left_ear", "right_ear",
    "left_shoulder", "right_shoulder", "left_elbow", "right_elbow", "left_wrist", "right_wrist",
    "left_hip", "right_hip", "left_knee", "right_knee", "left_ankle", "right_ankle"];

  function showStatus(msg, type) {
    statusBox.innerHTML = "<div class=\"status-msg " + (type || "") + "\">" + escapeHtml(msg) + "</div>";
    statusBox.hidden = false;
  }

  function escapeHtml(s) {
    var div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function loadModel() {
    if (mobilenetModel) return Promise.resolve(mobilenetModel);
    if (typeof mobilenet === "undefined") {
      return Promise.reject(new Error("MobileNet 未載入，請確認網路連線與 CDN。"));
    }
    showStatus("正在載入 MobileNet 模型（約 5MB）…", "loading");
    return mobilenet.load({ version: 2, alpha: 1.0 }).then(function (model) {
      mobilenetModel = model;
      showStatus("模型已載入。", "done");
      return model;
    }).catch(function (err) {
      showStatus("模型載入失敗：" + (err && err.message ? err.message : String(err)), "err");
      throw err;
    });
  }

  function loadPoseDetector() {
    if (poseDetector) return Promise.resolve(poseDetector);
    if (typeof poseDetection === "undefined") {
      return Promise.reject(new Error("pose-detection 未載入，請確認網路連線與 CDN。"));
    }
    showStatus("正在載入 MoveNet 姿態模型（約 3MB）…", "loading");
    var model = poseDetection.SupportedModels.MoveNet;
    var config = (typeof poseDetection.movenet !== "undefined" && poseDetection.movenet.modelType)
      ? { modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING } : undefined;
    return poseDetection.createDetector(model, config).then(function (detector) {
      poseDetector = detector;
      return detector;
    }).catch(function (err) {
      showStatus("姿態模型載入失敗：" + (err && err.message ? err.message : String(err)), "err");
      throw err;
    });
  }

  function drawPoseOnCanvas(canvas, imageSource, poses) {
    var w = imageSource.width || imageSource.videoWidth;
    var h = imageSource.height || imageSource.videoHeight;
    if (!w || !h) return;
    canvas.width = w;
    canvas.height = h;
    var ctx = canvas.getContext("2d");
    ctx.drawImage(imageSource, 0, 0);
    if (!poses || !poses.length) return;
    var pose = poses[0];
    var kps = pose.keypoints || [];
    var minScore = 0.2;
    ctx.strokeStyle = "rgba(0, 255, 100, 0.8)";
    ctx.lineWidth = 2;
    POSE_EDGES.forEach(function (edge) {
      var a = kps[edge[0]];
      var b = kps[edge[1]];
      if (a && b && a.score >= minScore && b.score >= minScore) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    });
    ctx.fillStyle = "rgba(255, 100, 0, 0.9)";
    kps.forEach(function (kp) {
      if (kp.score >= minScore) {
        ctx.beginPath();
        ctx.arc(kp.x, kp.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function getPoseStats(poses) {
    if (!poses || !poses.length) return { count: 0, avgScore: 0 };
    var kps = poses[0].keypoints || [];
    var valid = kps.filter(function (k) { return k.score >= 0.2; });
    var sum = valid.reduce(function (s, k) { return s + k.score; }, 0);
    return { count: valid.length, avgScore: valid.length ? sum / valid.length : 0 };
  }

  function poseCenter(keypoints) {
    var valid = (keypoints || []).filter(function (k) { return k && k.score >= 0.2; });
    if (!valid.length) return null;
    var sx = 0, sy = 0;
    valid.forEach(function (k) { sx += k.x; sy += k.y; });
    return { x: sx / valid.length, y: sy / valid.length };
  }

  function comparePoses(posesOrig, posesProt, imageWidth, imageHeight) {
    if (!posesOrig || !posesOrig.length || !posesProt || !posesProt.length) return null;
    var ko = posesOrig[0].keypoints || [];
    var kp = posesProt[0].keypoints || [];
    var count = 0;
    var totalDrift = 0;
    var totalConfDrop = 0;
    KEYPOINT_NAMES.forEach(function (_, i) {
      var a = ko[i];
      var b = kp[i];
      if (a && b && a.score >= 0.2 && b.score >= 0.2) {
        count++;
        totalDrift += Math.hypot(a.x - b.x, a.y - b.y);
        totalConfDrop += (a.score - b.score);
      }
    });
    var c0 = poseCenter(ko);
    var c1 = poseCenter(kp);
    var diag = (imageWidth && imageHeight) ? Math.hypot(imageWidth, imageHeight) : 1;
    var centerDist = (c0 && c1) ? Math.hypot(c0.x - c1.x, c0.y - c1.y) : 0;
    var likelyDifferentTarget = diag > 0 && centerDist > diag * 0.25;
    return count ? {
      keypointsCompared: count,
      avgDriftPx: totalDrift / count,
      avgConfDrop: totalConfDrop / count,
      likelyDifferentTarget: likelyDifferentTarget
    } : null;
  }

  function renderPredictions(listEl, predictions) {
    listEl.innerHTML = "";
    if (!predictions || !predictions.length) {
        listEl.innerHTML = "<li>無結果</li>";
        return;
    }
    var top5 = predictions.slice(0, 5);
    top5.forEach(function (p) {
      var li = document.createElement("li");
      li.innerHTML = "<span>" + escapeHtml(p.className) + "</span><span class=\"prob\">" + (p.probability ? (p.probability * 100).toFixed(1) + "%" : "-") + "</span>";
      listEl.appendChild(li);
    });
  }

  function runAdversarialTest() {
    var file = testFile && testFile.files && testFile.files[0];
    if (!file || !file.type || file.type.indexOf("image/") !== 0) {
      showStatus("請先選擇一張圖片。", "err");
      return;
    }

    previewRow.hidden = true;
    resultsRow.hidden = true;
    summaryBox.hidden = true;
    if (posePreviewRow) posePreviewRow.hidden = true;
    if (poseSummaryBox) poseSummaryBox.hidden = true;
    showStatus("處理中：產生保護圖並載入模型…", "loading");

    var objectUrl = URL.createObjectURL(file);
    var img = new Image();

    img.onerror = function () {
      URL.revokeObjectURL(objectUrl);
      showStatus("無法載入圖片。", "err");
    };

    img.onload = function () {
      PhotoGuard.processImage(img, 12345, getProcessOptions())
        .then(function (result) {
          previewOriginal.src = img.src;
          var ctx = previewProtected.getContext("2d");
          previewProtected.width = result.canvas.width;
          previewProtected.height = result.canvas.height;
          ctx.drawImage(result.canvas, 0, 0);
          previewRow.hidden = false;

          return loadModel();
        })
        .then(function (model) {
          showStatus("正在對「原始圖」與「保護後」進行 AI 辨識…", "loading");

          return Promise.all([
            model.classify(previewOriginal),
            model.classify(previewProtected)
          ]);
        })
        .then(function (pair) {
          var predOriginal = pair[0];
          var predProtected = pair[1];
          renderPredictions(resultOriginal, predOriginal);
          renderPredictions(resultProtected, predProtected);
          resultsRow.hidden = false;

          var top1Orig = predOriginal[0];
          var top1Prot = predProtected[0];
          var sameTop = top1Orig && top1Prot && top1Orig.className === top1Prot.className;
          var confOrig = top1Orig ? (top1Orig.probability * 100).toFixed(1) : "-";
          var confProt = top1Prot ? (top1Prot.probability * 100).toFixed(1) : "-";

          var summary = "";
          if (sameTop) {
            summary = "最高類別相同（" + escapeHtml(top1Orig.className) + "），但信心度由 " + confOrig + "% 變為 " + confProt + "%。";
            if (predProtected[0].probability < predOriginal[0].probability) {
              summary += " 保護後信心度下降，代表擾動有影響 AI 辨識。";
            } else {
              summary += " 若希望更明顯的干擾，可提高保護強度後再測。";
            }
          } else {
            summary = "保護後最高類別由「" + escapeHtml(top1Orig ? top1Orig.className : "-") + "」變為「" + escapeHtml(top1Prot ? top1Prot.className : "-") + "」，代表擾動已明顯改變 AI 辨識結果。";
          }
          summaryBox.innerHTML = "<strong>差異摘要</strong><p>" + summary + "</p>";
          summaryBox.hidden = false;

          return loadPoseDetector();
        })
        .then(function () {
          showStatus("正在對「原始圖」與「保護後」進行姿態關鍵點檢測…", "loading");
          return Promise.all([
            poseDetector.estimatePoses(previewOriginal),
            poseDetector.estimatePoses(previewProtected)
          ]);
        })
        .then(function (posePair) {
          var posesOrig = posePair[0];
          var posesProt = posePair[1];
          drawPoseOnCanvas(poseCanvasOriginal, previewOriginal, posesOrig);
          drawPoseOnCanvas(poseCanvasProtected, previewProtected, posesProt);
          var so = getPoseStats(posesOrig);
          var sp = getPoseStats(posesProt);
          poseStatsOriginal.textContent = "關鍵點數：" + so.count + "，平均信心度：" + (so.avgScore * 100).toFixed(1) + "%";
          poseStatsProtected.textContent = "關鍵點數：" + sp.count + "，平均信心度：" + (sp.avgScore * 100).toFixed(1) + "%";
          posePreviewRow.hidden = false;

          var w = previewOriginal.naturalWidth || previewOriginal.width;
          var h = previewOriginal.naturalHeight || previewOriginal.height;
          var cmp = comparePoses(posesOrig, posesProt, w, h);
          if (cmp) {
            var ps = "關節擾動評估：比對 " + cmp.keypointsCompared + " 個關鍵點，保護後平均位置偏移 " + cmp.avgDriftPx.toFixed(1) + " 像素";
            if (cmp.avgConfDrop > 0) ps += "，平均信心度下降 " + (cmp.avgConfDrop * 100).toFixed(1) + "%";
            if (cmp.likelyDifferentTarget) {
              ps += "。注意：兩張圖偵測到的目標可能不同（例如一方在人物、一方在背景），關鍵點會對不齊，以上數字僅供參考。建議用人物清晰、背景單純的照片再測。";
            } else {
              ps += "。偏移與信心度下降代表擾動有助於干擾姿態估計，可降低換裝/變體 AI 對關節的依賴。";
            }
            poseSummaryBox.innerHTML = "<strong>關節差異摘要</strong><p>" + escapeHtml(ps) + "</p>";
          } else {
            poseSummaryBox.innerHTML = "<strong>關節差異摘要</strong><p>原圖或保護後未偵測到足夠關鍵點，無法計算差異。請使用含清晰人像的圖片再試。</p>";
          }
          poseSummaryBox.hidden = false;
          showStatus("對抗測試完成（含服裝辨識與關節姿態）。", "done");
          URL.revokeObjectURL(objectUrl);
        })
        .catch(function (err) {
          showStatus("執行失敗：" + (err && err.message ? err.message : String(err)), "err");
          URL.revokeObjectURL(objectUrl);
        });
    };

    img.src = objectUrl;
  }

  runTest.addEventListener("click", runAdversarialTest);
})();
