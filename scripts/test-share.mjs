// 공유 링크 만들기·읽기 테스트: node scripts/test-share.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const S = require("../src/ui/share.js");
const base = "https://culture-map-zeta.vercel.app/";
let n = 0; const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

t("장소 링크 왕복 (한글·공백·기호 id)", () => {
  const id = "seoul_2026 전시#1&x";
  const u = new URL(S.placeUrl(base, id));
  assert.equal(u.origin + u.pathname, "https://culture-map-zeta.vercel.app/");
  assert.deepEqual(S.parseIncoming(u.search, ""), { type: "place", id });
});

t("찜 묶음 링크 왕복", () => {
  const u = new URL(S.collectionUrl(base, "주말 후보", ["a1", "b 2", "c,3"]));
  assert.deepEqual(S.parseIncoming(u.search, ""), { type: "collection", name: "주말 후보", ids: ["a1", "b 2", "c,3"] });
});

t("찜 묶음은 30곳까지, 중복·빈 값 제거", () => {
  const ids = Array.from({ length: 40 }, (_, i) => "e" + i).concat(["e1", ""]);
  const got = S.parseIncoming(new URL(S.collectionUrl(base, "x", ids)).search, "");
  assert.equal(got.ids.length, 30);
  assert.equal(new Set(got.ids).size, 30);
});

t("묶음 이름이 비거나 너무 길면 정리", () => {
  const long = "가".repeat(50);
  assert.equal(S.parseIncoming(new URL(S.collectionUrl(base, long, ["a"])).search, "").name.length, 20);
  assert.equal(S.parseIncoming(new URL(S.collectionUrl(base, "  ", ["a"])).search, "").name, "");
});

t("아무것도 없거나 빈 묶음이면 null", () => {
  assert.equal(S.parseIncoming("", ""), null);
  assert.equal(S.parseIncoming("?p=", ""), null);
  assert.equal(S.parseIncoming("?c=x&ids=", ""), null);
});

t("예전 #id 링크도 장소로 읽음", () => {
  assert.deepEqual(S.parseIncoming("", "#kopis_PF123"), { type: "place", id: "kopis_PF123" });
  assert.equal(S.parseIncoming("", "#"), null);
});

t("링크를 읽은 뒤 주소에서 지울 경로", () => {
  assert.equal(S.cleanUrl("https://x.app/?p=a&utm=1#b"), "https://x.app/?utm=1");
  assert.equal(S.cleanUrl("https://x.app/?c=a&ids=b"), "https://x.app/");
});

console.log(`\n${n} passed`);
