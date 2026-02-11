/**
 * 基本防護：降低透過網頁直接取得原始程式碼的便利性。
 * 說明：瀏覽器端程式無法完全防止被檢視，此腳本僅增加一般使用者的操作門檻。
 */
(function () {
  "use strict";

  document.addEventListener("contextmenu", function (e) {
    e.preventDefault();
  }, false);

  document.addEventListener("keydown", function (e) {
    var key = e.key || e.keyCode;
    var ctrl = e.ctrlKey || e.metaKey;
    var shift = e.shiftKey;
    if (key === "F12" || key === 123) {
      e.preventDefault();
      return false;
    }
    if (ctrl && shift && (key === "I" || key === "i" || key === 73)) {
      e.preventDefault();
      return false;
    }
    if (ctrl && (key === "U" || key === "u" || key === 85)) {
      e.preventDefault();
      return false;
    }
  }, false);
})();
