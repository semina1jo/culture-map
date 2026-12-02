/* ===== 공유 링크 (2026-12-02) =====
   가기 전 공유: 장소 하나(?p=id), 찜 묶음(?c=이름&ids=a&ids=b…). 서버 저장 없이 링크 안에 담는다.
   - 예전 링크(#id)도 장소로 읽는다
   - 브라우저와 Node(테스트) 둘 다에서 쓴다: node scripts/test-share.mjs */
(function (root) {
  const MAX_IDS = 30, MAX_NAME = 20, MAX_ID = 120;
  const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);

  function placeUrl(base, id) {
    const u = new URL(base); u.search = ""; u.hash = "";
    u.searchParams.set("p", id); return u.toString();
  }
  function collectionUrl(base, name, ids) {
    const u = new URL(base); u.search = ""; u.hash = "";
    u.searchParams.set("c", clean(name, MAX_NAME));
    [...new Set(ids)].slice(0, MAX_IDS).forEach(id => u.searchParams.append("ids", id));
    return u.toString();
  }
  // → {type:"place", id} | {type:"collection", name, ids} | null
  function parseIncoming(search, hash) {
    const q = new URLSearchParams(search || "");
    const p = clean(q.get("p"), MAX_ID);
    if (p) return { type: "place", id: p };
    if (q.has("c")) {
      const ids = [...new Set(q.getAll("ids").map(x => clean(x, MAX_ID)).filter(Boolean))].slice(0, MAX_IDS);
      return ids.length ? { type: "collection", name: clean(q.get("c"), MAX_NAME), ids } : null;
    }
    let h = String(hash || "").replace(/^#/, "");
    try { h = decodeURIComponent(h); } catch (_) {}
    h = clean(h, MAX_ID);
    return h ? { type: "place", id: h } : null;
  }
  // 링크를 연 뒤 새로고침해도 다시 안 열리게 공유용 값만 지운다
  function cleanUrl(href) {
    const u = new URL(href);
    ["p", "c", "ids"].forEach(k => u.searchParams.delete(k));
    u.hash = ""; return u.toString();
  }
  /* 휴대폰 공유창 → 안 되면 링크 복사 → 그것도 안 되면 링크를 화면에 보여 준다
     ui: {toast(msg), showLink(url)} · 결과: "shared" | "copied" | "shown" | "cancelled" */
  async function shareOrCopy(data, ui) {
    const nav = root.navigator;
    if (nav && nav.share) {
      try { await nav.share(data); return "shared"; }
      catch (e) { if (e && e.name === "AbortError") return "cancelled"; }
    }
    try { await nav.clipboard.writeText(data.url); ui.toast("링크를 복사했어요. 카톡이나 DM에 붙여 넣어 보내 주세요."); return "copied"; }
    catch (_) { ui.showLink(data.url); return "shown"; }
  }

  const api = { placeUrl, collectionUrl, parseIncoming, cleanUrl, shareOrCopy, MAX_IDS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.shareLinks = api;
})(typeof window !== "undefined" ? window : globalThis);
