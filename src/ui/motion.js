/* 화면 움직임 (디자인 미리보기 브랜치)
   - 시트: 아래에서 올라오고, 닫을 때는 복제본만 살짝 내려가며 사라진다(실제 상태는 기존처럼 바로 정리)
   - '동작 줄이기'를 켠 기기에서는 아무것도 하지 않는다 */
(function () {
  const reduce = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $s = sel => document.querySelector(sel);
  const once = (el, cls, ms) => {
    if (!el) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el["_t_" + cls]); el["_t_" + cls] = setTimeout(() => el.classList.remove(cls), ms);
  };

  /* ---------- 시트 열기 ---------- */
  if (typeof window.sheet === "function") {
    const openSheet = window.sheet;
    window.sheet = function (html, options = {}) {
      const scrim = $s("#scrim");
      const wasOpen = scrim && !scrim.hidden;
      const same = Boolean(options.placeId && wasOpen && scrim.dataset.placeId === options.placeId);
      const result = openSheet.apply(this, arguments);
      if (reduce() || !scrim) return result;
      const panel = scrim.querySelector(".sheet");
      if (!wasOpen) { once(scrim, "mo-scrim-in", 340); once(panel, "mo-sheet-in", 340); }
      else if (!same) once(panel, "mo-sheet-swap", 260);
      return result;
    };
  }

  let skipGhost = false;
  /* ---------- 시트 닫기 ---------- */
  if (typeof window.closeSheet === "function") {
    const close = window.closeSheet;
    window.closeSheet = function () {
      const scrim = $s("#scrim"), panel = scrim && scrim.querySelector(".sheet");
      if (!skipGhost && !reduce() && scrim && !scrim.hidden && panel) {
        const ghost = document.createElement("div");
        ghost.className = "mo-ghost" + (scrim.classList.contains("detail-scrim") ? " detail" : "");
        ghost.setAttribute("aria-hidden", "true");
        const copy = panel.cloneNode(true);
        copy.querySelectorAll("[id]").forEach(n => n.removeAttribute("id"));
        copy.removeAttribute("tabindex"); copy.removeAttribute("role");
        copy.style.height = panel.offsetHeight + "px"; copy.style.maxHeight = "none";
        ghost.appendChild(copy);
        scrim.parentNode.insertBefore(ghost, scrim);
        copy.scrollTop = panel.scrollTop;
        setTimeout(() => ghost.remove(), 200);
      }
      return close.apply(this, arguments);
    };
  }


  /* ---------- 시트 위 일자 바를 잡고 내려서 닫기 ----------
     장소 상세 시트는 placeSheet.js가 이미 끌어내리기를 처리하므로 그 외 시트만.
     90px 넘게 내리거나 빠르게 튕기면 닫히고, 아니면 제자리로 돌아간다 */
  let drag = null;
  const scrimEl = () => $s("#scrim");
  document.addEventListener("pointerdown", ev => {
    const grab = ev.target.closest && ev.target.closest(".sheet .grab");
    if (!grab) return;
    const panel = grab.closest(".sheet");
    if (!panel || panel.classList.contains("place-sheet")) return;
    panel.classList.remove("mo-sheet-in", "mo-sheet-swap");
    drag = { panel, id: ev.pointerId, y: ev.clientY, t: performance.now(), dy: 0, lastY: ev.clientY, lastT: performance.now(), v: 0 };
    panel.style.transition = "none";
    try { grab.setPointerCapture(ev.pointerId); } catch (_) {}
    ev.preventDefault();
  });
  document.addEventListener("pointermove", ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    const now = performance.now();
    drag.v = (ev.clientY - drag.lastY) / Math.max(1, now - drag.lastT);
    drag.lastY = ev.clientY; drag.lastT = now;
    const raw = ev.clientY - drag.y;
    drag.dy = Math.max(0, raw);
    // 위로 당기면 고무줄처럼 조금만 따라오다 멈춤(최대 16px)
    const shown = raw < 0 ? -Math.min(16, Math.sqrt(-raw) * 2) : raw;
    drag.panel.style.transform = shown ? `translateY(${shown}px)` : "";
    const sc = scrimEl(); if (sc) sc.style.opacity = String(Math.max(.35, 1 - drag.dy / (drag.panel.offsetHeight || 600)));
  });
  const endDrag = ev => {
    if (!drag || ev.pointerId !== drag.id) return;
    const { panel, dy, v } = drag; drag = null;
    const sc = scrimEl();
    if (dy > 90 || (v > 0.6 && dy > 24)) {
      const ms = reduce() ? 0 : 200;
      panel.style.transition = `transform ${ms}ms cubic-bezier(.3,0,.8,.15)`;
      panel.style.transform = "translateY(100%)";
      if (sc) { sc.style.transition = `opacity ${ms}ms ease-out`; sc.style.opacity = "0"; }
      setTimeout(() => {
        skipGhost = true;
        try { if (panel.isConnected && window.closeSheet) window.closeSheet(); } finally { skipGhost = false; }
        if (sc) { sc.style.transition = ""; sc.style.opacity = ""; }
      }, ms);
    } else {
      panel.style.transition = "transform 220ms cubic-bezier(.32,.72,0,1)";
      panel.style.transform = "";
      if (sc) { sc.style.transition = "opacity 220ms ease-out"; sc.style.opacity = ""; setTimeout(() => { sc.style.transition = ""; }, 240); }
      setTimeout(() => { panel.style.transition = ""; }, 240);
    }
  };
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);

  /* 기록 탭 통계 숫자: 앱을 연 뒤 처음 화면에 보일 때 한 번만 0부터 올라간다 (2026-12-02)
     다시 보일 때(다른 탭 갔다 오기, 기간 바꾸기 등)는 바로 최종 숫자. 숫자 모양(쉼표·원·곳·개)은 그대로 */
  (function statsCountUp() {
    if (reduce() || !("IntersectionObserver" in window)) return;
    const SEL = ".st .st-big, .st .st-nums b, .mt-card .st-big";
    let done = false, io = null, armed = null;
    const parts = el => { const t = el.textContent, m = t.match(/\d[\d,]*/); return m ? { pre: t.slice(0, m.index), n: Number(m[0].replace(/,/g, "")), post: t.slice(m.index + m[0].length) } : null; };
    const run = () => {
      done = true; mo.disconnect(); if (io) io.disconnect();
      (armed || []).forEach(({ el, p }) => {
        if (!el.isConnected) return;
        const t0 = performance.now(), dur = p.n > 0 ? 800 : 0;
        const step = now => {
          const k = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 3); // 빨리 올라가다 천천히 멈춤
          el.textContent = p.pre + Math.round(p.n * e).toLocaleString() + p.post;
          if (k < 1) requestAnimationFrame(step); else el.style.fontVariantNumeric = "";
        };
        requestAnimationFrame(step);
      });
    };
    const arm = () => {
      const box = document.querySelector(".st"); if (!box || done) return;
      const els = [...document.querySelectorAll(SEL)].map(el => ({ el, p: parts(el) })).filter(x => x.p);
      if (!els.length) return;
      armed = els;
      els.forEach(({ el, p }) => { el.style.fontVariantNumeric = "tabular-nums"; el.textContent = p.pre + "0" + p.post; }); // 보이기 전엔 0으로 대기
      if (io) io.disconnect();
      io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) run(); }, { threshold: 0.25 });
      io.observe(box);
    };
    // 기록 탭이 그려질 때마다 확인(그리기 전에 실행되므로 최종 숫자가 먼저 깜빡이지 않음). 한 번 세면 그만 본다
    const mo = new MutationObserver(() => { const box = document.querySelector(".st"); if (box && !box.dataset.moArmed) { box.dataset.moArmed = "1"; arm(); } });
    mo.observe(document.body, { childList: true, subtree: true });
  })();

  /* 리뷰 버튼형 항목: 눌러서 켤 때만 한 번 튄다 (처음 열 때 이미 켜진 항목은 그대로, 2026-12-02) */
  document.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest(".sit-vote button");
    if (!b || reduce()) return;
    setTimeout(() => { if (b.getAttribute("aria-pressed") === "true") once(b, "mo-chip", 240); }, 0);
  });

  /* 탭 이동은 애니메이션 없이 즉시 전환한다 (사용자 결정, 2026-11-27) */
})();
