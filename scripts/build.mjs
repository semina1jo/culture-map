import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadBrand, applyBrand, brandScript, applyManifest } from "./brand.mjs";
const brand = await loadBrand();
const out = join(process.cwd(), "dist");
await mkdir(out, { recursive: true });
await cp("index.html", join(out, "index.html"));
await cp("src", join(out, "src"), { recursive: true });
await cp("public", out, { recursive: true });
const env = { naverMapsClientId: process.env.NAVER_MAPS_CLIENT_ID || "", googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || process.env.MANUS_API_BROWSER_KEY || "", mapsScriptUrl: process.env.MANUS_API_URL && process.env.MANUS_API_BROWSER_KEY ? `${process.env.MANUS_API_URL}/v1/maps/proxy/maps/api/js?key=${encodeURIComponent(process.env.MANUS_API_BROWSER_KEY)}&libraries=geometry` : "", SUPABASE_URL: process.env.SUPABASE_URL || "", SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || "",
  // Vercel 미리보기(브랜치) 배포에서는 원본 데이터를 지키기 위해 저장을 막는다. 정식 배포(main)는 영향 없음
  readOnly: process.env.VERCEL_ENV === "preview" || process.env.PREVIEW_READONLY === "1" };
await writeFile(join(out, "env.js"), `window.__ENV__=${JSON.stringify(env)};\n${brandScript(brand)}\n`);
// 홈 화면 앱 이름도 brand.config.json을 따른다
await writeFile(join(out, "manifest.webmanifest"), applyManifest(await readFile(join(out, "manifest.webmanifest"), "utf8"), brand));
let html = await readFile(join(out, "index.html"), "utf8");
html = applyBrand(html, brand);
if (env.SUPABASE_URL) html = html.replace("<!--SUPABASE-PRECONNECT-->", `<link rel="preconnect" href="${env.SUPABASE_URL}" crossorigin>`); // 데이터 서버와 미리 연결
await writeFile(join(out, "index.html"), html);
console.log(`built ${out}`);
