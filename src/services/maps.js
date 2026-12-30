/* 지도 불러오기 (2026-12-09 네이버 지도 추가)
   순서: 네이버 지도(Client ID가 있으면) → 없으면 구글 지도 → 둘 다 실패하면 기본 지도(OpenStreetMap)
   네이버 Client ID는 브라우저에 그대로 보이는 공개값이고, 네이버 클라우드 콘솔에 등록한 도메인에서만 동작한다 */
(function (global) {
  const CENTER = { lat: 37.5572, lng: 126.9245 };
  // Vercel 환경변수 NAVER_MAPS_CLIENT_ID가 없을 때 쓰는 값 (네이버 클라우드 › Maps › Application의 Client ID)
  const NAVER_CLIENT_ID = "d5sad7g0vw";
  let map = null;
  let overlay = null;
  let started = false;
  let timer;
  let resolveReady;
  const listeners = new Set();
  const idleListeners = new Set();
  const ready = new Promise(resolve => { resolveReady = resolve; });

  let statusTimer;
  function setStatus(message, autoHideMs) {
    const node = document.getElementById("mapStatus");
    if (node) { node.textContent = message; node.hidden = !message; }
    clearTimeout(statusTimer);
    if (message && autoHideMs) statusTimer = setTimeout(() => setStatus(""), autoHideMs);
  }
  function notify() { fit = null; listeners.forEach(listener => listener()); }
  function scriptUrl() {
    const env = global.__ENV__ || {};
    if (env.mapsScriptUrl) return env.mapsScriptUrl;
    if (!env.googleMapsApiKey) return "";
    return `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(env.googleMapsApiKey)}&libraries=geometry&loading=async`;
  }
  function fail(message) {
    clearTimeout(timer);
    if (message) console.warn("[지도]", message);
    // (2026-12-05) 구글 지도를 못 불러오면(키 없음·한도 초과·인증 실패·응답 지연) 기본 지도로 자동 전환한다
    // (12-03의 '직접 켜기' 방식에서 바꿈. 설정 › 시연 기능 스위치와 ?map=lite 는 그대로 쓸 수 있음)
    if (provider === "google" || provider === "naver" || provider === null) {
      startLite(message || "지도 오류").then(() => { if (provider === "lite") setStatus("지도를 불러오지 못해 기본 지도로 보여드려요", 4000); });
      return;
    }
    setStatus(message);
    resolveReady(null);
  }

  /* ===== 기본 지도 (구글 대신): Leaflet + OpenStreetMap 지도. 키·가입·결제가 없다 =====
     앱은 구글 지도 객체의 몇 가지 메서드만 쓰므로, 같은 이름의 메서드를 가진 얇은 겉옷(gmLike)을 씌워서 넘긴다 */
  let provider = null; // "naver" | "google" | "lite" | "none"
  // (2026-12-03) 비상용 켜기 스위치: 저장하지 않는다. 새로고침하면 늘 구글 지도로 다시 시작(끄는 걸 따로 할 필요 없게)
  try { localStorage.removeItem("gamun-map-lite"); } catch (_) {} // 예전 버전이 남긴 저장값 정리
  function liteWanted() {
    try { return new URLSearchParams(location.search).get("map") === "lite"; } catch (_) { return false; }
  }
  // 켜면 그 자리에서 기본 지도로 바꾼다. 끄면 새로고침해서 구글 지도로 돌아간다
  function setLite(on) {
    if (on && provider !== "lite") { clearTimeout(timer); startLite(""); }
    if (!on && provider === "lite") location.reload();
  }
  const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
  const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  // OpenStreetMap 공식 지도: 키·가입 없이 쓸 수 있고 한글 지명이 나온다(출처 표시 필수). CARTO는 2026-12에 키가 필요해져서 바꿈
  const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  function loadLeaflet() {
    if (global.L?.map) return Promise.resolve();
    return new Promise((ok, no) => {
      if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = LEAFLET_CSS; document.head.appendChild(l); }
      const sc = document.createElement("script"); sc.src = LEAFLET_JS; sc.async = true;
      sc.onload = () => global.L?.map ? ok() : no(); sc.onerror = no;
      document.head.appendChild(sc);
      setTimeout(no, 12000);
    });
  }
  function wrapLeaflet(lm) {
    const ll = p => ({ lat: () => p.lat, lng: () => p.lng, toJSON: () => ({ lat: p.lat, lng: p.lng }) });
    const toL = v => v && typeof v.lat === "function" ? [v.lat(), v.lng()] : [v.lat, v.lng];
    return {
      lite: true, leaflet: lm,
      getZoom: () => lm.getZoom(),
      setZoom: z => lm.setZoom(z),
      getCenter: () => ll(lm.getCenter()),
      // 숨은 채로 만들어졌다가 처음 보일 때 불린다 → 크기를 다시 재고 핀을 다시 그리게 알린다
      setCenter: c => { lm.invalidateSize(false); lm.setView(toL(c), lm.getZoom(), { animate: false }); notify(); idleListeners.forEach(listener => listener()); },
      panTo: c => lm.panTo(toL(c)),
      panBy: (x, y) => lm.panBy([x, y]),
      getBounds: () => {
        const b = lm.getBounds();
        return { getNorthEast: () => ll(b.getNorthEast()), getSouthWest: () => ll(b.getSouthWest()), contains: p => b.contains(toL(p)) };
      },
      addListener: () => ({ remove() {} })
    };
  }
  async function startLite(reason) {
    provider = "lite";
    map = null; overlay = null;
    const host = document.getElementById("gmap");
    try {
      await loadLeaflet();
      // 구글 지도가 남긴 화면(오류 안내 포함)을 걷어내고 새 바탕을 깐다
      host.innerHTML = "";
      host.classList.add("ready", "lite");
      const box = document.createElement("div"); box.className = "lite-map"; host.appendChild(box);
      const lm = global.L.map(box, { center: [CENTER.lat, CENTER.lng], zoom: 14, minZoom: 11, maxZoom: 19, zoomControl: false, attributionControl: true, inertia: true, zoomSnap: 1 });
      global.L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTR }).addTo(lm);
      lm.attributionControl.setPrefix(false);
      map = wrapLeaflet(lm);
      lm.on("move zoom", notify);
      lm.on("moveend zoomend", () => { notify(); idleListeners.forEach(listener => listener()); });
      setStatus("");
      if (reason) console.warn("[지도] 구글 지도 대신 기본 지도로 전환:", reason);
      resolveReady(map);
      requestAnimationFrame(() => { lm.invalidateSize(false); notify(); idleListeners.forEach(listener => listener()); });
      global.dispatchEvent(new CustomEvent("maps:provider", { detail: "lite" }));
    } catch (_) {
      provider = "none";
      host.innerHTML = ""; host.classList.remove("lite");
      setStatus("지도를 불러오지 못해 간단한 지도로 보여드려요", 5000);
      resolveReady(null);
      notify(); idleListeners.forEach(listener => listener());
      global.dispatchEvent(new CustomEvent("maps:provider", { detail: "none" }));
    }
  }
  /* ===== 네이버 지도 =====
     앱은 구글 지도 객체의 몇 가지 메서드(getZoom·getCenter·panBy 등)만 쓰므로, 같은 이름을 가진 겉옷(wrapNaver)을 씌워서 넘긴다 */
  function naverClientId() { const env = global.__ENV__ || {}; return env.naverMapsClientId || NAVER_CLIENT_ID || ""; }
  function wrapNaver(nm) {
    const N = global.naver.maps;
    const ll = p => ({ lat: () => p.lat(), lng: () => p.lng(), toJSON: () => ({ lat: p.lat(), lng: p.lng() }) });
    const toN = v => v && typeof v.lat === "function" ? new N.LatLng(v.lat(), v.lng()) : new N.LatLng(v.lat, v.lng);
    return {
      naver: nm,
      getZoom: () => nm.getZoom(),
      setZoom: z => nm.setZoom(z, true),
      getCenter: () => ll(nm.getCenter()),
      // 숨은 채로 만들어졌다가 처음 보일 때도 불린다 → 크기를 다시 재고 핀을 다시 그리게 알린다
      setCenter: c => { const el = document.getElementById("gmap"); if (el?.clientWidth) nm.setSize(new N.Size(el.clientWidth, el.clientHeight)); nm.setCenter(toN(c)); notify(); idleListeners.forEach(listener => listener()); },
      panTo: c => nm.panTo(toN(c)),
      panBy: (x, y) => nm.panBy(new N.Point(x, y)),
      getBounds: () => {
        const b = nm.getBounds();
        return { getNorthEast: () => ll(b.getNE()), getSouthWest: () => ll(b.getSW()), contains: p => b.hasLatLng(toN(p)) };
      },
      addListener: (name, fn) => { const h = N.Event.addListener(nm, name, fn); return { remove() { N.Event.removeListener(h); } }; }
    };
  }
  /* 핀을 네이버 지도에 고정하기 (2026-12-30)
     핀은 지도 위에 따로 떠 있는 층이라, 네이버가 보내는 이동 알림·중심 좌표로만 옮기면 알림이 늦는 만큼 핀이 밀린다
     → 지도 판에 보이지 않는 기준점 두 개를 붙이고, 움직이는 동안 매 화면마다 그 점의 실제 위치를 재서 핀을 맞춘다 */
  let anchors = null, fit = null, fitAt = 0;
  const ANCHOR_GEO = [CENTER, { lat: CENTER.lat - 0.03, lng: CENTER.lng + 0.04 }];
  function attachAnchors(nm, host) {
    const N = global.naver.maps;
    if (!N.OverlayView) return;
    const ov = new N.OverlayView(), a = { host, geo: ANCHOR_GEO.map(g => new N.LatLng(g.lat, g.lng)), els: [], off: false, down: false, raf: 0, still: 0, last: "" };
    ov.onAdd = () => {
      const pane = ov.getPanes().overlayLayer;
      a.els = a.geo.map(() => { const el = document.createElement("div"); el.setAttribute("aria-hidden", "true"); el.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;pointer-events:none"; pane.appendChild(el); return el; });
      // 네이버가 판을 옮기면 화면에 그려지기 전에 바로 핀도 옮긴다 (아래 매 화면 확인은 CSS 애니메이션까지 따라가기 위한 것)
      if (global.MutationObserver) {
        const mo = new MutationObserver(() => { a.wake(); follow(); });
        for (let n = pane; n && n !== host; n = n.parentElement) mo.observe(n, { attributes: true, attributeFilter: ["style"] });
      }
    };
    ov.draw = () => {
      const pr = ov.getProjection(); if (!pr) return;
      a.els.forEach((el, i) => { const p = pr.fromCoordToOffset(a.geo[i]); el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; });
      fit = null;
    };
    ov.onRemove = () => { a.els.forEach(el => el.remove()); a.els = []; };
    ov.setMap(nm);
    const usable = () => provider === "naver" && !a.off && a.els.length && host.clientWidth;
    const follow = () => {
      if (!usable()) return;
      const key = a.els.map(el => { const r = el.getBoundingClientRect(); return `${r.left.toFixed(1)},${r.top.toFixed(1)}`; }).join();
      if (key !== a.last) { a.last = key; a.still = performance.now(); notify(); }
    };
    const tick = () => {
      a.raf = 0;
      if (!usable()) return;
      follow();
      if (a.down || performance.now() - a.still < 500) a.raf = requestAnimationFrame(tick);
    };
    a.wake = () => { a.still = performance.now(); if (!a.raf) a.raf = requestAnimationFrame(tick); };
    // 손을 대거나 휠을 굴리면 따라가기 시작, 지도가 0.5초 동안 멈춰 있으면 쉰다
    host.addEventListener("pointerdown", () => { a.down = true; a.wake(); }, { capture: true, passive: true });
    host.addEventListener("touchstart", () => { a.down = true; a.wake(); }, { capture: true, passive: true });
    host.addEventListener("wheel", a.wake, { capture: true, passive: true });
    ["pointerup", "touchend", "touchcancel"].forEach(t => global.addEventListener(t, () => { if (a.down) { a.down = false; a.wake(); } }, { capture: true, passive: true }));
    N.Event.addListener(nm, "bounds_changed", a.wake);
    anchors = a;
  }
  // 멈춘 상태에서 기준점 계산이 지도 중심 계산과 다르면 기준점을 믿지 않고 예전 방식으로 돌아간다
  function checkAnchors() {
    const a = anchors; if (!a || a.off || a.down || !a.els.length || !a.host.clientWidth) return;
    fit = null;
    const f = anchorFit(), p = f && viaFit(f, map.naver.getCenter()), sz = map.naver.getSize();
    if (p && Math.hypot(p.x - sz.width / 2, p.y - sz.height / 2) <= 3) return;
    a.off = true; console.warn("[지도] 핀 기준점이 맞지 않아 중심 좌표 방식으로 표시"); notify();
  }
  function anchorFit() {
    const a = anchors; if (!a || a.off || !a.els.length) return null;
    if (fit && performance.now() - fitAt < 8) return fit; // 한 화면을 그리는 동안엔 한 번만 잰다
    const h = a.host.getBoundingClientRect(); if (!h.width) return null;
    const pr = map.naver.getProjection(), o = a.geo.map(g => pr.fromCoordToOffset(g)), r = a.els.map(el => el.getBoundingClientRect());
    let k = Math.hypot(r[1].left - r[0].left, r[1].top - r[0].top) / Math.hypot(o[1].x - o[0].x, o[1].y - o[0].y);
    if (!Number.isFinite(k) || k <= 0) return null;
    if (Math.abs(k - 1) < 0.002) k = 1;
    fitAt = performance.now();
    return fit = { x: r[0].left - h.left, y: r[0].top - h.top, ox: o[0].x, oy: o[0].y, k, pr };
  }
  function viaFit(f, coord) { const p = f.pr.fromCoordToOffset(coord); return p ? { x: f.x + (p.x - f.ox) * f.k, y: f.y + (p.y - f.oy) * f.k } : null; }
  function startNaver(id) {
    provider = "naver";
    const start = () => {
      if (provider !== "naver") return; // 늦게 도착한 네이버 지도는 무시(이미 기본 지도로 바꿈)
      const N = global.naver?.maps;
      // 콜백이 본체(지도 코드)보다 먼저 올 때가 있다 → 본체가 들어올 때까지 잠깐(최대 8초) 기다린다
      if (!N?.Map) {
        start.tries = (start.tries || 0) + 1;
        if (start.tries <= 80) { if (N && typeof N.onJSContentLoaded !== "function" && start.tries === 1) N.onJSContentLoaded = start; setTimeout(start, 100); return; }
        fail("네이버 지도 SDK를 불러오지 못했어요"); return;
      }
      if (start.done) return; start.done = true;
      try {
        const host = document.getElementById("gmap");
        // 네이버 지도는 받은 칸에 position:relative를 덮어써서, #gmap(absolute로 크기를 잡음)에 바로 넣으면 높이가 0이 된다
        // → 안쪽에 꽉 찬 칸을 하나 만들어 그 칸에 지도를 그린다
        host.innerHTML = "";
        const box = document.createElement("div");
        box.className = "naver-map";
        box.style.cssText = "position:absolute;inset:0";
        host.appendChild(box);
        const nm = new N.Map(box, {
          center: new N.LatLng(CENTER.lat, CENTER.lng),
          zoom: 14, minZoom: 11, maxZoom: 19,
          zoomControl: false, scaleControl: false, mapDataControl: false, mapTypeControl: false,
          logoControl: true, logoControlOptions: { position: N.Position.BOTTOM_LEFT },
          scrollWheel: true, pinchZoom: true, draggable: true, disableKineticPan: false
        });
        map = wrapNaver(nm);
        try { attachAnchors(nm, box); } catch (_) { anchors = null; }
        let ok = false;
        const onReady = () => {
          if (ok || provider !== "naver") return; ok = true;
          clearTimeout(timer);
          host.classList.add("ready", "naver");
          setStatus("");
          resolveReady(map);
          notify(); idleListeners.forEach(listener => listener());
          global.dispatchEvent(new CustomEvent("maps:provider", { detail: "naver" }));
        };
        N.Event.once(nm, "init", onReady);
        N.Event.addListener(nm, "tilesloaded", onReady);
        // 끄는 동안 핀이 지도를 따라오게 매 움직임마다 알리고, 멈추면 핀 목록을 다시 그린다
        N.Event.addListener(nm, "bounds_changed", notify);
        let settle;
        N.Event.addListener(nm, "idle", () => { clearTimeout(settle); settle = setTimeout(() => { if (provider === "naver" && map) checkAnchors(); }, 300); notify(); idleListeners.forEach(listener => listener()); });
        // 화면 크기가 바뀌면(주소창 접힘·가로 전환) 지도 크기도 맞춘다
        global.addEventListener("resize", () => { if (provider === "naver" && host.clientWidth) nm.setSize(new N.Size(host.clientWidth, host.clientHeight)); });
      } catch (_) { map = null; fail("네이버 지도를 초기화하지 못했어요"); }
    };
    global.__munhyeNaverReady = start;
    // Client ID가 틀렸거나 도메인이 등록되지 않았을 때 네이버가 부르는 함수
    global.navermap_authFailure = () => { if (provider !== "naver") return; map = null; fail("네이버 지도 인증 실패(Client ID·등록 도메인 확인)"); };
    const script = document.createElement("script");
    script.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(id)}&submodules=geocoder&callback=__munhyeNaverReady`;
    script.async = true;
    script.onerror = () => fail("네이버 지도를 불러오지 못했어요");
    // 15초 안에 그려지지 않으면 기본 지도로. 단, 화면이 숨어 있거나(카톡 등) 지도 탭이 안 보이면 보일 때까지 기다린다
    const onSlow = () => {
      if (provider !== "naver" || document.getElementById("gmap")?.classList.contains("ready")) return;
      if (document.hidden || (map && !document.getElementById("gmap")?.clientWidth)) { timer = setTimeout(onSlow, 2000); return; }
      fail("네이버 지도 응답이 지연되고 있어요");
    };
    timer = setTimeout(onSlow, 15000);
    document.head.appendChild(script);
    return ready;
  }

  // 주소 → 좌표 (네이버 Geocoding이 켜져 있을 때만. 실패하면 null → 앱이 다른 방법으로 찾는다)
  function naverGeocode(q) {
    const S = global.naver?.maps?.Service;
    if (provider !== "naver" || !S?.geocode) return Promise.resolve(null);
    return new Promise(res => {
      const t = setTimeout(() => res(null), 5000);
      try {
        S.geocode({ query: q }, (status, response) => {
          clearTimeout(t);
          const a = status === S.Status.OK && response?.v2?.addresses?.[0];
          res(a ? { lat: +a.y, lng: +a.x } : null);
        });
      } catch (_) { clearTimeout(t); res(null); }
    });
  }

  // 장소 등록 신청서의 작은 지도: 핀을 끌거나 지도를 눌러 위치를 고른다. 지금 쓰는 지도 종류에 맞춰 만든다
  function pickerMap(el, start, onPick) {
    if (provider === "naver" && global.naver?.maps?.Map) {
      const N = global.naver.maps;
      const m = new N.Map(el, { center: new N.LatLng(start.lat, start.lng), zoom: 16, zoomControl: true, zoomControlOptions: { position: N.Position.TOP_RIGHT, style: N.ZoomControlStyle.SMALL }, scaleControl: false, mapDataControl: false, logoControlOptions: { position: N.Position.BOTTOM_LEFT } });
      const mk = new N.Marker({ position: new N.LatLng(start.lat, start.lng), map: m, draggable: true });
      N.Event.addListener(mk, "dragend", () => { const p = mk.getPosition(); onPick({ lat: p.lat(), lng: p.lng() }); });
      N.Event.addListener(m, "click", ev => { mk.setPosition(ev.coord); onPick({ lat: ev.coord.lat(), lng: ev.coord.lng() }); });
      return { set(p, z) { const c = new N.LatLng(p.lat, p.lng); m.setCenter(c); if (z) m.setZoom(z); mk.setPosition(c); } };
    }
    if (provider === "google" && global.google?.maps?.Map) {
      const m = new global.google.maps.Map(el, { center: start, zoom: 16, disableDefaultUI: true, zoomControl: true, gestureHandling: "greedy", clickableIcons: false });
      const mk = new global.google.maps.Marker({ position: start, map: m, draggable: true });
      mk.addListener("dragend", () => { const p = mk.getPosition(); onPick({ lat: p.lat(), lng: p.lng() }); });
      m.addListener("click", ev => { mk.setPosition(ev.latLng); onPick({ lat: ev.latLng.lat(), lng: ev.latLng.lng() }); });
      return { set(p, z) { m.setCenter(p); if (z) m.setZoom(z); mk.setPosition(p); } };
    }
    if (provider === "lite" && global.L?.map) {
      const L = global.L;
      const m = L.map(el, { center: [start.lat, start.lng], zoom: 16, zoomControl: true, attributionControl: true });
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTR }).addTo(m);
      m.attributionControl.setPrefix(false);
      const mk = L.marker([start.lat, start.lng], { draggable: true, icon: L.divIcon({ className: "", html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#2F5D46;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)"></div>', iconSize: [22, 22], iconAnchor: [11, 22] }) }).addTo(m);
      mk.on("dragend", () => { const p = mk.getLatLng(); onPick({ lat: p.lat, lng: p.lng }); });
      m.on("click", ev => { mk.setLatLng(ev.latlng); onPick({ lat: ev.latlng.lat, lng: ev.latlng.lng }); });
      setTimeout(() => m.invalidateSize(false), 60);
      return { set(p, z) { m.setView([p.lat, p.lng], z || m.getZoom()); mk.setLatLng([p.lat, p.lng]); } };
    }
    return null;
  }

  function init() {
    if (started) return ready;
    started = true;
    const url = scriptUrl();
    // 시연 대비: 주소 뒤에 ?map=lite 를 붙이면 구글을 건너뛰고 바로 기본 지도로 연다
    // 주소 뒤에 ?map=lite 를 붙이면 구글을 건너뛰고 기본 지도로 연다 (설정 스위치는 저장하지 않음)
    if (liteWanted()) { startLite(""); return ready; }
    const naverId = naverClientId();
    if (naverId) return startNaver(naverId);
    if (!url) { fail("Google 지도 환경변수가 아직 설정되지 않았어요"); return ready; }
    provider = "google";
    const start = () => {
      if (provider !== "google") return; // 늦게 도착한 구글 지도는 무시(이미 기본 지도로 바꿈)
      if (!global.google?.maps?.Map) { fail("Google 지도 SDK를 불러오지 못했어요"); return; }
      try {
        map = new global.google.maps.Map(document.getElementById("gmap"), {
          center: CENTER,
          zoom: 14,
          minZoom: 11,
          maxZoom: 19,
          clickableIcons: false,
          fullscreenControl: false,
          mapTypeControl: false,
          streetViewControl: false,
          cameraControl: false,
          panControl: false,
          zoomControl: false,
          gestureHandling: "greedy",
          styles: [
            { elementType: "geometry", stylers: [{ color: "#f3f2ee" }] },
            { elementType: "labels.text.fill", stylers: [{ color: "#565b60" }] },
            { elementType: "labels.text.stroke", stylers: [{ color: "#ffffff" }, { weight: 2 }] },
            // 시설 이름과 건물은 유지하고, 가격 핀과 겹치는 일반 POI 아이콘만 숨긴다.
            { featureType: "poi", elementType: "labels.text", stylers: [{ visibility: "on" }] },
            { featureType: "poi", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
            { featureType: "landscape.man_made", elementType: "geometry.fill", stylers: [{ color: "#e1ded7" }, { visibility: "on" }] },
            { featureType: "landscape.man_made", elementType: "geometry.stroke", stylers: [{ color: "#c5c1b9" }, { visibility: "on" }] },
            { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
            { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#d4cfc5" }] },
            { featureType: "road", elementType: "labels.text", stylers: [{ visibility: "on" }] },
            { featureType: "road.highway", elementType: "geometry.fill", stylers: [{ color: "#eee2c6" }] },
            { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#d6ead0" }] },
            { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#cce1c2" }, { visibility: "on" }] },
            { featureType: "poi.park", elementType: "labels.text.fill", stylers: [{ color: "#52734c" }] },
            { featureType: "water", elementType: "geometry", stylers: [{ color: "#bfdcec" }] },
            { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#527d96" }] },
            { featureType: "transit", elementType: "geometry", stylers: [{ visibility: "on" }] },
            { featureType: "transit.line", elementType: "geometry", stylers: [{ color: "#b7bbc4" }] },
            { featureType: "transit", elementType: "labels.text", stylers: [{ visibility: "on" }] },
            { featureType: "transit.station", elementType: "labels.icon", stylers: [{ visibility: "on" }] },
            { featureType: "transit.station", elementType: "labels.text.fill", stylers: [{ color: "#3e5f86" }] }
          ]
        });
        // 기존 가격 핀의 디자인은 그대로, 배치 좌표만 Google 투영을 사용한다.
        overlay = new global.google.maps.OverlayView();
        overlay.onAdd = () => {};
        overlay.onRemove = () => {};
        overlay.draw = () => {
          clearTimeout(timer);
          document.getElementById("gmap").classList.add("ready");
          setStatus("");
          notify();
          resolveReady(map);
        };
        overlay.setMap(map);
        map.addListener("idle", () => { notify(); idleListeners.forEach(listener => listener()); });
      } catch (_) { map = null; fail("Google 지도를 초기화하지 못했어요"); }
    };
    global.__geojimapMapsReady = start;
    // 키 한도 초과·인증 실패: 구글 지도를 만든 뒤에도 올 수 있다 → 기본 지도로 바꾼다
    global.gm_authFailure = () => { if (provider !== "google") return; map = null; fail("구글 지도 인증 실패(키 한도 초과 등)"); };
    const script = document.createElement("script");
    script.src = url.includes("callback=") ? url : `${url}${url.includes("?") ? "&" : "?"}callback=__geojimapMapsReady`;
    script.async = true;
    // 프록시가 Origin을 검사한다. 일반 script 요청에는 없으므로 CORS 모드가 필수다.
    script.crossOrigin = "anonymous";
    script.referrerPolicy = "origin";
    script.onerror = () => fail("Google 지도를 불러오지 못했어요. 네트워크와 지도 환경변수를 확인해 주세요");
    // (2026-12-07) 로딩 중에 카톡 등으로 화면을 벗어나면 브라우저가 지도를 그리지 않아 15초 뒤 멀쩡한 구글 지도를 버리고
    // 기본 지도로 넘어갔다 → 화면이 숨어 있으면 다시 보일 때까지 기다렸다가 재고, 지도 객체가 이미 만들어졌으면 한 번 더 기다린다
    let extended = false;
    const onSlow = () => {
      if (provider !== "google" || overlay?.getProjection()) return;
      if (document.hidden) {
        document.addEventListener("visibilitychange", function again() {
          if (document.hidden) return;
          document.removeEventListener("visibilitychange", again);
          clearTimeout(timer); timer = setTimeout(onSlow, 8000);
        });
        return;
      }
      // 다른 탭에서 새로고침해 지도가 숨은 채(크기 0)로 만들어졌으면, 지도 탭이 보일 때까지 기다린다
      if (map && !document.getElementById("gmap")?.clientWidth) { timer = setTimeout(onSlow, 2000); return; }
      if (map && !extended) { extended = true; timer = setTimeout(onSlow, 10000); return; }
      fail("Google 지도 응답이 지연되고 있어요. 잠시 후 새로고침해 주세요");
    };
    timer = setTimeout(onSlow, 15000);
    document.head.appendChild(script);
    return ready;
  }
  function project(location) {
    if (provider === "naver" && map?.naver) {
      if (!Number.isFinite(location?.lat) || !Number.isFinite(location?.lng)) return null;
      // 네이버의 offset은 지도를 처음 띄운 자리 기준이라 끌면 어긋난다 → 지금 화면 가운데를 기준으로 다시 맞춘다
      const nm = map.naver, pr = nm.getProjection(), N = global.naver.maps;
      const f = anchorFit(), at = f && viaFit(f, new N.LatLng(location.lat, location.lng));
      if (at) return at;
      const pt = pr.fromCoordToOffset(new N.LatLng(location.lat, location.lng)), c = pr.fromCoordToOffset(nm.getCenter()), sz = nm.getSize();
      return pt && c ? { x: pt.x - c.x + sz.width / 2, y: pt.y - c.y + sz.height / 2 } : null;
    }
    if (provider === "lite" && map?.leaflet) {
      if (!Number.isFinite(location?.lat) || !Number.isFinite(location?.lng)) return null;
      return map.leaflet.latLngToContainerPoint([location.lat, location.lng]);
    }
    const projection = overlay?.getProjection();
    if (!projection || !Number.isFinite(location?.lat) || !Number.isFinite(location?.lng)) return null;
    return projection.fromLatLngToContainerPixel(new global.google.maps.LatLng(location.lat, location.lng));
  }
  function unproject(x, y) {
    if (provider === "naver" && map?.naver) {
      const nm = map.naver, pr = nm.getProjection(), c = pr.fromCoordToOffset(nm.getCenter()), sz = nm.getSize();
      const p = pr.fromOffsetToCoord(new global.naver.maps.Point(c.x + x - sz.width / 2, c.y + y - sz.height / 2));
      return p ? { lat: p.lat(), lng: p.lng() } : null;
    }
    if (provider === "lite" && map?.leaflet) { const p = map.leaflet.containerPointToLatLng([x, y]); return { lat: p.lat, lng: p.lng }; }
    return overlay?.getProjection()?.fromContainerPixelToLatLng(new global.google.maps.Point(x, y))?.toJSON() || null;
  }
  function fromWorld(x, y) { return { lat: CENTER.lat + (660 - y) * 0.000012, lng: CENTER.lng + (x - 500) * 0.000018 }; }
  function toWorld(location) { return { x: 500 + (location.lng - CENTER.lng) / 0.000018, y: 660 - (location.lat - CENTER.lat) / 0.000012 }; }
  function getMap() { return map; }
  function center() { if (map) map.setCenter(CENTER); }
  function zoom(factor) { if (map?.naver) { map.naver.setZoom(Math.max(11, Math.min(19, map.naver.getZoom() + (factor > 1 ? 1 : -1))), true); return; } if (map?.lite) { factor > 1 ? map.leaflet.zoomIn() : map.leaflet.zoomOut(); return; } if (map) map.setZoom(Math.max(11, Math.min(19, map.getZoom() + (factor > 1 ? 1 : -1)))); }
  function panTo(location) { if (map && location) map.panTo(location); }
  // 지금 화면 범위에 사방으로 padRatio만큼 여유를 더한 범위 (지도를 조금 움직여도 핀이 바로 보이도록)
  // (2026-12-07) 다른 탭에 다녀오면 지도가 잠깐 숨겨졌던 탓에 구글 getBounds()가 한 점으로 굳어
  // '이 근처엔 조건에 맞는 곳이 없어요'와 함께 핀이 전부 사라졌다 → 화면 네 귀퉁이를 실제 투영으로 되짚어 범위를 구한다
  function screenBounds() {
    if (!map) return null;
    const host = document.getElementById("gmap");
    const w = host?.clientWidth || 0, h = host?.clientHeight || 0;
    if (!w || !h) return null; // 숨은 지도: 범위를 알 수 없음(한 점짜리 범위를 돌려주지 않는다)
    {
      const a = unproject(0, 0), b = unproject(w, h);
      if (a && b && Number.isFinite(a.lat) && Number.isFinite(b.lat) && a.lat !== b.lat && a.lng !== b.lng) {
        return { n: Math.max(a.lat, b.lat), s: Math.min(a.lat, b.lat), e: Math.max(a.lng, b.lng), w: Math.min(a.lng, b.lng) };
      }
    }
    const g = map.getBounds && map.getBounds(); if (!g) return null;
    const ne = g.getNorthEast(), sw = g.getSouthWest();
    return { n: ne.lat(), s: sw.lat(), e: ne.lng(), w: sw.lng() };
  }
  function visibleBounds(padRatio = 0.25) {
    const b = screenBounds(); if (!b) return null;
    const dLat = (b.n - b.s) * padRatio, dLng = (b.e - b.w) * padRatio;
    return { n: b.n + dLat, s: b.s - dLat, e: b.e + dLng, w: b.w - dLng };
  }
  function contains(location) {
    const b = screenBounds(); if (!b || !location) return false;
    const lat = typeof location.lat === "function" ? location.lat() : location.lat, lng = typeof location.lng === "function" ? location.lng() : location.lng;
    return lat >= b.s && lat <= b.n && lng >= b.w && lng <= b.e;
  }
  function distance(a, b) {
    const rad = v => v * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h))));
  }
  function directionsUrl(item) {
    const destination = item && item.lat && item.lng ? `${item.lat},${item.lng}` : encodeURIComponent(item && (item.place || item.address) || "홍대입구역");
    return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
  }
  global.mapsService = { get provider() { return provider; }, get liteOn() { return provider === "lite"; }, setLite, CENTER, init, naverGeocode, pickerMap, ready, getMap, center, zoom, panTo, project, unproject, fromWorld, toWorld, contains, visibleBounds, distance, directionsUrl, onIdle: callback => { idleListeners.add(callback); return () => idleListeners.delete(callback); }, onChange: callback => { listeners.add(callback); return () => listeners.delete(callback); } };
})(window);
