/* ===== 이용 안내 말풍선 (2026-12-02) =====
   기능을 처음 만나는 순간에 한 번만, 그 기능 옆에 짧게 알려 준다(앞에 몰아서 보여 주는 튜토리얼이 아님).
   - (2026-12-05) cta: {label, run} — '나중에' 옆에 행동 버튼을 단다. onDone(skipped)로 건너뛰었는지 알려 준다
   - guide.once(steps): 아직 안 본 단계만 차례로 보여 준다. 단계 = {key, target: 선택자|함수, text, title?}
   - 대상이 화면에 없으면 그 단계는 건너뛰고 '본 것'으로 치지 않는다(다음에 다시 기회)
   - 설정의 '이용 안내 다시 보기' → guide.reset()
   - 화면을 누르면 다음/닫기. 아래 화면은 눌리지 않게 막는다
   - (2026-12-03) visual: 말풍선 위쪽에 넣는 그림 HTML(코드에서 정의, 사용자 입력 아님) — 글보다 그림으로 먼저 보이게
   - (2026-12-03) enter(): 그 단계를 보여 주기 전에 실제 화면을 연다(예: 혜택 입력 창). 열리는 시간(ms)을 돌려주면 그만큼 기다린다
     leave(reason): 그 단계를 떠날 때. reason = "next" | "skip" | "done" */
