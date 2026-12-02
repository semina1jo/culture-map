/* ===== 휴대폰 '뒤로가기' 처리 (2026-12-03 다시 만듦) =====
   이 앱은 한 페이지 안에서 화면만 바뀐다. 그냥 두면 뒤로가기를 누르는 순간 앱을 나가 버린다(카카오톡 안 브라우저·APK).
   순서: 열린 시트 닫기(시트의 ✕와 같은 동작: 리뷰 → 상세처럼 이전 시트로) → 지도가 아닌 탭이면 지도로
        → 기본 지도 화면에서는 "한 번 더 누르면 나가요" 안내 → 한 번 더 누르면 나가기
   주의: 크롬 계열 브라우저는 사용자가 화면을 누르지 않은 채 쌓은 기록 칸을 뒤로가기 때 건너뛴다.
        그래서 기록 칸은 '사용자가 누른 직후'에만, 그 순간 필요한 개수(지도 1 + 시트 1 + 탭 1)만큼 맞춰 둔다 */
(function () {
  if (!window.history || !history.pushState) return;
  const $s = sel => document.querySelector(sel);
  const sheetOpen = () => { const sc = $s("#scrim"); return Boolean(sc && !sc.hidden); };
  const onTab = () => (typeof S !== "undefined" ? S.tab : "map");
  const desired = () => 1 + (sheetOpen() ? 1 : 0) + (onTab() !== "map" ? 1 : 0);
  let pushed = 0, ignore = 0, inPop = false;

  function sync() {
    if (inPop) return;
    const d = desired();
    try {
      while (pushed < d) { history.pushState({ gmBack: pushed + 1 }, ""); pushed++; }
      if (pushed > d) { const n = pushed - d; pushed = d; ignore++; history.go(-n); } // 앱이 스스로 닫은 만큼 칸을 걷어 낸다
    } catch (_) {}
  }
  // 누른 동작이 화면을 다 바꾼 뒤(다음 순간)에 칸 수를 맞춘다
  document.addEventListener("click", ev => { if (ev.isTrusted) setTimeout(sync, 0); }, true);
  // 뒤로가기로 한 단계 닫은 뒤 모자란 칸을 바로 채운다(터치 없이 깐 칸이라 크롬은 건너뛸 수 있지만, 그래도 앞의 칸에서 같은 처리가 이어진다)
  function topUp() { const d = desired(); try { while (pushed < d) { history.pushState({ gmBack: pushed + 1 }, ""); pushed++; } } catch (_) {} }
  // 접속 직후 아무것도 누르지 않았어도 첫 뒤로가기는 "한 번 더 누르면 나가요" 안내가 되도록 기본 칸을 깔아 둔다
  if (!(history.state && history.state.gmBack)) topUp(); else pushed = history.state.gmBack;

  let exiting = false;
  window.addEventListener("popstate", () => {
    if (ignore > 0) { ignore--; return; }
    pushed = Math.max(0, pushed - 1);
    inPop = true;
    try {
      if (window.guide && window.guide.active) { document.querySelector(".gd .gd-skip, .gd .gd-ok")?.click(); return; }
      if (sheetOpen()) {
        const panel = $s("#scrim .sheet");
        // 그 시트의 '닫기·뒤로' 버튼: 장소 상세(#dX) · 오문완(#omBack) · 일반 시트 머리의 ✕
        const btn = panel && (panel.querySelector("#dX, #omBack") || panel.querySelector(":scope > .sh-h .x, .sh-h > .x"));
        if (btn) btn.click(); else window.closeSheet();
        return;
      }
      if (onTab() !== "map") { S.tab = "map"; window.render(); return; }
      // 기본 지도 화면: 남은 칸이 없으므로 다음 뒤로가기는 그대로 나가기가 된다
      if (typeof toast === "function") toast("나가려면 뒤로 가기를 한 번 더 눌러 주세요");
      exiting = true; // 안내를 띄운 상태: 칸을 채우지 않아야 다음 뒤로가기가 나가기가 된다
    } finally { const ex = exiting; exiting = false; setTimeout(() => { inPop = false; if (!ex) topUp(); }, 0); }
  });
})();
