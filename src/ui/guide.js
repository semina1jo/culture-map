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
  const visible = el => { if (!el || !el.isConnected) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };

  function render(state) {
    const app = document.querySelector(".app") || document.body;
    const step = state.steps[state.i], el = find(step.target);
    if (!visible(el)) { state.i++; return state.i < state.steps.length ? render(state) : close(state, false); }
    el.scrollIntoView({ block: "nearest" });
    const a = app.getBoundingClientRect(), r = el.getBoundingClientRect();
    const box = { x: r.left - a.left, y: r.top - a.top, w: r.width, h: r.height };
    const below = box.y + box.h / 2 < a.height * 0.55; // 대상이 위쪽이면 말풍선은 아래에
    const total = state.steps.length, n = state.i + 1, last = n === total;
    let wrap = state.wrap;
    if (!wrap) { wrap = state.wrap = document.createElement("div"); wrap.className = "gd"; app.appendChild(wrap); }
    const pad = 6, ax = Math.min(Math.max(box.x + box.w / 2, 28), a.width - 28);
    wrap.innerHTML = `<div class="gd-spot" style="left:${box.x - pad}px;top:${box.y - pad}px;width:${box.w + pad * 2}px;height:${box.h + pad * 2}px"></div>
      <div class="gd-bub ${below ? "down" : "up"}" role="dialog" aria-live="polite" style="${below ? `top:${box.y + box.h + pad + 12}px` : `bottom:${a.height - box.y + pad + 12}px`}">
        <i class="gd-ar" style="left:${ax - 16}px"></i>
        ${step.title ? `<b>${esc(step.title)}</b>` : ""}<p>${esc(step.text)}</p>
        <div class="gd-ft">${total > 1 ? `<span>${n} / ${total}</span>` : "<span></span>"}<div>${total > 1 && !last ? `<button class="gd-skip">건너뛰기</button>` : ""}<button class="gd-ok">${last ? "알겠어요" : "다음"}</button></div></div>
      </div>`;
    const bub = wrap.querySelector(".gd-bub");
    bub.style.setProperty("--gd-x", `${ax}px`);
    mark(step.key);
    wrap.onclick = ev => {
      ev.stopPropagation();
      if (ev.target.closest(".gd-skip")) { state.steps.slice(state.i + 1).forEach(s => mark(s.key)); return close(state, true); }
      state.i++;
      if (state.i < state.steps.length) render(state); else close(state, true);
    };
  }
  function close(state, done) {
    if (state.wrap) {
      const w = state.wrap; w.classList.add("out");
      setTimeout(() => w.remove(), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160);
    }
    active = null;
    if (state.onDone) state.onDone(done);
  }

  const api = {
    once(steps, onDone) {
      if (active) return false;
      const s = seen(), todo = steps.filter(x => !s[x.key]);
      if (!todo.length) return false;
      if (!todo.some(x => visible(find(x.target)))) return false;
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