(function () {
  const KEY = "gamun-guide-v1";
  const seen = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } };
  const mark = k => { const s = seen(); s[k] = 1; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {} };
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let active = null;

  const find = t => { try { return typeof t === "function" ? t() : document.querySelector(t); } catch (_) { return null; } };
  // 화면 밖(스크롤 아래)에 있어도 '있으면' 보여 줄 수 있다 → 스크롤해서 가운데로 가져온다
  const exists = el => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const reduceMo = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // (2026-12-03) 가로로 넘기는 줄(필터 칩 등)에서 대상이 화면 가장자리에 잘려 있으면, 강조 영역이 화면 끝에 맞춰 잘려
  // 대상과 어긋나 보였다(화면 폭마다 정도가 달라짐) → 가로 스크롤을 움직여 대상 전체가 여백 있게 보이게 한다
  const revealX = (el, app, state) => {
    const a = app.getBoundingClientRect(), M = 14;
    for (let p = el.parentElement; p && p !== app; p = p.parentElement) {
      if (p.scrollWidth <= p.clientWidth + 1) continue;
      const ox = getComputedStyle(p).overflowX; if (ox !== "auto" && ox !== "scroll") continue;
      const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect();
      const L = Math.max(pr.left, a.left) + M, R = Math.min(pr.right, a.right) - M;
      let dx = 0;
      if (r.right > R) dx = r.right - R;
      if (r.left - dx < L) dx = r.left - L;
      if (Math.abs(dx) > 0.5) {
        p.scrollTo({ left: p.scrollLeft + dx, behavior: "instant" });
      }
    }
  };
  const leave = (state, reason) => {
    const st = state.steps[state.i];
    if (st && st.leave && state.entered.has(state.i)) { try { st.leave(reason); } catch (_) {} }
  };
  function render(state, quiet) { // quiet: 위치만 다시 맞출 때(등장 애니메이션 다시 안 함)
    const app = document.querySelector(".app") || document.body;
    const step = state.steps[state.i];
    if (step.enter && !state.entered.has(state.i)) {
      state.entered.add(state.i);
      let ms = 0; try { ms = step.enter() || 0; } catch (_) {}
      if (ms) {
        if (state.wrap) state.wrap.querySelector(".gd-bub").style.visibility = "hidden";
        clearTimeout(state.wait); state.wait = setTimeout(() => { if (active === state) render(state); }, ms);
        return;
      }
    }
    if (state.wrap) state.wrap.querySelector(".gd-bub").style.visibility = "";
    const el = find(step.target);
    const floating = !exists(el) && step.float; // 가리킬 대상이 없으면 화면 가운데에 말풍선만(예: 지금 보이는 핀이 없을 때)
    if (!exists(el) && !floating) { state.i++; return state.i < state.steps.length ? render(state) : close(state, false); }
    if (!floating) {
      for (let q = el.parentElement; q && q !== app; q = q.parentElement) if (q.scrollWidth > q.clientWidth + 1 && !state.xs.has(q)) state.xs.set(q, q.scrollLeft); // 원래 가로 위치 기억
      const r0 = el.getBoundingClientRect();
      if (r0.top < 90 || r0.bottom > innerHeight - 100) el.scrollIntoView({ block: "center", behavior: "instant" });
      revealX(el, app, state);
    }
    const a = app.getBoundingClientRect();
    const pad = 6;
    let box, below;
    if (floating) { box = null; below = true; }
    else { const r = el.getBoundingClientRect(); box = { x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height }; below = box.y + box.h / 2 < a.height * 0.55; }
    const total = state.steps.length, n = state.i + 1, last = n === total;

    // 처음 한 번만 만들고, 단계가 바뀌면 같은 요소를 옮긴다(강조 영역은 미끄러지듯 이동, 말풍선은 부드럽게 바뀜)
    let wrap = state.wrap;
    if (!wrap) {
      wrap = state.wrap = document.createElement("div"); wrap.className = "gd";
      // 어둡게 덮기: 큰 그림자 대신 사각형 4장(위·아래·왼쪽·오른쪽) + 강조 테두리. 그림자는 앱 안 브라우저에서 타원으로 잘려 보였다
      // 덮개: 강조 영역만 구멍이 뚫린 도형 '한 장'(SVG, evenodd). 여러 장을 맞붙이면 경계에 1px 선이 생겼다
      wrap.innerHTML = '<svg class="gd-dim" aria-hidden="true"><path fill-rule="evenodd"></path></svg><i class="gd-ring"></i><div class="gd-bub" role="dialog" aria-live="polite"></div>';
      app.appendChild(wrap);
      // 버튼을 눌러도 포커스 테두리·강조가 생기지 않게(앱 안 브라우저에서 타원이 번쩍이던 원인)
      wrap.addEventListener("pointerdown", ev => { if (ev.target.closest("button")) ev.preventDefault(); });
      wrap.onclick = ev => {
        ev.stopPropagation();
        if (state.wait && state.wrap.querySelector(".gd-bub").style.visibility === "hidden") return; // 화면이 열리는 중
        if (ev.target.closest(".gd-skip")) { leave(state, "skip"); state.steps.slice(state.i + 1).forEach(s => mark(s.key)); state.skipped = true; return close(state, true); }
        // (2026-12-05) 행동 버튼: 안내를 닫고 그 기능으로 바로 데려간다(예: 큐레이션 보러 가기)
        const cta = state.steps[state.i] && state.steps[state.i].cta;
        if (cta && ev.target.closest(".gd-cta")) { leave(state, "done"); state.steps.slice(state.i + 1).forEach(s => mark(s.key)); close(state, true); try { cta.run(); } catch (_) {} return; }
        const last = state.i + 1 >= state.steps.length;
        leave(state, last ? "done" : "next");
        state.i++;
        if (state.i < state.steps.length) render(state); else close(state, true);
      };
    }
    const bub = wrap.querySelector(".gd-bub"), ring = wrap.querySelector(".gd-ring"), path = wrap.querySelector(".gd-dim path");
    const W = Math.round(a.width), H = Math.round(a.height);
    // 구멍(강조 영역): 정수 픽셀로, 화면 밖은 화면 안으로 자른다. 대상이 없으면 구멍 없음
    let hole = box ? { L: Math.max(0, Math.round(box.x - pad)), T: Math.max(0, Math.round(box.y - pad)), R: Math.min(W, Math.round(box.x + box.w + pad)), B: Math.min(H, Math.round(box.y + box.h + pad)) } : null;
    const draw = h => {
      let d = `M0 0H${W}V${H}H0Z`;
      if (h && h.R - h.L > 1 && h.B - h.T > 1) {
        const r = Math.min(14, (h.R - h.L) / 2, (h.B - h.T) / 2);
        d += `M${h.L + r} ${h.T}H${h.R - r}Q${h.R} ${h.T} ${h.R} ${h.T + r}V${h.B - r}Q${h.R} ${h.B} ${h.R - r} ${h.B}H${h.L + r}Q${h.L} ${h.B} ${h.L} ${h.B - r}V${h.T + r}Q${h.L} ${h.T} ${h.L + r} ${h.T}Z`;
      }
      path.setAttribute("d", d);
      if (h) Object.assign(ring.style, { transform: `translate(${h.L}px, ${h.T}px)`, width: `${h.R - h.L}px`, height: `${h.B - h.T}px`, opacity: "1" });
      else ring.style.opacity = "0";
    };
    const ax = box ? Math.min(Math.max(box.x + box.w / 2, 28), a.width - 28) : 0;
    const same = quiet && state.shown === step.key && Boolean(bub.querySelector(".gd-ar")) === !floating;
    if (same) { const ar0 = bub.querySelector(".gd-ar"); if (ar0) ar0.style.left = `${ax - 16}px`; } // 내용은 그대로(그림 애니메이션 다시 안 함)
    else {
      bub.innerHTML = `${floating ? "" : `<i class="gd-ar" style="left:${ax - 16}px"></i>`}
        ${step.title ? `<b>${esc(step.title)}</b>` : ""}${step.visual ? `<div class="gd-vis">${typeof step.visual === "function" ? step.visual() : step.visual}</div>` : ""}<p>${esc(step.text)}</p>
        <div class="gd-ft">${total > 1 ? `<span>${n} / ${total}</span>` : "<span></span>"}<div>${total > 1 && !last ? `<button class="gd-skip">건너뛰기</button>` : ""}<button class="gd-ok ${step.cta ? "gd-later" : ""}">${step.cta ? (step.ctaLater || "나중에") : last ? "알겠어요" : "다음"}</button>${step.cta ? `<button class="gd-cta">${esc(step.cta.label)}</button>` : ""}</div></div>`;
    }
    state.shown = step.key;
    // (2026-12-03) 위치는 말풍선 높이를 재서 정한다. 전에는 대상의 가운데만 보고 아래/위를 골라,
    // 큰 대상(혜택 입력 창 등) 아래에 놓이면 '알겠어요' 버튼이 화면 밑으로 잘렸다
    // 실제로 보이는 높이(카톡 등 앱 안 브라우저는 아래 도구 막대가 화면을 가릴 수 있다)
    const vis = (window.visualViewport ? visualViewport.height + visualViewport.offsetTop : innerHeight) - a.top;
    const M = 10, gap = pad + 12, H2 = Math.min(a.height, vis);
    bub.style.maxHeight = ""; bub.style.overflowY = "";
    let bh = bub.offsetHeight;
    if (bh > H2 - M * 2) { bub.style.maxHeight = `${H2 - M * 2}px`; bub.style.overflowY = "auto"; bh = H2 - M * 2; } // 아주 낮은 창
    let top, side = floating ? "mid" : below ? "down" : "up";
    if (floating) top = H2 * 0.36;
    else {
      const roomBelow = H2 - (box.y + box.h + gap) - M, roomAbove = box.y - gap - M;
      if (bh <= roomBelow && (below || bh > roomAbove)) { side = "down"; top = box.y + box.h + gap; }
      else if (bh <= roomAbove) { side = "up"; top = box.y - gap - bh; }
      else {
        // 위아래 어디에도 안 들어가는 큰 대상: 말풍선은 화면 아래에 두고, 강조 영역을 말풍선 위까지만 보이게 줄인다
        // (말풍선이 강조 영역을 덮으면 이상해 보였다). 강조 영역이 너무 작아지면 그때만 겹쳐 놓는다
        side = "down"; top = H2 - bh - M;
        const cut = Math.round(top - 12 - 4);
        if (hole && cut - hole.T >= 60) hole = { ...hole, B: Math.min(hole.B, cut) };
        else side = "over";
      }
    }
    top = Math.max(M, Math.min(top, H2 - bh - M)); // 어떤 경우든 앱 화면 밖으로 나가지 않게
    bub.className = `gd-bub ${side}`;
    bub.style.top = `${Math.round(top)}px`;
    bub.style.bottom = "auto";
    if (side === "over" || bub.style.overflowY) bub.querySelector(".gd-ar")?.remove();

    wrap.querySelector(".gd-dim").setAttribute("viewBox", `0 0 ${W} ${H}`);
    // 다음 대상으로 옮길 때: 구멍을 짧게 미끄러뜨린다(구멍↔없음 전환은 바로)
    cancelAnimationFrame(state.raf);
    const from = state.hole, to = hole;
    if (from && to && !reduceMo()) {
      const t0 = performance.now(), dur = 280, ease = k => 1 - Math.pow(1 - k, 3);
      const tick = now => {
        const k = ease(Math.min(1, (now - t0) / dur));
        const mix = key => Math.round(from[key] + (to[key] - from[key]) * k);
        draw({ L: mix("L"), T: mix("T"), R: mix("R"), B: mix("B") });
        if (k < 1) state.raf = requestAnimationFrame(tick);
      };
      state.raf = requestAnimationFrame(tick);
    } else draw(to);
    state.hole = to;
    if (!reduceMo() && !quiet) { bub.classList.remove("gd-in"); void bub.offsetWidth; bub.classList.add("gd-in"); }
    else if (quiet) bub.classList.add("gd-in"); // 애니메이션은 이미 끝났으니 그대로 둔다

    mark(step.key);
    // 그려 놓은 뒤 화면이 자리 잡으며(글꼴·시트 열림 등) 대상이 움직였으면 한 번 더 맞춘다
    clearTimeout(state.settle);
    if (box) {
      const key = state.i;
      state.settle = setTimeout(() => {
        if (active !== state || state.i !== key || !el.isConnected) return;
        const r = el.getBoundingClientRect(), a2 = app.getBoundingClientRect();
        if (Math.abs(r.left - a2.left - box.x) > 1 || Math.abs(r.top - a2.top - box.y) > 1 || Math.abs(r.width - box.w) > 1 || Math.abs(r.height - box.h) > 1) render(state, true);
      }, 400);
    }
  }
  function close(state) {
    clearTimeout(state.settle);
    state.xs.forEach((x, p) => { try { p.scrollTo({ left: x, behavior: "instant" }); } catch (_) {} });
    if (state.wrap) {
      const w = state.wrap; w.classList.add("gd-out"); // 'out'은 앱의 흰 둥근 버튼 이름과 겹쳐 화면 전체가 타원으로 칠해졌었다 w.style.pointerEvents = "none";
      setTimeout(() => w.remove(), reduceMo() ? 0 : 180);
    }
    active = null;
    if (state.onDone) state.onDone(Boolean(state.skipped));
  }

  const api = {
    once(steps, onDone) {
      if (active) return false;
      const s = seen(), todo = steps.filter(x => !s[x.key]);
      if (!todo.length) return false;
      if (!todo.some(x => x.float || x.enter || exists(find(x.target)))) return false;
      const t = document.getElementById("toast"); if (t) t.hidden = true; // 안내 메시지와 겹치지 않게
      active = { steps: todo, i: 0, onDone, entered: new Set(), xs: new Map() };
      render(active);
      return true;
    },
    seen: k => Boolean(seen()[k]),
    reset() { try { localStorage.removeItem(KEY); } catch (_) {} },
    get active() { return Boolean(active); },
  };
  // 창 크기·화면 비율이 바뀔 때, 그리고 휴대폰 브라우저의 주소창이 접히고 펴질 때(보이는 영역만 바뀜)도 다시 맞춘다
  let rz = 0;
  const reflow = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (active) render(active, true); }); };
  window.addEventListener("resize", reflow);
  if (window.visualViewport) visualViewport.addEventListener("resize", reflow);
  window.guide = api;
})();
