// 앱 이름·문구(brand.config.json)를 HTML 메타와 런타임(window.__BRAND__)에 넣는다.
// 빌드(scripts/build.mjs)와 개발 서버(scripts/dev-server.mjs)가 같이 쓴다.
import { readFile } from "node:fs/promises";

export async function loadBrand(root = process.cwd()) {
  const raw = JSON.parse(await readFile(`${root}/brand.config.json`, "utf8"));
  const { _설명, ...cfg } = raw;
  return cfg;
}

const escAttr = s => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function brandTitle(cfg) {
  return cfg.slogan ? `${cfg.appName} · ${cfg.slogan}` : cfg.appName;
}

// <!--BRAND-META--> ... <!--/BRAND-META--> 사이를 설정값으로 다시 쓴다
export function applyBrand(html, cfg) {
  const t = escAttr(brandTitle(cfg)), d = escAttr(cfg.description), n = escAttr(cfg.appName);
  const site = String(cfg.siteUrl || "").replace(/\/$/, ""), img = escAttr(`${site}/icons/icon-512.png`);
  const block = `<!--BRAND-META--><title>${t}</title><meta name="description" content="${d}"><meta property="og:type" content="website"><meta property="og:site_name" content="${n}"><meta property="og:title" content="${t}"><meta property="og:description" content="${d}">${site ? `<meta property="og:url" content="${escAttr(site)}/">` : ""}<meta property="og:image" content="${img}"><meta name="apple-mobile-web-app-title" content="${n}"><!--/BRAND-META-->`;
  return html.replace(/<!--BRAND-META-->[\s\S]*?<!--\/BRAND-META-->/, block);
}

export function brandScript(cfg) {
  return `window.__BRAND__=${JSON.stringify(cfg)};`;
}

export function applyManifest(json, cfg) {
  const m = JSON.parse(json);
  m.name = cfg.appName; m.short_name = cfg.appName;
  if (cfg.description) m.description = cfg.description;
  return JSON.stringify(m, null, 2);
}
