/* ===== 휴대폰 '뒤로가기' 처리 (2026-12-02) =====
   이 앱은 한 페이지 안에서 화면만 바뀐다. 그래서 그냥 두면 뒤로가기를 누르는 순간 앱을 나가 버린다
   (카카오톡 안 브라우저·APK 모두). 열린 화면이 있으면 그 화면을 먼저 닫게 한다.
   순서: 열린 시트(그 시트의 닫기 버튼과 같은 동작) → 지도가 아닌 탭이면 지도로 → 지도에서 누르면 원래대로 나가기
   방법: '돌아갈 화면이 있는 상태'일 때만 기록 한 칸(guard)을 깔아 두고, 뒤로가기가 그 칸을 쓰면 한 단계 되돌린 뒤 필요하면 다시 깐다 */
(function () {
  if (!window.history || !history.pushState) return;
  const $s = sel => document.querySelector(sel);
  let guard = false;
  const sheetOpen = () => { const sc = $s("#scrim"); return Boolean(sc && !sc.hidden); };
  const nonRoot = () => sheetOpen() || (typeof S !== "undefined" && S.tab !== "map");
  const ensure = () => { if (!guard && nonRoot()) { try { history.pushState({ gmBack: 1 }, ""); guard = true; } catch (_) {} } };

  const wrap = name => {
    const fn = window[name]; if (typeof fn !== "function") return;
    window[name] = function () { const r = fn.apply(this, arguments); setTimeout(ensure, 0); return r; };
  };
  wrap("sheet"); wrap("render");

  window.addEventListener("popstate", () => {
    guard = false;
    if (window.guide && window.guide.active) { document.querySelector(".gd .gd-skip, .gd .gd-ok")?.click(); setTimeout(ensure, 0); return; }
    if (sheetOpen()) {
      // 시트의 닫기(✕)·뒤로 버튼을 누른 것과 같게: 리뷰 → 상세처럼 이전 시트로 돌아가는 동작을 그대로 따른다
      const panel = $s("#scrim .sheet");
      const btn = panel && panel.querySelector("#omBack, .sh-h .x, .om-top .om-ib, button.x");
      if (btn) btn.click(); else window.closeSheet();
    } else if (typeof S !== "undefined" && S.tab !== "map") {
      S.tab = "map"; window.render();
    } else {
      history.back(); // 지도 첫 화면이면 원래 뒤로가기(앱 나가기)
      return;
    }
    setTimeout(ensure, 0);
  });
  setTimeout(ensure, 0);
})();
