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

  /* ---------- 사진 이어지기 (2026-12-02) ----------
     큐레이션 포스터·찜 목록·목록 보기의 사진을 누르면, 상세 시트는 지금처럼 아래에서 올라오고
     그 위로 누른 사진이 상세 맨 위 사진 자리까지 커지며 날아가 자리 잡는다. 지도 핀(사진 없음)은 해당 없음 */
  let fly = null;
  // window 캡처 단계: 앱의 클릭 처리(상세 열기)보다 먼저 사진 위치를 기억해야 한다
  window.addEventListener("click", ev => {
    const btn = ev.target.closest && ev.target.closest("[data-open]");
    const img = btn && btn.querySelector("img");
    if (!img || !img.complete || !img.naturalWidth || reduce()) { fly = null; return; }
    const r = img.getBoundingClientRect(); if (!r.width || !r.height) { fly = null; return; }
    const holder = img.closest(".ph, .cu-ph, .cu-lph, .cu-gph, .cl-gph") || img;
    fly = { id: btn.dataset.open, src: img.currentSrc || img.src, nw: img.naturalWidth, nh: img.naturalHeight,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height }, radius: getComputedStyle(holder).borderRadius || "12px", t: performance.now() };
  }, true);
  function flyToHero(panel, f) {
    const hero = panel.querySelector(".dt-hero"), himg = hero && hero.querySelector("img");
    if (!himg) return;
    // 시트가 올라오는 중이라 지금 위치에서 시트 이동량을 빼서 '도착할 자리'를 구한다
    const dy = new DOMMatrix(getComputedStyle(panel).transform).m42 || 0;
    const hr = hero.getBoundingClientRect();
    const k = Math.min(hr.width / f.nw, hr.height / f.nh), w = f.nw * k, h = f.nh * k; // 상세 사진은 잘리지 않게(contain) 놓이므로 그 크기로
    const to = { left: hr.left + (hr.width - w) / 2, top: hr.top - dy + (hr.height - h) / 2, width: w, height: h };
    if (to.top > innerHeight || to.top + h < 0) return;
    const c = document.createElement("img");
    c.src = f.src; c.className = "mo-fly"; c.alt = ""; c.setAttribute("aria-hidden", "true");
    document.body.appendChild(c);
    himg.style.opacity = "0";
    const px = o => ({ left: o.left + "px", top: o.top + "px", width: o.width + "px", height: o.height + "px" });
    const done = () => { if (!c.isConnected) return; himg.style.transition = "opacity 140ms ease"; himg.style.opacity = ""; c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: "forwards" }).onfinish = () => c.remove(); };
    const a = c.animate([{ ...px(f.rect), borderRadius: f.radius }, { ...px(to), borderRadius: "6px" }], { duration: 440, easing: "cubic-bezier(.32,.72,0,1)", fill: "forwards" });
    a.onfinish = done;
    // 날아가는 중에 시트를 닫거나 다른 화면으로 바뀌면 바로 정리
    const guard = setInterval(() => { const sc = $s("#scrim"); if (!panel.isConnected || !sc || sc.hidden) { clearInterval(guard); c.remove(); himg.style.opacity = ""; } }, 60);
    setTimeout(() => { clearInterval(guard); if (c.isConnected) done(); }, 900);
  }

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
      if (fly && options.placeId === fly.id && performance.now() - fly.t < 1500) flyToHero(panel, fly);
      fly = null;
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

  /* 기록 탭 통계 숫자 카운트업 (2026-12-02, 같은 날 기준 보강)
     - 숫자 하나하나를 '보기(월·년·전체) + 항목'(예: 년·쓴 금액)으로 구분해, 앱을 연 뒤 그 숫자가 0이 아닌 값으로 처음 보일 때 한 번만 0부터 올라간다
     - 0인 숫자는 센 것으로 치지 않는다 → 이번 달이 0원이어도 '년'·'전체'로 바꾸면 처음 보는 숫자라 올라간다
     - 이미 올라간 숫자는 탭을 오가거나 기간을 다시 골라도 바로 나온다. 화면 밖이면 스크롤해서 보일 때 시작 */
  (function statsCountUp() {
    if (reduce() || !("IntersectionObserver" in window)) return;
    const seen = new Set();
    const parts = el => { const t = el.textContent, m = t.match(/\d[\d,]*/); return m ? { pre: t.slice(0, m.index), n: Number(m[0].replace(/,/g, "")), post: t.slice(m.index + m[0].length) } : null; };
    const txt = el => (el ? el.textContent : "").replace(/\s+/g, " ").trim();
    // 숫자 이름: 기간(섹션 제목) + 항목 이름
    const keyOf = (el, scope) => {
      const card = el.closest(".mt-card");
      if (card) return "title|" + txt(card.querySelector("h3")).replace(txt(el), "");
      const label = el.classList.contains("st-big") ? txt(el.closest("h3")).replace(txt(el), "") : txt(el.parentElement.querySelector("small"));
      const period = typeof S !== "undefined" && S.recPeriod ? S.recPeriod : "m"; // 월(m)·년(y)·전체(all) 보기마다 따로
      return period + "|" + label;
    };
    const play = list => list.forEach(({ el, p, key }) => {
      seen.add(key);
      if (!el.isConnected) return;
      const t0 = performance.now(), dur = 800;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); // 빨리 올라가다 천천히 멈춤
        if (!el.isConnected) return;
        el.textContent = p.pre + Math.round(p.n * e).toLocaleString() + p.post;
        if (k < 1) requestAnimationFrame(step); else el.style.fontVariantNumeric = "";
      };
      requestAnimationFrame(step);
    });
    const arm = box => {
      const list = [...box.querySelectorAll(".st-big, .st-nums b")].map(el => ({ el, p: parts(el) }))
        .filter(x => x.p && x.p.n > 0).map(x => ({ ...x, key: keyOf(x.el, box) })).filter(x => !seen.has(x.key));
      if (!list.length) return;
      list.forEach(({ el, p }) => { el.style.fontVariantNumeric = "tabular-nums"; el.textContent = p.pre + "0" + p.post; }); // 보이기 전엔 0으로 대기
      const io = new IntersectionObserver(es => { if (!es.some(x => x.isIntersecting)) return; io.disconnect(); play(list.filter(x => !seen.has(x.key))); }, { threshold: 0.25 });
      io.observe(box);
    };
    // 통계가 새로 그려질 때마다(탭 진입·기간 바꾸기) 확인. 그리기 직후·화면 표시 전에 실행돼 최종 숫자가 먼저 깜빡이지 않는다
    new MutationObserver(() => {
      document.querySelectorAll(".st, .mt-card").forEach(box => { if (box.dataset.moArmed) return; box.dataset.moArmed = "1"; arm(box); });
    }).observe(document.body, { childList: true, subtree: true });
  })();

  /* 리뷰 버튼형 항목: 눌러서 켤 때만 한 번 튄다 (처음 열 때 이미 켜진 항목은 그대로, 2026-12-02) */
  document.addEventListener("click", ev => {
    const b = ev.target.closest && ev.target.closest(".sit-vote button");
    if (!b || reduce()) return;
    setTimeout(() => { if (b.getAttribute("aria-pressed") === "true") once(b, "mo-chip", 240); }, 0);
  });

  /* 탭 이동은 애니메이션 없이 즉시 전환한다 (사용자 결정, 2026-11-27) */
})();
