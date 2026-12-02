/* ===== 마우스로 잡아끌어 가로 넘기기 (2026-12-03) =====
   데스크톱 웹에서 마우스를 누른 채 옆으로 끌면, 휴대폰에서 손가락으로 넘기는 것처럼 가로 목록이 움직인다.
   - 대상: 가로로 넘길 수 있는 영역 전부(큐레이션 카드 줄·필터 칩·기록 필터 등). 따로 표시하지 않고 스타일로 알아낸다
   - 손을 떼면 관성으로 조금 더 미끄러지고, 카드 줄은 원래 붙는 자리(scroll-snap)에 맞춰 멈춘다
   - 끌었을 때는 손을 뗀 자리의 버튼이 눌리지 않는다(그냥 누르면 평소처럼 눌림)
   - 터치·펜은 브라우저 기본 동작 그대로. 지도·장소 시트는 각자 처리하므로 건드리지 않는다 */
(function () {
  const START_PX = 6;            // 이만큼 움직여야 '끌기'로 본다(그 전엔 클릭)
  const FRICTION = 0.92;         // 관성 감속(프레임당)
  const reduceMo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const SKIP = "#map, #world, .sheet .grab, input, textarea, select, [contenteditable], .gd";

  function scroller(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.nodeType !== 1) continue;
      const cs = getComputedStyle(n);
      if ((cs.overflowX === "auto" || cs.overflowX === "scroll") && n.scrollWidth > n.clientWidth + 1) return n;
    }
    return null;
  }

  let g = null, glide = 0, suppressUntil = 0;

  function settle(el, snap) {
    // 끄는 동안 꺼 둔 scroll-snap을 되돌리면 브라우저가 가장 가까운 자리로 맞춰 준다
    if (snap !== undefined) el.style.scrollSnapType = snap;
    el.classList.remove("ds-drag");
  }

  window.addEventListener("pointerdown", ev => {
    if (ev.pointerType !== "mouse" || ev.button !== 0) return;
    if (ev.target.closest && ev.target.closest(SKIP)) return;
    const el = scroller(ev.target); if (!el) return;
    cancelAnimationFrame(glide);
    g = { el, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, left0: el.scrollLeft, on: false, lastX: ev.clientX, lastT: performance.now(), v: 0, snap: el.style.scrollSnapType };
  }, true);

  window.addEventListener("pointermove", ev => {
    if (!g || ev.pointerId !== g.id) return;
    const dx = ev.clientX - g.x0, dy = ev.clientY - g.y0;
    if (!g.on) {
      if (Math.abs(dx) < START_PX || Math.abs(dx) < Math.abs(dy)) { if (Math.abs(dy) > START_PX * 2) g = null; return; }
      g.on = true;
      g.el.style.scrollSnapType = "none";
      g.el.classList.add("ds-drag");
      try { window.getSelection().removeAllRanges(); } catch (_) {}
    }
    ev.preventDefault();
    g.el.scrollLeft = g.left0 - dx;
    const now = performance.now(), dt = Math.max(1, now - g.lastT);
    g.v = 0.8 * ((ev.clientX - g.lastX) / dt) + 0.2 * g.v; // px/ms, 최근 움직임 위주
    g.lastX = ev.clientX; g.lastT = now;
  }, { capture: true, passive: false });

  function end(ev) {
    if (!g || ev.pointerId !== g.id) return;
    const s = g; g = null;
    if (!s.on) return;
    suppressUntil = performance.now() + 80;
    let v = performance.now() - s.lastT > 80 ? 0 : s.v * 16; // px/frame. 멈췄다가 떼면 관성 없음
    if (reduceMo() || Math.abs(v) < 0.5) { settle(s.el, s.snap); return; }
    const step = () => {
      const before = s.el.scrollLeft;
      s.el.scrollLeft -= v; v *= FRICTION;
      if (Math.abs(v) < 0.5 || s.el.scrollLeft === before) { settle(s.el, s.snap); return; }
      glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  }
  window.addEventListener("pointerup", end, true);
  window.addEventListener("pointercancel", end, true);

  // 끈 뒤 손을 뗀 자리의 클릭은 막는다
  window.addEventListener("click", ev => { if (performance.now() < suppressUntil) { ev.preventDefault(); ev.stopPropagation(); suppressUntil = 0; } }, true);
  // 끄는 중 링크·이미지가 따로 끌려 나가지 않게
  window.addEventListener("dragstart", ev => { if (g || (ev.target.closest && scroller(ev.target))) ev.preventDefault(); }, true);

  const st = document.createElement("style");
  st.textContent = "@media (hover:hover) and (pointer:fine){.ds-drag,.ds-drag *{cursor:grabbing!important;user-select:none!important;-webkit-user-select:none!important}}";
  document.head.appendChild(st);
})();
