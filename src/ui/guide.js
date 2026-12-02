/* ===== 이용 안내 말풍선 (2026-12-02) =====
   기능을 처음 만나는 순간에 한 번만, 그 기능 옆에 짧게 알려 준다(앞에 몰아서 보여 주는 튜토리얼이 아님).
   - guide.once(steps): 아직 안 본 단계만 차례로 보여 준다. 단계 = {key, target: 선택자|함수, text, title?}
   - 대상이 화면에 없으면 그 단계는 건너뛰고 '본 것'으로 치지 않는다(다음에 다시 기회)
   - 설정의 '이용 안내 다시 보기' → guide.reset()
   - 화면을 누르면 다음/닫기. 아래 화면은 눌리지 않게 막는다 */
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

  function render(state) {
    const app = document.querySelector(".app") || document.body;
    const step = state.steps[state.i], el = find(step.target);
    const floating = !exists(el) && step.float; // 가리킬 대상이 없으면 화면 가운데에 말풍선만(예: 지금 보이는 핀이 없을 때)
    if (!exists(el) && !floating) { state.i++; return state.i < state.steps.length ? render(state) : close(state, false); }
    if (!floating) {
      const r0 = el.getBoundingClientRect();
      if (r0.top < 90 || r0.bottom > innerHeight - 100) el.scrollIntoView({ block: "center", behavior: "instant" });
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
      wrap.innerHTML = '<i class="gd-dim t"></i><i class="gd-dim b"></i><i class="gd-dim l"></i><i class="gd-dim r"></i><i class="gd-ring"></i><div class="gd-bub" role="dialog" aria-live="polite"></div>';
      app.appendChild(wrap);
      // 버튼을 눌러도 포커스 테두리·강조가 생기지 않게(앱 안 브라우저에서 타원이 번쩍이던 원인)
      wrap.addEventListener("pointerdown", ev => { if (ev.target.closest("button")) ev.preventDefault(); });
      wrap.onclick = ev => {
        ev.stopPropagation();
        if (ev.target.closest(".gd-skip")) { state.steps.slice(state.i + 1).forEach(s => mark(s.key)); return close(state, true); }
        state.i++;
        if (state.i < state.steps.length) render(state); else close(state, true);
      };
    }
    const bub = wrap.querySelector(".gd-bub"), ring = wrap.querySelector(".gd-ring");
    const [dt, db, dl, dr] = ["t", "b", "l", "r"].map(k => wrap.querySelector(".gd-dim." + k));
    const modeChanged = state.lastFloat !== undefined && state.lastFloat !== !box;
    state.lastFloat = !box;
    wrap.classList.toggle("gd-snap", modeChanged || state.i === 0 && !state.moved);
    if (box) {
      // 강조 영역(화면 밖으로 삐져나가면 화면 안으로 자른다)
      const L = Math.max(0, box.x - pad), T = Math.max(0, box.y - pad), R = Math.min(a.width, box.x + box.w + pad), B = Math.min(a.height, box.y + box.h + pad);
      const set = (el, x, y, w, h) => { el.style.transform = `translate(${x}px, ${y}px)`; el.style.width = `${Math.max(0, w)}px`; el.style.height = `${Math.max(0, h)}px`; };
      set(dt, 0, 0, a.width, T); set(db, 0, B, a.width, a.height - B); set(dl, 0, T, L, B - T); set(dr, R, T, a.width - R, B - T);
      set(ring, L, T, R - L, B - T); ring.style.opacity = "1";
    } else {
      // 가리킬 대상이 없으면(가운데 말풍선) 화면 전체를 한 장으로 덮는다
      const set = (el, x, y, w, h) => { el.style.transform = `translate(${x}px, ${y}px)`; el.style.width = `${w}px`; el.style.height = `${h}px`; };
      set(dt, 0, 0, a.width, a.height); [db, dl, dr].forEach(el => set(el, 0, 0, 0, 0)); ring.style.opacity = "0";
    }
    const ax = box ? Math.min(Math.max(box.x + box.w / 2, 28), a.width - 28) : 0;
    bub.className = `gd-bub ${floating ? "mid" : below ? "down" : "up"}`;
    bub.style.top = floating ? `${a.height * 0.36}px` : below ? `${box.y + box.h + pad + 12}px` : "auto";
    bub.style.bottom = !floating && !below ? `${a.height - box.y + pad + 12}px` : "auto";
    bub.innerHTML = `${floating ? "" : `<i class="gd-ar" style="left:${ax - 16}px"></i>`}
      ${step.title ? `<b>${esc(step.title)}</b>` : ""}<p>${esc(step.text)}</p>
      <div class="gd-ft">${total > 1 ? `<span>${n} / ${total}</span>` : "<span></span>"}<div>${total > 1 && !last ? `<button class="gd-skip">건너뛰기</button>` : ""}<button class="gd-ok">${last ? "알겠어요" : "다음"}</button></div></div>`;
    if (!reduceMo()) { bub.classList.remove("gd-in"); void bub.offsetWidth; bub.classList.add("gd-in"); }
    if (wrap.classList.contains("gd-snap")) requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.remove("gd-snap")));
    state.moved = true;
    mark(step.key);
  }
  function close(state) {
    if (state.wrap) {
      const w = state.wrap; w.classList.add("gd-out"); // 'out'은 앱의 흰 둥근 버튼 이름과 겹쳐 화면 전체가 타원으로 칠해졌었다 w.style.pointerEvents = "none";
      setTimeout(() => w.remove(), reduceMo() ? 0 : 180);
    }
    active = null;
    if (state.onDone) state.onDone();
  }

  const api = {
    once(steps, onDone) {
      if (active) return false;
      const s = seen(), todo = steps.filter(x => !s[x.key]);
      if (!todo.length) return false;
      if (!todo.some(x => x.float || exists(find(x.target)))) return false;
      const t = document.getElementById("toast"); if (t) t.hidden = true; // 안내 메시지와 겹치지 않게
      active = { steps: todo, i: 0, onDone };
      render(active);
      return true;
    },
    seen: k => Boolean(seen()[k]),
    reset() { try { localStorage.removeItem(KEY); } catch (_) {} },
    get active() { return Boolean(active); },
  };
  window.addEventListener("resize", () => { if (active) render(active); });
  window.guide = api;
})();
