/* /env.js의 브라우저용 환경변수로 Google 지도 SDK를 불러온다. */
(function (global) {
  const CENTER = { lat: 37.5572, lng: 126.9245 };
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
  function notify() { listeners.forEach(listener => listener()); }
  function scriptUrl() {
    const env = global.__ENV__ || {};
    if (env.mapsScriptUrl) return env.mapsScriptUrl;
    if (!env.googleMapsApiKey) return "";
    return `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(env.googleMapsApiKey)}&libraries=geometry`;
  }
  function fail(message) {
    clearTimeout(timer);
    if (message) console.warn("[지도]", message);
    // (2026-12-05) 구글 지도를 못 불러오면(키 없음·한도 초과·인증 실패·응답 지연) 기본 지도로 자동 전환한다
    // (12-03의 '직접 켜기' 방식에서 바꿈. 설정 › 시연 기능 스위치와 ?map=lite 는 그대로 쓸 수 있음)
    if (provider === "google" || provider === null) {
      startLite(message || "구글 지도 오류").then(() => { if (provider === "lite") setStatus("구글 지도를 불러오지 못해 기본 지도로 보여드려요", 4000); });
      return;
    }
    setStatus(message);
    resolveReady(null);
  }

  /* ===== 기본 지도 (구글 대신): Leaflet + OpenStreetMap 지도. 키·가입·결제가 없다 =====
     앱은 구글 지도 객체의 몇 가지 메서드만 쓰므로, 같은 이름의 메서드를 가진 얇은 겉옷(gmLike)을 씌워서 넘긴다 */
  let provider = null; // "google" | "lite" | "none"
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
  function init() {
    if (started) return ready;
    started = true;
    const url = scriptUrl();
    // 시연 대비: 주소 뒤에 ?map=lite 를 붙이면 구글을 건너뛰고 바로 기본 지도로 연다
    // 주소 뒤에 ?map=lite 를 붙이면 구글을 건너뛰고 기본 지도로 연다 (설정 스위치는 저장하지 않음)
    if (liteWanted()) { startLite(""); return ready; }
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
    timer = setTimeout(() => fail("Google 지도 응답이 지연되고 있어요. 잠시 후 새로고침해 주세요"), 15000);
    document.head.appendChild(script);
    return ready;
  }
  function project(location) {
    if (provider === "lite" && map?.leaflet) {
      if (!Number.isFinite(location?.lat) || !Number.isFinite(location?.lng)) return null;
      return map.leaflet.latLngToContainerPoint([location.lat, location.lng]);
    }
    const projection = overlay?.getProjection();
    if (!projection || !Number.isFinite(location?.lat) || !Number.isFinite(location?.lng)) return null;
    return projection.fromLatLngToContainerPixel(new global.google.maps.LatLng(location.lat, location.lng));
  }
  function unproject(x, y) {
    if (provider === "lite" && map?.leaflet) { const p = map.leaflet.containerPointToLatLng([x, y]); return { lat: p.lat, lng: p.lng }; }
    return overlay?.getProjection()?.fromContainerPixelToLatLng(new global.google.maps.Point(x, y))?.toJSON() || null;
  }
  function fromWorld(x, y) { return { lat: CENTER.lat + (660 - y) * 0.000012, lng: CENTER.lng + (x - 500) * 0.000018 }; }
  function toWorld(location) { return { x: 500 + (location.lng - CENTER.lng) / 0.000018, y: 660 - (location.lat - CENTER.lat) / 0.000012 }; }
  function getMap() { return map; }
  function center() { if (map) map.setCenter(CENTER); }
  function zoom(factor) { if (map?.lite) { factor > 1 ? map.leaflet.zoomIn() : map.leaflet.zoomOut(); return; } if (map) map.setZoom(Math.max(11, Math.min(19, map.getZoom() + (factor > 1 ? 1 : -1)))); }
  function panTo(location) { if (map && location) map.panTo(location); }
  // 지금 화면 범위에 사방으로 padRatio만큼 여유를 더한 범위 (지도를 조금 움직여도 핀이 바로 보이도록)
  function visibleBounds(padRatio = 0.25) {
    const b = map?.getBounds(); if (!b) return null;
    const ne = b.getNorthEast(), sw = b.getSouthWest();
    const dLat = (ne.lat() - sw.lat()) * padRatio, dLng = (ne.lng() - sw.lng()) * padRatio;
    return { n: ne.lat() + dLat, s: sw.lat() - dLat, e: ne.lng() + dLng, w: sw.lng() - dLng };
  }
  function contains(location) { return !!map?.getBounds()?.contains(location); }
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
  global.mapsService = { get provider() { return provider; }, get liteOn() { return provider === "lite"; }, setLite, CENTER, init, ready, getMap, center, zoom, panTo, project, unproject, fromWorld, toWorld, contains, visibleBounds, distance, directionsUrl, onIdle: callback => { idleListeners.add(callback); return () => idleListeners.delete(callback); }, onChange: callback => { listeners.add(callback); return () => listeners.delete(callback); } };
})(window);
